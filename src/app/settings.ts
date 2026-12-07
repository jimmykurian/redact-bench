// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Reads the files a command falls back on: the config (SPEC 11) and the baseline.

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

/** Reads a baseline file. A missing file is an error that says how to record one. */
export async function loadBaseline(path: string, storage: Storage): Promise<Baseline> {
  const bytes = await storage.readFile(path);
  if (bytes === undefined) {
    throw new RedactBenchError(
      "baseline",
      `The baseline ${path} does not exist; record one with "redact-bench baseline --report <report.json> --out ${path}".`,
    );
  }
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

/** The score options, with the baseline the gate names read from its file. */
export async function withBaseline(options: ScoreOptions, storage: Storage): Promise<ScoreOptions> {
  const path = options.gate?.baseline;
  if (path === undefined || options.baseline !== undefined) return options;
  return { ...options, baseline: await loadBaseline(path, storage) };
}
