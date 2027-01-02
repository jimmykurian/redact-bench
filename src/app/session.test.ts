// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { RedactBenchError } from "../domain/errors.js";
import type { RedactorReady } from "../domain/protocol.js";
import type { Redactor } from "../domain/redactor.js";
import { LinkFailure, type LinkReply, type RedactorLink } from "./ports.js";
import {
  CopyStopped,
  type Limits,
  MAX_RESTARTS,
  superviseCopies,
  superviseLink,
  superviseObject,
} from "./session.js";

const LIMITS: Limits = { timeoutMs: 40, startupTimeoutMs: 40 };
const READY: RedactorReady = { name: "my-redactor", version: "0.3.1", offsets: "codepoint" };
const NEVER = new Promise<never>(() => undefined);
const EMPTY: LinkReply = { kind: "result", result: { spans: [] } };

/** A link that plays one scripted reply per request and counts what was done to it. */
function scripted(
  replies: readonly (() => Promise<LinkReply>)[],
  start = () => Promise.resolve(READY),
) {
  const calls = { starts: 0, stops: 0, closes: 0, requests: [] as string[] };
  const link: RedactorLink = {
    start() {
      calls.starts += 1;
      return start();
    },
    request(id) {
      const reply = replies[calls.requests.length];
      calls.requests.push(id);
      return reply === undefined ? Promise.resolve(EMPTY) : reply();
    },
    async close() {
      calls.closes += 1;
    },
    async stop() {
      calls.stops += 1;
    },
  };
  return { link, calls };
}

const ok = () => Promise.resolve(EMPTY);
const hang = () => NEVER;
const crash = () =>
  Promise.reject(new LinkFailure("crashed", "The redactor exited with code 3 before answering."));
const garbage = () =>
  Promise.reject(
    new LinkFailure("protocol", "The redactor sent a line that is not a JSON object."),
  );

async function failure(act: () => Promise<unknown>): Promise<RedactBenchError> {
  try {
    await act();
  } catch (error) {
    if (error instanceof RedactBenchError) return error;
    throw error;
  }
  throw new Error("The call did not reject.");
}

describe("superviseLink, starting", () => {
  it("starts the redactor once and reports what it declared", async () => {
    // Arrange
    const { link, calls } = scripted([]);

    // Act
    const session = await superviseLink(link, LIMITS);

    // Assert
    expect(session.ready()).toEqual(READY);
    expect(calls).toMatchObject({ starts: 1, stops: 0 });
  });

  it("rejects with redactor-failed and stops the redactor when ready does not arrive in time", async () => {
    // Arrange
    const { link, calls } = scripted([], () => NEVER);

    // Act
    const error = await failure(() => superviseLink(link, LIMITS));

    // Assert
    expect(error.code).toBe("redactor-failed");
    expect(error.message).toBe(
      "The redactor was not ready within 0.04 seconds; check that it starts, or raise --startup-timeout.",
    );
    expect(calls.stops).toBe(1);
  });

  it("passes on the error of a redactor that cannot start, and stops it", async () => {
    // Arrange
    const cause = new RedactBenchError("missing-peer", "The package is not installed.");
    const { link, calls } = scripted([], () => Promise.reject(cause));

    // Act
    const error = await failure(() => superviseLink(link, LIMITS));

    // Assert
    expect(error).toBe(cause);
    expect(calls.stops).toBe(1);
  });
});

describe("superviseCopies", () => {
  it("starts every copy", async () => {
    // Arrange
    const copies = [scripted([]), scripted([]), scripted([])];

    // Act
    const sessions = await superviseCopies(
      copies.map(({ link }) => link),
      LIMITS,
    );

    // Assert
    expect(sessions).toHaveLength(3);
    expect(copies.map(({ calls }) => calls.starts)).toEqual([1, 1, 1]);
    expect(copies.map(({ calls }) => calls.stops)).toEqual([0, 0, 0]);
  });

  it("stops every copy when one is not ready in time", async () => {
    // Arrange
    const copies = [scripted([]), scripted([], () => NEVER)];

    // Act
    const error = await failure(() =>
      superviseCopies(
        copies.map(({ link }) => link),
        LIMITS,
      ),
    );

    // Assert
    expect(error.code).toBe("redactor-failed");
    expect(error.message).toContain("was not ready within");
    expect(copies.every(({ calls }) => calls.stops > 0)).toBe(true);
  });

  it.each([
    { field: "name", ready: { ...READY, name: "another" } },
    { field: "version", ready: { ...READY, version: null } },
    { field: "offsets", ready: { ...READY, offsets: "utf8" as const } },
  ])("refuses copies that declare another $field, and stops them", async ({ ready }) => {
    // Arrange
    const copies = [scripted([]), scripted([], () => Promise.resolve(ready))];

    // Act
    const error = await failure(() =>
      superviseCopies(
        copies.map(({ link }) => link),
        LIMITS,
      ),
    );

    // Assert
    expect(error.message).toContain("did not all declare the same");
    expect(copies.map(({ calls }) => calls.stops)).toEqual([1, 1]);
  });
});

