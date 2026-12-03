// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { corpusOf, DIGEST, document } from "../../tests/support/builders.js";
import type { Surroundings } from "./ports.js";
import { recordAnswer, runCorpus } from "./run-corpus.js";
import type { RedactorSession, SessionAnswer } from "./session.js";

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
      session(answers),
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
      session(answers),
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
    const act = () => runCorpus(corpus, failing, { kind: "command", options: {} }, clock());

    // Assert
    await expect(act).rejects.toThrow("a fourth restart");
  });
});
