// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { corpusOf, document, entity, SPEC_DOCUMENT, spanOf } from "../../tests/support/builders.js";
import type { Corpus, Mention, NoiseModel, Variant } from "./corpus.js";
import { countCorpus } from "./corpus.js";
import { validateCorpus } from "./corpus-validate.js";

const TEXT = "Patient: Jane Doe\nSSN: 536-48-1297";
const person = entity(TEXT, "e1", "PERSON", "Jane Doe");

describe("validateCorpus", () => {
  it("accepts the document of docs/reference/corpus-format.md", () => {
    // Arrange
    const corpus = corpusOf([SPEC_DOCUMENT]);

    // Act
    const issues = validateCorpus(corpus);

    // Assert
    expect(issues).toEqual([]);
  });

  it("accepts a corpus with no documents", () => {
    // Act
    const issues = validateCorpus(corpusOf([]));

    // Assert
    expect(issues).toEqual([]);
  });

  it.each<{ rule: string; corpus: Corpus; names: string[] }>([
    { rule: "format", corpus: corpusOf([], { format: 2 }), names: ["format 2", '"format" to 1'] },
    { rule: "offsets", corpus: corpusOf([], { offsets: "utf16" }), names: ['"utf16"'] },
    {
      rule: "counts",
      corpus: corpusOf([document("intake-000003", TEXT, { entities: [person] })], {
        counts: { documents: 1, entities: 1, decoys: 0, byType: { US_SSN: 1 } },
      }),
      names: ["byType.PERSON", "byType.US_SSN"],
    },
    {
      rule: "duplicate-document",
      corpus: corpusOf([document("intake-000003", TEXT), document("intake-000003", TEXT)]),
      names: ['"intake-000003"', "2 documents"],
    },
    {
      rule: "duplicate-id",
      corpus: corpusOf([
        document("intake-000003", TEXT, {
          entities: [person],
          neutral: [{ id: "e1", spans: [spanOf(TEXT, "Patient")] }],
        }),
      ]),
      names: ['"intake-000003"', '"e1"'],
    },
    {
      rule: "lone-surrogate",
      corpus: corpusOf([document("intake-000003", `${TEXT}\ud83d`)]),
      names: ['"intake-000003"', "surrogate"],
    },
    {
      rule: "span-range",
      corpus: corpusOf([
        document("intake-000003", TEXT, {
          entities: [{ id: "e1", type: "PERSON", spans: [{ start: 9, end: 99 }] }],
        }),
      ]),
      names: ['"intake-000003"', 'entity "e1"', "[9, 99)", "0 to 34"],
    },
    {
      rule: "span-range",
      corpus: corpusOf([
        document("intake-000003", TEXT, {
          decoys: [{ id: "d1", spans: [{ start: 12, end: 12 }] }],
        }),
      ]),
      names: ['decoy "d1"', "[12, 12)"],
    },
    {
      rule: "span-overlap",
      corpus: corpusOf([
        document("intake-000003", TEXT, {
          entities: [person],
          decoys: [{ id: "d1", spans: [spanOf(TEXT, "Doe\nSSN")] }],
        }),
      ]),
      names: ['entity "e1" [9, 17)', 'decoy "d1" [14, 21)'],
    },
    {
      rule: "no-significant-character",
      corpus: corpusOf([
        document("intake-000003", TEXT, {
          entities: [{ id: "e1", type: "PERSON", spans: [spanOf(TEXT, ": ")] }],
        }),
      ]),
      names: ['"intake-000003"', 'entity "e1"'],
    },
    {
      rule: "variant",
      corpus: corpusOf([document("intake-000003", TEXT, { variant: "blurry" as Variant })]),
      names: ['"intake-000003"', '"clean" or "noisy"'],
    },
    {
      rule: "mention",
      corpus: corpusOf([
        document("intake-000003", TEXT, {
          entities: [{ ...person, mention: "implied" as Mention }],
        }),
      ]),
      names: ['entity "e1"', '"labeled" or "bare"'],
    },
    {
      rule: "noise",
      corpus: corpusOf([
        document("intake-000003", TEXT, {
          entities: [{ ...person, noise: ["regroup", "smudge" as NoiseModel] }],
        }),
      ]),
      names: ['entity "e1"', '"linebreak"'],
    },
    {
      rule: "duplicate-variant",
      corpus: corpusOf([
        document("intake-000003.noisy", TEXT, { base: "intake-000003", variant: "noisy" }),
        document("intake-000003.again", TEXT, { base: "intake-000003", variant: "noisy" }),
      ]),
      names: ['"intake-000003.again"', '"intake-000003.noisy"', "at most one"],
    },
  ])("reports the $rule rule", ({ rule, corpus, names }) => {
    // Act
    const issues = validateCorpus(corpus);

    // Assert
    expect(issues.length).toBeGreaterThan(0);
    expect(new Set(issues.map((issue) => issue.rule))).toEqual(new Set([rule]));
    const messages = issues.map((issue) => issue.message).join("\n");
    for (const name of names) expect(messages).toContain(name);
  });

  it("allows one clean and one noisy document per base", () => {
    // Arrange
    const corpus = corpusOf([
      document("intake-000003.clean", TEXT, { base: "intake-000003", variant: "clean" }),
      document("intake-000003.noisy", TEXT, { base: "intake-000003", variant: "noisy" }),
    ]);

    // Act
    const issues = validateCorpus(corpus);

    // Assert
    expect(issues).toEqual([]);
  });

  it("never quotes the text or a canonical value", () => {
    // Arrange: a document that breaks several rules at once.
    const broken = document("intake-000003", TEXT, {
      entities: [
        { ...person, canonical: "Jane Doe" },
        { id: "e1", type: "US_SSN", spans: [{ start: 14, end: 400 }], canonical: "536-48-1297" },
      ],
    });
    const corpus = corpusOf([broken], { counts: countCorpus([]) });

    // Act
    const messages = validateCorpus(corpus)
      .map((issue) => issue.message)
      .join("\n");

    // Assert
    expect(messages).not.toContain("Jane");
    expect(messages).not.toContain("536");
  });
});
