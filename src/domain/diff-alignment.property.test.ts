// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Holds the diff to the plain reading of its rules (docs/reference/diff-alignment.md): a
// full table of the longest common subsequences, too large for a real document.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { alignDiff } from "./diff-alignment.js";

/** `table[i][j]`: the most pairs between the words of `a` from `i` and those of `b` from `j`. */
function pairsLeft(a: readonly string[], b: readonly string[]): number[][] {
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      const row = table[i] as number[];
      const below = table[i + 1] as number[];
      row[j] = a[i] === b[j] ? (below[j + 1] ?? 0) + 1 : Math.max(below[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  return table;
}

/** The characters rules 3 to 5 call removed, for words with no accent and no expansion. */
function removedPositions(a: readonly string[], b: readonly string[]): number[] | undefined {
  const after = pairsLeft(a, b);
  const before = pairsLeft([...a].reverse(), [...b].reverse());
  const best = after[0]?.[0] ?? 0;
  if (a.length > 0 && best === 0) return undefined;
  const isKept = a.map((word, i) =>
    b.some(
      (other, j) =>
        word === other &&
        (before[a.length - i]?.[b.length - j] ?? 0) + 1 + (after[i + 1]?.[j + 1] ?? 0) === best,
    ),
  );
  const gapOfA: number[] = [];
  const gapOfB: number[] = [];
  let [i, j, gap] = [0, 0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      gap += 1;
      i += 1;
      j += 1;
    } else if (i < a.length && (after[i + 1]?.[j] ?? 0) === (after[i]?.[j] ?? 0)) {
      gapOfA[i] = gap;
      i += 1;
    } else {
      gapOfB[j] = gap;
      j += 1;
    }
  }
  const removed: number[] = [];
  let start = 0;
  for (const [index, word] of a.entries()) {
    const parts = b.filter((other, k) => gapOfB[k] === gapOfA[index] && other.length < word.length);
    for (let at = 0; at < word.length && !isKept[index]; at += 1) {
      const kept = parts.some(
        (part) =>
          (word.startsWith(part) && at < part.length) ||
          (word.endsWith(part) && at >= word.length - part.length),
      );
      if (!kept) removed.push(start + at);
    }
    start += word.length + 1;
  }
  return removed;
}

// Few words, many of them repeated or part of another, so most samples are ambiguous.
const words = fc.array(fc.constantFrom("a", "b", "ab", "aba", "ca", "1", "12"), { maxLength: 14 });

describe("alignDiff", () => {
  it("removes exactly the letters and numbers that the rules remove", () => {
    fc.assert(
      fc.property(words, words, (a, b) => {
        // Arrange
        const text = a.join(" ");
        const expected = removedPositions(a, b);

        // Act
        const spans = alignDiff(text, b.join(" "));

        // Assert: a span also covers the space between two removed words.
        const actual = spans?.flatMap(({ start, end }) =>
          Array.from({ length: end - start }, (_, offset) => start + offset).filter(
            (position) => text[position] !== " ",
          ),
        );
        expect(actual).toEqual(expected);
      }),
      { numRuns: 3000 },
    );
  });
});
