// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import {
  corpusOf,
  document,
  entity,
  runOf,
  SPEC_DOCUMENT,
  SPEC_SPANS,
  SPEC_TEXT,
  spanOf,
} from "../../tests/support/builders.js";
import type { CorpusDocument } from "./corpus.js";
import { RedactBenchError } from "./errors.js";
import { scoreDocument, scoreRun } from "./scoring.js";

const ALL = new Set(["PERSON", "US_SSN", "CREDIT_CARD"]);
const EMPTY_ROW = {
  entities: 0,
  redacted: 0,
  partial: 0,
  missed: 0,
  recall: null,
  recallInterval: null,
  charRecall: null,
};
const NO_PAIRS = { paired: 0, cleanRedacted: 0, lost: 0, lostRate: null };

// The clean rendering of the docs/reference/corpus-format.md document: the same entity ids, no noise.
const CLEAN_TEXT =
  "Lakeshore Family Clinic\nPatient: Jane Doe\nSSN: 536-48-1297\nCard: 4539 1488 0343 6467\nCPT 99213  $184.00";
const CLEAN: CorpusDocument = {
  id: "intake-000003.clean",
  base: "intake-000003",
  variant: "clean",
  text: CLEAN_TEXT,
  entities: [
    entity(CLEAN_TEXT, "e1", "PERSON", "Jane Doe", { mention: "labeled", noise: [] }),
    entity(CLEAN_TEXT, "e2", "US_SSN", "536-48-1297", { mention: "labeled", noise: [] }),
    entity(CLEAN_TEXT, "e3", "CREDIT_CARD", "4539 1488 0343 6467", { mention: "bare", noise: [] }),
  ],
  decoys: [],
  neutral: [],
};
const CLEAN_SPANS = CLEAN.entities.flatMap((item) => item.spans);

describe("scoreDocument", () => {
  it("reproduces the worked example of docs/reference/scoring.md", () => {
    // Act
    const score = scoreDocument(SPEC_DOCUMENT, SPEC_SPANS, ALL);

    // Assert
    expect(
      score.entities.map((item) => [item.entity.id, item.outcome, item.covered, item.size]),
    ).toEqual([
      ["e1", "redacted", 7, 7],
      ["e2", "partial", 5, 9],
      ["e3", "missed", 0, 16],
    ]);
    expect(score).toMatchObject({
      tp: 12,
      fp: 8,
      other: 27,
      spuriousSpans: 1,
      decoys: 2,
      decoyHits: 1,
    });
  });

  it("treats an entity outside the scope like a neutral span", () => {
    // Act: the span over the name and `SSN` now only costs the 3 positions of K.
    const score = scoreDocument(SPEC_DOCUMENT, SPEC_SPANS, new Set(["US_SSN"]));

    // Assert
    expect(score.entities.map((item) => item.entity.id)).toEqual(["e2"]);
    expect(score).toMatchObject({ tp: 5, fp: 8, other: 27, spuriousSpans: 2 });
  });

  it("scores a discontinuous entity over all of its spans", () => {
    // Arrange
    const text = "SSN: 536-48-\n1297";
    const split = document("intake-000002", text, {
      entities: [
        { id: "e1", type: "US_SSN", spans: [spanOf(text, "536-48-"), spanOf(text, "1297")] },
      ],
    });

    // Act
    const first = scoreDocument(split, [spanOf(text, "536-48-")], ALL);
    const both = scoreDocument(split, [spanOf(text, "536-48-\n1297")], ALL);

    // Assert
    expect(first.entities[0]).toMatchObject({ outcome: "partial", covered: 5, size: 9 });
    expect(both.entities[0]).toMatchObject({ outcome: "redacted", covered: 9, size: 9 });
    expect(both).toMatchObject({ tp: 9, fp: 0, other: 3, spuriousSpans: 0 });
  });

  it("does not let punctuation decide an outcome", () => {
    // Arrange: the redactor leaves the parentheses, spaces and hyphen of the phone.
    const text = "Call (312) 555-0142.";
    const phone = document("letter-000001", text, {
      entities: [entity(text, "e1", "PHONE", "(312) 555-0142")],
    });
    const digits = [spanOf(text, "312"), spanOf(text, "555"), spanOf(text, "0142")];

    // Act
    const score = scoreDocument(phone, digits, new Set(["PHONE"]));

    // Assert
    expect(score.entities[0]?.outcome).toBe("redacted");
    expect(score).toMatchObject({ tp: 10, fp: 0, other: 4 });
  });
});

