// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// explain (docs/reference/reports.md): one document, for debugging. This is the only place the text of a
// document and its values are put together for a person to read.

import type { CorpusDocument, Mention, NoiseModel } from "./corpus.js";
import type { Outcome } from "./report.js";
import type { ErrorKind, Prediction } from "./run.js";
import { scoreDocument } from "./scoring.js";
import { countCovered, coverageMask, type Span, toCodePointSpans } from "./spans.js";
import { codePoints, significantMask } from "./text.js";

/** What happened to one entity of the document. */
export interface ExplainedEntity {
  readonly id: string;
  readonly type: string;
  /** `null` when the corpus does not carry it. */
  readonly mention: Mention | null;
  /** `null` when the corpus does not carry it; empty for an entity no noise touched. */
  readonly noise: readonly NoiseModel[] | null;
  /** `null` for an entity outside the scope, which is not scored. */
  readonly outcome: Outcome | null;
  /** The significant characters the predicted spans cover, of `size`. */
  readonly covered: number;
  readonly size: number;
}

/** What happened to one decoy: it is hit when any significant character is covered. */
export interface ExplainedDecoy {
  readonly id: string;
  /** `null` when the corpus does not carry it. */
  readonly kind: string | null;
  readonly hit: boolean;
  readonly covered: number;
  readonly size: number;
}

/** One predicted span, numbered `p1`, `p2` and so on in the order of the run. */
export interface ExplainedSpan extends Span {
  readonly id: string;
  readonly label: string | null;
}

/** Everything `explain` shows for one document. */
export interface Explanation {
  readonly document: string;
  /** Why the document has no predicted spans, when it ended in an error. */
  readonly error: { readonly kind: ErrorKind; readonly message: string } | null;
  readonly entities: readonly ExplainedEntity[];
  readonly decoys: readonly ExplainedDecoy[];
  readonly predicted: readonly ExplainedSpan[];
  /** The text with `<id>` before and `</id>` after each entity, decoy and predicted span. */
  readonly marked: string;
}

interface Stretch extends Span {
  readonly id: string;
  /** Gold stretches open before predicted ones that start at the same place. */
  readonly rank: number;
}

/** Puts `<id>` and `</id>` around every stretch. Stretches may cross; each tag names its own. */
export function markText(text: string, stretches: readonly Stretch[]): string {
  const points = codePoints(text);
  const opening = new Map<number, Stretch[]>();
  const closing = new Map<number, Stretch[]>();
  for (const stretch of stretches) {
    opening.set(stretch.start, [...(opening.get(stretch.start) ?? []), stretch]);
    closing.set(stretch.end, [...(closing.get(stretch.end) ?? []), stretch]);
  }
  let marked = "";
  for (let position = 0; position <= points.length; position += 1) {
    // What opened last closes first; the longest stretch opens first.
    const closers = [...(closing.get(position) ?? [])].sort(
      (a, b) => b.start - a.start || b.rank - a.rank,
    );
    const openers = [...(opening.get(position) ?? [])].sort(
      (a, b) => b.end - a.end || a.rank - b.rank,
    );
    marked += closers.map((stretch) => `</${stretch.id}>`).join("");
    marked += openers.map((stretch) => `<${stretch.id}>`).join("");
    const point = points[position];
    if (point !== undefined) marked += String.fromCodePoint(point);
  }
  return marked;
}

/**
 * Explains one document: the outcome of each entity and decoy, the predicted spans, and
 * the text with markers. `scope` is the set of types being scored.
 */
export function explainDocument(
  document: CorpusDocument,
  prediction: Prediction,
  scope: ReadonlySet<string>,
): Explanation {
  const converted =
    "error" in prediction
      ? undefined
      : toCodePointSpans(document.text, prediction.spans, "codepoint");
  const error =
    "error" in prediction
      ? { kind: prediction.error, message: prediction.message }
      : converted?.ok === true
        ? null
        : {
            kind: "malformed-span" as const,
            message: "A span of the prediction cannot be placed on the text of the document.",
          };
  const spans = converted?.ok === true ? converted.spans : [];
  const predicted = spans.map(
    (span, index): ExplainedSpan => ({
      id: `p${index + 1}`,
      start: span.start,
      end: span.end,
      label: span.label ?? null,
    }),
  );

  const length = codePoints(document.text).length;
  const significant = significantMask(document.text);
  const covered = coverageMask(length, predicted);
  const scored = new Map(
    scoreDocument(document, predicted, scope).entities.map((score) => [score.entity.id, score]),
  );
  const entities = document.entities.map((entity): ExplainedEntity => {
    const score = scored.get(entity.id);
    return {
      id: entity.id,
      type: entity.type,
      mention: entity.mention ?? null,
      noise: entity.noise ?? null,
      outcome: score?.outcome ?? null,
      covered: countCovered(entity.spans, covered, significant),
      size: countCovered(entity.spans, significant, significant),
    };
  });
  const decoys = document.decoys.map((decoy): ExplainedDecoy => {
    const count = countCovered(decoy.spans, covered, significant);
    return {
      id: decoy.id,
      kind: decoy.kind ?? null,
      hit: count > 0,
      covered: count,
      size: countCovered(decoy.spans, significant, significant),
    };
  });

  const gold = [...document.entities, ...document.decoys].flatMap(({ id, spans: own }) =>
    own.map((span): Stretch => ({ id, start: span.start, end: span.end, rank: 0 })),
  );
  const marked = markText(document.text, [
    ...gold,
    ...predicted.map(({ id, start, end }): Stretch => ({ id, start, end, rank: 1 })),
  ]);
  return { document: document.id, error, entities, decoys, predicted, marked };
}
