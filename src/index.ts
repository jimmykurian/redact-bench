// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The public API (SPEC 14): re-exports only. The rest of the list arrives phase by phase.

export { generateCorpus, writeCorpus } from "./adapters/generate.js";
export { builtinRedactor } from "./adapters/redactors/index.js";
export type { RunOptions } from "./adapters/run-redactor.js";
export { runRedactor } from "./adapters/run-redactor.js";
export { readCorpus } from "./adapters/storage.js";
export type { GenerateOptions } from "./app/generate.js";
export type {
  Corpus,
  CorpusDocument,
  Entity,
  ValidationIssue,
} from "./domain/corpus.js";
export { validateCorpus } from "./domain/corpus-validate.js";
export type { GateConfig } from "./domain/gate.js";
export { evaluateGate } from "./domain/gate.js";
export type { Redactor, RedactorResult } from "./domain/redactor.js";
export type { GateResult, Report } from "./domain/report.js";
export type { Run } from "./domain/run.js";
export type { ScoreOptions } from "./domain/scoring.js";
export { scoreRun } from "./domain/scoring.js";
export type { Span } from "./domain/spans.js";