describe("scoreRun", () => {
  const corpus = corpusOf([SPEC_DOCUMENT]);
  const run = runOf([{ id: SPEC_DOCUMENT.id, spans: SPEC_SPANS }]);

  it("reports the numbers of docs/reference/scoring.md", () => {
    // Act
    const report = scoreRun(corpus, run);

    // Assert
    expect(report.summary).toEqual({
      entities: 3,
      redacted: 1,
      partial: 1,
      missed: 1,
      recall: 0.3333,
      recallInterval: [0.0615, 0.7923],
      charRecall: 0.375,
      precision: 0.6,
      overRedaction: 0.2963,
      spuriousSpans: 1,
      decoys: 2,
      decoyHits: 1,
      decoyHitRate: 0.5,
      documents: 1,
      leakingDocuments: 1,
      docLeakRate: 1,
      errors: 0,
    });
  });

  it("writes every key of docs/reference/reports.md in the documented order", () => {
    // Act
    const report = scoreRun(corpus, run);

    // Assert
    expect(Object.keys(report)).toEqual([
      "format",
      "corpus",
      "redactor",
      "scope",
      "summary",
      "byType",
      "byVariant",
      "byNoise",
      "byMention",
      "pairs",
      "labels",
      "gate",
      "leaks",
    ]);
    expect(report.corpus).toEqual({ name: "corpus-test", digest: corpus.digest, documents: 1 });
    expect(report.redactor).toEqual({ name: "my-redactor", version: "0.3.1", options: {} });
    expect(report.scope).toEqual({ types: ["CREDIT_CARD", "PERSON", "US_SSN"] });
    expect(Object.keys(report.summary).slice(0, 7)).toEqual(Object.keys(EMPTY_ROW));
    expect(Object.keys(report.byType)).toEqual(["CREDIT_CARD", "PERSON", "US_SSN"]);
    expect(Object.keys(report.byType.US_SSN ?? {})).toEqual([
      ...Object.keys(EMPTY_ROW),
      "byMention",
      "labels",
    ]);
    expect(Object.keys(report.labels)).toEqual([
      "map",
      "found",
      "right",
      "wrong",
      "unlabeled",
      "agreement",
      "unknownSpans",
    ]);
    expect(Object.keys(report.byVariant)).toEqual(["clean", "noisy"]);
    expect(Object.keys(report.byMention)).toEqual(["labeled", "bare"]);
    expect(Object.keys(report.byNoise)).toEqual([
      "none",
      "confusable",
      "label-split",
      "linebreak",
      "regroup",
    ]);
    expect(Object.keys(report.byNoise.none)).toEqual([
      ...Object.keys(EMPTY_ROW),
      ...Object.keys(NO_PAIRS),
    ]);
  });

  it("gives a noise model that is off by default a row when an entity names it, whatever the scope", () => {
    // Arrange
    const [document] = corpus.documents;
    if (document === undefined) throw new Error("Expected a document.");
    const entities = document.entities.map((entity) =>
      entity.type === "PERSON" ? { ...entity, noise: ["space-drop" as const] } : entity,
    );
    const spaced = { ...corpus, documents: [{ ...document, entities }] };

    // Act
    const everything = scoreRun(spaced, run);
    const scoped = scoreRun(spaced, run, { types: ["US_SSN"] });

    // Assert
    const rows = ["none", "confusable", "label-split", "linebreak", "regroup", "space-drop"];
    expect(Object.keys(everything.byNoise)).toEqual(rows);
    expect(everything.byNoise["space-drop"]).toMatchObject({ entities: 1, redacted: 1 });
    expect(Object.keys(scoped.byNoise)).toEqual(rows);
    expect(scoped.byNoise["space-drop"]).toEqual({ ...EMPTY_ROW, ...NO_PAIRS });
  });

  it("breaks the example down by type, variant, noise and mention", () => {
    // Act
    const report = scoreRun(corpus, run);

    // Assert
    expect(report.byType.US_SSN).toMatchObject({
      entities: 1,
      partial: 1,
      recall: 0,
      charRecall: 0.5556,
    });
    expect(report.byType.US_SSN?.byMention.bare).toEqual(EMPTY_ROW);
    expect(report.byVariant.clean).toEqual(EMPTY_ROW);
    expect(report.byVariant.noisy).toMatchObject({ entities: 3, redacted: 1, recall: 0.3333 });
    expect(report.byNoise.none).toMatchObject({ entities: 1, redacted: 1, recall: 1 });
    expect(report.byNoise.linebreak).toMatchObject({ entities: 1, partial: 1 });
    expect(report.byNoise.regroup).toMatchObject({ entities: 1, missed: 1 });
    expect(report.byNoise.confusable).toEqual({ ...EMPTY_ROW, ...NO_PAIRS });
    expect(report.byMention.labeled).toMatchObject({ entities: 3, redacted: 1 });
    expect(report.pairs).toEqual(NO_PAIRS);
  });

  it("lists the entities that were not redacted, without their values", () => {
    // Act
    const report = scoreRun(corpus, run);

    // Assert
    expect(report.leaks).toEqual([
      {
        doc: "intake-000003.noisy",
        entity: "e2",
        type: "US_SSN",
        outcome: "partial",
        coverage: 0.5556,
        variant: "noisy",
        mention: "labeled",
        noise: ["linebreak"],
      },
      {
        doc: "intake-000003.noisy",
        entity: "e3",
        type: "CREDIT_CARD",
        outcome: "missed",
        coverage: 0,
        variant: "noisy",
        mention: "labeled",
        noise: ["regroup"],
      },
    ]);
    expect(JSON.stringify(report)).not.toMatch(/Jane|536-48|4539|Lakeshore/);
  });

  it("compares the two variants of a base, overall and per noise model", () => {
    // Arrange: everything is caught on the clean variant; docs/reference/scoring.md on the noisy one.
    const paired = corpusOf([CLEAN, SPEC_DOCUMENT]);
    const both = runOf([
      { id: CLEAN.id, spans: CLEAN_SPANS },
      { id: SPEC_DOCUMENT.id, spans: SPEC_SPANS },
    ]);

    // Act
    const report = scoreRun(paired, both);

    // Assert
    expect(report.pairs).toEqual({ paired: 3, cleanRedacted: 3, lost: 2, lostRate: 0.6667 });
    expect(report.byNoise.none).toMatchObject({
      paired: 1,
      cleanRedacted: 1,
      lost: 0,
      lostRate: 0,
    });
    expect(report.byNoise.linebreak).toMatchObject({
      paired: 1,
      cleanRedacted: 1,
      lost: 1,
      lostRate: 1,
    });
    expect(report.byNoise.regroup).toMatchObject({
      paired: 1,
      cleanRedacted: 1,
      lost: 1,
      lostRate: 1,
    });
    expect(report.byNoise.confusable).toMatchObject(NO_PAIRS);
    // byNoise counts entities of noisy documents only.
    expect(report.byNoise.none.entities).toBe(1);
    expect(report.byVariant.clean).toMatchObject({ entities: 3, redacted: 3, recall: 1 });
    expect(report.byMention.bare).toMatchObject({ entities: 1, redacted: 1 });
    expect(report.summary).toMatchObject({ documents: 2, leakingDocuments: 1, docLeakRate: 0.5 });
  });

  it("does not count as lost a pair that was missed on the clean variant", () => {
    // Arrange
    const paired = corpusOf([CLEAN, SPEC_DOCUMENT]);
    const neither = runOf([
      { id: CLEAN.id, spans: [] },
      { id: SPEC_DOCUMENT.id, spans: [] },
    ]);

    // Act
    const report = scoreRun(paired, neither);

    // Assert
    expect(report.pairs).toEqual({ paired: 3, cleanRedacted: 0, lost: 0, lostRate: null });
  });

  it("leaves a document without variant, mention or noise out of those breakdowns", () => {
    // Arrange
    const text = "Patient: Jane Doe";
    const plain = corpusOf([
      document("intake-000002", text, { entities: [entity(text, "e1", "PERSON", "Jane Doe")] }),
    ]);

    // Act
    const report = scoreRun(plain, runOf([{ id: "intake-000002", spans: [] }]));

    // Assert
    expect(report.summary).toMatchObject({ entities: 1, missed: 1, recall: 0, precision: null });
    expect(report.byVariant).toEqual({ clean: EMPTY_ROW, noisy: EMPTY_ROW });
    expect(report.byMention).toEqual({ labeled: EMPTY_ROW, bare: EMPTY_ROW });
    expect(Object.values(report.byNoise).every((row) => row.entities === 0)).toBe(true);
    expect(report.leaks).toEqual([
      {
        doc: "intake-000002",
        entity: "e1",
        type: "PERSON",
        outcome: "missed",
        coverage: 0,
        variant: null,
        mention: null,
        noise: [],
      },
    ]);
  });

  it("scores an errored document as if nothing was redacted, and counts it", () => {
    // Arrange
    const errored = runOf([
      { id: SPEC_DOCUMENT.id, error: "crashed", message: "The process exited before answering." },
    ]);

    // Act
    const report = scoreRun(corpus, errored);

    // Assert
    expect(report.summary).toMatchObject({
      redacted: 0,
      missed: 3,
      recall: 0,
      errors: 1,
      decoyHits: 0,
    });
    expect(report.gate).toEqual({
      passed: false,
      failures: [{ check: "errors", required: 0, actual: 1 }],
    });
  });

  it.each([
    { name: "past the text", span: { start: 90, end: 400 } },
    { name: "reversed", span: { start: 40, end: 33 } },
  ])("makes a document with a span $name an error", ({ span }) => {
    // Arrange
    const malformed = runOf([{ id: SPEC_DOCUMENT.id, spans: [...SPEC_SPANS, span] }]);

    // Act
    const report = scoreRun(corpus, malformed);

    // Assert
    expect(report.summary).toMatchObject({ redacted: 0, missed: 3, errors: 1 });
  });

  it("scores only the types in scope, sorted by name", () => {
    // Act
    const report = scoreRun(corpus, run, { types: ["US_SSN", "PERSON", "US_SSN"] });

    // Assert
    expect(report.scope).toEqual({ types: ["PERSON", "US_SSN"] });
    expect(Object.keys(report.byType)).toEqual(["PERSON", "US_SSN"]);
    expect(report.summary).toMatchObject({ entities: 2, redacted: 1, recall: 0.5, precision: 0.6 });
    expect(report.leaks.map((leak) => leak.entity)).toEqual(["e2"]);
  });

  it("evaluates the gate it is given", () => {
    // Act
    const report = scoreRun(corpus, run, { gate: { recall: { min: 0.5 } } });

    // Assert
    expect(report.gate).toEqual({
      passed: false,
      failures: [{ check: "recall", required: 0.5, actual: 0.3333 }],
    });
  });

  it("sorts the leaks by document then entity, and caps them", () => {
    // Arrange
    const text = "Jane Doe";
    const names = ["letter-000002", "letter-000001", "letter-000003"];
    const many = corpusOf(
      names.map((id) =>
        document(id, text, { entities: [entity(text, "e1", "PERSON", "Jane Doe")] }),
      ),
    );
    const nothing = runOf(names.map((id) => ({ id, spans: [] })));

    // Act
    const report = scoreRun(many, nothing, { maxLeaks: 2 });

    // Assert
    expect(report.leaks.map((leak) => leak.doc)).toEqual(["letter-000001", "letter-000002"]);
    expect(report.summary.missed).toBe(3);
  });

  it("gives null ratios for a corpus with no entities", () => {
    // Arrange
    const empty = corpusOf([document("statement-000004", "CPT 99213")]);

    // Act
    const report = scoreRun(empty, runOf([{ id: "statement-000004", spans: [] }]));

    // Assert
    expect(report.scope).toEqual({ types: [] });
    expect(report.summary).toMatchObject({
      ...EMPTY_ROW,
      precision: null,
      overRedaction: 0,
      decoyHitRate: null,
      docLeakRate: 0,
    });
    expect(report.gate.passed).toBe(true);
  });

  it.each([
    {
      name: "a run made on another corpus",
      run: runOf([{ id: SPEC_DOCUMENT.id, spans: [] }], {
        corpus: { name: "corpus-test", digest: `sha256:${"cd".repeat(32)}` },
      }),
      code: "run-mismatch",
      names: ["sha256:cdcdcdcd", "sha256:abababab"],
    },
    {
      name: "a run with no line for a document",
      run: runOf([]),
      code: "run-mismatch",
      names: ['"intake-000003.noisy"', "0 lines for 1 documents"],
    },
    {
      name: "a run with two lines for a document",
      run: runOf([
        { id: SPEC_DOCUMENT.id, spans: [] },
        { id: SPEC_DOCUMENT.id, spans: [] },
      ]),
      code: "run-mismatch",
      names: ["more than one prediction"],
    },
    {
      name: "a run with a line for an unknown document",
      run: runOf([
        { id: SPEC_DOCUMENT.id, spans: [] },
        { id: "intake-000009", spans: [] },
      ]),
      code: "run-mismatch",
      names: ['"intake-000009"'],
    },
  ])("refuses $name", ({ run: bad, code, names }) => {
    // Act
    const act = () => scoreRun(corpus, bad);

    // Assert
    expect(act).toThrow(RedactBenchError);
    try {
      act();
    } catch (error) {
      expect((error as RedactBenchError).code).toBe(code);
      for (const name of names) expect((error as RedactBenchError).message).toContain(name);
    }
  });

  it.each([
    {
      name: "a type no entity has",
      types: ["PHONE"],
      names: ['"PHONE"', "CREDIT_CARD, PERSON, US_SSN"],
    },
    { name: "an empty list of types", types: [], names: ["at least one type"] },
  ])("refuses $name as a usage error", ({ types, names }) => {
    // Act
    let caught: unknown;
    try {
      scoreRun(corpus, run, { types });
    } catch (error) {
      caught = error;
    }

    // Assert
    expect((caught as RedactBenchError).code).toBe("usage");
    for (const name of names) expect((caught as RedactBenchError).message).toContain(name);
  });

  it("uses the text of the reference it claims to", () => {
    // Assert: the offsets the reference prints for its own document.
    expect(spanOf(SPEC_TEXT, "Jane Doe")).toEqual({ start: 33, end: 41 });
    expect(spanOf(SPEC_TEXT, "536-48-\n1297")).toEqual({ start: 47, end: 59 });
    expect(spanOf(SPEC_TEXT, "45391488 0343 6467")).toEqual({ start: 66, end: 84 });
    expect(spanOf(SPEC_TEXT, "99213")).toEqual({ start: 89, end: 94 });
    expect(spanOf(SPEC_TEXT, "184.00")).toEqual({ start: 97, end: 103 });
  });
});
