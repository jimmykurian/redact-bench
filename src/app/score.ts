// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import type { Run } from "../domain/run.js";
import { type ScoredRun, type ScoreOptions, scoreRunWithLabels } from "../domain/scoring.js";
import { type CorpusPorts, loadCorpus } from "./load-corpus.js";
import type { Storage } from "./ports.js";
import { runFromFiles } from "./run-files.js";

/** Reads a run directory (docs/reference/reports.md). Rejects with an `invalid-run` error on a bad file. */
export async function loadRun(dir: string, storage: Storage): Promise<Run> {
  return runFromFiles(await storage.readRun(dir));
}

/** What the score use case is asked to do. */
export interface ScoreRequest {
  readonly corpus: string;
  readonly run: string;
  readonly options: ScoreOptions;
}

/**
 * The score use case: reads a corpus and a run, and scores one against the other. The
 * unknown labels come beside the report, for the terminal only.
 */
export async function scoreDirectories(
  request: ScoreRequest,
  ports: CorpusPorts,
): Promise<ScoredRun> {
  const corpus = await loadCorpus(request.corpus, ports);
  const run = await loadRun(request.run, ports.storage);
  return scoreRunWithLabels(corpus, run, request.options);
}
