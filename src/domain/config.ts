// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The config file (docs/reference/gate.md): what a command falls back on when a flag is not given. An
// unknown key is an error that names it, so a misspelled threshold never passes quietly.

import { RedactBenchError } from "./errors.js";
import type { GateConfig } from "./gate.js";
import { isObject, type JsonObject, parseJson } from "./json.js";

/** The config file a command reads when `--config` names no other. */
export const DEFAULT_CONFIG_FILE = "redact-bench.config.json";

/** The redactor a config names: a built-in, an adapter module, or a command. */
export type RedactorConfig =
  | { readonly builtin: string; readonly options: Readonly<Record<string, unknown>> }
  | { readonly adapter: string; readonly options: Readonly<Record<string, unknown>> }
  | { readonly command: readonly string[] };

/** What a config file holds. Every key is optional. */
export interface Config {
  /** A corpus directory, or the name of a frozen corpus. */
  readonly corpus?: string;
  readonly redactor?: RedactorConfig;
  /** Where `run` and `bench` write. */
  readonly out?: string;
  readonly scope?: { readonly types?: readonly string[] };
  readonly gate?: GateConfig;
  /** Label map entries: each label to one corpus type or a list of them (docs/reference/labels.md). */
  readonly labels?: Readonly<Record<string, string | readonly string[]>>;
}

type Fail = (key: string, problem: string) => RedactBenchError;

function keysOf(value: unknown, key: string, allowed: readonly string[], fail: Fail): JsonObject {
  if (!isObject(value)) throw fail(key, "must be an object");
  for (const name of Object.keys(value)) {
    if (!allowed.includes(name)) {
      throw fail(
        key === "" ? name : `${key}.${name}`,
        `is not a config key; ${key === "" ? "the keys" : `the keys of "${key}"`} are ${allowed.join(", ")}`,
      );
    }
  }
  return value;
}

function text(value: unknown, key: string, fail: Fail): string {
  if (typeof value !== "string" || value === "")
    throw fail(key, "must be a string that is not empty");
  return value;
}

function ratio(value: unknown, key: string, fail: Fail): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
    throw fail(key, "must be a number from 0 to 1, such as 0.95");
  }
  return value;
}

function least(value: unknown, key: string, fail: Fail): { min?: number } {
  const { min } = keysOf(value, key, ["min"], fail);
  return min === undefined ? {} : { min: ratio(min, `${key}.min`, fail) };
}

function most(value: unknown, key: string, fail: Fail): { max?: number } {
  const { max } = keysOf(value, key, ["max"], fail);
  return max === undefined ? {} : { max: ratio(max, `${key}.max`, fail) };
}

function readRedactor(value: unknown, fail: Fail): RedactorConfig {
  const key = "redactor";
  const holder = keysOf(value, key, ["builtin", "adapter", "command", "options"], fail);
  const ways = (["builtin", "adapter", "command"] as const).filter(
    (way) => holder[way] !== undefined,
  );
  const [way] = ways;
  if (way === undefined || ways.length > 1) {
    throw fail(key, 'must have exactly one of "builtin", "adapter" and "command"');
  }
  if (way === "command") {
    const argv = holder.command;
    if (holder.options !== undefined) {
      throw fail(
        "redactor.options",
        "configures a built-in or an adapter; pass a command's options in its argument list",
      );
    }
    if (
      !Array.isArray(argv) ||
      argv.length === 0 ||
      !argv.every((item) => typeof item === "string" && item !== "")
    ) {
      throw fail("redactor.command", "must be a list of strings: the program, then its arguments");
    }
    return { command: argv as string[] };
  }
  const options = holder.options ?? {};
  if (!isObject(options)) throw fail("redactor.options", "must be an object");
  const name = text(holder[way], `redactor.${way}`, fail);
  return way === "builtin" ? { builtin: name, options } : { adapter: name, options };
}

function readScope(value: unknown, fail: Fail): NonNullable<Config["scope"]> {
  const { types } = keysOf(value, "scope", ["types"], fail);
  if (types === undefined) return {};
  if (
    !Array.isArray(types) ||
    types.length === 0 ||
    !types.every((type) => typeof type === "string" && type !== "")
  ) {
    throw fail("scope.types", "must be a list of at least one type name");
  }
  return { types: types as string[] };
}

