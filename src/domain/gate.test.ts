// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { DIGEST } from "../../tests/support/builders.js";
import type { Baseline } from "./baseline.js";
import { RedactBenchError } from "./errors.js";
import { evaluateGate, type GateConfig, type Scored } from "./gate.js";
import type { Row, Summary } from "./report.js";

const ROW: Row = {
  entities: 4,
  redacted: 2,
  partial: 1,
  missed: 1,
  recall: 0.5,
  recallInterval: [0.15, 0.85],
  charRecall: 0.5,
};

function typeRow(values: Partial<Row>): Scored["byType"][string] {
  const row = { ...ROW, ...values };
  return {
    ...row,
    byMention: { labeled: row, bare: { ...row, entities: 0 } },
    labels: { found: 3, right: 0, wrong: 0, unlabeled: 3, agreement: null },
  };
}

/** The report of docs/reference/scoring.md, with one row per type beside it. */
function scored(values: Partial<Summary> = {}): Scored {
  return {
    corpus: { name: "corpus-test", digest: DIGEST, documents: 1 },
    scope: { types: ["PERSON", "US_SSN"] },
    summary: {
      entities: 3,
      redacted: 1,
      partial: 1,
      missed: 1,
      recall: 0.3333,
      recallInterval: [0.0615, 0.7923],
      charRecall: 0.375,
      precision: 0.6,
      overRedaction: 0.2963,
      spuriousSpans: 1,
      decoys: 2,
      decoyHits: 1,
      decoyHitRate: 0.5,
      documents: 1,
      leakingDocuments: 1,
      docLeakRate: 1,
      errors: 0,
      ...values,
    },
    byType: { PERSON: typeRow({ recall: 1 }), US_SSN: typeRow({ recall: 0.8134 }) },
  };
}

function baseline(values: Partial<Baseline> = {}): Baseline {
  return {
    format: 1,
    corpus: { name: "corpus-test", digest: DIGEST },
    scope: { types: ["PERSON", "US_SSN"] },
    redactor: "my-redactor",
    recall: { all: 0.3333, byType: { PERSON: 1, US_SSN: 0.8134 } },
    ...values,
  };
}

describe("evaluateGate", () => {
  it.each<{ name: string; values: Partial<Summary>; gate: GateConfig; failures: unknown[] }>([
    { name: "no thresholds and no errors", values: {}, gate: {}, failures: [] },
    {
      name: "recall below its minimum",
      values: {},
      gate: { recall: { min: 0.5 } },
      failures: [{ check: "recall", required: 0.5, actual: 0.3333 }],
    },
    {
      name: "recall equal to its minimum once rounded",
      values: {},
      gate: { recall: { min: 0.33334 } },
      failures: [],
    },
    {
      name: "precision below its minimum",
      values: {},
      gate: { precision: { min: 0.75 } },
      failures: [{ check: "precision", required: 0.75, actual: 0.6 }],
    },
    {
      name: "a threshold on a metric that is null",
      values: { precision: null },
      gate: { precision: { min: 0 } },
      failures: [{ check: "precision", required: 0, actual: null }],
    },
    {
      name: "the recall of one type below its value",
      values: {},
      gate: { recall: { byType: { US_SSN: 1 } } },
      failures: [{ check: "recall.byType.US_SSN", required: 1, actual: 0.8134 }],
    },
    {
      name: "the recall of each type at its value",
      values: {},
      gate: { recall: { byType: { US_SSN: 0.8134, PERSON: 1 } } },
      failures: [],
    },
    {
      name: "over-redaction above its maximum",
      values: {},
      gate: { overRedaction: { max: 0.05 } },
      failures: [{ check: "overRedaction", required: 0.05, actual: 0.2963 }],
    },
    {
      name: "over-redaction equal to its maximum once rounded",
      values: {},
      gate: { overRedaction: { max: 0.29634 } },
      failures: [],
    },
    {
      name: "a decoy hit rate above its maximum",
      values: {},
      gate: { decoyHitRate: { max: 0.1 } },
      failures: [{ check: "decoyHitRate", required: 0.1, actual: 0.5 }],
    },
    {
      name: "a maximum on a metric that is null",
      values: { decoyHitRate: null },
      gate: { decoyHitRate: { max: 1 } },
      failures: [{ check: "decoyHitRate", required: 1, actual: null }],
    },
    {
      name: "an error with no gate configured",
      values: { errors: 1 },
      gate: {},
      failures: [{ check: "errors", required: 0, actual: 1 }],
    },
    {
      name: "errors within maxErrors",
      values: { errors: 2 },
      gate: { maxErrors: 2 },
      failures: [],
    },
    {
      name: "a tolerance with no baseline",
      values: {},
      gate: { tolerance: 0.5, baseline: ".redact-bench-baseline.json" },
      failures: [],
    },
    {
      name: "every check at once, in the order of docs/reference/gate.md",
      values: { errors: 3 },
      gate: {
        recall: { min: 1, byType: { US_SSN: 1, PERSON: 1 } },
        precision: { min: 1 },
        overRedaction: { max: 0 },
        decoyHitRate: { max: 0 },
        maxErrors: 1,
      },
      failures: [
        { check: "recall", required: 1, actual: 0.3333 },
        { check: "recall.byType.US_SSN", required: 1, actual: 0.8134 },
        { check: "precision", required: 1, actual: 0.6 },
        { check: "overRedaction", required: 0, actual: 0.2963 },
        { check: "decoyHitRate", required: 0, actual: 0.5 },
        { check: "errors", required: 1, actual: 3 },
      ],
    },
  ])("handles $name", ({ values, gate, failures }) => {
    // Act
    const result = evaluateGate(scored(values), gate);

    // Assert
    expect(result).toEqual({ passed: failures.length === 0, failures });
  });

  it.each(["CREDIT_CARD", "ssn"])(
    "refuses a threshold for %s, a type with no entity in scope",
    (type) => {
      // Act
      const act = () => evaluateGate(scored(), { recall: { byType: { [type]: 1 } } });

      // Assert
      expect(act).toThrow(RedactBenchError);
      expect(act).toThrow(`"${type}"`);
      expect(act).toThrow("PERSON, US_SSN");
    },
  );
});