describe("a copy that is started again", () => {
  /** A link whose second start declares `again`, after one crash. */
  function changing(again: RedactorReady) {
    const starts = [READY, again];
    return scripted([crash], () => Promise.resolve(starts.shift() ?? again));
  }

  it("is refused and stopped when it now declares something else", async () => {
    // Arrange
    const { link, calls } = changing({ ...READY, offsets: "utf8" });
    const [session] = await superviseCopies([link, scripted([]).link], LIMITS);
    await session?.redact("a", "x");

    // Act
    const error = await failure(async () => session?.redact("b", "x"));

    // Assert
    expect(error.message).toContain("did not all declare the same");
    expect(calls.requests).toEqual(["a"]);
    expect(calls.stops).toBe(2);
  });

  it("says it was stopped when that came before the start was over", async () => {
    // Arrange: the second start ends when the redactor is stopped.
    let end: (error: Error) => void = () => undefined;
    const starts = [() => Promise.resolve(READY), () => new Promise<never>((_, no) => (end = no))];
    const { link } = scripted([crash], () => (starts.shift() ?? (() => NEVER))());
    const stoppable = { ...link, stop: async () => end(new Error("killed")) };
    const session = await superviseLink(stoppable, LIMITS);
    await session.redact("a", "x");

    // Act
    const reviving = session.revive();
    await session.stop();

    // Assert
    await expect(reviving).rejects.toBeInstanceOf(CopyStopped);
  });

  it("reports a failed start, though it is stopped right after", async () => {
    // Arrange
    const broken = new RedactBenchError("redactor-failed", "It ended before ready.");
    let fail: (error: Error) => void = () => undefined;
    const starts = [() => Promise.resolve(READY), () => new Promise<never>((_, no) => (fail = no))];
    const { link } = scripted([crash], () => (starts.shift() ?? (() => NEVER))());
    const session = await superviseLink(link, LIMITS);
    await session.redact("a", "x");

    // Act: nothing else runs between the failure and the stop.
    const reviving = session.revive();
    fail(broken);
    const stopping = session.stop();

    // Assert
    await expect(reviving).rejects.toBe(broken);
    await stopping;
  });

  it("still reports what was wrong when it is stopped during the clean-up", async () => {
    // Arrange: the clean-up after the mismatch calls the session's own stop.
    const { link } = changing({ ...READY, version: "0.3.2" });
    let stops = 0;
    const late: RedactorLink = {
      ...link,
      stop: async () => {
        stops += 1;
        if (stops === 2) await session.stop();
      },
    };
    const session = await superviseLink(late, LIMITS, true);
    await session.redact("a", "x");

    // Act
    const error = await failure(() => session.revive());

    // Assert
    expect(stops).toBe(3);
    expect(error.message).toContain("did not all declare the same");
  });

  it("is not compared when it is the only one", async () => {
    // Arrange
    const { link } = changing({ ...READY, version: "0.3.2" });
    const [session] = await superviseCopies([link], LIMITS);
    await session?.redact("a", "x");

    // Act
    const answer = await session?.redact("b", "x");

    // Assert
    expect(answer?.ok).toBe(true);
    expect(session?.ready().version).toBe("0.3.2");
  });
});

