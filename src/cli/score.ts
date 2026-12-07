// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { exactPercent } from "../adapters/format.js";
import { renderJson } from "../adapters/report-json.js";
import { renderMarkdown } from "../adapters/report-markdown.js";
import { renderText } from "../adapters/report-text.js";
import type { CorpusPorts } from "../app/load-corpus.js";
import { scoreDirectories } from "../app/score.js";
import { loadConfig, missingBaselineError, withBaseline } from "../app/settings.js";
import { improvements, regressions } from "../domain/baseline.js";
import type { Config } from "../domain/config.js";
import type { GateConfig } from "../domain/gate.js";
import type { Report } from "../domain/report.js";
import type { ScoreOptions } from "../domain/scoring.js";
import {
  choiceFlag,
  countFlag,
  type FlagSpec,
  type Flags,
  flagOrConfig,
  ratioFlag,
  readFlags,
  usageError,
} from "./args.js";
import { EXIT_FAILED, EXIT_OK } from "./exit-codes.js";
import type { CliIo } from "./run.js";

/** The flags `score` and `bench` share: the scope, the format, the gate and the leak list. */
export const SCORE_FLAGS = [
  "types",
  "format",
  "min-recall",
  "min-precision",
  "baseline",
  "max-errors",
  "max-leaks",
] as const;
/** The usage text of {@link SCORE_FLAGS}. */
export const SCORE_USAGE =
  "[--types A,B] [--format F] [--min-recall X] [--min-precision X] [--baseline FILE] [--max-errors N] [--max-leaks N]";

const SPEC: FlagSpec = {
  usage: `redact-bench score --corpus C --run DIR [--out DIR] ${SCORE_USAGE} [--config FILE]`,
  flags: ["corpus", "run", "out", "config", ...SCORE_FLAGS],
  required: ["run"],
};

/** The formats a report is printed in. */
export const REPORT_FORMATS = ["text", "json", "markdown"] as const;

/**
 * Reads the scope, the gate and the leak cap: the config's, with each flag that was given
 * laid over it.
 */
export function scoreOptions(flags: Flags, spec: FlagSpec, config: Config = {}): ScoreOptions {
  const minRecall = ratioFlag(flags, "min-recall", spec);
  const minPrecision = ratioFlag(flags, "min-precision", spec);
  const maxErrors = countFlag(flags, "max-errors", spec);
  const maxLeaks = countFlag(flags, "max-leaks", spec);
  if (flags.baseline === "") throw usageError(spec, "--baseline must name a file.");
  const configured = config.gate ?? {};
  const gate: GateConfig = {
    ...configured,
    ...(minRecall === undefined ? {} : { recall: { ...configured.recall, min: minRecall } }),
    ...(minPrecision === undefined ? {} : { precision: { min: minPrecision } }),
    ...(maxErrors === undefined ? {} : { maxErrors }),
    ...(flags.baseline === undefined ? {} : { baseline: flags.baseline }),
  };
  const types =
    flags.types
      ?.split(",")
      .map((type) => type.trim())
      .filter((type) => type !== "") ?? config.scope?.types;
  return {
    gate,
    ...(types === undefined ? {} : { types }),
    ...(maxLeaks === undefined ? {} : { maxLeaks }),
  };
}

/** The two files `score --out` and `bench` write beside a run (docs/reference/reports.md). */
export function reportFiles(report: Report): Record<string, string> {
  return { "report.json": renderJson(report), "report.md": renderMarkdown(report) };
}

/** Prints a report to stdout in one format, line by line. */
export function printReport(
  report: Report,
  format: (typeof REPORT_FORMATS)[number],
  io: CliIo,
): void {
  const shown =
    format === "json"
      ? renderJson(report)
      : format === "markdown"
        ? renderMarkdown(report)
        : renderText(report);
  for (const line of shown.replace(/\n$/, "").split("\n")) io.stdout(line);
}

/**
 * The notes for a report whose numbers are above its baseline (docs/reference/gate.md): one per number,
 * then how to lock them in. There are none while any number is below the baseline,
 * because `redact-bench baseline` would refuse that report.
 */
export function baselineNotes(
  report: Report,
  options: ScoreOptions,
  reportDir: string | undefined,
): string[] {
  const { baseline } = options;
  const path = options.gate?.baseline;
  if (baseline === undefined || path === undefined) return [];
  const up = improvements(baseline, report);
  if (up.length === 0 || regressions(baseline, report).length > 0) return [];
  const it = up.length === 1 ? "it" : "them";
  const command = `redact-bench baseline --report ${reportDir ?? "DIR"}/report.json --out ${path}`;
  return [
    ...up.map(({ check, recorded, actual }) => {
      const name = check.startsWith("recall.byType.")
        ? `recall of ${check.slice("recall.byType.".length)}`
        : check;
      return `note: ${name} is ${exactPercent(actual)}, above its baseline of ${exactPercent(recorded)}.`;
    }),
    reportDir === undefined
      ? `note: to lock ${it} in, write the report with --out DIR, then run "${command}".`
      : `note: to lock ${it} in, run "${command}".`,
  ];
}

/** `score`: scores a run directory against its corpus. Exits 1 when the gate fails. */
export async function scoreCommand(
  argv: readonly string[],
  io: CliIo,
  ports: CorpusPorts,
): Promise<number> {
  const flags = readFlags(argv, SPEC);
  const config = await loadConfig(flags.config, ports.storage);
  const format = choiceFlag(flags, "format", REPORT_FORMATS, "text", SPEC);
  const { options, missingBaseline } = await withBaseline(
    scoreOptions(flags, SPEC, config),
    ports.storage,
  );
  const corpus = flagOrConfig(flags, "corpus", config.corpus, "corpus", SPEC);
  const report = await scoreDirectories({ corpus, run: flags.run ?? "", options }, ports);
  if (flags.out !== undefined) await ports.storage.writeFiles(flags.out, reportFiles(report));
  // The report is written first, so that the baseline can be recorded from it.
  if (missingBaseline !== undefined) throw missingBaselineError(missingBaseline, flags.out);
  printReport(report, format, io);
  for (const note of baselineNotes(report, options, flags.out)) io.stderr(note);
  return report.gate.passed ? EXIT_OK : EXIT_FAILED;
}
