// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Builders the tests share. Every value comes from tests/fixtures/README.md.

import {
  type Corpus,
  type CorpusDocument,
  countCorpus,
  type Entity,
} from "../../src/domain/corpus.js";
import type { Prediction, Run } from "../../src/domain/run.js";
import type { Span } from "../../src/domain/spans.js";
import { codePointLength } from "../../src/domain/text.js";

/** The code point span of the `nth` occurrence of `value` in `text`. */
export function spanOf(text: string, value: string, nth = 0): Span {
  let index = -1;
  for (let found = 0; found <= nth; found += 1) {
    index = text.indexOf(value, index + 1);
    if (index < 0) throw new Error(`The test text has no occurrence ${nth} of the value.`);
  }
  const start = codePointLength(text.slice(0, index));
  return { start, end: start + codePointLength(value) };
}

/** An entity over one occurrence of a value. */
export function entity(
  text: string,
  id: string,
  type: string,
  value: string,
  more: Partial<Entity> = {},
): Entity {
  return { id, type, spans: [spanOf(text, value)], ...more };
}

/** A document with no ground truth unless given. */
export function document(
  id: string,
  text: string,
  more: Partial<CorpusDocument> = {},
): CorpusDocument {
  return { id, text, entities: [], decoys: [], neutral: [], ...more };
}

export const DIGEST = `sha256:${"ab".repeat(32)}`;

/** A corpus in memory over the documents, with counts that match. */
export function corpusOf(documents: readonly CorpusDocument[], more: Partial<Corpus> = {}): Corpus {
  return {
    format: 1,
    name: "corpus-test",
    offsets: "codepoint",
    counts: countCorpus(documents),
    digest: DIGEST,
    documents,
    ...more,
  };
}

/** A run over the predictions, made on the corpus with {@link DIGEST}. */
export function runOf(predictions: readonly Prediction[], more: Partial<Run> = {}): Run {
  return {
    format: 1,
    corpus: { name: "corpus-test", digest: DIGEST },
    redactor: {
      name: "my-redactor",
      version: "0.3.1",
      kind: "command",
      options: {},
      offsets: "codepoint",
      mode: "spans",
    },
    documents: predictions.length,
    errors: predictions.filter((prediction) => "error" in prediction).length,
    timing: { totalMs: 12, p50Ms: 2, p95Ms: 4 },
    environment: { node: "22.13.0", platform: "linux", arch: "x64" },
    startedAt: "2026-12-01T00:00:00.000Z",
    predictions,
    ...more,
  };
}

/** The text of the document in docs/reference/corpus-format.md. */
export const SPEC_TEXT =
  "Lakeshore Family Clinic\nPatient: Jane Doe\nSSN: 536-48-\n1297\nCard: 45391488 0343 6467\nCPT 99213  $184.00";

/** The document in docs/reference/corpus-format.md, with the offsets that page prints. */
export const SPEC_DOCUMENT: CorpusDocument = {
  id: "intake-000003.noisy",
  base: "intake-000003",
  variant: "noisy",
  template: "intake",
  text: SPEC_TEXT,
  entities: [
    {
      id: "e1",
      type: "PERSON",
      spans: [{ start: 33, end: 41 }],
      ref: "patient.name",
      mention: "labeled",
      canonical: "Jane Doe",
      noise: [],
    },
    {
      id: "e2",
      type: "US_SSN",
      spans: [{ start: 47, end: 59 }],
      ref: "patient.ssn",
      mention: "labeled",
      canonical: "536-48-1297",
      noise: ["linebreak"],
    },
    {
      id: "e3",
      type: "CREDIT_CARD",
      spans: [{ start: 66, end: 84 }],
      ref: "payment.card",
      mention: "labeled",
      canonical: "4539 1488 0343 6467",
      noise: ["regroup"],
    },
  ],
  decoys: [
    { id: "d1", kind: "procedure-code", spans: [{ start: 89, end: 94 }] },
    { id: "d2", kind: "amount", spans: [{ start: 97, end: 103 }] },
  ],
  neutral: [{ id: "n1", kind: "facility-name", spans: [{ start: 0, end: 23 }] }],
};

/** The spans a redactor returns in docs/reference/scoring.md. */
export const SPEC_SPANS: readonly Span[] = [
  { start: 0, end: 23 },
  { start: 33, end: 45 },
  { start: 47, end: 54 },
  { start: 89, end: 94 },
];
