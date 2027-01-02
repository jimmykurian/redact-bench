// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { corpusOf, DIGEST, document } from "../../tests/support/builders.js";
import type { Surroundings } from "./ports.js";
import { recordAnswer, runCorpus } from "./run-corpus.js";
import { CopyStopped, type RedactorSession, type SessionAnswer } from "./session.js";

const ASTRAL = "\u{1F600} SSN 536-48-1297";

function clock(): Surroundings {
  let now = 0;
  return {
    // Every reading is 2.5 ms after the last, so each document takes 2.5 ms.
    now: () => {
      now += 2.5;
      return now;
    },
    startedAt: () => "2026-12-01T00:00:00.000Z",
    environment: () => ({ node: "22.13.0", platform: "linux", arch: "x64" }),
  };
}

function session(
  answers: Readonly<Record<string, SessionAnswer>>,
  offsets = "utf16" as const,
): RedactorSession {
  return {
    ready: () => ({ name: "my-redactor", version: "0.3.1", offsets }),
    redact: async (id) => answers[id] ?? { ok: true, mode: "spans", result: { spans: [] } },
    close: async () => undefined,
    revive: async () => undefined,
    stop: async () => undefined,
  };
}

describe("recordAnswer", () => {
  it("converts spans from the declared unit to code points", () => {
    // Arrange
    const answer: SessionAnswer = {
      ok: true,
      mode: "spans",
      result: { spans: [{ start: 7, end: 18 }] },
    };

    // Act
    const record = recordAnswer({ id: "letter-000001", text: ASTRAL }, answer, "utf16", 3);

    // Assert
    expect(record).toEqual({
      prediction: { id: "letter-000001", spans: [{ start: 6, end: 17 }] },
      mode: "spans",
      ms: 3,
    });
  });

  it("turns a result that cannot be placed into an error line, and keeps its mode", () => {
    // Arrange
    const answer: SessionAnswer = { ok: true, mode: "masked", result: { masked: "####" } };

    // Act
    const record = recordAnswer({ id: "letter-000001", text: ASTRAL }, answer, "utf16", 3);

    // Assert
    expect(record.prediction).toMatchObject({ id: "letter-000001", error: "length-mismatch" });
    expect(record.mode).toBe("masked");
  });

  it("writes the sentence of an error and leaves the redactor's own words out", () => {
    // Arrange
    const answer: SessionAnswer = {
      ok: false,
      error: "redactor-error",
      message: "The redactor answered this document with an error.",
      detail: "cannot parse: Jane Doe",
    };

    // Act
    const record = recordAnswer({ id: "letter-000001", text: "Jane Doe" }, answer, "utf16", 3);

    // Assert
    expect(record).toEqual({
      prediction: {
        id: "letter-000001",
        error: "redactor-error",
        message: "The redactor answered this document with an error.",
      },
      ms: 3,
    });
  });
});

describe("runCorpus", () => {
  const corpus = corpusOf([
    document("letter-000001", ASTRAL),
    document("intake-000002", "Jane Doe"),
    document("statement-000004", "CPT 99213"),
  ]);

  it("records one prediction per document, in corpus order, with the run's header", async () => {
    // Arrange
    const answers: Record<string, SessionAnswer> = {
      "letter-000001": { ok: true, mode: "spans", result: { spans: [{ start: 7, end: 18 }] } },
      "intake-000002": {
        ok: false,
        error: "timeout",
        message: "No result arrived within 30 seconds.",
      },
    };

    // Act
    const run = await runCorpus(
      corpus,
      [session(answers)],
      { kind: "builtin", options: { preset: "x" } },
      clock(),
    );

    // Assert
    expect(run).toEqual({
      format: 1,
      corpus: { name: "corpus-test", digest: DIGEST },
      redactor: {
        name: "my-redactor",
        version: "0.3.1",
        kind: "builtin",
        options: { preset: "x" },
        offsets: "utf16",
        mode: "spans",
      },
      documents: 3,
      errors: 1,
      timing: { totalMs: 17.5, p50Ms: 2.5, p95Ms: 2.5 },
      environment: { node: "22.13.0", platform: "linux", arch: "x64" },
      startedAt: "2026-12-01T00:00:00.000Z",
      predictions: [
        { id: "letter-000001", spans: [{ start: 6, end: 17 }] },
        { id: "intake-000002", error: "timeout", message: "No result arrived within 30 seconds." },
        { id: "statement-000004", spans: [] },
      ],
    });
  });

  it("hands what a redactor said to the diagnostics, with the document id and nothing else", async () => {
    // Arrange
    const lines: string[] = [];
    const answers: Record<string, SessionAnswer> = {
      "intake-000002": {
        ok: false,
        error: "redactor-error",
        message: "The redactor answered this document with an error.",
        detail: "out of memory",
      },
    };

    // Act
    const run = await runCorpus(
      corpus,
      [session(answers)],
      { kind: "command", options: {} },
      clock(),
      (line) => lines.push(line),
    );

    // Assert
    expect(lines).toEqual(['Document "intake-000002": the redactor said: out of memory']);
    expect(JSON.stringify(run)).not.toContain("out of memory");
  });

  it("stops when the session rejects", async () => {
    // Arrange
    const failing: RedactorSession = {
      ...session({}),
      redact: () => Promise.reject(new Error("a fourth restart")),
    };

    // Act
    const act = () => runCorpus(corpus, [failing], { kind: "command", options: {} }, clock());

    // Assert
    await expect(act).rejects.toThrow("a fourth restart");
  });
});

