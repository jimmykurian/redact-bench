// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Text is a sequence of Unicode code points (docs/reference/corpus-format.md). This module counts them, converts
// offsets between the three units, and says which characters are significant.

/** The offset units a corpus or a redactor can declare. */
export const OFFSET_UNITS = ["codepoint", "utf16", "utf8"] as const;

/** One of {@link OFFSET_UNITS}. */
export type OffsetUnit = (typeof OFFSET_UNITS)[number];

/** Whether a value names an offset unit. */
export function isOffsetUnit(value: unknown): value is OffsetUnit {
  return typeof value === "string" && (OFFSET_UNITS as readonly string[]).includes(value);
}

/** The code points of a text, in order. A lone surrogate is one code point. */
export function codePoints(text: string): number[] {
  const points: number[] = [];
  for (let index = 0; index < text.length; ) {
    const point = text.codePointAt(index) ?? 0;
    points.push(point);
    index += point > 0xffff ? 2 : 1;
  }
  return points;
}

/** The length of a text in code points. */
export function codePointLength(text: string): number {
  let length = 0;
  for (let index = 0; index < text.length; length += 1) {
    index += (text.codePointAt(index) ?? 0) > 0xffff ? 2 : 1;
  }
  return length;
}

/** Whether a text holds a surrogate that is not half of a pair. */
export function hasLoneSurrogate(text: string): boolean {
  return codePoints(text).some((point) => point >= 0xd800 && point <= 0xdfff);
}

function utf8Width(point: number): number {
  if (point < 0x80) return 1;
  if (point < 0x800) return 2;
  return point < 0x10000 ? 3 : 4;
}

function width(point: number, unit: OffsetUnit): number {
  if (unit === "codepoint") return 1;
  return unit === "utf16" ? (point > 0xffff ? 2 : 1) : utf8Width(point);
}

/**
 * The boundaries of a text in one unit: entry `i` is the offset, in that unit, at which
 * code point `i` starts, and the last entry is the length of the text in that unit.
 */
export function boundaries(text: string, unit: OffsetUnit): number[] {
  const table = [0];
  let offset = 0;
  for (const point of codePoints(text)) {
    offset += width(point, unit);
    table.push(offset);
  }
  return table;
}

/**
 * The code point offset for an offset in the unit of `table`, or `undefined` when the
 * offset is not an integer, lies outside the text or falls inside a character.
 */
export function toCodePointOffset(table: readonly number[], offset: number): number | undefined {
  if (!Number.isInteger(offset)) return undefined;
  let low = 0;
  let high = table.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const value = table[middle] ?? 0;
    if (value === offset) return middle;
    if (value < offset) low = middle + 1;
    else high = middle - 1;
  }
  return undefined;
}

/**
 * The offset in the unit of `table` for a code point offset, or `undefined` when the
 * offset is not an integer or lies outside the text.
 */
export function fromCodePointOffset(table: readonly number[], offset: number): number | undefined {
  return Number.isInteger(offset) ? table[offset] : undefined;
}

const SIGNIFICANT = /^[\p{L}\p{N}]$/u;

/** Whether one code point is a letter or a digit: the only characters that are counted. */
export function isSignificant(point: number): boolean {
  return SIGNIFICANT.test(String.fromCodePoint(point));
}

/** One flag per code point of the text: 1 where the character is significant. */
export function significantMask(text: string): Uint8Array {
  const points = codePoints(text);
  const mask = new Uint8Array(points.length);
  for (const [index, point] of points.entries()) {
    if (isSignificant(point)) mask[index] = 1;
  }
  return mask;
}
