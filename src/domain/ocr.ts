// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Carries the ground truth of a document onto what OCR read from its page (docs/reference/ocr.md).
// The page says where each character was drawn and the engine where each was read, so a
// value is found by position, however badly it was read.

import type { CorpusDocument, Entity, Marker } from "./corpus.js";
import { compareSpans, type Span } from "./spans.js";
import { isSignificant } from "./text.js";

/** Where a character is on a page, in pixels from the bottom left corner. */
export interface CharacterBox {
  /** One character, or the few that were drawn or read as one. */
  readonly text: string;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
  readonly top: number;
  readonly page: number;
}

/** A page as it was drawn, and what was read from it. */
export interface PageReading {
  readonly drawn: readonly CharacterBox[];
  readonly read: readonly CharacterBox[];
  /** The text that was read. */
  readonly text: string;
  /** How far from a drawn character a read one may lie and still belong to it, in pixels. */
  readonly reach: number;
}

/** The noisy document of a reading, and how its entities came through. */
export interface ReadDocument {
  readonly document: CorpusDocument;
  /** Entities whose characters are not those of their value. */
  readonly misread: number;
  /** Entities with no letter or digit read, which the document leaves out. */
  readonly unreadable: number;
}

const BOX_LINE = /^(.+) (-?\d+) (-?\d+) (-?\d+) (-?\d+) (\d+)$/u;

/** Reads a box file: a character, its left, bottom, right and top, and its page, on each line. */
export function parseBoxes(file: string): CharacterBox[] {
  const boxes: CharacterBox[] = [];
  for (const line of file.split(/\r?\n/)) {
    const [, text = "", ...numbers] = BOX_LINE.exec(line) ?? [];
    if (text.trim() === "") continue;
    const [left = 0, bottom = 0, right = 0, top = 0, page = 0] = numbers.map(Number);
    boxes.push({ text, left, bottom, right, top, page });
  }
  return boxes;
}

const isSpace = (character: string | undefined) => character === undefined || /\s/u.test(character);

interface Placed {
  readonly box: CharacterBox;
  /** The position in the text, in code points. */
  readonly at: number;
}

/**
 * Each character of the text that has a box, with its position. A character without one is
 * passed over: a font may not have it. A box the text does not have is left out. A box of
 * several characters is cut into one for each, side by side.
 */
function place(characters: readonly string[], boxes: readonly CharacterBox[]): Placed[] {
  let next = 0;
  return boxes.flatMap((box) => {
    const wanted = [...box.text].filter((character) => !isSpace(character));
    const width = (box.right - box.left) / wanted.length;
    for (let at = next; at + wanted.length <= characters.length; at += 1) {
      if (wanted.every((character, index) => characters[at + index] === character)) {
        next = at + wanted.length;
        return wanted.map((text, index) => {
          const left = box.left + index * width;
          return { box: { ...box, text, left, right: left + width }, at: at + index };
        });
      }
    }
    return [];
  });
}

