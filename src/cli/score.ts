// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { renderJson } from "../adapters/report-json.js";
import { renderText } from "../adapters/report-text.js";
import type { CorpusPorts } from "../app/load-corpus.js";
import { scoreDirectories } from "../app/score.js";
import type { GateConfig } from "../domain/gate.js";
import type { Report } from "../domain/report.js";
import type { ScoreOptions } from "../domain/scoring.js";
import { choiceFlag, countFlag, type FlagSpec, type Flags, ratioFlag, readFlags } from "./args.js";
import { EXIT_FAILED, EXIT_OK } from "./exit-codes.js";
import type { CliIo } from "./run.js";

/** The flags `score` and `bench` share: the scope, the format and the gate. */
export const SCORE_FLAGS = [
  "types",
  "format",
  "min-recall",
  "min-precision",
  "max-errors",
] as const;

const SPEC: FlagSpec = {
  usage:
    "redact-bench score --corpus C --run DIR [--out DIR] [--types A,B] [--format F] [--min-recall X] [--min-precision X] [--max-errors N]",
  flags: ["corpus", "run", "out", ...SCORE_FLAGS],
  later: ["baseline", "max-leaks", "config"],
  required: ["corpus", "run"],
};

/** The formats this pre-release prints; `markdown` arrives with its renderer. */
export const REPORT_FORMATS = ["text", "json"] as const;

/** Reads the scope and the gate from the flags `score` and `bench` share. */
export function scoreOptions(flags: Flags, spec: FlagSpec): ScoreOptions {
  const minRecall = ratioFlag(flags, "min-recall", spec);
  const minPrecision = ratioFlag(flags, "min-precision", spec);
  const maxErrors = countFlag(flags, "max-errors", spec);
  const gate: GateConfig = {
    ...(minRecall === undefined ? {} : { recall: { min: minRecall } }),
    ...(minPrecision === undefined ? {} : { precision: { min: minPrecision } }),
    ...(maxErrors === undefined ? {} : { maxErrors }),
  };
  const types = flags.types
    ?.split(",")
    .map((type) => type.trim())
    .filter((type) => type !== "");
  return { gate, ...(types === undefined ? {} : { types }) };
}

/** Prints a report to stdout in one format, line by line. */
export function printReport(
  report: Report,
  format: (typeof REPORT_FORMATS)[number],
  io: CliIo,
): void {
  const shown = format === "json" ? renderJson(report) : renderText(report);
  for (const line of shown.replace(/\n$/, "").split("\n")) io.stdout(line);
}

/** `score`: scores a run directory against its corpus. Exits 1 when the gate fails. */
export async function scoreCommand(
  argv: readonly string[],
  io: CliIo,
  ports: CorpusPorts,
): Promise<number> {
  const flags = readFlags(argv, SPEC);
  const format = choiceFlag(flags, "format", REPORT_FORMATS, "text", SPEC);
  const options = scoreOptions(flags, SPEC);
  const report = await scoreDirectories(
    { corpus: flags.corpus ?? "", run: flags.run ?? "", options },
    ports,
  );
  if (flags.out !== undefined) {
    await ports.storage.writeFiles(flags.out, { "report.json": renderJson(report) });
  }
  printReport(report, format, io);
  return report.gate.passed ? EXIT_OK : EXIT_FAILED;
}