describe("evaluateGate, with a baseline", () => {
  it.each<{
    name: string;
    recorded: Baseline["recall"];
    tolerance?: number;
    failures: unknown[];
  }>([
    {
      name: "passes its own numbers",
      recorded: { all: 0.3333, byType: { PERSON: 1, US_SSN: 0.8134 } },
      failures: [],
    },
    {
      name: "passes numbers that went up",
      recorded: { all: 0.2, byType: { PERSON: 0.9, US_SSN: 0.5 } },
      failures: [],
    },
    {
      name: "fails overall recall one ten-thousandth below",
      recorded: { all: 0.3334, byType: {} },
      failures: [{ check: "baseline.recall", required: 0.3334, actual: 0.3333 }],
    },
    {
      name: "fails the recall of a type the baseline lists",
      recorded: { all: 0.3333, byType: { US_SSN: 0.9 } },
      failures: [{ check: "baseline.recall.byType.US_SSN", required: 0.9, actual: 0.8134 }],
    },
    {
      name: "allows a fall within the tolerance",
      recorded: { all: 0.3433, byType: { US_SSN: 0.8234 } },
      tolerance: 0.01,
      failures: [],
    },
    {
      name: "fails a fall beyond the tolerance, and shows the recorded value less the tolerance",
      recorded: { all: 0.3434, byType: { PERSON: 1, US_SSN: 0.9 } },
      tolerance: 0.01,
      failures: [
        { check: "baseline.recall", required: 0.3334, actual: 0.3333 },
        { check: "baseline.recall.byType.US_SSN", required: 0.89, actual: 0.8134 },
      ],
    },
    {
      name: "never asks for less than zero",
      recorded: { all: 0.3333, byType: {} },
      tolerance: 0.9,
      failures: [],
    },
  ])("$name", ({ recorded, tolerance, failures }) => {
    // Arrange
    const gate: GateConfig = tolerance === undefined ? {} : { tolerance };

    // Act
    const result = evaluateGate(scored(), gate, baseline({ recall: recorded }));

    // Assert
    expect(result).toEqual({ passed: failures.length === 0, failures });
  });

  it("lists the baseline checks after every other check", () => {
    // Act
    const result = evaluateGate(
      scored({ errors: 1 }),
      { recall: { min: 0.5 } },
      baseline({ recall: { all: 0.5, byType: {} } }),
    );

    // Assert
    expect(result.failures.map((failure) => failure.check)).toEqual([
      "recall",
      "errors",
      "baseline.recall",
    ]);
  });

  it.each([
    {
      name: "another corpus digest",
      other: baseline({ corpus: { name: "corpus-test", digest: `sha256:${"cd".repeat(32)}` } }),
      says: "sha256:cdcdcdcd",
    },
    {
      name: "another scope",
      other: baseline({ scope: { types: ["PERSON"] } }),
      says: "the scope PERSON, and the report has the scope PERSON, US_SSN",
    },
  ])("refuses a baseline recorded on $name, and says to record it again", ({ other, says }) => {
    // Act
    const act = () => evaluateGate(scored(), {}, other);

    // Assert
    expect(act).toThrow(RedactBenchError);
    expect(act).toThrow(says);
    expect(act).toThrow("record it again");
  });
});
