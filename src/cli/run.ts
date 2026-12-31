// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import type { PackageInfo } from "../adapters/package-info.js";
import type { OcrEngine } from "../app/ports.js";
import type { RunPorts } from "../app/run-corpus.js";
import type { USE_CASES } from "../app/use-cases.js";
import { RedactBenchError } from "../domain/errors.js";
import { baselineCommand } from "./baseline.js";
import { benchCommand, runCommand } from "./bench.js";
import { compareCommand } from "./compare.js";
import { doctorCommand } from "./doctor.js";
import { EXIT_OK, exitCodeFor } from "./exit-codes.js";
import { explainCommand } from "./explain.js";
import { generateCommand } from "./generate.js";
import { ocrCommand } from "./ocr.js";
import type { RedactorLinks } from "./redactor-args.js";
import { scoreCommand } from "./score.js";
import { validateCommand } from "./validate.js";

/** Every command, in the order docs/reference/cli.md lists them. */
export const COMMANDS = [
  "generate",
  "ocr",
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

/** What the CLI needs from the outside. */
export interface CliContext {
  readonly packageInfo: () => PackageInfo;
  readonly ports: RunPorts;
  readonly links: RedactorLinks;
  readonly ocr: () => OcrEngine;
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
  if (name === "ocr") return ocrCommand(rest, io, { ...context.ports, ocr: context.ocr });
  if (name === "validate") return validateCommand(rest, io, context.ports);
  if (name === "score") return scoreCommand(rest, io, context.ports);
  if (name === "run") return runCommand(rest, io, context);
  if (name === "bench") return benchCommand(rest, io, context);
  if (name === "compare") return compareCommand(rest, io, context.ports);
  if (name === "baseline") return baselineCommand(rest, io, context.ports.storage);
  if (name === "doctor") return doctorCommand(rest, io, context);
  return explainCommand(rest, io, context.ports);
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
