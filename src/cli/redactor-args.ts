// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The <redactor> of docs/reference/cli.md: exactly one of --redactor NAME, --adapter FILE (each with
// --opt key=value) or a command after --. With none of them, the config's redactor.

import type { RedactorLink } from "../app/ports.js";
import type { RedactorChoice } from "../app/run-corpus.js";
import { DEFAULT_STARTUP_TIMEOUT_S, DEFAULT_TIMEOUT_S, type Limits } from "../app/session.js";
import type { RedactorConfig } from "../domain/config.js";
import { parseJson } from "../domain/json.js";
import { type Arguments, type FlagSpec, positiveFlag, secondsFlag, usageError } from "./args.js";

/** The flags that choose a redactor and bound it. */
export const REDACTOR_FLAGS = ["redactor", "adapter", "timeout", "startup-timeout"] as const;
/** The usage text of `<redactor>`. */
export const REDACTOR_USAGE =
  "(--redactor NAME [--opt k=v ...] | --adapter FILE [--opt k=v ...] | -- COMMAND [ARG ...])";

/** Which in-process redactor to start. */
export type InProcessSpec =
  | { readonly kind: "builtin"; readonly name: string; readonly options: Record<string, unknown> }
  | { readonly kind: "adapter"; readonly file: string; readonly options: Record<string, unknown> };

/** Starts redactors. The CLI's wiring decides where they run. */
export interface RedactorLinks {
  /** A built-in redactor or an adapter module, in a worker thread. */
  inProcess(spec: InProcessSpec): RedactorLink;
  /** A command that speaks the process protocol. */
  command(argv: readonly string[]): RedactorLink;
}

/** A redactor as the command line chose it. */
export interface ChosenRedactor {
  /** Makes a link to it: one for each copy that runs. */
  readonly link: () => RedactorLink;
  readonly concurrency: number;
  readonly choice: RedactorChoice;
  readonly limits: Limits;
}

/** Reads `--opt key=value` pairs: a value that parses as JSON is JSON, otherwise a string. */
export function readOptions(pairs: readonly string[], spec: FlagSpec): Record<string, unknown> {
  const options: Record<string, unknown> = {};
  for (const pair of pairs) {
    const at = pair.indexOf("=");
    if (at < 1) {
      throw usageError(spec, `--opt takes key=value, and "${pair}" has no key or no "=".`);
    }
    const value = pair.slice(at + 1);
    const parsed = parseJson(value);
    options[pair.slice(0, at)] = parsed === undefined ? value : parsed.value;
  }
  return options;
}

// The redactor the flags name, in the shape the config uses; `undefined` when none do.
function fromFlags(parsed: Arguments, spec: FlagSpec): RedactorConfig | undefined {
  const { flags, command } = parsed;
  const given = [flags.redactor, flags.adapter, command].filter((way) => way !== undefined);
  if (given.length > 1) {
    throw usageError(
      spec,
      "More than one redactor was given; give exactly one of --redactor NAME, --adapter FILE, or a command after --.",
    );
  }
  if (command !== undefined) {
    if (command.length === 0) throw usageError(spec, "No command follows --.");
    return { command };
  }
  if (flags.redactor !== undefined) return { builtin: flags.redactor, options: {} };
  if (flags.adapter !== undefined) return { adapter: flags.adapter, options: {} };
  return undefined;
}

/**
 * Picks the redactor the arguments name, or the config's when they name none. `--opt`
 * values are laid over the options the config gives a built-in or an adapter. Throws a
 * usage error when there is no redactor, or more than one.
 */
export function chooseRedactor(
  parsed: Arguments,
  spec: FlagSpec,
  links: RedactorLinks,
  configured?: RedactorConfig,
): ChosenRedactor {
  const { flags } = parsed;
  const pairs = parsed.repeated.opt ?? [];
  const named = fromFlags(parsed, spec) ?? configured;
  if (named === undefined) {
    throw usageError(
      spec,
      'No redactor was given; give exactly one of --redactor NAME, --adapter FILE, or a command after --, or set "redactor" in the config.',
    );
  }
  const limits: Limits = {
    timeoutMs: (secondsFlag(flags, "timeout", spec) ?? DEFAULT_TIMEOUT_S) * 1000,
    startupTimeoutMs:
      (secondsFlag(flags, "startup-timeout", spec) ?? DEFAULT_STARTUP_TIMEOUT_S) * 1000,
  };
  const concurrency = positiveFlag(flags, "concurrency", spec) ?? 1;
  if ("command" in named) {
    if (pairs.length > 0) {
      throw usageError(
        spec,
        "--opt configures --redactor or --adapter; pass a command's options as its own arguments.",
      );
    }
    return {
      link: () => links.command(named.command),
      concurrency,
      choice: { kind: "command", options: {} },
      limits,
    };
  }
  if (concurrency > 1) {
    throw usageError(
      spec,
      "--concurrency above 1 needs a command after --; a built-in redactor or an adapter module runs as one copy.",
    );
  }
  const options = { ...named.options, ...readOptions(pairs, spec) };
  const inProcess: InProcessSpec =
    "builtin" in named
      ? { kind: "builtin", name: named.builtin, options }
      : { kind: "adapter", file: named.adapter, options };
  return {
    link: () => links.inProcess(inProcess),
    concurrency,
    choice: { kind: inProcess.kind, options },
    limits,
  };
}
