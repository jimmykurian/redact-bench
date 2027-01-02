// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { parseRun } from "./run.js";
import {
  buildRun,
  type DocumentRecord,
  percentile,
  type RunHeader,
  runMode,
  serializePredictions,
  serializeRun,
} from "./run-record.js";

const HEADER: RunHeader = {
  corpus: { name: "corpus-test", digest: `sha256:${"ab".repeat(32)}` },
  redactor: {
    name: "my-redactor",
    version: "0.3.1",
    kind: "command",
    options: {},
    offsets: "utf16",
  },
  environment: { node: "22.13.0", platform: "linux", arch: "x64" },
  startedAt: "2026-12-01T00:00:00.000Z",
  totalMs: 12.34567,
};

const RECORDS: DocumentRecord[] = [
  {
    prediction: { id: "letter-000001", spans: [{ start: 6, end: 17, label: "SSN" }] },
    mode: "spans",
    ms: 2,
  },
  {
    prediction: {
      id: "intake-000002",
      error: "timeout",
      message: "No result arrived within 30 seconds.",
    },
    ms: 30000,
  },
  { prediction: { id: "statement-000004", spans: [] }, mode: "spans", ms: 4.00049 },
];

describe("percentile", () => {
  it.each([
    { values: [], fraction: 0.5, expected: 0 },
    { values: [7], fraction: 0.5, expected: 7 },
    { values: [7], fraction: 0.95, expected: 7 },
    { values: [4, 1, 3, 2], fraction: 0.5, expected: 2 },
    { values: [5, 1, 4, 2, 3], fraction: 0.5, expected: 3 },
    { values: Array.from({ length: 100 }, (_, index) => index + 1), fraction: 0.95, expected: 95 },
    { values: Array.from({ length: 20 }, (_, index) => index + 1), fraction: 0.95, expected: 19 },
    { values: [10, 2, 33], fraction: 0.95, expected: 33 },
  ])("is $expected at $fraction of $values.length values", ({ values, fraction, expected }) => {
    // Act
    const found = percentile(values, fraction);

    // Assert
    expect(found).toBe(expected);
  });
});

describe("runMode", () => {
  it.each([
    { modes: [], expected: "none" },
    { modes: ["spans", "spans"], expected: "spans" },
    { modes: ["redacted"], expected: "redacted" },
    { modes: ["masked", "masked"], expected: "masked" },
    { modes: ["spans", "masked"], expected: "mixed" },
    { modes: ["diff", "diff"], expected: "diff" },
    { modes: ["spans", "diff", "masked"], expected: "diff" },
  ] as const)("is $expected for $modes", ({ modes, expected }) => {
    // Act
    const mode = runMode(modes);

    // Assert
    expect(mode).toBe(expected);
  });
});

describe("buildRun", () => {
  it("counts documents and errors, and rounds the timing to a thousandth", () => {
    // Act
    const run = buildRun(HEADER, RECORDS);

    // Assert
    expect(run).toMatchObject({
      format: 1,
      documents: 3,
      errors: 1,
      timing: { totalMs: 12.346, p50Ms: 4, p95Ms: 30000 },
      redactor: { mode: "spans" },
    });
    expect(run.predictions.map((prediction) => prediction.id)).toEqual([
      "letter-000001",
      "intake-000002",
      "statement-000004",
    ]);
  });

  it("says none when every document errored, and mixed when the modes differ", () => {
    // Arrange
    const errored = RECORDS.filter((record) => "error" in record.prediction);
    const mixed: DocumentRecord[] = [
      ...RECORDS,
      { prediction: { id: "letter-000005", spans: [] }, mode: "masked", ms: 1 },
    ];

    // Act
    const none = buildRun(HEADER, errored).redactor.mode;
    const both = buildRun(HEADER, mixed).redactor.mode;

    // Assert
    expect(none).toBe("none");
    expect(both).toBe("mixed");
  });

  it("does not count the mode of a result that ended in an error", () => {
    // Arrange
    const records: DocumentRecord[] = [
      {
        prediction: { id: "letter-000001", error: "unalignable", message: "It cannot be aligned." },
        mode: "redacted",
        ms: 1,
      },
      { prediction: { id: "intake-000002", spans: [] }, mode: "spans", ms: 1 },
    ];

    // Act
    const run = buildRun(HEADER, records);

    // Assert
    expect(run.redactor.mode).toBe("spans");
    expect(run.errors).toBe(1);
  });
});

describe("the files of a run directory", () => {
  it("writes run.json with the keys of docs/reference/reports.md in order, two spaces and LF", () => {
    // Act
    const text = serializeRun(buildRun(HEADER, RECORDS));

    // Assert
    expect(Object.keys(JSON.parse(text))).toEqual([
      "format",
      "corpus",
      "redactor",
      "documents",
      "errors",
      "timing",
      "environment",
      "startedAt",
    ]);
    expect(Object.keys(JSON.parse(text).redactor)).toEqual([
      "name",
      "version",
      "kind",
      "options",
      "offsets",
      "mode",
    ]);
    expect(text.startsWith('{\n  "format": 1,\n')).toBe(true);
    expect(text.endsWith("}\n")).toBe(true);
    expect(text).not.toContain("\r");
    expect(text).not.toContain("predictions");
  });

  it("writes concurrency after timing when it is above 1, and reads it back", () => {
    // Arrange
    const run = buildRun({ ...HEADER, concurrency: 4 }, RECORDS);

    // Act
    const text = serializeRun(run);

    // Assert
    expect(Object.keys(JSON.parse(text)).slice(5, 7)).toEqual(["timing", "concurrency"]);
    expect(parseRun({ run: text, predictions: "" }).concurrency).toBe(4);
  });

  it("leaves concurrency out for one copy", () => {
    // Act
    const run = buildRun({ ...HEADER, concurrency: 1 }, RECORDS);

    // Assert
    expect(run).not.toHaveProperty("concurrency");
  });

  it("writes one prediction per line, with id first and no label key when there is none", () => {
    // Act
    const text = serializePredictions(buildRun(HEADER, RECORDS).predictions);

    // Assert
    expect(text).toBe(
      [
        '{"id":"letter-000001","spans":[{"start":6,"end":17,"label":"SSN"}]}',
        '{"id":"intake-000002","error":"timeout","message":"No result arrived within 30 seconds."}',
        '{"id":"statement-000004","spans":[]}',
        "",
      ].join("\n"),
    );
  });

  it("reads back what it wrote", () => {
    // Arrange
    const run = buildRun(HEADER, RECORDS);

    // Act
    const read = parseRun({
      run: serializeRun(run),
      predictions: serializePredictions(run.predictions),
    });

    // Assert
    expect(read).toEqual(run);
  });

  it("writes an empty predictions file for a corpus with no documents", () => {
    // Act
    const run = buildRun(HEADER, []);

    // Assert
    expect(serializePredictions(run.predictions)).toBe("");
    expect(run.timing).toEqual({ totalMs: 12.346, p50Ms: 0, p95Ms: 0 });
  });
});
