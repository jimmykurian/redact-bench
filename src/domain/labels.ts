// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Which label map applies to a run, and what a span's label says under it
// (docs/reference/labels.md). A label never changes what a span covers.

import { byName, type Corpus, type Entity } from "./corpus.js";
import { RedactBenchError } from "./errors.js";
import { BUILTIN_LABEL_MAPS, type LabelMap } from "./label-maps.js";
import type { LabelSummary } from "./report.js";
import type { PredictedSpan, Run } from "./run.js";

export type { LabelMap } from "./label-maps.js";

/** A label map as the config writes it: one type, or a list of types, for each label. */
export type LabelMapInput = Readonly<Record<string, string | readonly string[]>>;

/** Where a report's label map came from. */
export type LabelMapSource = LabelSummary["map"];

/** The label map a run is scored under, and where it came from. */
export interface ChosenLabelMap {
  readonly map: LabelMap;
  readonly source: LabelMapSource;
}

/** What a span's label says: corpus types (none, for a known label that means none), unknown, or nothing. */
export type LabelReading =
  | { readonly kind: "known"; readonly types: readonly string[] }
  | { readonly kind: "unknown" }
  | { readonly kind: "none" };

const UNKNOWN: LabelReading = { kind: "unknown" };
const NO_LABEL: LabelReading = { kind: "none" };

/** Every entity type of the corpus. */
export function corpusTypes(corpus: Corpus): ReadonlySet<string> {
  return new Set(corpus.documents.flatMap((document) => document.entities.map((e) => e.type)));
}

/**
 * The label map for a run: the built-in map of a built-in redactor, with the given entries
 * laid over it. A built-in entry whose types the corpus lacks is left out, so its label is
 * unknown there. A given entry that names a type the corpus lacks is a usage error.
 */
export function chooseLabelMap(corpus: Corpus, run: Run, given?: LabelMapInput): ChosenLabelMap {
  const types = corpusTypes(corpus);
  const builtin =
    run.redactor.kind === "builtin" ? BUILTIN_LABEL_MAPS.get(run.redactor.name) : undefined;
  const map = new Map<string, readonly string[]>();
  for (const [label, meant] of builtin ?? []) {
    const kept = meant.filter((type) => types.has(type));
    if (meant.length === 0 || kept.length > 0) map.set(label, kept);
  }
  for (const [label, value] of Object.entries(given ?? {})) {
    const meant = typeof value === "string" ? [value] : value;
    for (const type of meant) {
      if (!types.has(type)) {
        throw new RedactBenchError(
          "usage",
          `The label map gives the label "${label}" the type "${type}", which no entity in corpus "${corpus.name}" has; use one or more of: ${[...types].sort(byName).join(", ")}.`,
        );
      }
    }
    map.set(label, [...new Set(meant)].sort(byName));
  }
  const source = given !== undefined ? "config" : builtin !== undefined ? "builtin" : "none";
  return { map, source };
}

/**
 * What a span's label says under a map: the types the map gives it; otherwise the type it
 * names, when it is exactly a type of the corpus; otherwise unknown.
 */
export function readLabel(
  label: string | undefined,
  map: LabelMap,
  types: ReadonlySet<string>,
): LabelReading {
  if (label === undefined) return NO_LABEL;
  const meant = map.get(label);
  if (meant !== undefined) return { kind: "known", types: meant };
  return types.has(label) ? { kind: "known", types: [label] } : UNKNOWN;
}

/** What a found entity was called: its type, another, or nothing the map knows. */
export type LabelOutcome = "right" | "wrong" | "unlabeled";

/** Reads a span's label under one map and one corpus. */
export type LabelReader = (label: string | undefined) => LabelReading;

/** A reader for the labels of a run scored under `chosen` on a corpus with these types. */
export function labelReader(chosen: ChosenLabelMap, types: ReadonlySet<string>): LabelReader {
  return (label) => readLabel(label, chosen.map, types);
}

function coversSignificant(span: PredictedSpan, entity: Entity, significant: Uint8Array): boolean {
  for (const part of entity.spans) {
    const end = Math.min(span.end, part.end);
    for (let position = Math.max(span.start, part.start); position < end; position += 1) {
      if (significant[position] === 1) return true;
    }
  }
  return false;
}

/**
 * The label outcome of a found entity: `right` when every covering span with a known label
 * gives its type, `wrong` when one gives another, `unlabeled` when none has a known label.
 * A covering span covers at least one significant position of the entity.
 */
export function labelOutcome(
  entity: Entity,
  predicted: readonly PredictedSpan[],
  significant: Uint8Array,
  read: LabelReader,
): LabelOutcome {
  let outcome: LabelOutcome = "unlabeled";
  for (const span of predicted) {
    const reading = read(span.label);
    if (reading.kind !== "known" || !coversSignificant(span, entity, significant)) continue;
    if (!reading.types.includes(entity.type)) return "wrong";
    outcome = "right";
  }
  return outcome;
}

/** One label the map does not know, and how many spans gave it. */
export interface UnknownLabel {
  readonly label: string;
  readonly spans: number;
}

/** Adds the spans whose label is unknown to `counts`, by label. */
export function countUnknownLabels(
  predicted: readonly PredictedSpan[],
  read: LabelReader,
  counts: Map<string, number>,
): void {
  for (const span of predicted) {
    if (span.label !== undefined && read(span.label).kind === "unknown") {
      counts.set(span.label, (counts.get(span.label) ?? 0) + 1);
    }
  }
}

/** The unknown labels, most spans first, then by name. */
export function unknownLabelList(counts: ReadonlyMap<string, number>): UnknownLabel[] {
  return [...counts]
    .map(([label, spans]) => ({ label, spans }))
    .sort((a, b) => b.spans - a.spans || byName(a.label, b.label));
}
