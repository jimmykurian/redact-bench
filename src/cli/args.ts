// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Reads a command's flags with node:util parseArgs. Every flag takes a value, and every
// problem is a usage error that ends with the command's usage line.

import { parseArgs } from "node:util";
import { RedactBenchError } from "../domain/errors.js";

/** The flags of one command. */
export interface FlagSpec {
  /** The usage line from SPEC 12. */
  readonly usage: string;
  /** The flags this version reads. */
  readonly flags: readonly string[];
  /** Flags the spec lists that arrive in a later phase. */
  readonly later?: readonly string[];
  /** Flags that must be given. */
  readonly required?: readonly string[];
}

/** The value of each flag that was given. */
export type Flags = Readonly<Record<string, string>>;

function usage(spec: FlagSpec, message: string): RedactBenchError {
  return new RedactBenchError("usage", `${message} Usage: ${spec.usage}`);
}

/** Parses `--flag value` and `--flag=value` pairs. Throws a usage error on anything else. */
export function readFlags(argv: readonly string[], spec: FlagSpec): Flags {
  for (const token of argv) {
    if (!token.startsWith("-")) continue;
    const name = token.replace(/^--/, "").split("=", 1)[0] ?? "";
    if (token.startsWith("--") && spec.later?.includes(name)) {
      throw new RedactBenchError(
        "not-implemented",
        `The flag --${name} is not implemented in this pre-release; leave it out for now.`,
      );
    }
    if (!token.startsWith("--") || !spec.flags.includes(name)) {
      throw usage(spec, `"${token.split("=", 1)[0]}" is not a flag of this command.`);
    }
  }
  let values: Record<string, string | boolean | undefined>;
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: Object.fromEntries(spec.flags.map((flag) => [flag, { type: "string" as const }])),
      strict: true,
      allowPositionals: false,
    }));
  } catch {
    throw usage(spec, "The flags could not be read: give each flag once, followed by its value.");
  }
  const flags: Record<string, string> = {};
  for (const [name, value] of Object.entries(values)) {
    if (typeof value === "string") flags[name] = value;
  }
  for (const name of spec.required ?? []) {
    if (flags[name] === undefined) throw usage(spec, `The flag --${name} is required.`);
  }
  return flags;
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
