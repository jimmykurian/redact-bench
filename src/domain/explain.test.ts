// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { document, entity, SPEC_DOCUMENT, SPEC_SPANS } from "../../tests/support/builders.js";
import { explainDocument, markText } from "./explain.js";

const ALL = new Set(["PERSON", "US_SSN", "CREDIT_CARD"]);

describe("explainDocument", () => {
  it("explains the document of docs/reference/corpus-format.md under the spans of docs/reference/scoring.md", () => {
    // Arrange
    const spans = SPEC_SPANS.map((span, index) =>
      index === 1 ? { ...span, label: "NAME" } : span,
    );

    // Act
    const explanation = explainDocument(SPEC_DOCUMENT, { id: SPEC_DOCUMENT.id, spans }, ALL);

    // Assert
    expect(explanation.document).toBe("intake-000003.noisy");
    expect(explanation.error).toBeNull();
    expect(explanation.entities).toEqual([
      {
        id: "e1",
        type: "PERSON",
        mention: "labeled",
        noise: [],
        outcome: "redacted",
        covered: 7,
        size: 7,
      },
      {
        id: "e2",
        type: "US_SSN",
        mention: "labeled",
        noise: ["linebreak"],
        outcome: "partial",
        covered: 5,
        size: 9,
      },
      {
        id: "e3",
        type: "CREDIT_CARD",
        mention: "labeled",
        noise: ["regroup"],
        outcome: "missed",
        covered: 0,
        size: 16,
      },
    ]);
    expect(explanation.decoys).toEqual([
      { id: "d1", kind: "procedure-code", hit: true, covered: 5, size: 5 },
      { id: "d2", kind: "amount", hit: false, covered: 0, size: 5 },
    ]);
    expect(explanation.predicted).toEqual([
      { id: "p1", start: 0, end: 23, label: null },
      { id: "p2", start: 33, end: 45, label: "NAME" },
      { id: "p3", start: 47, end: 54, label: null },
      { id: "p4", start: 89, end: 94, label: null },
    ]);
    expect(explanation.marked).toBe(
      [
        "<p1>Lakeshore Family Clinic</p1>",
        "Patient: <p2><e1>Jane Doe</e1>",
        "SSN</p2>: <e2><p3>536-48-</p3>",
        "1297</e2>",
        "Card: <e3>45391488 0343 6467</e3>",
        "CPT <d1><p4>99213</p4></d1>  $<d2>184.00</d2>",
      ].join("\n"),
    );
  });

  it("leaves an entity outside the scope unscored, and still says what was covered", () => {
    // Act
    const explanation = explainDocument(
      SPEC_DOCUMENT,
      { id: SPEC_DOCUMENT.id, spans: SPEC_SPANS },
      new Set(["US_SSN"]),
    );

    // Assert
    expect(explanation.entities.map((item) => item.outcome)).toEqual([null, "partial", null]);
    expect(explanation.entities.map((item) => item.covered)).toEqual([7, 5, 0]);
  });

  it.each([
    {
      name: "a document that ended in an error",
      prediction: { id: SPEC_DOCUMENT.id, error: "timeout" as const, message: "Too slow." },
      error: { kind: "timeout", message: "Too slow." },
    },
    {
      name: "a span that lies outside the text",
      prediction: { id: SPEC_DOCUMENT.id, spans: [{ start: 0, end: 5000 }] },
      error: {
        kind: "malformed-span",
        message: "A span of the prediction cannot be placed on the text of the document.",
      },
    },
  ])("gives $name no predicted spans, and every entity is missed", ({ prediction, error }) => {
    // Act
    const explanation = explainDocument(SPEC_DOCUMENT, prediction, ALL);

    // Assert
    expect(explanation.error).toEqual(error);
    expect(explanation.predicted).toEqual([]);
    expect(explanation.entities.map((item) => item.outcome)).toEqual([
      "missed",
      "missed",
      "missed",
    ]);
    expect(explanation.marked).not.toContain("<p");
  });

  it("says what a hand-made corpus does not carry, and marks each span of a split entity", () => {
    // Arrange
    const text = "Jane called. Doe paid.";
    const split = document("letter-000001", text, {
      entities: [
        {
          ...entity(text, "e1", "PERSON", "Jane"),
          spans: [
            { start: 0, end: 4 },
            { start: 13, end: 16 },
          ],
        },
      ],
      decoys: [{ id: "d1", spans: [{ start: 17, end: 21 }] }],
    });

    // Act
    const explanation = explainDocument(split, { id: split.id, spans: [] }, new Set(["PERSON"]));

    // Assert
    expect(explanation.entities).toEqual([
      {
        id: "e1",
        type: "PERSON",
        mention: null,
        noise: null,
        outcome: "missed",
        covered: 0,
        size: 7,
      },
    ]);
    expect(explanation.decoys).toEqual([{ id: "d1", kind: null, hit: false, covered: 0, size: 4 }]);
    expect(explanation.marked).toBe("<e1>Jane</e1> called. <e1>Doe</e1> <d1>paid</d1>.");
  });
});

