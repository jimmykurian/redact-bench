// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The public API for a browser (docs/reference/api.md, In a browser): re-exports only.

export { generateCorpus, parseCorpus, parseRun } from "./adapters/browser.js";
export type { GenerateOptions } from "./app/generate.js";
export type { CorpusFiles, RunFiles } from "./app/ports.js";
export type { Baseline } from "./domain/baseline.js";
export type { Comparison } from "./domain/comparison.js";
export { compareReports } from "./domain/comparison.js";
export type {
  Corpus,
  CorpusDocument,
  Entity,
  ValidationIssue,
} from "./domain/corpus.js";
export { validateCorpus } from "./domain/corpus-validate.js";
export type { GateConfig } from "./domain/gate.js";
export { evaluateGate } from "./domain/gate.js";
export type { GateResult, Report } from "./domain/report.js";
export type { Run } from "./domain/run.js";
export type { ScoreOptions } from "./domain/scoring.js";
export { scoreRun } from "./domain/scoring.js";
export type { Span } from "./domain/spans.js";
