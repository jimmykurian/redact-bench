// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { exactPercent, shortDigest } from "../adapters/format.js";
import { recordBaseline } from "../app/baseline.js";
import type { Storage } from "../app/ports.js";
import { loadConfig } from "../app/settings.js";
import { DEFAULT_BASELINE_FILE } from "../domain/baseline.js";
import { type FlagSpec, readArguments } from "./args.js";
import { EXIT_FAILED, EXIT_OK } from "./exit-codes.js";
import type { CliIo } from "./run.js";

const SPEC: FlagSpec = {
  usage: "redact-bench baseline --report FILE [--out FILE] [--allow-regression] [--config FILE]",
  flags: ["report", "out", "config"],
  switches: ["allow-regression"],
  required: ["report"],
};

// `recall`, or `recall of <TYPE>` for a check named `recall.byType.<TYPE>`.
function nameOf(check: string): string {
  const prefix = "recall.byType.";
  return check.startsWith(prefix) ? `recall ${check.slice(prefix.length)}` : check;
}

/**
 * `baseline`: records the recall of a report. With a baseline already there it exits 1
 * and lists every number that would go down, unless `--allow-regression`.
 */
export async function baselineCommand(
  argv: readonly string[],
  io: CliIo,
  storage: Storage,
): Promise<number> {
  const { flags, switches } = readArguments(argv, SPEC);
  const config = await loadConfig(flags.config, storage);
  const out = flags.out ?? config.gate?.baseline ?? DEFAULT_BASELINE_FILE;
  const outcome = await recordBaseline(
    { report: flags.report ?? "", out, allowRegression: switches.includes("allow-regression") },
    storage,
  );
  io.stdout(`baseline: ${out}`);
  if (!outcome.written) {
    const count = outcome.regressions.length;
    io.stdout(`status: not recorded; ${count} ${count === 1 ? "number" : "numbers"} would go down`);
    for (const { check, recorded, actual } of outcome.regressions) {
      io.stdout(
        `${nameOf(check)}: recorded ${exactPercent(recorded)}, this report ${exactPercent(actual)}`,
      );
    }
    io.stdout("hint: pass --allow-regression to record it anyway");
    return EXIT_FAILED;
  }
  const { baseline } = outcome;
  io.stdout(`status: ${outcome.replaced ? "replaced" : "recorded"}`);
  io.stdout(`redactor: ${baseline.redactor}`);
  io.stdout(`corpus: ${baseline.corpus.name}`);
  io.stdout(`digest: ${shortDigest(baseline.corpus.digest)}`);
  io.stdout(`types: ${baseline.scope.types.join(", ")}`);
  io.stdout(`recall: ${exactPercent(baseline.recall.all)}`);
  for (const [type, value] of Object.entries(baseline.recall.byType)) {
    io.stdout(`recall ${type}: ${exactPercent(value)}`);
  }
  return EXIT_OK;
}
