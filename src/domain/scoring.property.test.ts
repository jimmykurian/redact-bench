// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The invariants of docs/reference/scoring.md, over generated documents and predictions.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { CorpusDocument, Entity, Marker } from "./corpus.js";
import { type DocumentScore, scoreDocument } from "./scoring.js";
import { coverageMask, type Span, toCodePointSpans, unionSpans } from "./spans.js";
import { boundaries, codePointLength, OFFSET_UNITS, significantMask } from "./text.js";

const SCOPE = new Set(["PERSON", "US_SSN"]);

// Letters, digits, punctuation, whitespace, an astral character, a combining mark and a
// ligature: characters of one, two, three and four UTF-8 bytes, significant and not.
const CHARACTERS = [..."JaneDoe5364812 97-().,:$\n", "\u{1F600}", "́", "ﬁ", "é"];
const ROLES = ["none", "none", "PERSON", "US_SSN", "OTHER_TYPE", "decoy", "neutral"] as const;

interface Sample {
  readonly document: CorpusDocument;
  readonly length: number;
}

// A text cut into consecutive pieces, each given a role. A piece that would be an entity
// without a significant character becomes plain text, so the document is always valid.
const sample: fc.Arbitrary<Sample> = fc
  .array(
    fc.record({
      text: fc.array(fc.constantFrom(...CHARACTERS), { minLength: 1, maxLength: 8 }),
      role: fc.constantFrom(...ROLES),
    }),
    { maxLength: 12 },
  )
  .map((pieces) => {
    const entities: Entity[] = [];
    const decoys: Marker[] = [];
    const neutral: Marker[] = [];
    let text = "";
    let start = 0;
    for (const [index, piece] of pieces.entries()) {
      const value = piece.text.join("");
      const span = { start, end: start + codePointLength(value) };
      const counted = significantMask(value).includes(1);
      if (piece.role === "decoy") decoys.push({ id: `d${index}`, spans: [span] });
      else if (piece.role === "neutral") neutral.push({ id: `n${index}`, spans: [span] });
      else if (piece.role !== "none" && counted) {
        entities.push({ id: `e${index}`, type: piece.role, spans: [span] });
      }
      text += value;
      start = span.end;
    }
    return { document: { id: "generated", text, entities, decoys, neutral }, length: start };
  });

function spansWithin(length: number): fc.Arbitrary<Span[]> {
  const span = fc
    .tuple(fc.integer({ min: 0, max: length }), fc.integer({ min: 0, max: length }))
    .map(([a, b]) => ({ start: Math.min(a, b), end: Math.max(a, b) }))
    .filter((value) => value.start < value.end);
  return length === 0 ? fc.constant([]) : fc.array(span, { maxLength: 6 });
}

const scenario = sample.chain((value) =>
  fc.record({
    sample: fc.constant(value),
    spans: spansWithin(value.length),
    extra: spansWithin(value.length),
    toggles: fc.array(fc.integer({ min: 0, max: Math.max(0, value.length - 1) }), { maxLength: 8 }),
  }),
);

/** The spans that cover exactly the positions set in a mask. */
function spansOfMask(mask: Uint8Array): Span[] {
  const spans: Span[] = [];
  for (let position = 0; position < mask.length; position += 1) {
    if (mask[position] === 1) spans.push({ start: position, end: position + 1 });
  }
  return unionSpans(spans);
}

/** A score without `spuriousSpans`, which counts spans as given and is outside the invariants. */
function comparable(score: DocumentScore) {
  const { spuriousSpans: _, entities, ...counts } = score;
  return {
    ...counts,
    entities: entities.map((item) => [item.entity.id, item.outcome, item.covered, item.size]),
  };
}

