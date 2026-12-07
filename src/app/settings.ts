// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Reads the files a command falls back on: the config (docs/reference/gate.md) and the baseline.

import { type Baseline, parseBaseline } from "../domain/baseline.js";
import { type Config, DEFAULT_CONFIG_FILE, parseConfig } from "../domain/config.js";
import { RedactBenchError } from "../domain/errors.js";
import type { ScoreOptions } from "../domain/scoring.js";
import type { Storage } from "./ports.js";

function decode(bytes: Uint8Array, refuse: () => RedactBenchError): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw refuse();
  }
}

/**
 * Reads the config. With no path it reads `redact-bench.config.json` in the current
 * directory, and a missing file is an empty config. A path that names no file is an error.
 */
export async function loadConfig(path: string | undefined, storage: Storage): Promise<Config> {
  const file = path ?? DEFAULT_CONFIG_FILE;
  const bytes = await storage.readFile(file);
  if (bytes === undefined) {
    if (path === undefined) return {};
    throw new RedactBenchError(
      "config",
      `Cannot read the config ${path}: there is no such file; check the path given to --config.`,
    );
  }
  const text = decode(
    bytes,
    () =>
      new RedactBenchError("config", `The config ${file} is not valid UTF-8; save it as UTF-8.`),
  );
  return parseConfig(text, file);
}

/**
 * Reads a baseline file, or resolves to `undefined` when there is no such file. A file
 * that is there and is not a baseline is an error.
 */
export async function loadBaseline(path: string, storage: Storage): Promise<Baseline | undefined> {
  const bytes = await storage.readFile(path);
  if (bytes === undefined) return undefined;
  const text = decode(
    bytes,
    () =>
      new RedactBenchError(
        "baseline",
        `The baseline ${path} is not valid UTF-8; record it again with "redact-bench baseline --report <report.json> --allow-regression".`,
      ),
  );
  return parseBaseline(text, path);
}

/** Score options with the gate's baseline read from its file. */
export interface Gated {
  readonly options: ScoreOptions;
  /** The baseline file the gate names, when that file does not exist. */
  readonly missingBaseline?: string;
}

/**
 * Reads the baseline the gate names. A file that does not exist is reported, not thrown:
 * the caller scores first and writes the report, so that there is something to record a
 * baseline from, and then fails with {@link missingBaselineError}.
 */
export async function withBaseline(options: ScoreOptions, storage: Storage): Promise<Gated> {
  const path = options.gate?.baseline;
  if (path === undefined || options.baseline !== undefined) return { options };
  const baseline = await loadBaseline(path, storage);
  return baseline === undefined
    ? { options, missingBaseline: path }
    : { options: { ...options, baseline } };
}

/**
 * The error for a configured baseline that does not exist (docs/reference/gate.md). `reportDir` is where
 * the report was written, when it was.
 */
export function missingBaselineError(
  path: string,
  reportDir: string | undefined,
): RedactBenchError {
  const command = `redact-bench baseline --report ${reportDir ?? "DIR"}/report.json --out ${path}`;
  return new RedactBenchError(
    "baseline",
    reportDir === undefined
      ? `The baseline ${path} does not exist, so the gate has nothing to compare with; write a report with --out DIR, then record it with "${command}".`
      : `The baseline ${path} does not exist, so the gate has nothing to compare with; the report is written, so record it with "${command}".`,
  );
}
