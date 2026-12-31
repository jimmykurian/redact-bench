// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { document, entity, spanOf } from "../../tests/support/builders.js";
import type { CorpusDocument } from "./corpus.js";
import { type CharacterBox, type PageReading, parseBoxes, readBack } from "./ocr.js";

// Boxes on a grid: ten pixels a column, forty a line, from the top of a 1000 pixel page.
function boxesOf(text: string, shift: { x?: number; y?: number } = {}): CharacterBox[] {
  const { x = 0, y = 0 } = shift;
  return text.split("\n").flatMap((line, row) =>
    [...line].flatMap((character, column) => {
      if (character === " ") return [];
      const left = column * 10 + x;
      const bottom = 1000 - row * 40 + y;
      return [{ text: character, left, bottom, right: left + 9, top: bottom + 15, page: 0 }];
    }),
  );
}

/** A page where each line of the text was read as the same line of `read`. */
function page(source: string, read: string, more: Partial<PageReading> = {}): PageReading {
  return { drawn: boxesOf(source), read: boxesOf(read), text: read, reach: 12, ...more };
}

function covered({ text, entities }: CorpusDocument): string[][] {
  const points = [...text];
  return entities.map(({ spans }) =>
    spans.map(({ start, end }) => points.slice(start, end).join("")),
  );
}

const TEXT = "Patient: Jane Doe, seen\nSSN 536-48-1297";
const CLEAN = document("intake-1", TEXT, {
  entities: [
    entity(TEXT, "e1", "PERSON", "Jane Doe", { mention: "labeled", canonical: "Jane Doe" }),
    entity(TEXT, "e2", "US_SSN", "536-48-1297"),
  ],
  decoys: [{ id: "d1", kind: "word", spans: [spanOf(TEXT, "seen")] }],
  neutral: [{ id: "n1", spans: [spanOf(TEXT, "Patient")] }],
});

describe("parseBoxes", () => {
  it("reads one box a line, and passes over spaces and lines that are not boxes", () => {
    // Act
    const boxes = parseBoxes("J 1 2 3 4 0\r\n  5 6 7 8 0\nfi 9 -1 11 12 2\n\nnot a box\n");

    // Assert
    expect(boxes).toEqual([
      { text: "J", left: 1, bottom: 2, right: 3, top: 4, page: 0 },
      { text: "fi", left: 9, bottom: -1, right: 11, top: 12, page: 2 },
    ]);
  });
});