describe("markText", () => {
  it.each([
    {
      name: "a predicted span inside an entity",
      stretches: [
        { id: "e1", start: 0, end: 8, rank: 0 },
        { id: "p1", start: 5, end: 8, rank: 1 },
      ],
      marked: "<e1>Jane <p1>Doe</p1></e1> paid",
    },
    {
      name: "the same stretch, gold and predicted",
      stretches: [
        { id: "p1", start: 0, end: 8, rank: 1 },
        { id: "e1", start: 0, end: 8, rank: 0 },
      ],
      marked: "<e1><p1>Jane Doe</p1></e1> paid",
    },
    {
      name: "stretches that cross",
      stretches: [
        { id: "e1", start: 0, end: 8, rank: 0 },
        { id: "p1", start: 5, end: 13, rank: 1 },
      ],
      marked: "<e1>Jane <p1>Doe</e1> paid</p1>",
    },
    {
      name: "one stretch ending where another starts",
      stretches: [
        { id: "e1", start: 0, end: 4, rank: 0 },
        { id: "p1", start: 4, end: 8, rank: 1 },
      ],
      marked: "<e1>Jane</e1><p1> Doe</p1> paid",
    },
    { name: "no stretches", stretches: [], marked: "Jane Doe paid" },
  ])("marks $name", ({ stretches, marked }) => {
    // Act
    const result = markText("Jane Doe paid", stretches);

    // Assert
    expect(result).toBe(marked);
  });

  it("counts in code points, so an astral character before a stretch does not move it", () => {
    // Arrange
    const text = `${String.fromCodePoint(0x1f600)} Jane`;

    // Act
    const marked = markText(text, [{ id: "e1", start: 2, end: 6, rank: 0 }]);

    // Assert
    expect(marked).toBe(`${String.fromCodePoint(0x1f600)} <e1>Jane</e1>`);
  });

  it("gives the text back once every marker is taken out", () => {
    fc.assert(
      fc.property(
        fc.string({ unit: "grapheme", maxLength: 40 }),
        fc.array(fc.tuple(fc.nat(40), fc.nat(40)), { maxLength: 6 }),
        (text, pairs) => {
          // Arrange
          const length = [...text].length;
          const stretches = pairs
            .map(([a, b], index) => ({
              id: `p${index + 1}`,
              start: Math.min(a, b, length),
              end: Math.min(Math.max(a, b), length),
              rank: 1,
            }))
            .filter((stretch) => stretch.start < stretch.end);
          fc.pre(!/<\/?p[0-9]+>/.test(text));

          // Act
          const marked = markText(text, stretches);

          // Assert
          expect(marked.replace(/<\/?p[0-9]+>/g, "")).toBe(text);
          for (const { id } of stretches) {
            expect(marked.indexOf(`<${id}>`)).toBeLessThan(marked.indexOf(`</${id}>`));
          }
        },
      ),
    );
  });
});
