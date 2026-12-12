// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The invariants of docs/reference/labels.md, over generated labeled spans and label maps on the
// document of the scoring example.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { corpusOf, runOf, SPEC_DOCUMENT, SPEC_TEXT } from "../../tests/support/builders.js";
import type { Entity } from "./corpus.js";
import {
  chooseLabelMap,
  corpusTypes,
  type LabelOutcome,
  labelOutcomes,
  labelReader,
} from "./labels.js";
import type { Report } from "./report.js";
import type { PredictedSpan } from "./run.js";
import { type ScoreOptions, scoreRun } from "./scoring.js";
import { codePointLength, significantMask } from "./text.js";

const CORPUS = corpusOf([SPEC_DOCUMENT]);
const LENGTH = codePointLength(SPEC_TEXT);
// Labels that are no type of the corpus, so that only a map gives them a meaning.
const LABELS = ["NAME", "SSN", "CARD", "ZIP", "OTHER"] as const;
const TYPES = ["PERSON", "US_SSN", "CREDIT_CARD"] as const;

type LabelMapInput = NonNullable<ScoreOptions["labels"]>;

const labeledSpan: fc.Arbitrary<PredictedSpan> = fc
  .record({
    start: fc.integer({ min: 0, max: LENGTH - 1 }),
    size: fc.integer({ min: 1, max: 24 }),
    label: fc.option(fc.constantFrom(...LABELS), { nil: undefined }),
  })
  .map(({ start, size, label }) => ({
    start,
    end: Math.min(LENGTH, start + size),
    ...(label === undefined ? {} : { label }),
  }));

const spans = fc.array(labeledSpan, { maxLength: 8 });

const labelMap: fc.Arbitrary<LabelMapInput> = fc
  .uniqueArray(fc.tuple(fc.constantFrom(...LABELS), fc.subarray([...TYPES])), {
    selector: ([label]) => label,
    maxLength: LABELS.length,
  })
  .map((entries) => Object.fromEntries(entries));

function score(predicted: readonly PredictedSpan[], labels?: LabelMapInput): Report {
  return scoreRun(
    CORPUS,
    runOf([{ id: SPEC_DOCUMENT.id, spans: predicted }]),
    labels === undefined ? {} : { labels },
  );
}

/** The report without anything labels decide. */
function withoutLabels(report: Report): unknown {
  const { labels: _, byType, ...rest } = report;
  return {
    ...rest,
    byType: Object.fromEntries(
      Object.entries(byType).map(([type, { labels: __, ...row }]) => [type, row]),
    ),
  };
}

/** What invariant 2 holds still: every label count but unknownSpans. */
function agreementOf(report: Report): unknown {
  const { unknownSpans: _, ...counts } = report.labels;
  return { counts, byType: Object.values(report.byType).map((row) => row.labels) };
}

describe("label agreement invariants (docs/reference/labels.md)", () => {
  it("1. leaves recall, every row, the leaks and the gate as they are without labels", () => {
    fc.assert(
      fc.property(spans, labelMap, (predicted, labels) => {
        // Arrange
        const bare = predicted.map(({ start, end }) => ({ start, end }));

        // Act
        const labeled = score(predicted, labels);
        const unlabeled = score(bare);

        // Assert
        expect(withoutLabels(labeled)).toEqual(withoutLabels(unlabeled));
      }),
    );
  });

  it("2. does not change when a span is split, touching spans are merged or a span is repeated", () => {
    fc.assert(
      fc.property(
        spans,
        labelMap,
        fc.nat(),
        fc.constantFrom("split", "repeat"),
        (predicted, labels, pick, change) => {
          // Arrange
          const index = predicted.length === 0 ? -1 : pick % predicted.length;
          const span = predicted[index];
          fc.pre(span !== undefined && (change === "repeat" || span.end - span.start >= 2));
          const middle = span.start + 1 + (pick % (span.end - span.start - 1 || 1));
          const changed =
            change === "repeat"
              ? [...predicted, span]
              : [
                  ...predicted.slice(0, index),
                  { ...span, end: middle },
                  { ...span, start: middle },
                  ...predicted.slice(index + 1),
                ];

          // Act
          const before = score(predicted, labels);
          const after = score(changed, labels);

          // Assert: a split read backwards is a merge of touching spans.
          expect(agreementOf(after)).toEqual(agreementOf(before));
        },
      ),
    );
  });

  it("3. does not change when labels are renamed in the spans and the map alike", () => {
    fc.assert(
      fc.property(spans, labelMap, (predicted, labels) => {
        // Arrange
        const rename = (label: string) => `${label}_RENAMED`;
        const renamedSpans = predicted.map((span) =>
          span.label === undefined ? span : { ...span, label: rename(span.label) },
        );
        const renamedMap = Object.fromEntries(
          Object.entries(labels).map(([label, types]) => [rename(label), types]),
        );

        // Act
        const before = score(predicted, labels);
        const after = score(renamedSpans, renamedMap);

        // Assert
        expect(after).toEqual(before);
      }),
    );
  });

  it("4. makes every found entity unlabeled, with no agreement, when no span has a label", () => {
    fc.assert(
      fc.property(spans, labelMap, (predicted, labels) => {
        // Arrange
        const bare = predicted.map(({ start, end }) => ({ start, end }));

        // Act
        const report = score(bare, labels);

        // Assert
        expect(report.labels.unlabeled).toBe(report.labels.found);
        expect(report.labels.agreement).toBeNull();
        expect(report.labels.unknownSpans).toBe(0);
      }),
    );
  });
});

describe("label outcomes, against their definition", () => {
  // The SSN of the example as one entity in two parts, beside the entities of the example.
  const entities: readonly Entity[] = [
    ...SPEC_DOCUMENT.entities,
    {
      id: "e4",
      type: "US_SSN",
      spans: [
        { start: 47, end: 54 },
        { start: 55, end: 59 },
      ],
    },
  ];
  const significant = significantMask(SPEC_TEXT);

  /** The definition of docs/reference/labels.md, read literally: every span against every entity. */
  function defined(
    entity: Entity,
    predicted: readonly PredictedSpan[],
    known: (label: string | undefined) => readonly string[] | undefined,
  ): LabelOutcome {
    const covering = predicted.filter((span) =>
      entity.spans.some((part) => {
        for (let p = Math.max(span.start, part.start); p < Math.min(span.end, part.end); p += 1) {
          if (significant[p] === 1) return true;
        }
        return false;
      }),
    );
    const types = covering.flatMap((span) => {
      const meant = known(span.label);
      return meant === undefined ? [] : [meant];
    });
    if (types.length === 0) return "unlabeled";
    return types.every((meant) => meant.includes(entity.type)) ? "right" : "wrong";
  }

  it("gives every entity the outcome the definition gives it", () => {
    fc.assert(
      fc.property(spans, labelMap, (predicted, labels) => {
        // Arrange
        const run = runOf([{ id: SPEC_DOCUMENT.id, spans: predicted }]);
        const read = labelReader(chooseLabelMap(CORPUS, run, labels), corpusTypes(CORPUS));
        const known = (label: string | undefined) => {
          const reading = read(label);
          return reading.kind === "known" ? reading.types : undefined;
        };

        // Act
        const outcomeOf = labelOutcomes(predicted, significant, read);

        // Assert
        for (const entity of entities) {
          expect(outcomeOf(entity)).toBe(defined(entity, predicted, known));
        }
      }),
    );
  });
});
