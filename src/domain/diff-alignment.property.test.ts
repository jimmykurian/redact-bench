// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Holds the diff to the plain reading of its rules (docs/reference/diff-alignment.md), a full
// table of the longest common subsequences that is too large for a real document, and to
// what a redactor really removed.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { alignDiff } from "./diff-alignment.js";

// The same samples on every run, so a failure in CI is the one seen on any machine.
const SEED = 64;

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

/** A word of a text, what the redactor left in its place, and what follows it. */
interface Piece {
  readonly word: string;
  readonly removed: boolean;
  readonly replacement: string;
  readonly gap: string;
}

// The gaps hold no letter or number, and a gap always stands between two words.
const gap = fc.constantFrom(" ", "\n", ", ", " - ", ": (", "\r\n", " \u{1F600} ");

function rebuild(pieces: readonly Piece[]) {
  const positions: number[] = [];
  let text = "";
  let output = "";
  let position = 0;
  for (const { word, removed, replacement, gap: after } of pieces) {
    const length = [...word].length;
    for (let at = position; removed && at < position + length; at += 1) positions.push(at);
    text += word + after;
    output += (removed ? replacement : word) + after;
    position += length + [...after].length;
  }
  return { text, output, removed: positions };
}

/** The positions of the letters and numbers that some spans cover. */
function coveredBy(text: string, spans: readonly { start: number; end: number }[] | undefined) {
  const characters = [...text];
  return spans?.flatMap(({ start, end }) =>
    Array.from({ length: end - start }, (_, offset) => start + offset).filter((position) =>
      /[\p{L}\p{N}]/u.test(characters[position] ?? ""),
    ),
  );
}

// Every word of a text is different and five long, so none begins or ends another, and a
// replacement is written with other letters and digits than any word of the text.
const distinctWord = fc.oneof(
  fc.array(fc.constantFrom(..."abcdefgh\u00e9"), { minLength: 5, maxLength: 5 }),
  fc.array(fc.constantFrom(..."01234"), { minLength: 5, maxLength: 5 }),
);
const foreignReplacement = fc.oneof(
  fc.constant(""),
  fc.constant("[XXX]"),
  fc.array(fc.constantFrom(..."uvwxyz56789*_[] "), { maxLength: 20 }).map((all) => all.join("")),
);
const unambiguous: fc.Arbitrary<Piece[]> = fc
  .uniqueArray(
    fc.record({
      word: distinctWord.map((characters) => characters.join("")),
      removed: fc.boolean(),
      replacement: foreignReplacement,
      gap,
    }),
    // An accent is not a difference (rule 2), so it does not make a word distinct.
    { selector: ({ word }) => word.replaceAll("\u00e9", "e"), minLength: 1, maxLength: 30 },
  )
  .filter((pieces) => pieces.some(({ removed }) => !removed));

// Three words that repeat, all deletions: what was removed is often impossible to tell.
const ambiguousDeletions: fc.Arbitrary<Piece[]> = fc
  .array(
    fc.record({
      word: fc.constantFrom("Doe", "Jane", "1297"),
      removed: fc.boolean(),
      replacement: fc.constant(""),
      gap,
    }),
    { minLength: 1, maxLength: 20 },
  )
  .filter((pieces) => pieces.some(({ removed }) => !removed));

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
      { numRuns: 3000, seed: SEED },
    );
  });

  it("recovers random redactions exactly when nothing can be confused", () => {
    fc.assert(
      fc.property(unambiguous, (pieces) => {
        // Arrange
        const { text, output, removed } = rebuild(pieces);

        // Act
        const spans = alignDiff(text, output);

        // Assert
        expect(coveredBy(text, spans)).toEqual(removed);
      }),
      { numRuns: 1000, seed: SEED },
    );
  });

  it("never claims more than was deleted, however often the words repeat", () => {
    fc.assert(
      fc.property(ambiguousDeletions, (pieces) => {
        // Arrange
        const { text, output, removed } = rebuild(pieces);

        // Act
        const claimed = coveredBy(text, alignDiff(text, output));

        // Assert
        expect(claimed).toBeDefined();
        expect(claimed?.filter((position) => !removed.includes(position))).toEqual([]);
      }),
      { numRuns: 1000, seed: SEED },
    );
  });
});