/** For each position of the text that was read, the position in the source it belongs to. */
function origins(source: readonly string[], reading: PageReading): Map<number, number> {
  const { reach } = reading;
  // Drawn characters by the bands of the page they reach into, so that each lookup is short.
  const height = Math.max(1, reach * 2);
  const bands = new Map<string, Placed[]>();
  for (const drawn of place(source, reading.drawn)) {
    const last = Math.floor((drawn.box.top + reach) / height);
    for (let row = Math.floor((drawn.box.bottom - reach) / height); row <= last; row += 1) {
      const key = `${drawn.box.page} ${row}`;
      const list = bands.get(key);
      if (list === undefined) bands.set(key, [drawn]);
      else list.push(drawn);
    }
  }

  // The drawn characters within reach of each one that was read, the nearest first.
  const near = place([...reading.text], reading.read).flatMap(({ box, at }) => {
    const x = (box.left + box.right) / 2;
    const y = (box.bottom + box.top) / 2;
    const found = (bands.get(`${box.page} ${Math.floor(y / height)}`) ?? [])
      .map(({ box: other, at: from }) => ({
        from,
        text: other.text,
        gap: Math.hypot(
          Math.max(other.left - x, 0, x - other.right),
          Math.max(other.bottom - y, 0, y - other.top),
        ),
        center: Math.hypot((other.left + other.right) / 2 - x, (other.bottom + other.top) / 2 - y),
      }))
      .filter(({ gap }) => gap <= reach)
      .sort((a, b) => a.gap - b.gap || a.center - b.center || a.from - b.from);
    const [nearest] = found;
    return nearest === undefined ? [] : [{ at, text: box.text, nearest, found }];
  });

  // An engine's boxes run into each other, so two characters can lie on one that was drawn.
  // When one of them is that character, the other belongs to its own like close by, if
  // nothing else was read there as it was drawn. Settling one can settle the next.
  const origin = new Map(near.map(({ at, nearest }) => [at, nearest.from]));
  const right = new Set(
    near.flatMap(({ text, nearest }) => (nearest.text === text ? [nearest.from] : [])),
  );
  let open = near.filter(({ text, nearest }) => nearest.text !== text);
  for (let before = -1; before !== open.length; ) {
    before = open.length;
    open = open.filter(({ at, text, nearest, found }) => {
      if (!right.has(nearest.from)) return true;
      const own = found.find((other) => other.text === text && !right.has(other.from));
      if (own === undefined) return true;
      origin.set(at, own.from);
      right.add(own.from);
      return false;
    });
  }
  return origin;
}

/**
 * The noisy document of a clean one: the text that was read, with every entity, decoy and
 * neutral span on the characters that belong to it. One with nothing left is left out.
 */
export function readBack(clean: CorpusDocument, id: string, reading: PageReading): ReadDocument {
  const source = [...clean.text];
  const text = [...reading.text];
  const owners = new Map<number, string>();
  for (const { id: owner, spans } of [...clean.entities, ...clean.decoys, ...clean.neutral]) {
    for (const { start, end } of spans) {
      for (let at = start; at < end; at += 1) owners.set(at, owner);
    }
  }
  const owned = new Map<string, number[]>();
  for (const [at, from] of [...origins(source, reading)].sort(([a], [b]) => a - b)) {
    const owner = owners.get(from);
    if (owner === undefined) continue;
    const list = owned.get(owner);
    if (list === undefined) owned.set(owner, [at]);
    else list.push(at);
  }

  // The characters of one value in the order they were read, with the white space between.
  const spansOf = (places: readonly number[]): Span[] => {
    const spans: { start: number; end: number }[] = [];
    for (const at of places) {
      const last = spans.at(-1);
      if (last !== undefined && text.slice(last.end, at).every(isSpace)) last.end = at + 1;
      else spans.push({ start: at, end: at + 1 });
    }
    return spans;
  };
  const markers = (list: readonly Marker[]): Marker[] =>
    list.flatMap((marker) => {
      const places = owned.get(marker.id);
      return places === undefined ? [] : [{ ...marker, spans: spansOf(places) }];
    });

  let misread = 0;
  let unreadable = 0;
  const entities: Entity[] = [];
  for (const entity of clean.entities) {
    const places = owned.get(entity.id) ?? [];
    if (!places.some((at) => isSignificant(text[at]?.codePointAt(0) ?? 0))) {
      unreadable += 1;
      continue;
    }
    const value = [...entity.spans]
      .sort(compareSpans)
      .flatMap(({ start, end }) => source.slice(start, end));
    const same =
      value.filter((character) => !isSpace(character)).join("") ===
      places.map((at) => text[at]).join("");
    if (!same) misread += 1;
    entities.push({ ...entity, spans: spansOf(places), noise: same ? [] : ["ocr"] });
  }

  return {
    document: {
      ...clean,
      id,
      base: clean.base ?? clean.id,
      variant: "noisy",
      text: reading.text,
      entities,
      decoys: markers(clean.decoys),
      neutral: markers(clean.neutral),
    },
    misread,
    unreadable,
  };
}