describe("the scoring invariants of docs/reference/scoring.md", () => {
  it("1: redacting the whole text makes every entity redacted", () => {
    fc.assert(
      fc.property(sample, ({ document, length }) => {
        // Act
        const score = scoreDocument(document, [{ start: 0, end: length }], SCOPE);

        // Assert
        expect(score.entities.every((item) => item.outcome === "redacted")).toBe(true);
        expect(score.fp).toBe(score.other);
      }),
    );
  });

  it("2: redacting nothing makes every entity missed, with tp 0, fp 0 and no decoy hit", () => {
    fc.assert(
      fc.property(sample, ({ document }) => {
        // Act
        const score = scoreDocument(document, [], SCOPE);

        // Assert
        expect(score.entities.every((item) => item.outcome === "missed")).toBe(true);
        expect([score.tp, score.fp, score.decoyHits, score.spuriousSpans]).toEqual([0, 0, 0, 0]);
      }),
    );
  });

  it("3: adding a span never lowers an entity's coverage and never lowers fp", () => {
    fc.assert(
      fc.property(scenario, ({ sample: { document }, spans, extra }) => {
        // Act
        const before = scoreDocument(document, spans, SCOPE);
        const after = scoreDocument(document, [...spans, ...extra], SCOPE);

        // Assert
        expect(after.fp).toBeGreaterThanOrEqual(before.fp);
        expect(after.tp).toBeGreaterThanOrEqual(before.tp);
        expect(after.decoyHits).toBeGreaterThanOrEqual(before.decoyHits);
        for (const [index, item] of before.entities.entries()) {
          expect(after.entities[index]?.covered).toBeGreaterThanOrEqual(item.covered);
        }
      }),
    );
  });

  it("4: splitting, merging, reordering or repeating spans changes nothing", () => {
    fc.assert(
      fc.property(scenario, ({ sample: { document, length }, spans }) => {
        // Arrange: the same positions as single characters, as merged spans, and as the
        // original spans reversed and repeated.
        const mask = coverageMask(length, spans);
        const split = [...mask].flatMap((flag, position) =>
          flag === 1 ? [{ start: position, end: position + 1 }] : [],
        );
        const merged = unionSpans(spans);
        const repeated = [...spans, ...spans].reverse();

        // Act
        const expected = comparable(scoreDocument(document, spans, SCOPE));

        // Assert
        for (const variation of [split, merged, repeated]) {
          expect(comparable(scoreDocument(document, variation, SCOPE))).toEqual(expected);
        }
      }),
    );
  });

  it("5: covering or uncovering insignificant characters changes nothing", () => {
    fc.assert(
      fc.property(scenario, ({ sample: { document, length }, spans, toggles }) => {
        // Arrange
        const significant = significantMask(document.text);
        const mask = coverageMask(length, spans);
        for (const position of toggles) {
          if (position < length && significant[position] !== 1)
            mask[position] = mask[position] === 1 ? 0 : 1;
        }

        // Act
        const before = scoreDocument(document, spans, SCOPE);
        const after = scoreDocument(document, spansOfMask(mask), SCOPE);

        // Assert
        expect(comparable(after)).toEqual(comparable(before));
      }),
    );
  });

  it("6: covering or uncovering positions of a neutral span changes nothing", () => {
    fc.assert(
      fc.property(scenario, ({ sample: { document, length }, spans, toggles }) => {
        // Arrange: an out-of-scope entity is treated like a neutral span, so it is toggled too.
        const neutral = coverageMask(length, [
          ...document.neutral.flatMap((marker) => marker.spans),
          ...document.entities
            .filter((item) => !SCOPE.has(item.type))
            .flatMap((item) => item.spans),
        ]);
        const mask = coverageMask(length, spans);
        for (const position of toggles) {
          if (position < length && neutral[position] === 1)
            mask[position] = mask[position] === 1 ? 0 : 1;
        }

        // Act
        const before = scoreDocument(document, spans, SCOPE);
        const after = scoreDocument(document, spansOfMask(mask), SCOPE);

        // Assert
        expect(comparable(after)).toEqual(comparable(before));
      }),
    );
  });

  it("7: the same positions declared in another offset unit give the same score", () => {
    fc.assert(
      fc.property(
        scenario,
        fc.constantFrom(...OFFSET_UNITS),
        ({ sample: { document }, spans }, unit) => {
          // Arrange
          const table = boundaries(document.text, unit);
          const declared = spans.map((span) => ({
            start: table[span.start] ?? -1,
            end: table[span.end] ?? -1,
          }));

          // Act
          const converted = toCodePointSpans(document.text, declared, unit);
          const expected = scoreDocument(document, spans, SCOPE);

          // Assert: here the spans are the same ones, so spuriousSpans agrees too.
          expect(converted.ok).toBe(true);
          expect(scoreDocument(document, converted.ok ? converted.spans : [], SCOPE)).toEqual(
            expected,
          );
        },
      ),
    );
  });
});
