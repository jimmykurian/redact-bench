// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// What `explain` prints (docs/reference/reports.md). It is the only output that holds document text, so
// it goes to the terminal and nowhere else. Every status is a word.

import type { Explanation } from "../domain/explain.js";
import type { Report } from "../domain/report.js";
import { redactorWords } from "./format.js";

const NOT_RECORDED = "not recorded";

/** One document as lines of text: the facts first, then the text with its markers. */
export function renderExplanation(
  explanation: Explanation,
  about: { readonly corpus: string; readonly redactor: Report["redactor"] },
): string {
  const { error, entities, decoys, predicted } = explanation;
  const lines = [
    `document: ${explanation.document}`,
    `corpus: ${about.corpus}`,
    `redactor: ${redactorWords(about.redactor)}`,
    error === null
      ? `prediction: ${predicted.length} ${predicted.length === 1 ? "span" : "spans"}`
      : `prediction: error ${error.kind}; ${error.message}`,
    ...entities.map(
      (entity) =>
        `entity ${entity.id}: type ${entity.type}; mention ${entity.mention ?? NOT_RECORDED}; outcome ${entity.outcome ?? "not scored, outside the scope"}; covered ${entity.covered} of ${entity.size} significant characters; noise ${entity.noise === null ? NOT_RECORDED : entity.noise.join(", ") || "none"}`,
    ),
    ...decoys.map(
      (decoy) =>
        `decoy ${decoy.id}: kind ${decoy.kind ?? NOT_RECORDED}; outcome ${decoy.hit ? "hit" : "not hit"}; covered ${decoy.covered} of ${decoy.size} significant characters`,
    ),
    ...predicted.map(
      (span) =>
        `predicted ${span.id}: from ${span.start} to ${span.end}; label ${span.label ?? "none"}`,
    ),
    "text: below, with <id> before and </id> after each entity (e), decoy (d) and predicted span (p)",
    explanation.marked,
  ];
  return `${lines.join("\n")}\n`;
}
