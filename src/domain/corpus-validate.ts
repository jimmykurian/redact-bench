// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The validation rules of docs/reference/corpus-format.md, over a corpus in memory. Messages name the document id
// and the fix, and never quote text or values.

import {
  byName,
  CORPUS_FORMAT,
  type Corpus,
  type CorpusDocument,
  countCorpus,
  MENTIONS,
  NOISE_MODELS,
  VARIANTS,
  type ValidationIssue,
} from "./corpus.js";
import { type Span, spansOverlap } from "./spans.js";
import { codePointLength, hasLoneSurrogate, significantMask } from "./text.js";

/**
 * Checks every rule of docs/reference/corpus-format.md except the digest, which only the reader can check against
 * the file. An empty list means the corpus is valid.
 */
export function validateCorpus(corpus: Corpus): ValidationIssue[] {
  return checkCorpus(corpus, new Set());
}

/** {@link validateCorpus}, leaving out the per-document rules for the documents in `skip`. */
export function checkCorpus(corpus: Corpus, skip: ReadonlySet<number>): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (corpus.format !== CORPUS_FORMAT) {
    issues.push({
      rule: "format",
      message: `The corpus has format ${JSON.stringify(corpus.format)}; this version reads format ${CORPUS_FORMAT}, so set "format" to ${CORPUS_FORMAT}.`,
    });
  }
  if (corpus.offsets !== "codepoint") {
    issues.push({
      rule: "offsets",
      message: `The corpus in memory declares "offsets" ${JSON.stringify(corpus.offsets)}; a corpus in memory uses code points, so read it with readCorpus or set "offsets" to "codepoint".`,
    });
  }
  issues.push(...checkCounts(corpus), ...checkDocumentIds(corpus.documents));
  for (const [index, document] of corpus.documents.entries()) {
    if (!skip.has(index)) issues.push(...checkDocument(document));
  }
  issues.push(...checkVariants(corpus.documents));
  return issues;
}

function checkCounts(corpus: Corpus): ValidationIssue[] {
  const actual = countCorpus(corpus.documents);
  const issues: ValidationIssue[] = [];
  const differ = (field: string, declared: number | undefined, found: number | undefined) => {
    if (declared === found) return;
    issues.push({
      rule: "counts",
      message: `The counts say ${field} is ${declared ?? "absent"} but the documents have ${found ?? "none"}; correct "counts" or remove it.`,
    });
  };
  differ("documents", corpus.counts.documents, actual.documents);
  differ("entities", corpus.counts.entities, actual.entities);
  differ("decoys", corpus.counts.decoys, actual.decoys);
  const types = new Set([...Object.keys(corpus.counts.byType), ...Object.keys(actual.byType)]);
  for (const type of [...types].sort(byName)) {
    differ(`byType.${type}`, corpus.counts.byType[type], actual.byType[type]);
  }
  return issues;
}

function checkDocumentIds(documents: readonly CorpusDocument[]): ValidationIssue[] {
  const uses = new Map<string, number>();
  for (const { id } of documents) uses.set(id, (uses.get(id) ?? 0) + 1);
  return [...uses]
    .filter(([, count]) => count > 1)
    .map(([id, count]) => ({
      rule: "duplicate-document" as const,
      document: id,
      message: `Document id "${id}" is used by ${count} documents; give each document its own id.`,
    }));
}

interface Owned {
  readonly owner: string;
  readonly span: Span;
}

function checkDocument(document: CorpusDocument): ValidationIssue[] {
  const where = `Document "${document.id}"`;
  const issues: ValidationIssue[] = [];
  const issue = (rule: ValidationIssue["rule"], message: string) =>
    issues.push({ rule, document: document.id, message: `${where}: ${message}` });

  if (hasLoneSurrogate(document.text)) {
    issue(
      "lone-surrogate",
      "the text has a surrogate that is not half of a pair; replace it with a whole character.",
    );
  }

  const groups = [
    { label: "entity", items: document.entities },
    { label: "decoy", items: document.decoys },
    { label: "neutral span", items: document.neutral },
  ];
  const uses = new Map<string, number>();
  for (const { items } of groups) {
    for (const { id } of items) uses.set(id, (uses.get(id) ?? 0) + 1);
  }
  for (const [id, count] of uses) {
    if (count > 1) {
      issue(
        "duplicate-id",
        `the id "${id}" is used ${count} times among its entities, decoys and neutral spans; give each its own id.`,
      );
    }
  }

  const length = codePointLength(document.text);
  const placed: Owned[] = [];
  for (const { label, items } of groups) {
    for (const item of items) {
      for (const span of item.spans) {
        const owner = `${label} "${item.id}"`;
        if (
          !Number.isInteger(span.start) ||
          !Number.isInteger(span.end) ||
          span.start < 0 ||
          span.start >= span.end ||
          span.end > length
        ) {
          issue(
            "span-range",
            `${owner} has the span [${span.start}, ${span.end}), which must lie inside the text (0 to ${length}) with start before end; correct the span.`,
          );
        } else {
          placed.push({ owner, span });
        }
      }
    }
  }

  placed.sort((a, b) => a.span.start - b.span.start || a.span.end - b.span.end);
  for (const [index, current] of placed.entries()) {
    for (const other of placed.slice(index + 1)) {
      if (other.span.start >= current.span.end) break;
      if (spansOverlap(current.span, other.span)) {
        issue(
          "span-overlap",
          `${current.owner} [${current.span.start}, ${current.span.end}) overlaps ${other.owner} [${other.span.start}, ${other.span.end}); spans of entities, decoys and neutral spans may not overlap, so correct one of them.`,
        );
      }
    }
  }

  const significant = significantMask(document.text);
  for (const entity of document.entities) {
    const counted = entity.spans.some((span) => {
      for (let position = Math.max(0, span.start); position < span.end; position += 1) {
        if (significant[position] === 1) return true;
      }
      return false;
    });
    if (!counted) {
      issue(
        "no-significant-character",
        `entity "${entity.id}" covers no letter or digit; an entity needs at least one, so correct its spans or remove it.`,
      );
    }
    if (entity.mention !== undefined && !(MENTIONS as readonly string[]).includes(entity.mention)) {
      issue(
        "mention",
        `entity "${entity.id}" has a "mention" that is not known; use "labeled" or "bare".`,
      );
    }
    const unknown = (entity.noise ?? []).filter(
      (model) => !(NOISE_MODELS as readonly string[]).includes(model),
    );
    if (unknown.length > 0) {
      issue(
        "noise",
        `entity "${entity.id}" names ${unknown.length} noise model(s) that are not known; use ${NOISE_MODELS.map((model) => `"${model}"`).join(", ")}.`,
      );
    }
  }

  if (
    document.variant !== undefined &&
    !(VARIANTS as readonly string[]).includes(document.variant)
  ) {
    issue("variant", 'the "variant" is not known; use "clean" or "noisy".');
  }
  return issues;
}

function checkVariants(documents: readonly CorpusDocument[]): ValidationIssue[] {
  const seen = new Map<string, string>();
  const issues: ValidationIssue[] = [];
  for (const document of documents) {
    if (document.base === undefined || document.variant === undefined) continue;
    const key = `${document.variant}\u0000${document.base}`;
    const first = seen.get(key);
    if (first === undefined) {
      seen.set(key, document.id);
      continue;
    }
    issues.push({
      rule: "duplicate-variant",
      document: document.id,
      message: `Document "${document.id}": base "${document.base}" already has the ${document.variant} document "${first}"; a base has at most one document per variant, so change the base or the variant.`,
    });
  }
  return issues;
}
