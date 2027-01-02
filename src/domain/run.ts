// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// A run in memory (docs/reference/reports.md): what run.json says, and one prediction per document.

import { RedactBenchError } from "./errors.js";
import { isObject, type JsonObject, jsonLines, parseJson } from "./json.js";
import type { Span } from "./spans.js";
import { isOffsetUnit, type OffsetUnit } from "./text.js";

/** The run format this version reads and writes. */
export const RUN_FORMAT = 1;

/** Why a document has no spans (docs/reference/redactors.md). */
export const ERROR_KINDS = [
  "redactor-error",
  "timeout",
  "crashed",
  "protocol",
  "malformed-span",
  "unalignable",
  "length-mismatch",
  "sentinel-in-text",
] as const;
/** One of {@link ERROR_KINDS}. */
export type ErrorKind = (typeof ERROR_KINDS)[number];

/** How a redactor was started. */
export const REDACTOR_KINDS = ["builtin", "adapter", "command"] as const;
/** One of {@link REDACTOR_KINDS}. */
export type RedactorKind = (typeof REDACTOR_KINDS)[number];

/** The mode a run's results came in. */
export const RUN_MODES = ["spans", "redacted", "masked", "diff", "mixed", "none"] as const;
/** One of {@link RUN_MODES}. */
export type RunMode = (typeof RUN_MODES)[number];

/** A span a redactor would remove. Its label never changes what it covers; label agreement reads it. */
export interface PredictedSpan extends Span {
  readonly label?: string;
}

/** What a redactor answered for one document: spans in code points, or an error. */
export type Prediction =
  | { readonly id: string; readonly spans: readonly PredictedSpan[] }
  | { readonly id: string; readonly error: ErrorKind; readonly message: string };

/** One redactor's predictions for one corpus. */
export interface Run {
  readonly format: number;
  readonly corpus: { readonly name: string; readonly digest: string };
  readonly redactor: {
    readonly name: string;
    readonly version: string | null;
    readonly kind: RedactorKind;
    readonly options: Readonly<Record<string, unknown>>;
    readonly offsets: OffsetUnit;
    readonly mode: RunMode;
  };
  readonly documents: number;
  readonly errors: number;
  readonly timing: { readonly totalMs: number; readonly p50Ms: number; readonly p95Ms: number };
  /** How many copies of the redactor ran at once, when more than one did. */
  readonly concurrency?: number;
  readonly environment: {
    readonly node: string;
    readonly platform: string;
    readonly arch: string;
  };
  /** The only wall-clock value of a run, as an ISO 8601 string. */
  readonly startedAt: string;
  /** One per document, in corpus order. */
  readonly predictions: readonly Prediction[];
}

/** The files of a run directory as text. */
export interface RunSource {
  readonly run: string;
  readonly predictions: string;
}

function invalid(message: string): RedactBenchError {
  return new RedactBenchError("invalid-run", message);
}

function oneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

function quoted(values: readonly string[]): string {
  return values.map((value) => `"${value}"`).join(", ");
}

function numbers<K extends string>(
  raw: unknown,
  at: string,
  keys: readonly K[],
): Record<K, number> {
  const found = {} as Record<K, number>;
  for (const key of keys) {
    const value = isObject(raw) ? raw[key] : undefined;
    if (typeof value !== "number" || value < 0) {
      throw invalid(
        `run.json: "${at}.${key}" must be a number, zero or more; run the redactor again.`,
      );
    }
    found[key] = value;
  }
  return found;
}

function strings<K extends string>(
  raw: unknown,
  at: string,
  keys: readonly K[],
): Record<K, string> {
  const found = {} as Record<K, string>;
  for (const key of keys) {
    const value = isObject(raw) ? raw[key] : undefined;
    if (typeof value !== "string" || value === "") {
      throw invalid(`run.json: "${at}.${key}" must be a non-empty string; run the redactor again.`);
    }
    found[key] = value;
  }
  return found;
}

/**
 * Parses `run.json` and `predictions.jsonl`. Throws an `invalid-run` error that names the
 * file, the field or line, and the fix.
 */
