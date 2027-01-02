// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The supervisor (docs/reference/redactors.md, 7.2): one redactor behind two timeouts and a restart budget,
// whether it runs in a child process, in a worker thread or as a live object.

import { RedactBenchError } from "../domain/errors.js";
import type { RedactorReady } from "../domain/protocol.js";
import {
  describeRedactor,
  type Redactor,
  type RedactorResult,
  type ResultMode,
  readResult,
} from "../domain/redactor.js";
import type { ErrorKind } from "../domain/run.js";
import { LinkFailure, type RedactorLink } from "./ports.js";

/** The default of `--timeout`, in seconds. */
export const DEFAULT_TIMEOUT_S = 30;
/** The default of `--startup-timeout`, in seconds. */
export const DEFAULT_STARTUP_TIMEOUT_S = 120;
/** How many times one run starts a redactor again. One more exits 2. */
export const MAX_RESTARTS = 3;
// How long a redactor gets to end after `bye` before it is stopped.
const CLOSE_GRACE_MS = 5000;

/** The two timeouts, in milliseconds. */
export interface Limits {
  readonly timeoutMs: number;
  readonly startupTimeoutMs: number;
}

/** What one document got: a result in one mode, or the error it ends in (docs/reference/redactors.md). */
export type SessionAnswer =
  | { readonly ok: true; readonly mode: ResultMode; readonly result: RedactorResult }
  | {
      readonly ok: false;
      readonly error: ErrorKind;
      /** A sentence without text or values, for `predictions.jsonl`. */
      readonly message: string;
      /** What the redactor itself said, for the terminal only. */
      readonly detail?: string;
    };

/** A started redactor. */
export interface RedactorSession {
  /** What the redactor declared when it last started. */
  ready(): RedactorReady;
  /** Never rejects for one bad document; rejects when the run cannot go on. */
  redact(id: string, text: string): Promise<SessionAnswer>;
  close(): Promise<void>;
  /**
   * Starts the redactor again if its last answer broke it, as `redact` would do first.
   * Rejects with `CopyStopped` when `stop` was called before the start was over.
   */
  revive(): Promise<void>;
  /** Ends the redactor now, also in the middle of a document. */
  stop(): Promise<void>;
}

type Settled<T> = { readonly done: true; readonly value: T } | { readonly done: false };

function seconds(ms: number): string {
  const value = ms / 1000;
  return `${value} second${value === 1 ? "" : "s"}`;
}

/** Waits for a promise for at most `ms`. A promise that settles later is ignored. */
async function within<T>(promise: Promise<T>, ms: number): Promise<Settled<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<Settled<T>>((resolve) => {
    timer = setTimeout(() => resolve({ done: false }), ms);
  });
  promise.catch(() => undefined);
  try {
    return await Promise.race([promise.then((value) => ({ done: true as const, value })), expired]);
  } finally {
    clearTimeout(timer);
  }
}

function notReady(limits: Limits): RedactBenchError {
  return new RedactBenchError(
    "redactor-failed",
    `The redactor was not ready within ${seconds(limits.startupTimeoutMs)}; check that it starts, or raise --startup-timeout.`,
  );
}

function checked(raw: unknown): SessionAnswer {
  const read = readResult(raw);
  return read.ok ? read : { ok: false, error: read.error, message: read.message };
}

function timedOut(limits: Limits): SessionAnswer {
  return {
    ok: false,
    error: "timeout",
    message: `No result arrived within ${seconds(limits.timeoutMs)}.`,
  };
}

function refused(detail: string): SessionAnswer {
  return {
    ok: false,
    error: "redactor-error",
    message: "The redactor answered this document with an error.",
    ...(detail === "" ? {} : { detail }),
  };
}

/** The errors after which a redactor is started again. */
const BREAKS: readonly ErrorKind[] = ["timeout", "crashed", "protocol"];

/** Whether the redactor has to be started again after this answer. */
export function needsRestart(answer: SessionAnswer): boolean {
  return !answer.ok && BREAKS.includes(answer.error);
}

/** The error that ends a run whose restart budget is spent. */
export function outOfRestarts(name: string): RedactBenchError {
  return new RedactBenchError(
    "redactor-failed",
    `The redactor "${name}" needed a fourth restart in one run: ${MAX_RESTARTS + 1} documents ended in a timeout, a crash or a protocol error; fix the redactor and run again.`,
  );
}

/** Why a start did not finish when `stop` was called first: nothing is wrong. */
export class CopyStopped extends Error {}

// `stopped` rejects when the redactor is stopped, and `check` says what is wrong with a
// `ready`, if anything. Whichever of the start, the stop and the deadline comes first
// decides, so a later `stop` does not hide a failure.
async function startLink(
  link: RedactorLink,
  limits: Limits,
  stopped?: Promise<never>,
  check: (ready: RedactorReady) => RedactBenchError | undefined = () => undefined,
): Promise<RedactorReady> {
  let failure: unknown;
  try {
    const start = link.start();
    const first = stopped === undefined ? start : Promise.race([start, stopped]);
    const started = await within(first, limits.startupTimeoutMs);
    failure = started.done ? check(started.value) : notReady(limits);
    if (started.done && failure === undefined) return started.value;
  } catch (error) {
    failure = error;
  }
  await link.stop();
  throw failure;
}

