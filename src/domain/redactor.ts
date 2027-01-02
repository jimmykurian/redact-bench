// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The redactor interface (docs/reference/redactors.md), the three result modes (docs/reference/redactors.md) and the step that
// turns any of them into code point spans. No message here carries text or a value.

import { alignDiff, MAX_UNPAIRED_WORDS } from "./diff-alignment.js";
import type { RedactorReady } from "./protocol.js";
import type { ErrorKind, PredictedSpan } from "./run.js";
import { compareSpans, type Span, type SpanProblem, toCodePointSpans } from "./spans.js";
import { codePoints, isOffsetUnit, type OffsetUnit } from "./text.js";

/** A redactor that runs in this process. */
export interface Redactor {
  readonly name: string;
  readonly version?: string;
  /** The unit of the spans it returns. `"utf16"` when absent. */
  readonly offsets?: OffsetUnit;
  init?(): void | Promise<void>;
  redact(text: string): RedactorResult | Promise<RedactorResult>;
  close?(): void | Promise<void>;
}

/**
 * What a redactor answers for one document, in one of three modes (docs/reference/redactors.md).
 * A `sentinel` of `null` says that none could be set, and asks for the diff
 * (docs/reference/diff-alignment.md).
 */
export type RedactorResult =
  | { spans: { start: number; end: number; label?: string }[] }
  | { redacted: string; sentinel: string | null }
  | { masked: string };

const MODE_FIELDS = ["spans", "redacted", "masked"] as const;
/** The mode a result came in. `diff` is `redacted` with a `null` sentinel. */
export type ResultMode = (typeof MODE_FIELDS)[number] | "diff";

/** The unit of an in-process redactor that does not declare one. */
export const DEFAULT_OFFSETS: OffsetUnit = "utf16";

/** A result that has the shape of one mode, or why it has not. */
export type ReadResult =
  | { readonly ok: true; readonly mode: ResultMode; readonly result: RedactorResult }
  | {
      readonly ok: false;
      readonly error: Extract<ErrorKind, "protocol" | "malformed-span">;
      readonly message: string;
    };

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks the shape of a value a redactor answered with. A result with none or several
 * modes is a `protocol` error; a span that is not `{start, end}` numbers is a
 * `malformed-span`.
 */
export function readResult(raw: unknown): ReadResult {
  if (!isRecord(raw)) {
    return { ok: false, error: "protocol", message: "The result is not an object." };
  }
  const modes = MODE_FIELDS.filter((mode) => raw[mode] !== undefined);
  const [mode] = modes;
  if (mode === undefined || modes.length > 1) {
    return {
      ok: false,
      error: "protocol",
      message: `The result carries ${modes.length === 0 ? "none" : "several"} of "spans", "redacted" and "masked"; it must carry exactly one.`,
    };
  }
  if (mode === "masked") {
    return typeof raw.masked === "string"
      ? { ok: true, mode, result: { masked: raw.masked } }
      : { ok: false, error: "protocol", message: 'The result\'s "masked" is not a string.' };
  }
  if (mode === "redacted") {
    if (typeof raw.redacted === "string" && raw.sentinel === null) {
      return { ok: true, mode: "diff", result: { redacted: raw.redacted, sentinel: null } };
    }
    return typeof raw.redacted === "string" &&
      typeof raw.sentinel === "string" &&
      raw.sentinel !== ""
      ? { ok: true, mode, result: { redacted: raw.redacted, sentinel: raw.sentinel } }
      : {
          ok: false,
          error: "protocol",
          message:
            'A "redacted" result needs a string "redacted", and a "sentinel" that is a non-empty string, or null when it cannot be set.',
        };
  }
  if (!Array.isArray(raw.spans)) {
    return { ok: false, error: "protocol", message: 'The result\'s "spans" is not an array.' };
  }
  const spans: { start: number; end: number; label?: string }[] = [];
  for (const [index, item] of (raw.spans as unknown[]).entries()) {
    const span = isRecord(item) ? item : {};
    const { start, end, label } = span;
    if (typeof start !== "number" || typeof end !== "number") {
      return {
        ok: false,
        error: "malformed-span",
        message: `Span ${index + 1} is not {start, end} with two numbers.`,
      };
    }
    spans.push({ start, end, ...(typeof label === "string" ? { label } : {}) });
  }
  return { ok: true, mode, result: { spans } };
}

/** The spans of one result in code points, or the error the document ends in. */
export type ResolvedResult =
  | { readonly ok: true; readonly spans: PredictedSpan[] }
  | { readonly ok: false; readonly error: ErrorKind; readonly message: string };

const PROBLEMS: Record<SpanProblem, string> = {
  "not-an-integer": "has an offset that is not a whole number",
  reversed: "ends before it starts",
  "out-of-range": "lies outside the text",
  "inside-a-character": "starts or ends inside a character",
};

/**
 * Turns one result into code point spans on `text`, sorted by start then end. `unit` is
 * the unit the redactor declared, and applies to `spans` mode only.
 */
