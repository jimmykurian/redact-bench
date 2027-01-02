// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { examineRedactor } from "../app/doctor.js";
import { loadConfig } from "../app/settings.js";
import { doctorJson, doctorLines } from "../domain/doctor.js";
import { choiceFlag, type FlagSpec, readArguments } from "./args.js";
import type { RunContext } from "./bench.js";
import { EXIT_FAILED, EXIT_OK } from "./exit-codes.js";
import { chooseRedactor, REDACTOR_FLAGS, REDACTOR_USAGE } from "./redactor-args.js";
import type { CliIo } from "./run.js";

const SPEC: FlagSpec = {
  usage: `redact-bench doctor ${REDACTOR_USAGE} [--timeout S] [--startup-timeout S] [--format F] [--config FILE]`,
  flags: [...REDACTOR_FLAGS, "format", "config"],
  repeated: ["opt"],
  command: true,
};

// doctor has no markdown: its report is for a terminal or a script (record 0009).
const FORMATS = ["text", "json"] as const;

/** `doctor`: sends the eight probes of docs/reference/doctor.md to a redactor. Exits 1 on a problem. */
export async function doctorCommand(
  argv: readonly string[],
  io: CliIo,
  context: RunContext,
): Promise<number> {
  const parsed = readArguments(argv, SPEC);
  const format = choiceFlag(parsed.flags, "format", FORMATS, "text", SPEC);
  const config = await loadConfig(parsed.flags.config, context.ports.storage);
  const chosen = chooseRedactor(parsed, SPEC, context.links, config.redactor);
  const report = await examineRedactor(chosen.link(), chosen.limits, context.ports.surroundings);
  const lines = format === "json" ? doctorJson(report).trimEnd().split("\n") : doctorLines(report);
  for (const line of lines) io.stdout(line);
  return report.passed ? EXIT_OK : EXIT_FAILED;
}