describe("runCorpus, with several copies", () => {
  const IDS = [
    "letter-000001",
    "intake-000002",
    "statement-000004",
    "letter-000005",
    "intake-000006",
  ];
  const corpus = corpusOf(IDS.map((id) => document(id, "Jane Doe")));
  const CHOICE = { kind: "command", options: {} } as const;
  const TIMEOUT: SessionAnswer = { ok: false, error: "timeout", message: "No result arrived." };

  /** Copies that share one script, and a note of what each was asked and told. */
  function copiesOf(count: number, answer: (id: string) => Promise<SessionAnswer>) {
    const asked: string[][] = [];
    const stopped: number[] = [];
    const made = Array.from({ length: count }, (_, copy): RedactorSession => {
      const mine: string[] = [];
      asked.push(mine);
      return {
        ...session({}),
        redact: (id) => {
          mine.push(id);
          return answer(id);
        },
        stop: async () => {
          stopped.push(copy);
        },
      };
    }) as [RedactorSession, ...RedactorSession[]];
    return { made, asked, stopped };
  }

  const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it("records and prints in corpus order when a later document is done first", async () => {
    // Arrange: the first document is held until the other copy has done all the rest.
    const lines: string[] = [];
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { made, asked } = copiesOf(2, async (id) => {
      if (id === IDS[0]) await held;
      if (id === IDS[4]) release();
      return { ok: false, error: "redactor-error", message: "Refused.", detail: `about ${id}` };
    });

    // Act
    const run = await runCorpus(corpus, made, CHOICE, clock(), (line) => lines.push(line));

    // Assert
    expect(asked).toEqual([[IDS[0]], IDS.slice(1)]);
    expect(run.predictions.map(({ id }) => id)).toEqual(IDS);
    expect(lines).toEqual(IDS.map((id) => `Document "${id}": the redactor said: about ${id}`));
    expect(run.concurrency).toBe(2);
  });

  it("ends the run at four broken documents, whichever copies held them, and stops the rest", async () => {
    // Arrange
    const { made, stopped } = copiesOf(2, async () => TIMEOUT);

    // Act
    const act = runCorpus(corpus, made, CHOICE, clock());

    // Assert
    await expect(act).rejects.toThrow("needed a fourth restart in one run");
    expect(stopped).toHaveLength(1);
  });

  it("does not count the last document of the corpus, after which nothing starts again", async () => {
    // Arrange: the second document is the one that is answered.
    const { made } = copiesOf(2, async (id) =>
      id === IDS[1] ? { ok: true, mode: "spans", result: { spans: [] } } : TIMEOUT,
    );

    // Act
    const run = await runCorpus(corpus, made, CHOICE, clock());

    // Assert
    expect(run.errors).toBe(4);
  });

  it("does not spend the budget on a document the redactor refused", async () => {
    // Arrange
    const { made } = copiesOf(2, async () => ({
      ok: false,
      error: "redactor-error",
      message: "Refused.",
    }));

    // Act
    const run = await runCorpus(corpus, made, CHOICE, clock());

    // Assert
    expect(run.errors).toBe(5);
  });

  it.each([
    { name: "finishes without it when it was only stopped", reason: new CopyStopped("stopped") },
    { name: "fails when it could not start", reason: new Error("another version") },
  ])(
    "leaves the documents to the other copies while one restarts, and $name",
    async ({ reason }) => {
      // Arrange: the restart of the copy that breaks is over only once it is stopped.
      const { made, asked } = copiesOf(2, async (id) => {
        await later(id === IDS[0] ? 0 : 5);
        return id === IDS[0] ? TIMEOUT : { ok: true, mode: "spans", result: { spans: [] } };
      });
      const [broken, healthy] = made as unknown as [RedactorSession, RedactorSession];
      let giveUp: (error: Error) => void = () => undefined;
      const slow: RedactorSession = {
        ...broken,
        revive: () =>
          asked[0]?.length === 0
            ? Promise.resolve()
            : new Promise((_, reject) => {
                giveUp = reject;
              }),
        stop: async () => giveUp(reason),
      };

      // Act
      const ended = await runCorpus(corpus, [slow, healthy], CHOICE, clock()).then(
        (run) => run.errors,
        (error: unknown) => error,
      );

      // Assert
      expect(asked).toEqual([[IDS[0]], IDS.slice(1)]);
      expect(ended).toBe(reason instanceof CopyStopped ? 1 : reason);
    },
  );

  it.each([0, 1, 2, 3])("never stops a healthy copy, two replies %i steps apart", async (apart) => {
    // Arrange: both copies hold a document, one is left, and the replies come close together.
    const release: (() => void)[] = [];
    const { made, stopped } = copiesOf(2, async (id) => {
      if (id === IDS[2] || id === IDS[3]) {
        await new Promise<void>((resolve) => release.push(resolve));
      }
      return { ok: true, mode: "spans", result: { spans: [] } };
    });

    // Act
    const running = runCorpus(corpus, made, CHOICE, clock());
    await later(5);
    release[0]?.();
    for (let step = 0; step < apart; step += 1) await Promise.resolve();
    release[1]?.();
    await running;

    // Assert
    expect(release).toHaveLength(2);
    expect(stopped).toEqual([]);
  });

  it("waits for the other copies to let go, and rejects with the first failure", async () => {
    // Arrange
    let letGo = false;
    const { made, asked } = copiesOf(2, async (id) => {
      if (id === IDS[0]) throw new Error("the first failure");
      await later(20);
      letGo = true;
      throw new Error("a later failure");
    });

    // Act
    const act = runCorpus(corpus, made, CHOICE, clock());

    // Assert
    await expect(act).rejects.toThrow("the first failure");
    expect(letGo).toBe(true);
    expect(asked.flat()).toHaveLength(2);
  });
});