describe("superviseLink, one document", () => {
  it("answers with the result and its mode", async () => {
    // Arrange
    const { link } = scripted([
      () => Promise.resolve({ kind: "result", result: { masked: "####" } }),
    ]);
    const session = await superviseLink(link, LIMITS);

    // Act
    const answer = await session.redact("letter-000001", "Jane");

    // Assert
    expect(answer).toEqual({ ok: true, mode: "masked", result: { masked: "####" } });
  });

  it.each([
    {
      name: "a hang",
      reply: hang,
      error: "timeout",
      message: "No result arrived within 0.04 seconds.",
    },
    {
      name: "a crash",
      reply: crash,
      error: "crashed",
      message: "The redactor exited with code 3 before answering.",
    },
    {
      name: "garbage on stdout",
      reply: garbage,
      error: "protocol",
      message: "The redactor sent a line that is not a JSON object.",
    },
    {
      name: "a result with two modes",
      reply: () =>
        Promise.resolve<LinkReply>({ kind: "result", result: { spans: [], masked: "" } }),
      error: "protocol",
      message:
        'The result carries several of "spans", "redacted" and "masked"; it must carry exactly one.',
    },
  ])(
    "records $error after $name, stops the redactor and starts it again before the next document",
    async ({ reply, error, message }) => {
      // Arrange
      const { link, calls } = scripted([reply, ok]);
      const session = await superviseLink(link, LIMITS);

      // Act
      const first = await session.redact("letter-000001", "Jane");
      const startsAfterFirst = calls.starts;
      const second = await session.redact("intake-000002", "Doe");

      // Assert
      expect(first).toEqual({ ok: false, error, message });
      expect(calls.stops).toBe(1);
      expect(startsAfterFirst).toBe(1);
      expect(calls.starts).toBe(2);
      expect(second.ok).toBe(true);
    },
  );

  it("carries on with the same process after the redactor sends an error", async () => {
    // Arrange
    const { link, calls } = scripted([
      () => Promise.resolve({ kind: "error", message: "out of memory" }),
      ok,
    ]);
    const session = await superviseLink(link, LIMITS);

    // Act
    const first = await session.redact("letter-000001", "Jane");
    const second = await session.redact("intake-000002", "Doe");

    // Assert
    expect(first).toEqual({
      ok: false,
      error: "redactor-error",
      message: "The redactor answered this document with an error.",
      detail: "out of memory",
    });
    expect(second.ok).toBe(true);
    expect(calls).toMatchObject({ starts: 1, stops: 0 });
  });

  it("carries on with the same process after a malformed span", async () => {
    // Arrange
    const { link, calls } = scripted([
      () => Promise.resolve({ kind: "result", result: { spans: [{ start: 1 }] } }),
      ok,
    ]);
    const session = await superviseLink(link, LIMITS);

    // Act
    const first = await session.redact("letter-000001", "Jane");
    await session.redact("intake-000002", "Doe");

    // Assert
    expect(first).toMatchObject({ ok: false, error: "malformed-span" });
    expect(calls).toMatchObject({ starts: 1, stops: 0 });
  });
});

describe("superviseLink, the restart budget", () => {
  it(`finishes a run that needs ${MAX_RESTARTS} restarts`, async () => {
    // Arrange
    const { link, calls } = scripted([hang, crash, garbage, ok]);
    const session = await superviseLink(link, LIMITS);

    // Act
    const answers = [];
    for (const id of ["a", "b", "c", "d"]) answers.push(await session.redact(id, ""));

    // Assert
    expect(answers.map((answer) => (answer.ok ? "ok" : answer.error))).toEqual([
      "timeout",
      "crashed",
      "protocol",
      "ok",
    ]);
    expect(calls.starts).toBe(1 + MAX_RESTARTS);
  });

  it("rejects with redactor-failed when a fourth restart is needed", async () => {
    // Arrange
    const { link, calls } = scripted([hang, hang, hang, hang, ok]);
    const session = await superviseLink(link, LIMITS);
    for (const id of ["a", "b", "c", "d"]) await session.redact(id, "");

    // Act
    const error = await failure(() => session.redact("e", ""));

    // Assert
    expect(error.code).toBe("redactor-failed");
    expect(error.message).toBe(
      'The redactor "my-redactor" needed a fourth restart in one run: 4 documents ended in a timeout, a crash or a protocol error; fix the redactor and run again.',
    );
    expect(calls.starts).toBe(4);
    expect(calls.requests).toEqual(["a", "b", "c", "d"]);
  });

  it("does not restart after the last document", async () => {
    // Arrange
    const { link, calls } = scripted([ok, hang]);
    const session = await superviseLink(link, LIMITS);

    // Act
    await session.redact("a", "");
    await session.redact("b", "");
    await session.close();

    // Assert
    expect(calls).toMatchObject({ starts: 1, stops: 1, closes: 0 });
  });

  it("rejects when a restart cannot start", async () => {
    // Arrange
    let starts = 0;
    const { link } = scripted([crash, ok], () => {
      starts += 1;
      return starts === 1 ? Promise.resolve(READY) : NEVER;
    });
    const session = await superviseLink(link, LIMITS);
    await session.redact("a", "");

    // Act
    const error = await failure(() => session.redact("b", ""));

    // Assert
    expect(error.code).toBe("redactor-failed");
    expect(error.message).toContain("was not ready within");
  });

  it("reads the unit again after a restart", async () => {
    // Arrange
    let starts = 0;
    const { link } = scripted([crash, ok], () => {
      starts += 1;
      return Promise.resolve({
        ...READY,
        offsets: starts === 1 ? "codepoint" : "utf8",
      } as RedactorReady);
    });
    const session = await superviseLink(link, LIMITS);

    // Act
    await session.redact("a", "");
    await session.redact("b", "");

    // Assert
    expect(session.ready().offsets).toBe("utf8");
  });
});

