// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// An in-process redactor in a worker thread (docs/reference/redactors.md), behind the same link as a child
// process, so one supervisor serves both.

import { Worker } from "node:worker_threads";
import { LinkFailure, type RedactorLink } from "../app/ports.js";
import { ERROR_CODES, RedactBenchError } from "../domain/errors.js";
import type { RedactorReady } from "../domain/protocol.js";
import type { HostReply, RedactorSpec } from "./redactor-host.js";

type FromWorker =
  | { readonly type: "ready"; readonly ready: RedactorReady }
  | { readonly type: "failed"; readonly code: string; readonly message: string }
  | HostReply;

interface Waiter {
  readonly resolve: (message: FromWorker) => void;
  readonly reject: (failure: LinkFailure) => void;
}

const ENDED = "The redactor's worker thread ended before answering.";

/** A built-in redactor or an `--adapter` module, run in a worker thread. */
export function workerLink(
  spec: RedactorSpec,
  entry: URL = new URL("./worker-entry.js", import.meta.url),
): RedactorLink {
  let worker: Worker | undefined;
  let ended: Promise<void> = Promise.resolve();
  let gone = true;
  let waiter: Waiter | undefined;

  function next(): Promise<FromWorker> {
    if (gone) return Promise.reject(new LinkFailure("crashed", ENDED));
    return new Promise((resolve, reject) => {
      waiter = { resolve, reject };
    });
  }

  return {
    async start() {
      // The worker's stdout goes to stderr, so a library that logs cannot corrupt a report.
      const started = new Worker(entry, { workerData: spec, stdout: true });
      started.stdout.pipe(process.stderr, { end: false });
      worker = started;
      gone = false;
      ended = new Promise((resolve) => {
        started.once("exit", () => {
          gone = true;
          const waiting = waiter;
          waiter = undefined;
          waiting?.reject(new LinkFailure("crashed", ENDED));
          resolve();
        });
      });
      started.on("error", () => undefined);
      started.on("message", (message: FromWorker) => {
        const waiting = waiter;
        waiter = undefined;
        waiting?.resolve(message);
      });
      let message: FromWorker;
      try {
        message = await next();
      } catch {
        throw new RedactBenchError(
          "redactor-failed",
          "The redactor's worker thread ended before it was ready; run it again, and report this if it repeats.",
        );
      }
      if (message.type === "ready") return message.ready;
      const code = ERROR_CODES.find((known) => message.type === "failed" && known === message.code);
      throw new RedactBenchError(
        code ?? "redactor-failed",
        message.type === "failed" ? message.message : "The worker thread sent no ready message.",
      );
    },
    async request(id, text) {
      worker?.postMessage({ type: "redact", id, text });
      const message = await next();
      if ((message.type !== "result" && message.type !== "error") || message.id !== id) {
        throw new LinkFailure("protocol", "The worker thread answered another request.");
      }
      return message.type === "result"
        ? { kind: "result", result: message.result }
        : { kind: "error", message: message.message };
    },
    async close() {
      if (worker === undefined || gone) return;
      worker.postMessage({ type: "close" });
      await ended;
    },
    async stop() {
      if (worker === undefined) return;
      if (!gone) await worker.terminate();
      await ended;
    },
  };
}