export function resolveResult(
  text: string,
  result: RedactorResult,
  unit: OffsetUnit,
): ResolvedResult {
  if ("spans" in result) {
    const converted = toCodePointSpans<PredictedSpan>(text, result.spans, unit);
    if (!converted.ok) {
      return {
        ok: false,
        error: "malformed-span",
        message: `Span ${converted.index + 1} ${PROBLEMS[converted.problem]}, read in the declared unit "${unit}".`,
      };
    }
    return { ok: true, spans: converted.spans.sort(compareSpans) };
  }
  if ("redacted" in result) {
    if (result.sentinel === null) {
      const spans = alignDiff(text, result.redacted);
      return spans === undefined
        ? {
            ok: false,
            error: "unalignable",
            message: `The redacted output cannot be compared with the text: it keeps none of its words, or more than ${MAX_UNPAIRED_WORDS} words differ.`,
          }
        : { ok: true, spans };
    }
    if (text.includes(result.sentinel)) {
      return {
        ok: false,
        error: "sentinel-in-text",
        message: "The declared sentinel occurs in the document; choose one that cannot.",
      };
    }
    const aligned = alignRedacted(text, result.redacted, result.sentinel);
    const converted = aligned === undefined ? undefined : toCodePointSpans(text, aligned, "utf16");
    if (converted === undefined || !converted.ok) {
      return {
        ok: false,
        error: "unalignable",
        message:
          "The redacted output cannot be aligned with the text: outside the sentinels it must repeat the text exactly.",
      };
    }
    return { ok: true, spans: converted.spans };
  }
  const spans = alignMasked(text, result.masked);
  if (spans === undefined) {
    return {
      ok: false,
      error: "length-mismatch",
      message: `The masked output is ${codePoints(result.masked).length} code points long and the text is ${codePoints(text).length}; they must be the same length.`,
    };
  }
  return { ok: true, spans };
}

/**
 * Recovers the removed stretches of a `redacted` result (docs/reference/redactors.md), as spans in UTF-16
 * units, or `undefined` when the output cannot be aligned. The output is split on the
 * sentinel into kept pieces: the first must be a prefix of the text and the last a
 * suffix, and each piece between is matched at its leftmost position that leaves a
 * non-empty gap before it. The gaps are the spans.
 */
export function alignRedacted(
  text: string,
  redacted: string,
  sentinel: string,
): Span[] | undefined {
  const pieces = redacted.split(sentinel);
  const first = pieces[0] ?? "";
  if (pieces.length === 1) return first === text ? [] : undefined;
  if (!text.startsWith(first)) return undefined;
  const spans: Span[] = [];
  let position = first.length;
  for (let index = 1; index < pieces.length - 1; index += 1) {
    // The gap is at least one character, which is two units for an astral one.
    const from = position + ((text.codePointAt(position) ?? 0) > 0xffff ? 2 : 1);
    const found = text.indexOf(pieces[index] ?? "", from);
    if (found < from) return undefined;
    spans.push({ start: position, end: found });
    position = found + (pieces[index] ?? "").length;
  }
  const last = pieces[pieces.length - 1] ?? "";
  const start = text.length - last.length;
  if (start <= position || !text.endsWith(last)) return undefined;
  spans.push({ start: position, end: start });
  return spans;
}

/**
 * The spans of a `masked` result in code points: every run of positions whose character
 * changed. `undefined` when the output is not as long as the text.
 */
export function alignMasked(text: string, masked: string): Span[] | undefined {
  const before = codePoints(text);
  const after = codePoints(masked);
  if (before.length !== after.length) return undefined;
  const spans: Span[] = [];
  let start = -1;
  for (let position = 0; position <= before.length; position += 1) {
    const changed = position < before.length && before[position] !== after[position];
    if (changed && start === -1) start = position;
    if (!changed && start !== -1) {
      spans.push({ start, end: position });
      start = -1;
    }
  }
  return spans;
}

/** Puts `sentinel` over each span of a text: the inverse of {@link alignRedacted}. */
export function applySentinel(text: string, spans: readonly Span[], sentinel: string): string {
  let output = "";
  let position = 0;
  for (const span of spans) {
    output += text.slice(position, span.start) + sentinel;
    position = span.end;
  }
  return output + text.slice(position);
}

/** What a redactor object declares, or what is wrong with it. */
export type DescribedRedactor =
  | { readonly ok: true; readonly ready: RedactorReady }
  | { readonly ok: false; readonly message: string };

/** Checks that a value is a {@link Redactor} and reads its name, version and unit. */
export function describeRedactor(value: unknown): DescribedRedactor {
  if (!isRecord(value) || typeof value.redact !== "function") {
    return { ok: false, message: 'must be an object with a "redact" function.' };
  }
  const { name, version, offsets } = value;
  if (typeof name !== "string" || name === "") {
    return { ok: false, message: 'must have a non-empty string "name".' };
  }
  if (offsets !== undefined && !isOffsetUnit(offsets)) {
    return {
      ok: false,
      message: `"${name}" declares "offsets" that is not "codepoint", "utf16" or "utf8".`,
    };
  }
  return {
    ok: true,
    ready: {
      name,
      version: typeof version === "string" && version !== "" ? version : null,
      offsets: offsets ?? DEFAULT_OFFSETS,
    },
  };
}
