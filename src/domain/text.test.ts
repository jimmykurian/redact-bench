// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  boundaries,
  codePointLength,
  codePoints,
  fromCodePointOffset,
  hasLoneSurrogate,
  isOffsetUnit,
  isSignificant,
  OFFSET_UNITS,
  significantMask,
  toCodePointOffset,
} from "./text.js";

// The text of docs/reference/corpus-format.md: an astral character, a space, then `SSN 536-48-1297`.
const ASTRAL = "\u{1F600} SSN 536-48-1297";

describe("code points", () => {
  it.each([
    { name: "empty text", text: "", length: 0 },
    { name: "ASCII", text: "Jane Doe", length: 8 },
    { name: "an astral character", text: ASTRAL, length: 17 },
    { name: "a combining mark", text: "é", length: 2 },
    { name: "a lone surrogate", text: "a\ud83d", length: 2 },
  ])("counts $name", ({ text, length }) => {
    // Act
    const counted = codePointLength(text);

    // Assert
    expect(counted).toBe(length);
    expect(codePoints(text)).toHaveLength(length);
  });

  it.each([
    { name: "a pair", text: ASTRAL, lone: false },
    { name: "a high surrogate alone", text: "a\ud83d", lone: true },
    { name: "a low surrogate alone", text: "\ude00a", lone: true },
  ])("finds a lone surrogate in $name: $lone", ({ text, lone }) => {
    // Act
    const found = hasLoneSurrogate(text);

    // Assert
    expect(found).toBe(lone);
  });
});

describe("offset units", () => {
  it.each([
    { unit: "codepoint", start: 6, end: 17 },
    { unit: "utf16", start: 7, end: 18 },
    { unit: "utf8", start: 9, end: 20 },
  ] as const)(
    "places the SSN of docs/reference/corpus-format.md at [$start, $end) in $unit",
    ({ unit, start, end }) => {
      // Arrange
      const table = boundaries(ASTRAL, unit);

      // Act
      const converted = [toCodePointOffset(table, start), toCodePointOffset(table, end)];

      // Assert
      expect(converted).toEqual([6, 17]);
      expect(fromCodePointOffset(table, 6)).toBe(start);
      expect(fromCodePointOffset(table, 17)).toBe(end);
    },
  );

  it.each([
    { name: "inside the surrogate pair", unit: "utf16", offset: 1 },
    { name: "inside the UTF-8 sequence", unit: "utf8", offset: 2 },
    { name: "before the text", unit: "codepoint", offset: -1 },
    { name: "past the text", unit: "codepoint", offset: 18 },
    { name: "a fraction", unit: "codepoint", offset: 1.5 },
    { name: "not a number", unit: "codepoint", offset: Number.NaN },
  ] as const)("rejects an offset $name", ({ unit, offset }) => {
    // Arrange
    const table = boundaries(ASTRAL, unit);

    // Act
    const converted = toCodePointOffset(table, offset);

    // Assert
    expect(converted).toBeUndefined();
  });

  it("knows the three unit names and nothing else", () => {
    // Assert
    expect(OFFSET_UNITS.every(isOffsetUnit)).toBe(true);
    expect(isOffsetUnit("utf32")).toBe(false);
    expect(isOffsetUnit(16)).toBe(false);
  });

  it("round-trips every boundary of any text in every unit", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), fc.constantFrom(...OFFSET_UNITS), (text, unit) => {
        // Arrange
        const table = boundaries(text, unit);

        // Act and Assert
        for (let offset = 0; offset <= codePointLength(text); offset += 1) {
          const there = fromCodePointOffset(table, offset);
          expect(there).toBeDefined();
          expect(toCodePointOffset(table, there ?? -1)).toBe(offset);
        }
      }),
    );
  });

  it("agrees with the platform on the length in UTF-16 and UTF-8", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (text) => {
        // Arrange: well-formed text only; a lone surrogate has no UTF-8 form.
        fc.pre(!hasLoneSurrogate(text));

        // Act
        const utf16 = boundaries(text, "utf16").at(-1);
        const utf8 = boundaries(text, "utf8").at(-1);

        // Assert
        expect(utf16).toBe(text.length);
        expect(utf8).toBe(new TextEncoder().encode(text).length);
      }),
    );
  });

  it("rejects every offset that is not a boundary", () => {
    fc.assert(
      fc.property(
        fc.string({ unit: "binary" }),
        fc.constantFrom(...OFFSET_UNITS),
        fc.integer({ min: -5, max: 400 }),
        (text, unit, offset) => {
          // Arrange
          const table = boundaries(text, unit);

          // Act
          const converted = toCodePointOffset(table, offset);

          // Assert
          expect(converted !== undefined).toBe(table.includes(offset));
        },
      ),
    );
  });
});

describe("significant characters", () => {
  it.each([
    { name: "a letter", char: "J", significant: true },
    { name: "a digit", char: "5", significant: true },
    { name: "a letter with a diacritic", char: "é", significant: true },
    { name: "a ligature", char: "ﬁ", significant: true },
    { name: "a space", char: " ", significant: false },
    { name: "a hyphen", char: "-", significant: false },
    { name: "a parenthesis", char: "(", significant: false },
    { name: "a newline", char: "\n", significant: false },
    { name: "a currency sign", char: "$", significant: false },
    { name: "an emoji", char: "\u{1F600}", significant: false },
    { name: "a combining mark", char: "́", significant: false },
  ])("says $name is significant: $significant", ({ char, significant }) => {
    // Act
    const result = isSignificant(char.codePointAt(0) ?? 0);

    // Assert
    expect(result).toBe(significant);
  });

  it("flags one position per code point", () => {
    // Act
    const mask = significantMask(ASTRAL);

    // Assert: emoji, space, SSN, space, then 536-48-1297.
    expect([...mask].join("")).toBe("00111011101101111");
  });
});
