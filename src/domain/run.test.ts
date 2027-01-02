// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { runOf } from "../../tests/support/builders.js";
import { RedactBenchError } from "./errors.js";
import { parseRun } from "./run.js";

const PREDICTIONS = [
  '{"id":"intake-000003.noisy","spans":[{"start":9,"end":17,"label":"NAME"},{"start":23,"end":30}]}',
  '{"id":"intake-000004","error":"timeout","message":"No result arrived within 30 seconds."}',
  "",
].join("\n");

function runJson(change: (run: Record<string, unknown>) => void = () => undefined): string {
  const { predictions: _, ...rest } = runOf([]);
  const copy = JSON.parse(JSON.stringify(rest)) as Record<string, unknown>;
  change(copy);
  return JSON.stringify(copy);
}

function failure(run: string, predictions = PREDICTIONS): unknown {
  try {
    parseRun({ run, predictions });
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("parseRun", () => {
  it("reads run.json and both kinds of prediction line", () => {
    // Act
    const run = parseRun({ run: runJson(), predictions: PREDICTIONS });

    // Assert
    expect(run.redactor).toEqual({
      name: "my-redactor",
      version: "0.3.1",
      kind: "command",
      options: {},
      offsets: "codepoint",
      mode: "spans",
    });
    expect(run.predictions).toEqual([
      {
        id: "intake-000003.noisy",
        spans: [
          { start: 9, end: 17, label: "NAME" },
          { start: 23, end: 30 },
        ],
      },
      {
        id: "intake-000004",
        error: "timeout",
        message: "No result arrived within 30 seconds.",
      },
    ]);
  });

  it("reads a missing version as null and missing options as none", () => {
    // Arrange
    const json = runJson((run) => {
      const redactor = run.redactor as Record<string, unknown>;
      delete redactor.version;
      delete redactor.options;
    });

    // Act
    const run = parseRun({ run: json, predictions: "" });

    // Assert
    expect(run.redactor.version).toBeNull();
    expect(run.redactor.options).toEqual({});
    expect(run.predictions).toEqual([]);
  });

  it.each([
    { name: "run.json that is not JSON", run: "{", names: ["run.json is not a JSON object"] },
    {
      name: "another format",
      run: runJson((run) => {
        run.format = 2;
      }),
      names: ['"format" 2', "format 1"],
    },
    {
      name: "no corpus digest",
      run: runJson((run) => {
        run.corpus = { name: "corpus-test" };
      }),
      names: ['"corpus.digest"'],
    },
    {
      name: "no redactor name",
      run: runJson((run) => {
        run.redactor = {};
      }),
      names: ['"redactor.name"'],
    },
    {
      name: "an unknown kind",
      run: runJson((run) => {
        (run.redactor as Record<string, unknown>).kind = "plugin";
      }),
      names: ['"redactor.kind"', '"builtin", "adapter", "command"'],
    },
    {
      name: "an unknown offset unit",
      run: runJson((run) => {
        (run.redactor as Record<string, unknown>).offsets = "utf32";
      }),
      names: ['"redactor.offsets"'],
    },
    {
      name: "an unknown mode",
      run: runJson((run) => {
        (run.redactor as Record<string, unknown>).mode = "unheard-of";
      }),
      names: ['"redactor.mode"', '"mixed"'],
    },
    {
      name: "timing that is not numbers",
      run: runJson((run) => {
        run.timing = { totalMs: "12" };
      }),
      names: ['"timing.totalMs"'],
    },
    ...[1, 0, 2.5, "2", null].map((concurrency) => ({
      name: `a concurrency of ${JSON.stringify(concurrency)}`,
      run: runJson((run) => {
        run.concurrency = concurrency;
      }),
      names: ['"concurrency"', "above 1"],
    })),
    {
      name: "no start time",
      run: runJson((run) => {
        delete run.startedAt;
      }),
      names: ['"run.startedAt"'],
    },
  ])("refuses $name", ({ run, names }) => {
    // Act
    const error = failure(run);

    // Assert
    expect(error).toBeInstanceOf(RedactBenchError);
    expect((error as RedactBenchError).code).toBe("invalid-run");
    for (const name of names) expect((error as RedactBenchError).message).toContain(name);
  });

  it.each([
    { name: "a line that is not JSON", line: "nope", names: ["Line 1 of predictions.jsonl"] },
    { name: "a line without an id", line: '{"spans":[]}', names: ["Line 1", '"id"'] },
    {
      name: "a line with neither spans nor error",
      line: '{"id":"intake-000004"}',
      names: ['"intake-000004"', "exactly one"],
    },
    {
      name: "a line with both spans and error",
      line: '{"id":"intake-000004","spans":[],"error":"timeout"}',
      names: ['"intake-000004"', "exactly one"],
    },
    {
      name: "an unknown error kind",
      line: '{"id":"intake-000004","error":"exploded"}',
      names: ['"intake-000004"', '"malformed-span"'],
    },
    {
      name: "spans that are not an array",
      line: '{"id":"intake-000004","spans":{}}',
      names: ['"spans" must be an array'],
    },
    {
      name: "a span without an end",
      line: '{"id":"intake-000004","spans":[{"start":1}]}',
      names: ["{start, end} numbers"],
    },
    {
      name: "a label that is not a string",
      line: '{"id":"intake-000004","spans":[{"start":1,"end":2,"label":7}]}',
      names: ['"label"'],
    },
  ])("refuses $name", ({ line, names }) => {
    // Act
    const error = failure(runJson(), `${line}\n`);

    // Assert
    expect((error as RedactBenchError).code).toBe("invalid-run");
    for (const name of names) expect((error as RedactBenchError).message).toContain(name);
  });
});
