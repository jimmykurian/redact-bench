// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Finds what a redactor removed from the text it returned, with no sentinel to go by
// (docs/reference/diff-alignment.md). A word counts as removed only when every best
// alignment removes it, so a doubt is settled against the redactor.

import type { Span } from "./spans.js";
import { codePointLength } from "./text.js";

/** The most words a best alignment may leave unpaired, in the text and the output together. */
export const MAX_UNPAIRED_WORDS = 2000;

/** A run of letters or a run of numbers. */
interface Word {
  /** Where it starts in the text, in code points. */
  readonly start: number;
  readonly characters: readonly string[];
  /** The form two words are compared in: NFKD, no combining marks, lower case. */
  readonly folded: string;
}

const WORD = /\p{L}[\p{L}\p{M}]*|\p{N}[\p{N}\p{M}]*/gu;

function withoutMarks(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "");
}

function readWords(text: string): Word[] {
  const words: Word[] = [];
  let position = 0;
  let unit = 0;
  for (const match of text.matchAll(WORD)) {
    const [value] = match;
    position += codePointLength(text.slice(unit, match.index));
    const characters = [...value];
    words.push({ start: position, characters, folded: withoutMarks(value).toLowerCase() });
    position += characters.length;
    unit = match.index + value.length;
  }
  return words;
}

/**
 * How far each number of edits reaches. Entry `d` holds, for every diagonal `k` (words of
 * the first list passed, minus words of the second) from `-d` to `d` in steps of two, the
 * most words of the first list that `d` edits can pass on it, or -1 when it has none.
 */
type Reach = readonly Int32Array[];

function reachOf(reach: Reach, edits: number, diagonal: number): number {
  return Math.abs(diagonal) > edits ? -1 : (reach[edits]?.[(diagonal + edits) / 2] ?? -1);
}

/** Myers' greedy comparison, keeping every step; `undefined` past the limit of edits. */
function measureReach(a: readonly string[], b: readonly string[]): Reach | undefined {
  const reach: Int32Array[] = [];
  for (let edits = 0; edits <= MAX_UNPAIRED_WORDS; edits += 1) {
    const row = new Int32Array(edits + 1).fill(-1);
    reach.push(row);
    for (let k = -edits; k <= edits; k += 2) {
      if (k < -b.length || k > a.length) continue;
      const skipA = reachOf(reach, edits - 1, k - 1);
      const skipB = reachOf(reach, edits - 1, k + 1);
      let i = edits === 0 ? 0 : -1;
      if (skipA >= 0) i = Math.min(skipA + 1, a.length);
      if (skipB >= 0) i = Math.max(i, Math.min(skipB, b.length + k));
      while (i < a.length && i - k < b.length && a[i] === b[i - k]) i += 1;
      row[(k + edits) / 2] = i;
      if (i === a.length && i - k === b.length) return reach;
    }
  }
  return undefined;
}

/** Two lists of words compared: which words of the first are kept, and one best alignment. */
interface Comparison {
  /** One flag per word of the first list: 1 when some best alignment pairs it. */
  readonly kept: Uint8Array;
  /** The pairs of the best alignment that skips words of the first list first. */
  readonly pairs: readonly (readonly [number, number])[];
}

function compareWords(a: readonly string[], b: readonly string[]): Comparison | undefined {
  const forward = measureReach(a, b);
  const backward = forward && measureReach([...a].reverse(), [...b].reverse());
  if (forward === undefined || backward === undefined) return undefined;
  const total = forward.length - 1;
  const last = a.length - b.length;
  // The fewest words of `a` that must be passed on diagonal `k` for the rest to take `edits`.
  const earliest = (edits: number, k: number) => {
    const reached = reachOf(backward, edits, last - k);
    return reached < 0 ? Number.POSITIVE_INFINITY : a.length - reached;
  };

  // A pair is in a best alignment when the edits before it and after it add up to the total.
  const kept = new Uint8Array(a.length);
  for (let k = -total; k <= total; k += 1) {
    let next = Math.max(0, k);
    for (let edits = Math.abs(k); edits <= total; edits += 2) {
      const end = Math.min(reachOf(forward, edits, k), a.length - 1, b.length - 1 + k);
      for (let i = Math.max(next, earliest(total - edits, k) - 1); i <= end; i += 1) {
        if (a[i] === b[i - k]) kept[i] = 1;
        next = i + 1;
      }
    }
  }

  const pairs: (readonly [number, number])[] = [];
  let [i, j, left] = [0, 0, total];
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
      continue;
    }
    left -= 1;
    if (i + 1 >= earliest(left, i + 1 - j)) i += 1;
    else j += 1;
  }
  return { kept, pairs };
}

/** One flag per character of a removed word: whether a shorter word of the output keeps it. */
function keptParts(word: Word, candidates: readonly Word[]): boolean[] {
  const length = codePointLength(word.folded);
  let head = 0;
  let tail = 0;
  for (const { folded } of candidates) {
    const size = codePointLength(folded);
    if (size >= length) continue;
    if (size > head && word.folded.startsWith(folded)) head = size;
    if (size > tail && word.folded.endsWith(folded)) tail = size;
  }
  let position = 0;
  let previous = false;
  return word.characters.map((character) => {
    const width = codePointLength(withoutMarks(character));
    // A combining mark goes with the character before it.
    if (width > 0) previous = position < head || position + width > length - tail;
    position += width;
    return previous;
  });
}

/**
 * The stretches of `text` that are certainly missing from `output`, as spans in code
 * points, or `undefined` when the two cannot be aligned: no word of the text is kept, or
 * more than {@link MAX_UNPAIRED_WORDS} words are left unpaired.
 */
export function alignDiff(text: string, output: string): Span[] | undefined {
  const words = readWords(text);
  const returned = readWords(output);
  const compared = compareWords(
    words.map((word) => word.folded),
    returned.map((word) => word.folded),
  );
  if (compared === undefined) return undefined;
  const { kept, pairs } = compared;
  if (words.length > 0 && pairs.length === 0) return undefined;

  const spans: Span[] = [];
  let open: { start: number; end: number } | undefined;
  let [i, j] = [0, 0];
  for (const [pairedI, pairedJ] of [...pairs, [words.length, returned.length] as const]) {
    const candidates = returned.slice(j, pairedJ);
    for (; i < pairedI; i += 1) {
      const word = words[i];
      if (word === undefined || kept[i] === 1) {
        open = undefined;
        continue;
      }
      for (const [offset, isKept] of keptParts(word, candidates).entries()) {
        const position = word.start + offset;
        if (isKept) open = undefined;
        else if (open !== undefined) open.end = position + 1;
        else {
          open = { start: position, end: position + 1 };
          spans.push(open);
        }
      }
    }
    open = undefined;
    i = pairedI + 1;
    j = pairedJ + 1;
  }
  return spans;
}
