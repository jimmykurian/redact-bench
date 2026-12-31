// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { COLUMN_FORMS, COLUMN_WIDTH, type ColumnForm, interleave } from "./columns.js";

/** Reads a whole text across, with a mark on each of `values`, and gives the pieces of each. */
function read(text: string, values: readonly string[], form: ColumnForm) {
  const marks = values.map((value) => ({
    start: text.indexOf(value),
    end: text.indexOf(value) + value.length,
  }));
  const { points, spans } = interleave([...text], marks, [{ start: 0, end: text.length }], form);
  const made = points.join("");
  return { made, pieces: spans.map((of) => of.map(({ start, end }) => made.slice(start, end))) };
}

const significant = (text: string) => text.replace(/\s/g, "");

describe("interleave", () => {
  it("reads the left line and the right line on one line, or one below the other", () => {
    // Arrange
    const text = "one\ntwo\nthree\nfour\nfive";

    // Assert
    expect(read(text, [], "side-by-side").made).toBe("one   four\ntwo   five\nthree");
    expect(read(text, [], "alternating").made).toBe("one\nfour\ntwo\nfive\nthree");
  });

  it("drops empty lines and the spaces at either end of a line", () => {
    // Assert
    expect(read("  one\n\ntwo  \n \nthree", [], "alternating").made).toBe("one\nthree\ntwo");
  });

  it("wraps at spaces to the width of a column, and leaves a longer word whole", () => {
    // Arrange
    const long = "x".repeat(COLUMN_WIDTH + 6);
    const full = `${"a".repeat(COLUMN_WIDTH - 3)} bb`;

    // Act
    const { made } = read(`${full} cc\n${long} dd\nend`, [], "alternating");

    // Assert: the lines are full, cc, long, dd and end, three on the left.
    expect(made).toBe([full, "dd", "cc", "end", long].join("\n"));
  });

  it("gives a value that wraps one span for each piece, with the other column between them", () => {
    // Arrange: the first line wraps between the two words of the name.
    const text = "Thank you for being our customer again, Jane Doe.\nWith thanks,\nBilling\nPage 1";

    // Act
    const across = read(text, ["Jane Doe"], "side-by-side");
    const below = read(text, ["Jane Doe"], "alternating");

    // Assert
    expect(across.made).toBe(
      "Thank you for being our customer again, Jane   Billing\nDoe.   Page 1\nWith thanks,",
    );
    expect(across.pieces).toEqual([["Jane", "Doe"]]);
    expect(below.pieces).toEqual([["Jane", "Doe"]]);
  });

  it("moves the break between the columns off a value, whose pieces then stay one span", () => {
    // Arrange: half of the lines is two, in the middle of the value.
    const text = "Header\nJane\nDoe\nFooter";

    // Act
    const { made, pieces } = read(text, ["Jane\nDoe"], "side-by-side");

    // Assert
    expect(made).toBe("Header   Footer\nJane\nDoe");
    expect(pieces).toEqual([["Jane\nDoe"]]);
  });

  it("leaves the text outside the stretches as it is, and carries the marks there", () => {
    // Arrange
    const text = "top Jane\n\none\ntwo\nthree\n\nend Doe";
    const mark = (value: string) => ({
      start: text.indexOf(value),
      end: text.indexOf(value) + value.length,
    });
    const stretch = { start: text.indexOf("one"), end: text.indexOf("three") + 5 };

    // Act
    const { points, spans } = interleave(
      [...text],
      [mark("Jane"), mark("Doe")],
      [stretch],
      "side-by-side",
    );
    const made = points.join("");

    // Assert
    expect(made).toBe("top Jane\n\none   three\ntwo\n\nend Doe");
    expect(spans.map(([span]) => made.slice(span?.start, span?.end))).toEqual(["Jane", "Doe"]);
  });

  it("keeps every character but white space, and every value in order, for any text", () => {
    const word = fc.stringMatching(/^[a-z]{1,12}$/);
    const line = fc.array(word, { minLength: 1, maxLength: 16 }).map((words) => words.join(" "));
    fc.assert(
      fc.property(
        fc.array(line, { minLength: 3, maxLength: 12 }),
        fc.nat(),
        fc.constantFrom(...COLUMN_FORMS),
        (lines, choice, form) => {
          // Arrange: the value is up to three words of one line.
          const text = lines.join("\n");
          const own = choice % lines.length;
          const from = lines.slice(0, own).join("\n").length + (own === 0 ? 0 : 1);
          const value = (lines[own] ?? "").split(" ").slice(0, 3).join(" ");
          const mark = { start: from, end: from + value.length };

          // Act
          const { points, spans } = interleave(
            [...text],
            [mark],
            [{ start: 0, end: text.length }],
            form,
          );
          const pieces = (spans[0] ?? []).map(({ start, end }) =>
            points.slice(start, end).join(""),
          );

          // Assert
          expect([...significant(points.join(""))].sort()).toEqual([...significant(text)].sort());
          expect(significant(pieces.join(""))).toBe(significant(value));
          for (const piece of pieces) expect(piece.trim()).toBe(piece);
        },
      ),
      { numRuns: 300 },
    );
  });
});
