// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { RedactBenchError } from "../domain/errors.js";
import { type Explanation, explainDocument } from "../domain/explain.js";
import type { Report } from "../domain/report.js";
import { scoreRun } from "../domain/scoring.js";
import { type CorpusPorts, loadCorpus } from "./load-corpus.js";
import { loadRun } from "./score.js";

/** What the explain use case is asked to do. */
export interface ExplainRequest {
  readonly corpus: string;
  readonly run: string;
  /** The id of the document to explain. */
  readonly doc: string;
  /** The types in scope. Every type in the corpus when absent. */
  readonly types?: readonly string[];
}

/** One explained document, and the corpus and redactor it belongs to. */
export interface Explained {
  readonly explanation: Explanation;
  readonly corpus: string;
  readonly redactor: Report["redactor"];
}

/**
 * The explain use case (docs/reference/reports.md): reads a corpus and a run, checks one against the
 * other as `score` does, and explains one document.
 */
export async function explainDirectories(
  request: ExplainRequest,
  ports: CorpusPorts,
): Promise<Explained> {
  const corpus = await loadCorpus(request.corpus, ports);
  const run = await loadRun(request.run, ports.storage);
  // Scoring checks the digest, the one line per document and the types, as `score` does.
  const report = scoreRun(corpus, run, request.types === undefined ? {} : { types: request.types });
  const document = corpus.documents.find((candidate) => candidate.id === request.doc);
  const prediction = run.predictions.find((candidate) => candidate.id === request.doc);
  if (document === undefined || prediction === undefined) {
    const [first] = corpus.documents;
    throw new RedactBenchError(
      "usage",
      `No document in corpus "${corpus.name}" has the id "${request.doc}"; ${first === undefined ? "the corpus has no documents" : `an id looks like "${first.id}"`}.`,
    );
  }
  return {
    explanation: explainDocument(document, prediction, new Set(report.scope.types)),
    corpus: corpus.name,
    redactor: report.redactor,
  };
}
