// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The corpus in memory (docs/reference/corpus-format.md). Offsets here are always code points: a corpus that
// declares another unit on disk is converted when it is read.

import type { Span } from "./spans.js";
import type { OffsetUnit } from "./text.js";

/** The corpus format this version reads and writes. */
export const CORPUS_FORMAT = 1;

/** The two renderings of a base document. */
export const VARIANTS = ["clean", "noisy"] as const;
/** One of {@link VARIANTS}. */
export type Variant = (typeof VARIANTS)[number];

/** How a value appears: next to a label that names it, or not. */
export const MENTIONS = ["labeled", "bare"] as const;
/** One of {@link MENTIONS}. */
export type Mention = (typeof MENTIONS)[number];

/** The noise models that are on by default, sorted by name. A report always has their rows. */
export const DEFAULT_NOISE_MODELS = ["confusable", "label-split", "linebreak", "regroup"] as const;
/** One of {@link DEFAULT_NOISE_MODELS}. */
export type DefaultNoiseModel = (typeof DEFAULT_NOISE_MODELS)[number];

/** The names an entity can record in `noise`, sorted: the noise models, and `ocr` for the OCR pass. */
export const NOISE_MODELS = [
  "case",
  "columns",
  "confusable",
  "diacritics",
  "label-split",
  "linebreak",
  "ocr",
  "regroup",
  "space-drop",
  "space-insert",
] as const;
/** One of {@link NOISE_MODELS}. */
export type NoiseModel = (typeof NOISE_MODELS)[number];

/** A span that must be redacted. */
export interface Entity {
  readonly id: string;
  readonly type: string;
  /** More than one span when the entity is discontinuous. */
  readonly spans: readonly Span[];
  readonly ref?: string;
  readonly mention?: Mention;
  /** The value before noise. It never appears in a report, a log or an error. */
  readonly canonical?: string;
  readonly noise?: readonly NoiseModel[];
}

/** A decoy or a neutral span: a stretch with an id and a kind. */
export interface Marker {
  readonly id: string;
  readonly kind?: string;
  readonly spans: readonly Span[];
}

/** One document of a corpus, with its ground truth. */
export interface CorpusDocument {
  readonly id: string;
  readonly base?: string;
  readonly variant?: Variant;
  readonly template?: string;
  readonly text: string;
  readonly entities: readonly Entity[];
  /** Spans that look like identifiers and must be kept. */
  readonly decoys: readonly Marker[];
  /** Spans where policies differ: redacting one is neither required nor penalized. */
  readonly neutral: readonly Marker[];
}

/** How many documents, entities and decoys a corpus holds. */
export interface CorpusCounts {
  readonly documents: number;
  readonly entities: number;
  readonly decoys: number;
  /** One entry per entity type, sorted by name. */
  readonly byType: Readonly<Record<string, number>>;
}

/** What produced a generated corpus. */
export interface GeneratorInfo {
  readonly version: string;
  readonly generatorVersion: number;
  readonly profile: string;
  readonly seed: string;
  readonly docs: number;
  readonly templates: readonly string[];
  readonly noise: Readonly<Record<string, number>>;
}

/** What the OCR pass read a corpus with, and how it came through (docs/reference/ocr.md). */
export interface OcrInfo {
  readonly engine: string;
  readonly version: string;
  readonly font: string;
  readonly dpi: number;
  /** Entities that were not read as they were written. */
  readonly misread: number;
  /** Entities of which nothing was read, which are in no noisy document. */
  readonly unreadable: number;
}

/** `manifest.json` as it is on disk. */
export interface Manifest {
  readonly format: number;
  readonly name: string;
  readonly synthetic?: boolean;
  /** The unit of every span in `documents.jsonl`. */
  readonly offsets: OffsetUnit;
  readonly generator?: GeneratorInfo;
  readonly ocr?: OcrInfo;
  readonly counts?: CorpusCounts;
  readonly digest?: string;
}

/** A corpus in memory: the manifest fields, and the documents with code point spans. */
export interface Corpus {
  readonly format: number;
  readonly name: string;
  readonly synthetic?: boolean;
  /** Always `codepoint` in memory, whatever the files declared. */
  readonly offsets: OffsetUnit;
  readonly generator?: GeneratorInfo;
  readonly ocr?: OcrInfo;
  readonly counts: CorpusCounts;
  /** `sha256:` and 64 hex digits: the SHA-256 of the bytes of `documents.jsonl`. */
  readonly digest: string;
  readonly documents: readonly CorpusDocument[];
}

/** The rules of docs/reference/corpus-format.md, and the two ways a file can fail before any rule applies. */
export const VALIDATION_RULES = [
  "json",
  "shape",
  "format",
  "offsets",
  "digest",
  "counts",
  "duplicate-document",
  "duplicate-id",
  "lone-surrogate",
  "span-range",
  "span-overlap",
  "no-significant-character",
  "variant",
  "mention",
  "noise",
  "duplicate-variant",
] as const;

/** One of {@link VALIDATION_RULES}. */
export type ValidationRule = (typeof VALIDATION_RULES)[number];

/** One broken rule: which rule, in which document, and a sentence that says how to fix it. */
export interface ValidationIssue {
  readonly rule: ValidationRule;
  /** The id of the document, when the rule is about one document. */
  readonly document?: string;
  readonly message: string;
}

/** Orders strings by UTF-16 code unit, the same on every machine. */
export function byName(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Counts the documents, entities and decoys of a list of documents. */
export function countCorpus(documents: readonly CorpusDocument[]): CorpusCounts {
  const types = new Map<string, number>();
  let entities = 0;
  let decoys = 0;
  for (const document of documents) {
    entities += document.entities.length;
    decoys += document.decoys.length;
    for (const entity of document.entities) {
      types.set(entity.type, (types.get(entity.type) ?? 0) + 1);
    }
  }
  const byType: Record<string, number> = {};
  for (const type of [...types.keys()].sort(byName)) byType[type] = types.get(type) ?? 0;
  return { documents: documents.length, entities, decoys, byType };
}
