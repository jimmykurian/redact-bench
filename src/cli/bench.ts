// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { benchDirectory, type RunPorts, runDirectory } from "../app/run-corpus.js";
import { loadConfig, missingBaselineError, withBaseline } from "../app/settings.js";
import { choiceFlag, type FlagSpec, flagOrConfig, readArguments } from "./args.js";
import { EXIT_FAILED, EXIT_OK } from "./exit-codes.js";
import {
  chooseRedactor,
  REDACTOR_FLAGS,
  REDACTOR_USAGE,
  type RedactorLinks,
} from "./redactor-args.js";
import type { CliIo } from "./run.js";
import {
  baselineNotes,
  printReport,
  REPORT_FORMATS,
  reportFiles,
  SCORE_FLAGS,
  SCORE_USAGE,
  scoreOptions,
  unknownLabelNotes,
} from "./score.js";

const RUN: FlagSpec = {
  usage: `redact-bench run --corpus C ${REDACTOR_USAGE} --out DIR [--timeout S] [--startup-timeout S] [--concurrency N] [--config FILE]`,
  flags: ["corpus", "out", "config", "concurrency", ...REDACTOR_FLAGS],
  repeated: ["opt"],
  command: true,
};

const BENCH: FlagSpec = {
  usage: `redact-bench bench --corpus C ${REDACTOR_USAGE} [--out DIR] [--timeout S] [--startup-timeout S] [--concurrency N] ${SCORE_USAGE} [--config FILE]`,
  flags: ["corpus", "out", "config", "concurrency", ...REDACTOR_FLAGS, ...SCORE_FLAGS],
  repeated: ["opt"],
  command: true,
};

/** Where `bench` writes when neither `--out` nor a config names a directory. */
export const DEFAULT_OUT = "redact-bench-out";

/** What `run` and `bench` need from the outside. */
export interface RunContext {
  readonly ports: RunPorts;
  readonly links: RedactorLinks;
}

/** `run`: runs a redactor over a corpus and writes the run directory. */
export async function runCommand(
  argv: readonly string[],
  io: CliIo,
  context: RunContext,
): Promise<number> {
  const parsed = readArguments(argv, RUN);
  const config = await loadConfig(parsed.flags.config, context.ports.storage);
  const chosen = chooseRedactor(parsed, RUN, context.links, config.redactor);
  const corpus = flagOrConfig(parsed.flags, "corpus", config.corpus, "corpus", RUN);
  const out = flagOrConfig(parsed.flags, "out", config.out, "output directory", RUN);
  const { run } = await runDirectory(
    { corpus, out, ...chosen },
    { ...context.ports, diagnostics: io.stderr },
  );
  io.stdout(`run: ${out}`);
  io.stdout(`corpus: ${run.corpus.name}`);
  io.stdout(`redactor: ${run.redactor.name}`);
  io.stdout(`redactor version: ${run.redactor.version ?? "none"}`);
  io.stdout(`mode: ${run.redactor.mode}`);
  io.stdout(`documents: ${run.documents}`);
  io.stdout(`errors: ${run.errors}`);
  return EXIT_OK;
}

/** `bench`: `run`, then `score`, in one step. Exits 1 when the gate fails. */
export async function benchCommand(
  argv: readonly string[],
  io: CliIo,
  context: RunContext,
): Promise<number> {
  const parsed = readArguments(argv, BENCH);
  const { storage } = context.ports;
  const config = await loadConfig(parsed.flags.config, storage);
  const format = choiceFlag(parsed.flags, "format", REPORT_FORMATS, "text", BENCH);
  // A baseline that is not a baseline stops here, before the redactor starts.
  const { options: score, missingBaseline } = await withBaseline(
    scoreOptions(parsed.flags, BENCH, config),
    storage,
  );
  const chosen = chooseRedactor(parsed, BENCH, context.links, config.redactor);
  const corpus = flagOrConfig(parsed.flags, "corpus", config.corpus, "corpus", BENCH);
  const out = parsed.flags.out ?? config.out ?? DEFAULT_OUT;
  const { report, unknownLabels } = await benchDirectory(
    { corpus, out, score, ...chosen },
    { ...context.ports, diagnostics: io.stderr },
  );
  await storage.writeFiles(out, reportFiles(report));
  // The report is written first, so that the baseline can be recorded from it.
  if (missingBaseline !== undefined) throw missingBaselineError(missingBaseline, out);
  printReport(report, format, io);
  for (const note of unknownLabelNotes(unknownLabels)) io.stderr(note);
  for (const note of baselineNotes(report, score, out)) io.stderr(note);
  return report.gate.passed ? EXIT_OK : EXIT_FAILED;
}
