// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The baseline use case (docs/reference/gate.md): records the recall of a report, and refuses to lower
// a number an earlier report recorded unless it is told to.

import {
  type Baseline,
  type BaselineChange,
  baselineOf,
  incomparable,
  parseBaseline,
  parseRecordedReport,
  regressions,
  serializeBaseline,
} from "../domain/baseline.js";
import { RedactBenchError } from "../domain/errors.js";
import type { Storage } from "./ports.js";

/** What the baseline use case is asked to do. */
export interface BaselineRequest {
  /** The `report.json` to record. */
  readonly report: string;
  /** The baseline file to write. */
  readonly out: string;
  /** Replace an existing baseline whatever it holds. */
  readonly allowRegression: boolean;
}

/** A baseline that was written, or the numbers that kept it from being written. */
export type BaselineOutcome =
  | { readonly written: true; readonly replaced: boolean; readonly baseline: Baseline }
  | {
      readonly written: false;
      readonly baseline: Baseline;
      readonly regressions: readonly BaselineChange[];
    };

function decode(bytes: Uint8Array, path: string, code: "invalid-report" | "baseline"): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new RedactBenchError(code, `${path} is not valid UTF-8; write it again.`);
  }
}

/**
 * Records a baseline from a report. With a baseline already in place it writes nothing
 * when a number would go down, and rejects when the two are on another corpus digest or
 * scope, unless `allowRegression` is set.
 */
export async function recordBaseline(
  request: BaselineRequest,
  storage: Storage,
): Promise<BaselineOutcome> {
  const reportBytes = await storage.readFile(request.report);
  if (reportBytes === undefined) {
    throw new RedactBenchError(
      "io",
      `Cannot read ${request.report}: there is no such file; write a report with "redact-bench score --out DIR" or "redact-bench bench".`,
    );
  }
  const report = parseRecordedReport(
    decode(reportBytes, request.report, "invalid-report"),
    request.report,
  );
  const baseline = baselineOf(report);
  const existingBytes = await storage.readFile(request.out);
  if (existingBytes !== undefined && !request.allowRegression) {
    const existing = parseBaseline(decode(existingBytes, request.out, "baseline"), request.out);
    const reason = incomparable(existing, report);
    if (reason !== undefined) {
      throw new RedactBenchError(
        "baseline",
        `The baseline ${request.out} cannot be compared with this report: ${reason}; pass --allow-regression to replace it.`,
      );
    }
    const down = regressions(existing, report);
    if (down.length > 0) return { written: false, baseline, regressions: down };
  }
  await storage.writeFile(request.out, serializeBaseline(baseline));
  return { written: true, replaced: existingBytes !== undefined, baseline };
}
