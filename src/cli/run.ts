// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import type { PackageInfo } from "../adapters/package-info.js";
import type { USE_CASES } from "../app/use-cases.js";
import { RedactBenchError } from "../domain/errors.js";
import { EXIT_OK, exitCodeFor } from "./exit-codes.js";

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

/** Where the CLI writes. Each call is one line, without its newline. */
export interface CliIo {
  stdout(line: string): void;
  stderr(line: string): void;
}

function isCommand(name: string): name is Command {
  return (COMMANDS as readonly string[]).includes(name);
}

function dispatch(argv: readonly string[], io: CliIo, packageInfo: () => PackageInfo): void {
  const name = argv[0];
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
    const info = packageInfo();
    io.stdout(`${info.name} ${info.version}`);
    return;
  }
  throw new RedactBenchError(
    "not-implemented",
    `The command "${name}" is not implemented in this pre-release. Only "version" works so far.`,
  );
}

/**
 * Runs one command and returns its exit code. Errors go to stderr as one sentence each;
 * nothing is thrown.
 */
export function runCli(argv: readonly string[], io: CliIo, packageInfo: () => PackageInfo): number {
  try {
    dispatch(argv, io, packageInfo);
    return EXIT_OK;
  } catch (error) {
    io.stderr(error instanceof Error ? error.message : String(error));
    return exitCodeFor(error);
  }
}
