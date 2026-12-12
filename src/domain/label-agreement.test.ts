// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Label agreement (docs/reference/labels.md): the worked example, and each rule of a found entity's label outcome.

import { describe, expect, it } from "vitest";
import {
  corpusOf,
  document,
  entity,
  runOf,
  SPEC_DOCUMENT,
  SPEC_SPANS,
  spanOf,
} from "../../tests/support/builders.js";
import type { PredictedSpan } from "./run.js";
import { scoreRun, scoreRunWithLabels } from "./scoring.js";

const SPEC_LABELS = [undefined, "NAME", "SSN", "ZIP"] as const;

/** The spans of the scoring example, labeled as the label page's worked example labels them. */
const LABELED_SPANS: readonly PredictedSpan[] = SPEC_SPANS.map((span, index) => {
  const label = SPEC_LABELS[index];
  return label === undefined ? span : { ...span, label };
});

const SPEC_CORPUS = corpusOf([SPEC_DOCUMENT]);
const SPEC_RUN = runOf([{ id: SPEC_DOCUMENT.id, spans: LABELED_SPANS }]);

describe("the worked example of docs/reference/labels.md", () => {
  it.each([
    {
      map: "none",
      labels: undefined,
      expected: { map: "none", right: 0, wrong: 0, unlabeled: 2, agreement: null, unknownSpans: 3 },
    },
    {
      map: '{"NAME": "PERSON", "SSN": "US_SSN", "ZIP": []}',
      labels: { NAME: "PERSON", SSN: "US_SSN", ZIP: [] },
      expected: { map: "config", right: 2, wrong: 0, unlabeled: 0, agreement: 1, unknownSpans: 0 },
    },
    {
      map: '{"NAME": "PERSON", "SSN": ["CREDIT_CARD"]}',
      labels: { NAME: "PERSON", SSN: ["CREDIT_CARD"] },
      expected: {
        map: "config",
        right: 1,
        wrong: 1,
        unlabeled: 0,
        agreement: 0.5,
        unknownSpans: 1,
      },
    },
  ])("scores the map $map as the table does, with recall unchanged", ({ labels, expected }) => {
    // Arrange
    const options = labels === undefined ? {} : { labels };

    // Act
    const report = scoreRun(SPEC_CORPUS, SPEC_RUN, options);

    // Assert
    expect(report.labels).toEqual({ ...expected, found: 2 });
    expect(report.summary.recall).toBe(0.3333);
  });

  it("gives each type its own counts, and none to a type with nothing found", () => {
    // Act
    const report = scoreRun(SPEC_CORPUS, SPEC_RUN, {
      labels: { NAME: "PERSON", SSN: ["CREDIT_CARD"] },
    });

    // Assert
    expect(report.byType.PERSON?.labels).toEqual({
      found: 1,
      right: 1,
      wrong: 0,
      unlabeled: 0,
      agreement: 1,
    });
    expect(report.byType.US_SSN?.labels).toEqual({
      found: 1,
      right: 0,
      wrong: 1,
      unlabeled: 0,
      agreement: 0,
    });
    expect(report.byType.CREDIT_CARD?.labels).toEqual({
      found: 0,
      right: 0,
      wrong: 0,
      unlabeled: 0,
      agreement: null,
    });
  });

  it("names the unknown labels apart from the report, most spans first", () => {
    // Act
    const { unknownLabels } = scoreRunWithLabels(SPEC_CORPUS, SPEC_RUN);

    // Assert
    expect(unknownLabels).toEqual([
      { label: "NAME", spans: 1 },
      { label: "SSN", spans: 1 },
      { label: "ZIP", spans: 1 },
    ]);
  });
});

