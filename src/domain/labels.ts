// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Which label map applies to a run, and what a span's label says under it
// (docs/reference/labels.md). A label never changes what a span covers.

import { byName, type Corpus } from "./corpus.js";
import { RedactBenchError } from "./errors.js";
import { BUILTIN_LABEL_MAPS, type LabelMap } from "./label-maps.js";
import type { Run } from "./run.js";

export type { LabelMap } from "./label-maps.js";

/** A label map as the config writes it: one type, or a list of types, for each label. */
export type LabelMapInput = Readonly<Record<string, string | readonly string[]>>;

/** Where a report's label map came from. */
export type LabelMapSource = "config" | "builtin" | "none";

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
