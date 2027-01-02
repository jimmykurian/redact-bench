// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Reads a command's flags with node:util parseArgs. Every flag takes a value, and every
// problem is a usage error that ends with the command's usage line.

import { parseArgs } from "node:util";
import { RedactBenchError } from "../domain/errors.js";

/** The flags of one command. */
export interface FlagSpec {
  /** The usage line from docs/reference/cli.md. */
  readonly usage: string;
  /** The flags this command reads. */
  readonly flags: readonly string[];
  /** Flags that must be given. */
  readonly required?: readonly string[];
  /** Flags that may be given more than once. */
  readonly repeated?: readonly string[];
  /** Whether a redactor command may follow `--`. */
  readonly command?: boolean;
  /** Flags that take no value: given or not. */
  readonly switches?: readonly string[];
}

/** Everything a command line holds. */
export interface Arguments {
  readonly flags: Flags;
  /** The values of each repeated flag, in the order given. */
  readonly repeated: Readonly<Record<string, readonly string[]>>;
  /** The argument vector after `--`, when there is one. */
  readonly command?: readonly string[];
  /** The switches that were given. */
  readonly switches: readonly string[];
}

/** The value of each flag that was given. */
export type Flags = Readonly<Record<string, string>>;

function usage(spec: FlagSpec, message: string): RedactBenchError {
  return new RedactBenchError("usage", `${message} Usage: ${spec.usage}`);
}

/** Parses `--flag value` and `--flag=value` pairs. Throws a usage error on anything else. */
export function readFlags(argv: readonly string[], spec: FlagSpec): Flags {
  return readArguments(argv, spec).flags;
}

/**
 * Parses the flags of a command, its repeated flags, and the redactor command after
 * `--` when the command takes one. Throws a usage error on anything else.
 */
export function readArguments(all: readonly string[], spec: FlagSpec): Arguments {
  const split = spec.command === true ? all.indexOf("--") : -1;
  const argv = split === -1 ? all : all.slice(0, split);
  const command = split === -1 ? undefined : all.slice(split + 1);
  const valued = [...spec.flags, ...(spec.repeated ?? [])];
  const known = [...valued, ...(spec.switches ?? [])];
  for (const token of argv) {
    if (!token.startsWith("-")) continue;
    const name = token.replace(/^--/, "").split("=", 1)[0] ?? "";
    if (!token.startsWith("--") || !known.includes(name)) {
      throw usage(spec, `"${token.split("=", 1)[0]}" is not a flag of this command.`);
    }
  }
  let values: Record<string, string | boolean | (string | boolean)[] | undefined>;
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        ...Object.fromEntries(
          valued.map((flag) => [
            flag,
            { type: "string" as const, multiple: spec.repeated?.includes(flag) === true },
          ]),
        ),
        ...Object.fromEntries(
          (spec.switches ?? []).map((flag) => [flag, { type: "boolean" as const }]),
        ),
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch {
    throw usage(spec, "The flags could not be read: give each flag once, followed by its value.");
  }
  const flags: Record<string, string> = {};
  const repeated: Record<string, string[]> = {};
  for (const [name, value] of Object.entries(values)) {
    if (typeof value === "string") flags[name] = value;
    if (Array.isArray(value)) repeated[name] = value.map(String);
  }
  for (const name of spec.required ?? []) {
    if (flags[name] === undefined) throw usage(spec, `The flag --${name} is required.`);
  }
  const switches = Object.entries(values)
    .filter(([, value]) => value === true)
    .map(([name]) => name);
  return { flags, repeated, switches, ...(command === undefined ? {} : { command }) };
}

/** A flag that holds a number of seconds above zero, or `undefined` when it was not given. */
export function secondsFlag(flags: Flags, name: string, spec: FlagSpec): number | undefined {
  const text = flags[name];
  if (text === undefined) return undefined;
  const value = Number(text);
  if (text.trim() === "" || !Number.isFinite(value) || value <= 0) {
    throw usage(spec, `--${name} must be a number of seconds above zero, such as 30.`);
  }
  return value;
}

/** A usage error for this command: the message, then the usage line. */
export function usageError(spec: FlagSpec, message: string): RedactBenchError {
  return usage(spec, message);
}

/**
 * What a flag holds, or what the config holds under the same key when the flag was not
 * given. Throws a usage error that names both when neither is there. `what` says what
 * the flag is for, as in "corpus" or "output directory".
 */
export function flagOrConfig(
  flags: Flags,
  name: string,
  configured: string | undefined,
  what: string,
  spec: FlagSpec,
): string {
  const value = flags[name] ?? configured;
  if (value === undefined || value === "") {
    throw usage(spec, `No ${what} was given; pass --${name}, or set "${name}" in the config.`);
  }
  return value;
}

/** A flag that holds a ratio from 0 to 1, or `undefined` when it was not given. */
export function ratioFlag(flags: Flags, name: string, spec: FlagSpec): number | undefined {
  const text = flags[name];
  if (text === undefined) return undefined;
  const value = Number(text);
  if (text.trim() === "" || !Number.isFinite(value) || value < 0 || value > 1) {
    throw usage(spec, `--${name} must be a number from 0 to 1, such as 0.95.`);
  }
  return value;
}

/** A flag that holds a whole number, zero or more, or `undefined` when it was not given. */
export function countFlag(flags: Flags, name: string, spec: FlagSpec): number | undefined {
  const text = flags[name];
  if (text === undefined) return undefined;
  if (!/^\d+$/.test(text)) throw usage(spec, `--${name} must be a whole number, zero or more.`);
  return Number(text);
}

/** A flag that holds a whole number above zero, or `undefined` when it was not given. */
export function positiveFlag(flags: Flags, name: string, spec: FlagSpec): number | undefined {
  const text = flags[name];
  if (text === undefined) return undefined;
  const value = Number(text);
  if (!/^\d+$/.test(text) || value < 1 || !Number.isSafeInteger(value)) {
    throw usage(spec, `--${name} must be a whole number, one or more.`);
  }
  return value;
}

/** A flag that holds one of a few words. */
export function choiceFlag<T extends string>(
  flags: Flags,
  name: string,
  choices: readonly T[],
  fallback: T,
  spec: FlagSpec,
): T {
  const text = flags[name];
  if (text === undefined) return fallback;
  const found = choices.find((choice) => choice === text);
  if (found === undefined) {
    throw usage(spec, `--${name} must be one of: ${choices.join(", ")}.`);
  }
  return found;
}
