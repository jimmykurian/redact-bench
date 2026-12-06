// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import type { PackageInfo } from "../adapters/package-info.js";
import type { RunPorts } from "../app/run-corpus.js";
import type { USE_CASES } from "../app/use-cases.js";
import { RedactBenchError } from "../domain/errors.js";
import { benchCommand, runCommand } from "./bench.js";
import { doctorCommand } from "./doctor.js";
import { EXIT_OK, exitCodeFor } from "./exit-codes.js";
import { generateCommand } from "./generate.js";
import type { RedactorLinks } from "./redactor-args.js";
import { scoreCommand } from "./score.js";
import { validateCommand } from "./validate.js";

/** Every command, in the order SPEC 12 lists them. */
export const COMMANDS = [
  "generate",
  "validate",
  "run",
  "score",
  "bench",
  "compare",
  "baseline",
  "doctor",
  "explain",
  "version",
] as const satisfies readonly ((typeof USE_CASES)[number] | "bench" | "version")[];

type Command = (typeof COMMANDS)[number];

/** The commands that do their work in this pre-release. */
export const IMPLEMENTED: readonly Command[] = [
  "generate",
  "validate",
  "run",
  "score",
  "bench",
  "doctor",
  "version",
];

/** What the CLI needs from the outside. */
export interface CliContext {
  readonly packageInfo: () => PackageInfo;
  readonly ports: RunPorts;
  readonly links: RedactorLinks;
}

/** Where the CLI writes. Each call is one line, without its newline. */
export interface CliIo {
  stdout(line: string): void;
  stderr(line: string): void;
}

function isCommand(name: string): name is Command {
  return (COMMANDS as readonly string[]).includes(name);
}

async function dispatch(argv: readonly string[], io: CliIo, context: CliContext): Promise<number> {
  const [name, ...rest] = argv;
  const list = COMMANDS.join(", ");
  if (name === undefined) {
    throw new RedactBenchError("usage", `No command was given. Use one of: ${list}.`);
  }
  if (!isCommand(name)) {
    throw new RedactBenchError(
      "usage",
      `"${name}" is not a redact-bench command. Use one of: ${list}.`,
    );
  }
  if (name === "version") {
    const info = context.packageInfo();
    io.stdout(`${info.name} ${info.version}`);
    return EXIT_OK;
  }
  if (name === "generate") {
    return generateCommand(rest, io, {
      ports: context.ports,
      version: () => context.packageInfo().version,
    });
  }
  if (name === "validate") return validateCommand(rest, io, context.ports);
  if (name === "score") return scoreCommand(rest, io, context.ports);
  if (name === "run") return runCommand(rest, io, context);
  if (name === "bench") return benchCommand(rest, io, context);
  if (name === "doctor") return doctorCommand(rest, io, context);
  throw new RedactBenchError(
    "not-implemented",
    `The command "${name}" is not implemented in this pre-release. So far these work: ${IMPLEMENTED.join(", ")}.`,
  );
}

/**
 * Runs one command and resolves to its exit code. Errors go to stderr as one sentence
 * each; nothing is thrown.
 */
export async function runCli(
  argv: readonly string[],
  io: CliIo,
  context: CliContext,
): Promise<number> {
  try {
    return await dispatch(argv, io, context);
  } catch (error) {
    io.stderr(error instanceof Error ? error.message : String(error));
    return exitCodeFor(error);
  }
}
