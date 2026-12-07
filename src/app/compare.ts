// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { type Comparison, compareReports } from "../domain/comparison.js";
import { RedactBenchError } from "../domain/errors.js";
import type { Report } from "../domain/report.js";
import { scoreRun } from "../domain/scoring.js";
import { type CorpusPorts, loadCorpus } from "./load-corpus.js";
import { loadRun } from "./score.js";

/** What the compare use case is asked to do. */
export interface CompareRequest {
  readonly corpus: string;
  /** The run directories, in any order. */
  readonly runs: readonly string[];
  /** The types in scope. Every type in the corpus when absent. */
  readonly types?: readonly string[];
}

/**
 * The compare use case (docs/reference/reports.md): scores every run against one corpus and puts the
 * reports into one leaderboard. Rejects, naming the run directory, when a run was made
 * on another corpus.
 */
export async function compareDirectories(
  request: CompareRequest,
  ports: CorpusPorts,
): Promise<Comparison> {
  const corpus = await loadCorpus(request.corpus, ports);
  const reports: Report[] = [];
  for (const dir of request.runs) {
    const run = await loadRun(dir, ports.storage);
    try {
      reports.push(
        scoreRun(corpus, run, request.types === undefined ? {} : { types: request.types }),
      );
    } catch (error) {
      if (error instanceof RedactBenchError && error.code === "run-mismatch") {
        throw new RedactBenchError(error.code, `Run directory ${dir}: ${error.message}`);
      }
      throw error;
    }
  }
  return compareReports(reports);
}
