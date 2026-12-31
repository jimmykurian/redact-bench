// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { corpusOf, runOf, SPEC_DOCUMENT, SPEC_SPANS } from "../../tests/support/builders.js";
import { compareReports } from "./comparison.js";
import { RedactBenchError } from "./errors.js";
import type { Report } from "./report.js";
import { scoreRun } from "./scoring.js";
import type { Span } from "./spans.js";

const corpus = corpusOf([SPEC_DOCUMENT]);
const EVERYTHING: Span[] = [{ start: 0, end: [...SPEC_DOCUMENT.text].length }];
const ENTITIES = SPEC_DOCUMENT.entities.flatMap((entity) => entity.spans);

function report(name: string, spans: readonly Span[], more: Partial<Report["redactor"]> = {}) {
  const base = runOf([{ id: SPEC_DOCUMENT.id, spans }]);
  return scoreRun(corpus, { ...base, redactor: { ...base.redactor, name, ...more } });
}

describe("compareReports", () => {
  it("sorts by recall, then precision, then name", () => {
    // Arrange: both b and a catch every entity; only the first destroys other text.
    const reports = [
      report("noop", []),
      report("some", SPEC_SPANS),
      report("redact-all", EVERYTHING),
      report("b-exact", ENTITIES),
      report("a-exact", ENTITIES),
    ];

    // Act
    const comparison = compareReports(reports);

    // Assert
    expect(comparison.rows.map((row) => row.redactor.name)).toEqual([
      "a-exact",
      "b-exact",
      "redact-all",
      "some",
      "noop",
    ]);
    expect(comparison.rows.map((row) => row.recall)).toEqual([1, 1, 1, 0.3333, 0]);
    expect(comparison.rows.map((row) => row.precision)).toEqual([1, 1, 0.5424, 0.6, null]);
  });

  it("puts a redactor with no recall to speak of last, and orders equal names by options", () => {
    // Arrange
    const empty = scoreRun(
      corpusOf([{ ...SPEC_DOCUMENT, entities: [] }]),
      runOf([{ id: SPEC_DOCUMENT.id, spans: [] }]),
    );
    const none = { ...report("zzz", []), summary: empty.summary };

    // Act
    const comparison = compareReports([
      none,
      report("same", [], { options: { preset: "b" } }),
      report("same", [], { options: { preset: "a" } }),
    ]);

    // Assert
    expect(comparison.rows.map((row) => row.redactor.options)).toEqual([
      { preset: "a" },
      { preset: "b" },
      {},
    ]);
    expect(comparison.rows.at(-1)?.recall).toBeNull();
  });

  it("carries the columns of docs/reference/reports.md for each row", () => {
    // Act
    const [row] = compareReports([report("some", SPEC_SPANS)]).rows;

    // Assert
    expect(row).toEqual({
      redactor: { name: "some", version: "0.3.1", options: {} },
      recall: 0.3333,
      recallInterval: [0.0615, 0.7923],
      recallClean: null,
      recallNoisy: 0.3333,
      lostToNoise: { paired: 0, cleanRedacted: 0, lost: 0, lostRate: null },
      leakingDocuments: 1,
      precision: 0.6,
      overRedaction: 0.2963,
      errors: 0,
    });
  });

  it("lists recall by type and by noise, one value per row in the order of the rows", () => {
    // Act
    const comparison = compareReports([report("noop", []), report("some", SPEC_SPANS)]);

    // Assert
    expect(comparison.format).toBe(1);
    expect(comparison.corpus).toEqual({ name: "corpus-test", digest: corpus.digest, documents: 1 });
    expect(comparison.scope).toEqual({ types: ["CREDIT_CARD", "PERSON", "US_SSN"] });
    expect(comparison.byType).toEqual({ CREDIT_CARD: [0, 0], PERSON: [1, 0], US_SSN: [0, 0] });
    expect(Object.keys(comparison.byNoise)).toEqual([
      "none",
      "confusable",
      "label-split",
      "linebreak",
      "regroup",
    ]);
    expect(comparison.byNoise.none).toEqual([1, 0]);
    expect(comparison.byNoise.confusable).toEqual([null, null]);
  });

  it("has a row for a noise model that is off by default when the reports have one", () => {
    // Arrange
    const spaced = corpusOf([
      {
        ...SPEC_DOCUMENT,
        entities: SPEC_DOCUMENT.entities.map((entity) => ({ ...entity, noise: ["space-insert"] })),
      },
    ]);
    const some = scoreRun(spaced, runOf([{ id: SPEC_DOCUMENT.id, spans: SPEC_SPANS }]));

    // Act
    const comparison = compareReports([some]);

    // Assert
    expect(Object.keys(comparison.byNoise)).toEqual([
      "none",
      "confusable",
      "label-split",
      "linebreak",
      "regroup",
      "space-insert",
    ]);
    expect(comparison.byNoise["space-insert"]).toEqual([0.3333]);
  });

  it.each([
    {
      name: "another corpus digest",
      other: (): Report => {
        const scored = report("other", []);
        return { ...scored, corpus: { ...scored.corpus, digest: `sha256:${"cd".repeat(32)}` } };
      },
      says: "not on one corpus",
    },
    {
      name: "another scope",
      other: (): Report => ({ ...report("other", []), scope: { types: ["PERSON"] } }),
      says: "do not share a scope",
    },
  ])("refuses a report on $name, and names both redactors", ({ other, says }) => {
    // Act
    const act = () => compareReports([report("some", SPEC_SPANS), other()]);

    // Assert
    expect(act).toThrow(RedactBenchError);
    expect(act).toThrow(says);
    expect(act).toThrow('"some"');
    expect(act).toThrow('"other"');
  });

  it("refuses an empty list", () => {
    // Act
    const act = () => compareReports([]);

    // Assert
    expect(act).toThrow("no report to compare");
  });
});