describe("readBack", () => {
  it("keeps every span and records no noise when the page was read right", () => {
    // Act
    const { document: noisy, misread, unreadable } = readBack(CLEAN, "x.noisy", page(TEXT, TEXT));

    // Assert
    expect({ misread, unreadable }).toEqual({ misread: 0, unreadable: 0 });
    expect(noisy).toEqual({
      ...CLEAN,
      id: "x.noisy",
      base: "intake-1",
      variant: "noisy",
      entities: CLEAN.entities.map((one) => ({ ...one, noise: [] })),
    });
  });

  it("finds a value that was misread where it was drawn", () => {
    // Arrange
    const read = "Patient: Jane Doe, seen\nSSN $26-48-l297";

    // Act
    const { document: noisy, misread } = readBack(CLEAN, "x.noisy", page(TEXT, read));

    // Assert
    expect(misread).toBe(1);
    expect(covered(noisy)).toEqual([["Jane Doe"], ["$26-48-l297"]]);
    expect(noisy.entities.map(({ noise }) => noise)).toEqual([[], ["ocr"]]);
    expect(noisy.entities[0]?.canonical).toBe("Jane Doe");
  });

  it("takes in the white space the engine put inside a value, a line break included", () => {
    // Arrange
    const reading = page(TEXT, TEXT, { text: TEXT.replace("536-48-", "536 -48-\n") });

    // Act
    const { document: noisy, misread } = readBack(CLEAN, "x.noisy", reading);

    // Assert
    expect(misread).toBe(0);
    expect(covered(noisy)[1]).toEqual(["536 -48-\n1297"]);
  });

  it("gives a value one span for each piece when other text was read in the middle", () => {
    // Arrange
    const drawn = boxesOf(TEXT);
    const seen = drawn.findIndex(({ text }) => text === ",");
    const moved = [
      ...drawn.slice(0, seen - 3),
      ...drawn.slice(seen),
      ...drawn.slice(seen - 3, seen),
    ];
    const text = "Patient: Jane, seen SSN 536-48-1297 Doe";

    // Act
    const { document: noisy, misread } = readBack(CLEAN, "x.noisy", {
      drawn,
      read: moved,
      text,
      reach: 12,
    });

    // Assert
    expect(covered(noisy)[0]).toEqual(["Jane", "Doe"]);
    expect(misread).toBe(0);
  });

  it("leaves out what has nothing left, and counts the entities", () => {
    // Arrange
    const read = "       : Jane Doe,\nSSN    -  -";

    // Act
    const { document: noisy, unreadable } = readBack(CLEAN, "x.noisy", page(TEXT, read));

    // Assert
    expect(unreadable).toBe(1);
    expect(noisy.entities.map(({ id }) => id)).toEqual(["e1"]);
    expect(noisy.decoys).toEqual([]);
    expect(noisy.neutral).toEqual([]);
  });

  it("gives no value a character read where nothing was drawn", () => {
    // Arrange
    const reading = page(TEXT, `${TEXT}\n\n\n~`);

    // Act
    const { document: noisy } = readBack(CLEAN, "x.noisy", reading);

    // Assert
    expect(covered(noisy)).toEqual([["Jane Doe"], ["536-48-1297"]]);
  });

  it("prefers the same character close by when boxes run into each other", () => {
    // Arrange: the box of the comma sits on the e before it.
    const read = boxesOf(TEXT).map((box) =>
      box.text === "," ? { ...box, left: box.left - 12, right: box.right - 6 } : box,
    );

    // Act
    const { document: noisy, misread } = readBack(CLEAN, "x.noisy", page(TEXT, TEXT, { read }));

    // Assert
    expect(covered(noisy)[0]).toEqual(["Jane Doe"]);
    expect(misread).toBe(0);
  });

  it("settles boxes that run into each other one after another", () => {
    // Arrange: the e lies on the o before it, and the comma on the e.
    const at = TEXT.indexOf("e,");
    const read = boxesOf(TEXT.replaceAll("\n", " "));
    const drawn = boxesOf(TEXT.replaceAll("\n", " "));
    const shifted = read.map((box) =>
      box.left === at * 10 || box.left === (at + 1) * 10
        ? { ...box, left: box.left - 8, right: box.right - 8 }
        : box,
    );

    // Act
    const { document: noisy, misread } = readBack(CLEAN, "x.noisy", {
      drawn,
      read: shifted,
      text: TEXT,
      reach: 12,
    });

    // Assert
    expect(covered(noisy)[0]).toEqual(["Jane Doe"]);
    expect(misread).toBe(0);
  });

  it("keeps a misread character out of the value beside it, though the value ends the same", () => {
    // Arrange: the comma after the name is read as the letter before it.
    const read = TEXT.replace("Doe,", "Doee");

    // Act
    const { document: noisy, misread } = readBack(CLEAN, "x.noisy", page(TEXT, read));

    // Assert
    expect(covered(noisy)[0]).toEqual(["Jane Doe"]);
    expect(misread).toBe(0);
  });

  it.each([
    { name: "drawn", group: true, split: false },
    { name: "read", group: false, split: true },
    { name: "drawn and read", group: true, split: true },
  ])("parts a box of two characters, $name as one, where a value starts", ({ group, split }) => {
    // Arrange: the label ends in the f of a box that also holds the I of the value.
    const text = "Ref-fIvy";
    const clean = document("intake-3", text, { entities: [entity(text, "e1", "PERSON", "Ivy")] });
    const single = boxesOf(text);
    const joined = [
      ...single.slice(0, 4),
      { ...(single[4] as CharacterBox), text: "fI", right: 59 },
      ...single.slice(6),
    ];

    // Act
    const { document: noisy, misread } = readBack(clean, "x.noisy", {
      drawn: group ? joined : single,
      read: split ? joined : single,
      text,
      reach: 12,
    });

    // Assert
    expect(covered(noisy)).toEqual([["Ivy"]]);
    expect(misread).toBe(0);
  });

  it("compares a value in the order of the text, whatever the order of its spans", () => {
    // Arrange
    const spans = [spanOf(TEXT, "Doe"), spanOf(TEXT, "Jane")];
    const clean = { ...CLEAN, entities: [{ id: "e1", type: "PERSON", spans }] };

    // Act
    const { misread } = readBack(clean, "x.noisy", page(TEXT, TEXT));

    // Assert
    expect(misread).toBe(0);
  });

  it("does not take a character from the same place on another page", () => {
    // Arrange
    const read = boxesOf(TEXT).map((box) => ({ ...box, page: 1 }));

    // Act
    const { unreadable } = readBack(CLEAN, "x.noisy", page(TEXT, TEXT, { read }));

    // Assert
    expect(unreadable).toBe(2);
  });

  it("passes over characters the font does not have, and counts in code points", () => {
    // Arrange
    const text = "\u{1F600} Jane Doe \u{1F600} 536-48-1297";
    const clean = document("intake-2", text, {
      entities: [
        entity(text, "e1", "PERSON", "Jane Doe"),
        entity(text, "e2", "US_SSN", "536-48-1297"),
      ],
    });
    const seen = boxesOf(text).filter((box) => box.text !== "\u{1F600}");
    const read = "Jane Doe 536-48-1297";

    // Act
    const { document: noisy, misread } = readBack(clean, "x.noisy", {
      drawn: seen,
      read: seen,
      text: read,
      reach: 12,
    });

    // Assert
    expect(misread).toBe(0);
    expect(covered(noisy)).toEqual([["Jane Doe"], ["536-48-1297"]]);
  });

  it("carries the truth over a page that Tesseract 5.5.2 read", () => {
    // Arrange
    const at = (name: string) =>
      readFileSync(new URL(`../../tests/fixtures/${name}`, import.meta.url), "utf8");
    const clean = at("corpus-generic-golden/documents.jsonl")
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line) as CorpusDocument)
      .find(({ id }) => id === "form-000002.clean") as CorpusDocument;

    // Act
    const { document: noisy, misread } = readBack(clean, "form-000002.noisy", {
      drawn: parseBoxes(at("ocr/form-000002.drawn.box")),
      read: parseBoxes(at("ocr/form-000002.read.box")),
      text: at("ocr/form-000002.read.txt"),
      reach: 13.75,
    });

    // Assert
    const wrong = noisy.entities.flatMap(({ id, noise }, index) =>
      noise?.length ? [[id, covered(noisy)[index]?.join("|")]] : [],
    );
    expect(noisy.entities).toHaveLength(clean.entities.length);
    expect(misread).toBe(wrong.length);
    expect(wrong).toMatchInlineSnapshot(`
      [
        [
          "e3",
          "738298935",
        ],
        [
          "e6",
          "23387",
        ],
        [
          "e7",
          "813.555.6183",
        ],
        [
          "e9",
          "¥947571895120",
        ],
        [
          "e12",
          "Katarzyna Martinez",
        ],
      ]
    `);
  });
});
