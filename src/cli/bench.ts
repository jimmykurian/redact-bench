// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { renderJson } from "../adapters/report-json.js";
import { benchDirectory, type RunPorts, runDirectory } from "../app/run-corpus.js";
import { choiceFlag, type FlagSpec, readArguments } from "./args.js";
import { EXIT_FAILED, EXIT_OK } from "./exit-codes.js";
import {
  chooseRedactor,
  REDACTOR_FLAGS,
  REDACTOR_USAGE,
  type RedactorLinks,
} from "./redactor-args.js";
import type { CliIo } from "./run.js";
import { printReport, REPORT_FORMATS, SCORE_FLAGS, scoreOptions } from "./score.js";

const RUN: FlagSpec = {
  usage: `redact-bench run --corpus C ${REDACTOR_USAGE} --out DIR [--timeout S] [--startup-timeout S]`,
  flags: ["corpus", "out", ...REDACTOR_FLAGS],
  repeated: ["opt"],
  later: ["config"],
  required: ["corpus", "out"],
  command: true,
};

const BENCH: FlagSpec = {
  usage: `redact-bench bench --corpus C ${REDACTOR_USAGE} [--out DIR] [--timeout S] [--startup-timeout S] [--types A,B] [--format F] [--min-recall X] [--min-precision X] [--max-errors N]`,
  flags: ["corpus", "out", ...REDACTOR_FLAGS, ...SCORE_FLAGS],
  repeated: ["opt"],
  later: ["baseline", "max-leaks", "config"],
  required: ["corpus"],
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
  const chosen = chooseRedactor(parsed, RUN, context.links);
  const out = parsed.flags.out ?? "";
  const { run } = await runDirectory(
    { corpus: parsed.flags.corpus ?? "", out, ...chosen },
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
  const format = choiceFlag(parsed.flags, "format", REPORT_FORMATS, "text", BENCH);
  const score = scoreOptions(parsed.flags, BENCH);
  const chosen = chooseRedactor(parsed, BENCH, context.links);
  const out = parsed.flags.out ?? DEFAULT_OUT;
  const { report } = await benchDirectory(
    { corpus: parsed.flags.corpus ?? "", out, score, ...chosen },
    { ...context.ports, diagnostics: io.stderr },
  );
  await context.ports.storage.writeFiles(out, { "report.json": renderJson(report) });
  printReport(report, format, io);
  return report.gate.passed ? EXIT_OK : EXIT_FAILED;
}