describe("superviseLink, closing", () => {
  it("says goodbye once", async () => {
    // Arrange
    const { link, calls } = scripted([]);
    const session = await superviseLink(link, LIMITS);

    // Act
    await session.close();
    await session.close();

    // Assert
    expect(calls).toMatchObject({ closes: 1, stops: 0 });
  });
});

describe("superviseObject", () => {
  const redactor = (more: Partial<Redactor>): Redactor => ({
    name: "my-redactor",
    redact: () => ({ spans: [] }),
    ...more,
  });

  it("runs init, and defaults the unit to utf16", async () => {
    // Arrange
    let initialized = false;
    const live = redactor({
      init: async () => {
        initialized = true;
      },
    });

    // Act
    const session = await superviseObject(live, LIMITS);

    // Assert
    expect(initialized).toBe(true);
    expect(session.ready()).toEqual({ name: "my-redactor", version: null, offsets: "utf16" });
  });

  it("answers with a synchronous result and with a promise of one", async () => {
    // Arrange
    const sync = await superviseObject(redactor({ redact: () => ({ masked: "#" }) }), LIMITS);
    const later = await superviseObject(
      redactor({ redact: async () => ({ masked: "#" }) }),
      LIMITS,
    );

    // Act
    const answers = [await sync.redact("a", "J"), await later.redact("a", "J")];

    // Assert
    expect(answers).toEqual([
      { ok: true, mode: "masked", result: { masked: "#" } },
      { ok: true, mode: "masked", result: { masked: "#" } },
    ]);
  });

  it.each([
    {
      name: "redact throws",
      redact: () => {
        throw new Error("model not loaded");
      },
    },
    { name: "the promise rejects", redact: () => Promise.reject(new Error("model not loaded")) },
  ])(
    "records redactor-error when $name, with the redactor's words kept apart",
    async ({ redact }) => {
      // Arrange
      const session = await superviseObject(redactor({ redact }), LIMITS);

      // Act
      const answer = await session.redact("a", "Jane");

      // Assert
      expect(answer).toEqual({
        ok: false,
        error: "redactor-error",
        message: "The redactor answered this document with an error.",
        detail: "model not loaded",
      });
    },
  );

  it("records timeout when the promise does not settle in time, and carries on", async () => {
    // Arrange
    let calls = 0;
    const session = await superviseObject(
      redactor({
        redact: () => {
          calls += 1;
          return calls === 1 ? NEVER : { spans: [] };
        },
      }),
      LIMITS,
    );

    // Act
    const first = await session.redact("a", "");
    const second = await session.redact("b", "");

    // Assert
    expect(first).toEqual({
      ok: false,
      error: "timeout",
      message: "No result arrived within 0.04 seconds.",
    });
    expect(second.ok).toBe(true);
  });

  it("records protocol for a result with no mode", async () => {
    // Arrange
    const session = await superviseObject(redactor({ redact: () => ({}) as never }), LIMITS);

    // Act
    const answer = await session.redact("a", "");

    // Assert
    expect(answer).toMatchObject({ ok: false, error: "protocol" });
  });

  it.each([
    {
      name: "init throws",
      init: () => Promise.reject(new Error("no model file")),
      says: "failed in init: no model file",
    },
    { name: "init never settles", init: () => NEVER, says: "was not ready within 0.04 seconds" },
  ])("rejects with redactor-failed when $name", async ({ init, says }) => {
    // Act
    const error = await failure(() => superviseObject(redactor({ init }), LIMITS));

    // Assert
    expect(error.code).toBe("redactor-failed");
    expect(error.message).toContain(says);
  });

  it("rejects a value that is not a redactor as a usage error", async () => {
    // Act
    const error = await failure(() => superviseObject({ name: "" } as never, LIMITS));

    // Assert
    expect(error.code).toBe("usage");
  });

  it("calls close", async () => {
    // Arrange
    let closed = 0;
    const session = await superviseObject(
      redactor({
        close: () => {
          closed += 1;
        },
      }),
      LIMITS,
    );

    // Act
    await session.close();

    // Assert
    expect(closed).toBe(1);
  });
});