export function parseRun(source: RunSource): Run {
  const parsed = parseJson(source.run);
  if (parsed === undefined || !isObject(parsed.value)) {
    throw invalid("run.json is not a JSON object; run the redactor again to write it.");
  }
  const raw = parsed.value;
  if (raw.format !== RUN_FORMAT) {
    throw invalid(
      `run.json has "format" ${JSON.stringify(raw.format)}; this version reads format ${RUN_FORMAT}, so run the redactor again with this version.`,
    );
  }
  const corpus = strings(raw.corpus, "corpus", ["name", "digest"]);
  const redactor = isObject(raw.redactor) ? raw.redactor : {};
  const { name } = strings(redactor, "redactor", ["name"]);
  const { version, kind, options, offsets, mode } = redactor;
  if (version !== undefined && version !== null && typeof version !== "string") {
    throw invalid('run.json: "redactor.version" must be a string or null; correct it.');
  }
  if (!oneOf(REDACTOR_KINDS, kind)) {
    throw invalid(`run.json: "redactor.kind" must be one of ${quoted(REDACTOR_KINDS)}.`);
  }
  if (options !== undefined && !isObject(options)) {
    throw invalid('run.json: "redactor.options" must be an object; use {} for no options.');
  }
  if (!isOffsetUnit(offsets)) {
    throw invalid('run.json: "redactor.offsets" must be "codepoint", "utf16" or "utf8".');
  }
  if (!oneOf(RUN_MODES, mode)) {
    throw invalid(`run.json: "redactor.mode" must be one of ${quoted(RUN_MODES)}.`);
  }
  const counts = numbers(raw, "run", ["documents", "errors"]);
  const timing = numbers(raw.timing, "timing", ["totalMs", "p50Ms", "p95Ms"]);
  const { concurrency } = raw;
  if (
    concurrency !== undefined &&
    (typeof concurrency !== "number" || !Number.isInteger(concurrency) || concurrency < 2)
  ) {
    throw invalid(
      'run.json: "concurrency" must be a whole number above 1; leave it out for one copy.',
    );
  }
  const environment = strings(raw.environment, "environment", ["node", "platform", "arch"]);
  const { startedAt } = strings(raw, "run", ["startedAt"]);

  return {
    format: RUN_FORMAT,
    corpus,
    redactor: { name, version: version ?? null, kind, options: options ?? {}, offsets, mode },
    documents: counts.documents,
    errors: counts.errors,
    timing,
    ...(concurrency === undefined ? {} : { concurrency }),
    environment,
    startedAt,
    predictions: jsonLines(source.predictions).map(({ number, line }) =>
      parsePrediction(line, number),
    ),
  };
}

function parsePrediction(line: string, number: number): Prediction {
  const at = `Line ${number} of predictions.jsonl`;
  const parsed = parseJson(line);
  if (parsed === undefined || !isObject(parsed.value)) {
    throw invalid(
      `${at} is not a JSON object; write one prediction per line, with no blank lines.`,
    );
  }
  const raw = parsed.value;
  if (typeof raw.id !== "string" || raw.id === "") {
    throw invalid(`${at}: "id" must be a non-empty string.`);
  }
  const id = raw.id;
  const hasSpans = raw.spans !== undefined;
  const hasError = raw.error !== undefined;
  if (hasSpans === hasError) {
    throw invalid(`${at} (document "${id}") must carry exactly one of "spans" and "error".`);
  }
  if (hasError) {
    if (!oneOf(ERROR_KINDS, raw.error)) {
      throw invalid(`${at} (document "${id}"): "error" must be one of ${quoted(ERROR_KINDS)}.`);
    }
    return { id, error: raw.error, message: typeof raw.message === "string" ? raw.message : "" };
  }
  if (!Array.isArray(raw.spans)) {
    throw invalid(`${at} (document "${id}"): "spans" must be an array of {start, end}.`);
  }
  const spans = (raw.spans as unknown[]).map((item) => parseSpan(item, at, id));
  return { id, spans };
}

function parseSpan(item: unknown, at: string, id: string): PredictedSpan {
  const raw: JsonObject = isObject(item) ? item : {};
  const { start, end, label } = raw;
  if (typeof start !== "number" || typeof end !== "number") {
    throw invalid(`${at} (document "${id}"): every span must be {start, end} numbers.`);
  }
  if (label !== undefined && typeof label !== "string") {
    throw invalid(`${at} (document "${id}"): a span "label" must be a string.`);
  }
  return { start, end, ...(label === undefined ? {} : { label }) };
}
