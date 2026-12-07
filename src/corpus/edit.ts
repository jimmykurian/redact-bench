// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The edit primitive (docs/reference/noise-models.md): one replacement in a text that carries every span
// with it. Positions are code points; the text is held as one string per code point.

/** A stretch of a text under edit. */
export interface Placed {
  start: number;
  end: number;
}

/** A text as code points, and the spans that sit on it. */
export interface Editable<T extends Placed> {
  points: string[];
  spans: T[];
}

/** A text as one string per code point. */
export function toPoints(text: string): string[] {
  return Array.from(text);
}

/**
 * Replaces `[start, end)` with `replacement`. A span before the edit stays, a span after
 * it moves by the change in length, and a span around it grows or shrinks with it. A
 * span that begins or ends strictly inside the replaced stretch is pulled to its edges.
 * An insertion at the very start of a span lands inside it; at its very end, outside.
 */
export function replaceRange<T extends Placed>(
  text: Editable<T>,
  start: number,
  end: number,
  replacement: string,
): void {
  const inserted = toPoints(replacement);
  const shift = inserted.length - (end - start);
  for (const span of text.spans) {
    if (span.start >= end && !(start === end && span.start === start)) span.start += shift;
    else if (span.start > start) span.start = start;
    if (span.end >= end && !(start === end && span.end === start)) span.end += shift;
    else if (span.end > start) span.end = start + inserted.length;
  }
  text.points.splice(start, end - start, ...inserted);
}

/** The text under a span. */
export function textOf(points: readonly string[], span: Placed): string {
  return points.slice(span.start, span.end).join("");
}