describe("a found entity's label outcome", () => {
  const text = "Patient Jane Doe, phone (312) 555-0142, seen 03/14/2024.";
  const name = spanOf(text, "Jane Doe");
  const phone = spanOf(text, "(312) 555-0142");
  const corpus = corpusOf([
    document("d1", text, {
      entities: [
        entity(text, "e1", "PERSON", "Jane Doe"),
        entity(text, "e2", "PHONE", "(312) 555-0142"),
      ],
    }),
  ]);

  function labelsOf(spans: readonly PredictedSpan[], labels?: Record<string, string | string[]>) {
    return scoreRun(corpus, runOf([{ id: "d1", spans }]), labels === undefined ? {} : { labels })
      .labels;
  }

  it("is right when the label is exactly the type, with no map", () => {
    // Act
    const labels = labelsOf([{ ...name, label: "PERSON" }]);

    // Assert
    expect(labels).toMatchObject({ map: "none", found: 1, right: 1, wrong: 0, unlabeled: 0 });
  });

  it("is wrong when one known span over it gives another type, whatever the others say", () => {
    // Arrange
    const middle = name.start + 4;

    // Act
    const labels = labelsOf([
      { start: name.start, end: middle, label: "PERSON" },
      { start: middle, end: name.end, label: "PHONE" },
    ]);

    // Assert
    expect(labels).toMatchObject({ found: 1, right: 0, wrong: 1, agreement: 0 });
  });

  it("is wrong under a label the map knows as no type", () => {
    // Act
    const labels = labelsOf([{ ...phone, label: "FAX" }], { FAX: [] });

    // Assert
    expect(labels).toMatchObject({ found: 1, wrong: 1, unknownSpans: 0 });
  });

  it("is unlabeled when its spans have no label or an unknown one, and an unknown one is counted", () => {
    // Act
    const labels = labelsOf([name, { ...phone, label: "TELEPHONE" }]);

    // Assert
    expect(labels).toMatchObject({
      found: 2,
      right: 0,
      wrong: 0,
      unlabeled: 2,
      agreement: null,
      unknownSpans: 1,
    });
  });

  it("ignores an unknown span beside a known one", () => {
    // Act
    const labels = labelsOf([
      { ...name, label: "PERSON" },
      { ...name, label: "WHO" },
    ]);

    // Assert
    expect(labels).toMatchObject({ right: 1, unlabeled: 0, unknownSpans: 1 });
  });

  it("counts a partially redacted entity as found", () => {
    // Act
    const report = scoreRun(
      corpus,
      runOf([{ id: "d1", spans: [{ start: name.start, end: name.start + 4, label: "PERSON" }] }]),
    );

    // Assert
    expect(report.summary.partial).toBe(1);
    expect(report.labels).toMatchObject({ found: 1, right: 1 });
  });

  it("reads only the spans over its significant characters", () => {
    // Arrange: a span over the space inside "Jane Doe" covers no significant character of it.
    const space = { start: name.start + 4, end: name.start + 5, label: "PHONE" };

    // Act
    const labels = labelsOf([space, { ...name, label: "PERSON" }]);

    // Assert
    expect(labels).toMatchObject({ right: 1, wrong: 0 });
  });

  it("does not exist for a missed entity, or for spans on no entity", () => {
    // Act
    const labels = labelsOf([{ start: 0, end: 7, label: "PERSON" }]);

    // Assert
    expect(labels).toMatchObject({ found: 0, right: 0, wrong: 0, unlabeled: 0, agreement: null });
  });

  it("is counted only for the types in scope", () => {
    // Act
    const report = scoreRun(
      corpus,
      runOf([
        {
          id: "d1",
          spans: [
            { ...name, label: "PERSON" },
            { ...phone, label: "PERSON" },
          ],
        },
      ]),
      { types: ["PERSON"] },
    );

    // Assert
    expect(report.labels).toMatchObject({ found: 1, right: 1, wrong: 0 });
    expect(Object.keys(report.byType)).toEqual(["PERSON"]);
  });

  it("counts no span of a document the redactor failed on", () => {
    // Act
    const report = scoreRun(
      corpus,
      runOf([{ id: "d1", error: "redactor-error", message: "the redactor stopped" }]),
    );

    // Assert
    expect(report.labels).toMatchObject({ found: 0, unknownSpans: 0 });
  });
});

describe("the label map of a report", () => {
  it("is the built-in map for a built-in redactor that has one", () => {
    // Arrange
    const run = runOf([{ id: SPEC_DOCUMENT.id, spans: [{ start: 47, end: 59, label: "SSN" }] }], {
      redactor: {
        name: "regex-baseline",
        version: null,
        kind: "builtin",
        options: {},
        offsets: "codepoint",
        mode: "spans",
      },
    });

    // Act
    const report = scoreRun(SPEC_CORPUS, run);

    // Assert
    expect(report.labels).toMatchObject({ map: "builtin", found: 1, right: 1 });
  });

  it("puts labels between pairs and gate, and each type's after its byMention", () => {
    // Act
    const report = scoreRun(SPEC_CORPUS, SPEC_RUN);

    // Assert
    const keys = Object.keys(report);
    expect(keys.slice(keys.indexOf("pairs"), keys.indexOf("pairs") + 3)).toEqual([
      "pairs",
      "labels",
      "gate",
    ]);
    expect(Object.keys(report.byType.PERSON ?? {}).slice(-2)).toEqual(["byMention", "labels"]);
    expect(report.format).toBe(2);
  });
});
