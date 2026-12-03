// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { evaluateGate, type GateConfig } from "./gate.js";
import type { Summary } from "./report.js";

function summary(values: Partial<Summary>): { summary: Summary } {
  return {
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
      name: "every check at once, in the order of SPEC 11",
      values: { errors: 3 },
      gate: { recall: { min: 1 }, precision: { min: 1 }, maxErrors: 1 },
      failures: [
        { check: "recall", required: 1, actual: 0.3333 },
        { check: "precision", required: 1, actual: 0.6 },
        { check: "errors", required: 1, actual: 3 },
      ],
    },
  ])("handles $name", ({ values, gate, failures }) => {
    // Act
    const result = evaluateGate(summary(values), gate);

    // Assert
    expect(result).toEqual({ passed: failures.length === 0, failures });
  });
});
