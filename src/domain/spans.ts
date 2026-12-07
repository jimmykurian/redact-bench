// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Spans and sets of spans (docs/reference/corpus-format.md). A span is half-open, [start, end), in code points
// unless a function says otherwise.

import { boundaries, type OffsetUnit, toCodePointOffset } from "./text.js";

/** A half-open stretch of text, `[start, end)`. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/** Why a span cannot be placed on a text. */
export type SpanProblem = "not-an-integer" | "reversed" | "out-of-range" | "inside-a-character";

/** The spans of a text in code points, or the first span that cannot be placed. */
export type ConvertedSpans<T extends Span> =
  | { readonly ok: true; readonly spans: T[] }
  | { readonly ok: false; readonly index: number; readonly problem: SpanProblem };

/** Orders spans by start, then by end. */
export function compareSpans(a: Span, b: Span): number {
  return a.start - b.start || a.end - b.end;
}

/**
 * Converts spans declared in `unit` to code point spans on `text`, keeping any other
 * field of each span. A zero-length span is dropped. A span that is reversed, lies
 * outside the text or starts or ends inside a character stops the conversion.
 */
export function toCodePointSpans<T extends Span>(
  text: string,
  spans: readonly T[],
  unit: OffsetUnit,
): ConvertedSpans<T> {
  const table = boundaries(text, unit);
  const limit = table[table.length - 1] ?? 0;
  const converted: T[] = [];
  for (const [index, span] of spans.entries()) {
    const problem = spanProblem(span, table, limit);
    if (problem !== undefined) return { ok: false, index, problem };
    const start = toCodePointOffset(table, span.start) ?? 0;
    const end = toCodePointOffset(table, span.end) ?? 0;
    if (start < end) converted.push({ ...span, start, end });
  }
  return { ok: true, spans: converted };
}

function spanProblem(span: Span, table: readonly number[], limit: number): SpanProblem | undefined {
  if (!Number.isInteger(span.start) || !Number.isInteger(span.end)) return "not-an-integer";
  if (span.start > span.end) return "reversed";
  if (span.start < 0 || span.end > limit) return "out-of-range";
  if (
    toCodePointOffset(table, span.start) === undefined ||
    toCodePointOffset(table, span.end) === undefined
  ) {
    return "inside-a-character";
  }
  return undefined;
}

/** The union of spans as a sorted list of spans that neither overlap nor touch. */
export function unionSpans(spans: readonly Span[]): Span[] {
  const sorted = spans.filter((span) => span.start < span.end).sort(compareSpans);
  const union: { start: number; end: number }[] = [];
  for (const span of sorted) {
    const last = union[union.length - 1];
    if (last !== undefined && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else union.push({ start: span.start, end: span.end });
  }
  return union;
}

/** Whether two spans share at least one position. */
export function spansOverlap(a: Span, b: Span): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * One flag per position of a text of `length` code points: 1 where any span covers it.
 * Positions outside the text are ignored.
 */
export function coverageMask(length: number, spans: readonly Span[]): Uint8Array {
  const mask = new Uint8Array(length);
  for (const span of spans) {
    mask.fill(1, Math.max(0, span.start), Math.max(0, Math.min(length, span.end)));
  }
  return mask;
}

/** The number of positions inside `spans` where both masks are set. */
export function countCovered(
  spans: readonly Span[],
  mask: Uint8Array,
  significant: Uint8Array,
): number {
  let count = 0;
  for (const span of unionSpans(spans)) {
    for (let position = span.start; position < span.end; position += 1) {
      if (mask[position] === 1 && significant[position] === 1) count += 1;
    }
  }
  return count;
}
