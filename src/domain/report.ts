// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// report.json in memory (docs/reference/reports.md). Every key is always present, in the order written
// here; a report never holds document text or entity values.

import type { DefaultNoiseModel, Mention, NoiseModel, Variant } from "./corpus.js";

/** The report format this version writes. */
export const REPORT_FORMAT = 2;

/** The report formats `baseline --report` reads: they hold recall in the same place. */
export const RECORDED_REPORT_FORMATS: readonly number[] = [1, 2];

/** How many leaks a report lists unless told otherwise. */
export const DEFAULT_MAX_LEAKS = 50;

/** What happened to one entity. */
export const OUTCOMES = ["redacted", "partial", "missed"] as const;
/** One of {@link OUTCOMES}. */
export type Outcome = (typeof OUTCOMES)[number];

/** The seven fields every breakdown row starts with. */
export interface Row {
  readonly entities: number;
  readonly redacted: number;
  readonly partial: number;
  readonly missed: number;
  /** Entities fully redacted over entities; `null` when there are none. */
  readonly recall: number | null;
  /** The Wilson 95% interval for `recall`. */
  readonly recallInterval: readonly [number, number] | null;
  /** Significant characters covered over significant characters in entities. */
  readonly charRecall: number | null;
}

/** What noise did to entities that appear in both variants of a base. */
export interface PairCounts {
  readonly paired: number;
  /** Pairs redacted on the clean variant. */
  readonly cleanRedacted: number;
  /** Of those, the pairs not redacted on the noisy variant. */
  readonly lost: number;
  readonly lostRate: number | null;
}

/** Whether the found entities were called what they are (docs/reference/labels.md). */
export interface LabelCounts {
  /** In-scope entities that were redacted or partially redacted. */
  readonly found: number;
  readonly right: number;
  readonly wrong: number;
  /** Found entities that no span with a known label covers. */
  readonly unlabeled: number;
  /** right / (right + wrong); `null` when both are 0. */
  readonly agreement: number | null;
}

/** The label counts of the whole run, the map they were read under, and the unknown spans. */
export interface LabelSummary extends LabelCounts {
  readonly map: "config" | "builtin" | "none";
  /** Predicted spans whose label the map does not know, as the redactor gave them. */
  readonly unknownSpans: number;
}

/** The headline row and the numbers that are not per entity. */
export interface Summary extends Row {
  readonly precision: number | null;
  readonly overRedaction: number | null;
  readonly spuriousSpans: number;
  readonly decoys: number;
  readonly decoyHits: number;
  readonly decoyHitRate: number | null;
  readonly documents: number;
  readonly leakingDocuments: number;
  readonly docLeakRate: number | null;
  readonly errors: number;
}

/** One failed gate check. */
export interface GateFailure {
  readonly check: string;
  readonly required: number;
  readonly actual: number | null;
}

/** Whether the gate passed, and every check that failed. */
export interface GateResult {
  readonly passed: boolean;
  readonly failures: readonly GateFailure[];
}

/** One entity that was not redacted. It carries ids and counts, never the value. */
export interface Leak {
  readonly doc: string;
  readonly entity: string;
  readonly type: string;
  readonly outcome: Exclude<Outcome, "redacted">;
  readonly coverage: number;
  readonly variant: Variant | null;
  readonly mention: Mention | null;
  readonly noise: readonly NoiseModel[];
}

/** The scores for one run. */
export interface Report {
  readonly format: number;
  readonly corpus: { readonly name: string; readonly digest: string; readonly documents: number };
  readonly redactor: {
    readonly name: string;
    readonly version: string | null;
    readonly options: Readonly<Record<string, unknown>>;
  };
  readonly scope: { readonly types: readonly string[] };
  readonly summary: Summary;
  readonly byType: Readonly<
    Record<string, Row & { readonly byMention: Record<Mention, Row>; readonly labels: LabelCounts }>
  >;
  readonly byVariant: Readonly<Record<Variant, Row>>;
  /** A model that is off by default has a row only when an entity of the corpus names it. */
  readonly byNoise: Readonly<
    Record<"none" | DefaultNoiseModel, Row & PairCounts> &
      Partial<Record<NoiseModel, Row & PairCounts>>
  >;
  readonly byMention: Readonly<Record<Mention, Row>>;
  readonly pairs: PairCounts;
  readonly labels: LabelSummary;
  readonly gate: GateResult;
  readonly leaks: readonly Leak[];
}
