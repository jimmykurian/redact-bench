// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Editable, type Placed, replaceRange, textOf, toPoints } from "./edit.js";

function editable(text: string, spans: Placed[]): Editable<Placed> {
  return { points: toPoints(text), spans: spans.map((span) => ({ ...span })) };
}

describe("replaceRange", () => {
  const TEXT = "SSN: 536-48-1297 Name: Jane Doe";
  const SSN = { start: 5, end: 16 };
  const NAME = { start: 23, end: 31 };

  it.each([
    {
      name: "a replacement inside a span, longer",
      at: [12, 12],
      with: "\n",
      ssn: [5, 17],
      nameSpan: [24, 32],
    },
    {
      name: "a replacement of a whole span, shorter",
      at: [5, 16],
      with: "536481297",
      ssn: [5, 14],
      nameSpan: [21, 29],
    },
    { name: "a deletion inside a span", at: [8, 9], with: "", ssn: [5, 15], nameSpan: [22, 30] },
    {
      name: "an edit before every span",
      at: [0, 3],
      with: "Social Security",
      ssn: [17, 28],
      nameSpan: [35, 43],
    },
    {
      name: "an edit between the spans",
      at: [16, 17],
      with: "\n\n",
      ssn: [5, 16],
      nameSpan: [24, 32],
    },
    {
      name: "an edit after every span",
      at: [31, 31],
      with: " Jr.",
      ssn: [5, 16],
      nameSpan: [23, 31],
    },
    {
      name: "an insertion at the start of a span",
      at: [5, 5],
      with: "#",
      ssn: [5, 17],
      nameSpan: [24, 32],
    },
    {
      name: "an insertion at the end of a span",
      at: [16, 16],
      with: ".",
      ssn: [5, 16],
      nameSpan: [24, 32],
    },
  ])("carries the spans through $name", ({ at, with: replacement, ssn, nameSpan }) => {
    // Arrange
    const text = editable(TEXT, [SSN, NAME]);

    // Act
    replaceRange(text, at[0] ?? 0, at[1] ?? 0, replacement);

    // Assert
    expect(text.spans).toEqual([
      { start: ssn[0], end: ssn[1] },
      { start: nameSpan[0], end: nameSpan[1] },
    ]);
  });

  it("counts an astral character as one position", () => {
    // Arrange
    const text = editable("\u{1F600} SSN 536-48-1297", [{ start: 6, end: 17 }]);

    // Act
    replaceRange(text, 0, 1, "\u{1F600}\u{1F600}");

    // Assert
    expect(text.spans).toEqual([{ start: 7, end: 18 }]);
    expect(textOf(text.points, text.spans[0] as Placed)).toBe("536-48-1297");
  });

  it("pulls a span that starts or ends inside the replaced stretch to its edges", () => {
    // Arrange
    const text = editable("abcdefghij", [
      { start: 2, end: 5 },
      { start: 4, end: 8 },
    ]);

    // Act
    replaceRange(text, 3, 6, "XY");

    // Assert
    expect(text.points.join("")).toBe("abcXYghij");
    expect(text.spans).toEqual([
      { start: 2, end: 5 },
      { start: 3, end: 7 },
    ]);
  });

  it("keeps every value under its span through any sequence of edits to values and to the text between them", () => {
    const piece = fc.record({
      text: fc.string({
        minLength: 1,
        maxLength: 6,
        unit: fc.constantFrom("a", "5", "-", " ", "\u{1F600}", "é"),
      }),
      marked: fc.boolean(),
    });
    const edit = fc.record({
      target: fc.nat(),
      from: fc.nat(),
      length: fc.nat({ max: 4 }),
      replacement: fc.string({ maxLength: 5, unit: fc.constantFrom("x", "\n", "0", "\u{1F600}") }),
    });
    fc.assert(
      fc.property(
        fc.array(piece, { minLength: 1, maxLength: 8 }),
        fc.array(edit, { maxLength: 12 }),
        (pieces, edits) => {
          // Arrange: pieces in a row; a marked piece is a value with a span, the rest is text.
          const points: string[] = [];
          const regions: (Placed & { marked: boolean; value: string })[] = [];
          for (const { text, marked } of pieces) {
            const start = points.length;
            points.push(...toPoints(text));
            regions.push({ start, end: points.length, marked, value: text });
          }
          const doc = { points, spans: regions };

          // Act: each edit replaces a stretch inside one region, a value or not.
          for (const { target, from, length, replacement } of edits) {
            const region = regions[target % regions.length];
            if (region === undefined) continue;
            const size = region.end - region.start;
            const start = region.start + (size === 0 ? 0 : from % (size + 1));
            const end = Math.min(region.end, start + length);
            // An insertion at the end of a region belongs to what follows it.
            if (start === region.end) continue;
            const before = toPoints(region.value);
            before.splice(start - region.start, end - start, ...toPoints(replacement));
            region.value = before.join("");
            replaceRange(doc, start, end, replacement);
          }

          // Assert: every region still covers exactly its value, in order, with no overlap.
          let position = 0;
          for (const region of regions) {
            expect(region.start).toBe(position);
            expect(textOf(doc.points, region)).toBe(region.value);
            position = region.end;
          }
          expect(position).toBe(doc.points.length);
        },
      ),
      { numRuns: 400 },
    );
  });
});
