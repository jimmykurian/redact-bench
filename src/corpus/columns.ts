// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The columns noise model (docs/reference/noise-models.md): sets stretches of a text in two
// columns and reads them straight across. It is a layout model applied to finished text, and
// the only one that can cut a value into several spans.

import type { Span } from "../domain/spans.js";
import type { Placed } from "./edit.js";

/** How the rows of two columns are read: on one line, or the left line and then the right. */
export const COLUMN_FORMS = ["side-by-side", "alternating"] as const;
/** One of {@link COLUMN_FORMS}. */
export type ColumnForm = (typeof COLUMN_FORMS)[number];

/** The most characters a line of a column has, unless one word is longer. */
export const COLUMN_WIDTH = 44;
const GAP = "   ";

/** A line of a column: the positions of its characters in the text it came from. */
type Line = readonly number[];

function trimmed(points: readonly string[], line: Line): Line {
  let from = 0;
  let to = line.length;
  while (from < to && points[line[from] ?? 0] === " ") from += 1;
  while (to > from && points[line[to - 1] ?? 0] === " ") to -= 1;
  return line.slice(from, to);
}

/** Wraps one line at spaces, without the spaces at either end of each part. */
function wrapped(points: readonly string[], line: Line): Line[] {
  const parts: Line[] = [];
  let rest = trimmed(points, line);
  while (rest.length > COLUMN_WIDTH) {
    const spaces = rest.flatMap((at, index) => (points[at] === " " ? [index] : []));
    const cut = spaces.filter((index) => index <= COLUMN_WIDTH).at(-1) ?? spaces[0];
    if (cut === undefined) break;
    parts.push(trimmed(points, rest.slice(0, cut)));
    rest = trimmed(points, rest.slice(cut));
  }
  return rest.length === 0 ? parts : [...parts, rest];
}

/** The lines of a stretch, wrapped, without the empty ones. */
function linesOf(points: readonly string[], stretch: Placed): Line[] {
  const lines: number[][] = [[]];
  for (let at = stretch.start; at < stretch.end; at += 1) {
    if (points[at] === "\n") lines.push([]);
    else lines.at(-1)?.push(at);
  }
  return lines.flatMap((line) => wrapped(points, line));
}

/**
 * How many lines go in the left column: half of them, or as near to half as leaves every
 * value in one column, with at least two lines on the left and one on the right.
 */
function leftLines(lines: readonly Line[], marks: readonly Placed[]): number {
  const half = Math.ceil(lines.length / 2);
  const cuts = (at: number) => {
    const last = lines[at - 1]?.at(-1) ?? 0;
    const next = lines[at]?.[0] ?? 0;
    return marks.some((mark) => mark.start <= last && mark.end > next);
  };
  let best: number | undefined;
  for (let at = 2; at < lines.length; at += 1) {
    if (cuts(at)) continue;
    if (best === undefined || Math.abs(at - half) <= Math.abs(best - half)) best = at;
  }
  if (best === undefined) throw new Error("A stretch in columns needs three lines of its own.");
  return best;
}

/** A text read across its columns, and the spans of each mark, in the order of the marks. */
export interface Interleaved {
  readonly points: string[];
  readonly spans: Span[][];
}

/**
 * Sets each stretch of a text in two columns and reads it across. A mark gets one span for
 * each piece of it; pieces with only white space between them are one span.
 */
export function interleave(
  points: readonly string[],
  marks: readonly Placed[],
  stretches: readonly Placed[],
  form: ColumnForm,
): Interleaved {
  const made: string[] = [];
  // Where each character went, by where it was. Dropped white space went nowhere.
  const moved = new Map<number, number>();
  const copy = (at: number) => {
    moved.set(at, made.length);
    made.push(points[at] ?? "");
  };
  let done = 0;
  for (const stretch of stretches) {
    for (; done < stretch.start; done += 1) copy(done);
    const lines = linesOf(points, stretch);
    const left = leftLines(lines, marks);
    const rows = Math.max(left, lines.length - left);
    for (let row = 0; row < rows; row += 1) {
      const pair = [row < left ? lines[row] : undefined, lines[left + row]].filter(
        (line) => line !== undefined,
      );
      if (row > 0) made.push("\n");
      for (const [index, line] of pair.entries()) {
        if (index > 0) made.push(...(form === "side-by-side" ? GAP : "\n"));
        for (const at of line) copy(at);
      }
    }
    done = stretch.end;
  }
  for (; done < points.length; done += 1) copy(done);

  const spans = marks.map((mark) => {
    const pieces: { start: number; end: number }[] = [];
    for (let at = mark.start; at < mark.end; at += 1) {
      const to = moved.get(at);
      if (to === undefined) continue;
      const piece = pieces.at(-1);
      const joined =
        piece !== undefined && made.slice(piece.end, to).every((character) => /\s/.test(character));
      if (piece !== undefined && joined) piece.end = to + 1;
      else pieces.push({ start: to, end: to + 1 });
    }
    return pieces;
  });
  return { points: made, spans };
}