function readGate(value: unknown, fail: Fail): GateConfig {
  const gate = keysOf(
    value,
    "gate",
    ["recall", "precision", "overRedaction", "decoyHitRate", "maxErrors", "baseline", "tolerance"],
    fail,
  );
  const read: {
    recall?: { min?: number; byType?: Record<string, number> };
    precision?: { min?: number };
    overRedaction?: { max?: number };
    decoyHitRate?: { max?: number };
    maxErrors?: number;
    baseline?: string;
    tolerance?: number;
  } = {};
  if (gate.recall !== undefined) {
    const recall = keysOf(gate.recall, "gate.recall", ["min", "byType"], fail);
    read.recall = {};
    if (recall.min !== undefined) read.recall.min = ratio(recall.min, "gate.recall.min", fail);
    if (recall.byType !== undefined) {
      if (!isObject(recall.byType)) throw fail("gate.recall.byType", "must be an object");
      read.recall.byType = Object.fromEntries(
        Object.entries(recall.byType).map(([type, min]) => [
          type,
          ratio(min, `gate.recall.byType.${type}`, fail),
        ]),
      );
    }
  }
  if (gate.precision !== undefined) {
    read.precision = least(gate.precision, "gate.precision", fail);
  }
  if (gate.overRedaction !== undefined) {
    read.overRedaction = most(gate.overRedaction, "gate.overRedaction", fail);
  }
  if (gate.decoyHitRate !== undefined) {
    read.decoyHitRate = most(gate.decoyHitRate, "gate.decoyHitRate", fail);
  }
  if (gate.maxErrors !== undefined) {
    if (!Number.isInteger(gate.maxErrors) || (gate.maxErrors as number) < 0) {
      throw fail("gate.maxErrors", "must be a whole number, zero or more");
    }
    read.maxErrors = gate.maxErrors as number;
  }
  if (gate.baseline !== undefined) read.baseline = text(gate.baseline, "gate.baseline", fail);
  if (gate.tolerance !== undefined) read.tolerance = ratio(gate.tolerance, "gate.tolerance", fail);
  return read;
}

function readLabels(value: unknown, fail: Fail): NonNullable<Config["labels"]> {
  if (!isObject(value)) throw fail("labels", "must be an object of labels and the types they mean");
  const named = (item: unknown) => typeof item === "string" && item !== "";
  for (const [label, meant] of Object.entries(value)) {
    if (!(named(meant) || (Array.isArray(meant) && meant.every(named)))) {
      throw fail(
        `labels.${label}`,
        "must be a type name, or a list of type names, which may be empty",
      );
    }
  }
  // Built with fromEntries, so that a label such as "__proto__" stays an ordinary key.
  return Object.fromEntries(Object.entries(value)) as Record<string, string | string[]>;
}

const TOP_KEYS = ["corpus", "redactor", "out", "scope", "gate", "labels"] as const;

/**
 * Reads a config file. Throws a `config` error that names the file, the key and what the
 * key must hold; an unknown key is named with the keys that exist beside it.
 */
export function parseConfig(source: string, path: string): Config {
  const whole = (problem: string) =>
    new RedactBenchError(
      "config",
      `The config ${path} ${problem}; write it as a JSON object with the keys ${TOP_KEYS.join(", ")}.`,
    );
  const fail: Fail = (key, problem) =>
    new RedactBenchError("config", `The config ${path} has a problem at "${key}": it ${problem}.`);
  const parsed = parseJson(source);
  if (parsed === undefined) throw whole("is not JSON");
  if (!isObject(parsed.value)) throw whole("is not a JSON object");
  const top = keysOf(parsed.value, "", TOP_KEYS, fail);
  return {
    ...(top.corpus === undefined ? {} : { corpus: text(top.corpus, "corpus", fail) }),
    ...(top.redactor === undefined ? {} : { redactor: readRedactor(top.redactor, fail) }),
    ...(top.out === undefined ? {} : { out: text(top.out, "out", fail) }),
    ...(top.scope === undefined ? {} : { scope: readScope(top.scope, fail) }),
    ...(top.gate === undefined ? {} : { gate: readGate(top.gate, fail) }),
    ...(top.labels === undefined ? {} : { labels: readLabels(top.labels, fail) }),
  };
}
