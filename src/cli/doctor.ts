// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { examineRedactor } from "../app/doctor.js";
import { doctorLines } from "../domain/doctor.js";
import { type FlagSpec, readArguments } from "./args.js";
import type { RunContext } from "./bench.js";
import { EXIT_FAILED, EXIT_OK } from "./exit-codes.js";
import { chooseRedactor, REDACTOR_FLAGS, REDACTOR_USAGE } from "./redactor-args.js";
import type { CliIo } from "./run.js";

const SPEC: FlagSpec = {
  usage: `redact-bench doctor ${REDACTOR_USAGE} [--timeout S] [--startup-timeout S]`,
  flags: [...REDACTOR_FLAGS],
  repeated: ["opt"],
  later: ["config"],
  command: true,
};

/** `doctor`: sends the eight probes of SPEC 13 to a redactor. Exits 1 on a problem. */
export async function doctorCommand(
  argv: readonly string[],
  io: CliIo,
  context: RunContext,
): Promise<number> {
  const chosen = chooseRedactor(readArguments(argv, SPEC), SPEC, context.links);
  const report = await examineRedactor(chosen.link, chosen.limits, context.ports.surroundings);
  for (const line of doctorLines(report)) io.stdout(line);
  return report.passed ? EXIT_OK : EXIT_FAILED;
}