/**
 * Starts a redactor behind a link and supervises it. After a `timeout`, `crashed` or
 * `protocol` error the redactor is stopped, and started again before the next document;
 * a fourth restart rejects with a `redactor-failed` error. With `steady`, so does a restart
 * that declares something else than the start did.
 */
export async function superviseLink(
  link: RedactorLink,
  limits: Limits,
  steady = false,
): Promise<RedactorSession> {
  let ready = await startLink(link, limits);
  let down = false;
  let restarts = 0;
  let cancel: (reason: CopyStopped) => void = () => undefined;
  const stopped = new Promise<never>((_, reject) => {
    cancel = reject;
  });
  // Most sessions are stopped while nothing waits for a start.
  stopped.catch(() => undefined);

  async function broken(answer: SessionAnswer): Promise<SessionAnswer> {
    await link.stop();
    down = true;
    return answer;
  }

  async function revive(): Promise<void> {
    if (!down) return;
    if (restarts === MAX_RESTARTS) throw outOfRestarts(ready.name);
    restarts += 1;
    const before = declared(ready);
    ready = await startLink(link, limits, stopped, (again) =>
      steady && declared(again) !== before ? copiesDiffer() : undefined,
    );
    down = false;
  }

  return {
    ready: () => ready,
    revive,
    async redact(id, text) {
      await revive();
      try {
        const reply = await within(link.request(id, text), limits.timeoutMs);
        if (!reply.done) return await broken(timedOut(limits));
        if (reply.value.kind === "error") return refused(reply.value.message);
        const answer = checked(reply.value.result);
        return !answer.ok && answer.error === "protocol" ? await broken(answer) : answer;
      } catch (error) {
        if (!(error instanceof LinkFailure)) throw error;
        return await broken({ ok: false, error: error.kind, message: error.message });
      }
    },
    async close() {
      if (down) return;
      down = true;
      const closed = await within(link.close(), CLOSE_GRACE_MS);
      if (!closed.done) await link.stop();
    },
    async stop() {
      cancel(new CopyStopped("The redactor was stopped while it started."));
      await link.stop();
    },
  };
}

// What every copy of one redactor has to declare alike, on every start.
function declared({ name, version, offsets }: RedactorReady): string {
  return JSON.stringify([name, version, offsets]);
}

function copiesDiffer(): RedactBenchError {
  return new RedactBenchError(
    "redactor-failed",
    'The copies of the redactor did not all declare the same "name", "version" and "offsets"; make them the same on every start, or run with --concurrency 1.',
  );
}

/**
 * Starts and supervises the copies of one redactor (docs/reference/protocol.md). When one
 * does not start, or they do not declare the same things, all are stopped and the call
 * rejects.
 */
export async function superviseCopies(
  links: readonly RedactorLink[],
  limits: Limits,
): Promise<RedactorSession[]> {
  const stopAll = () => Promise.all(links.map((link) => link.stop()));
  const starting = links.map((link) => superviseLink(link, limits, links.length > 1));
  let sessions: RedactorSession[];
  try {
    sessions = await Promise.all(starting);
  } catch (error) {
    await stopAll();
    await Promise.allSettled(starting);
    throw error;
  }
  if (new Set(sessions.map((session) => declared(session.ready()))).size > 1) {
    await stopAll();
    throw copiesDiffer();
  }
  return sessions;
}

/**
 * Supervises a live object in the caller's thread. The timeout bounds a result that
 * arrives as a promise; a synchronous `redact` that never returns cannot be interrupted.
 */
export async function superviseObject(
  redactor: Redactor,
  limits: Limits,
): Promise<RedactorSession> {
  const described = describeRedactor(redactor);
  if (!described.ok) throw new RedactBenchError("usage", `The redactor ${described.message}`);
  const { ready } = described;
  let started: Settled<void>;
  try {
    started = await within(
      Promise.resolve().then(() => redactor.init?.()),
      limits.startupTimeoutMs,
    );
  } catch (error) {
    if (error instanceof RedactBenchError) throw error;
    throw new RedactBenchError(
      "redactor-failed",
      `The redactor "${ready.name}" failed in init: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!started.done) throw notReady(limits);

  return {
    ready: () => ready,
    async redact(_id, text) {
      try {
        const reply = await within(
          Promise.resolve().then(() => redactor.redact(text)),
          limits.timeoutMs,
        );
        return reply.done ? checked(reply.value) : timedOut(limits);
      } catch (error) {
        return refused(error instanceof Error ? error.message : String(error));
      }
    },
    async close() {
      await redactor.close?.();
    },
    revive: async () => undefined,
    stop: async () => undefined,
  };
}
