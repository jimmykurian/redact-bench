// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Turns the text of manifest.json and documents.jsonl into a corpus in memory (docs/reference/corpus-format.md):
// checks the shape of every value, converts spans to code points, fills in counts, and
// runs the validation rules.

import {
  type Corpus,
  type CorpusCounts,
  type CorpusDocument,
  countCorpus,
  type Entity,
  type GeneratorInfo,
  type Manifest,
  type Marker,
  type Mention,
  type NoiseModel,
  type OcrInfo,
  type ValidationIssue,
  type Variant,
} from "./corpus.js";
import { checkCorpus } from "./corpus-validate.js";
import { isObject, type JsonObject, jsonLines, parseJson } from "./json.js";
import type { Span } from "./spans.js";
import {
  boundaries,
  isOffsetUnit,
  OFFSET_UNITS,
  type OffsetUnit,
  toCodePointOffset,
} from "./text.js";

/** The files of a corpus as text, and the digest of `documents.jsonl` as it is on disk. */
export interface CorpusSource {
  readonly manifest: string;
  readonly documents: string;
  readonly digest: string;
}

/** A corpus, or every reason it is not one. */
export type ParsedCorpus =
  | { readonly ok: true; readonly corpus: Corpus }
  | { readonly ok: false; readonly issues: ValidationIssue[] };

const DIGEST = /^sha256:[0-9a-f]{64}$/;

/** Parses and validates a corpus. Every problem is reported, not only the first. */
export function parseCorpus(source: CorpusSource): ParsedCorpus {
  const issues: ValidationIssue[] = [];
  const manifest = parseManifest(source.manifest, issues);
  if (manifest === undefined) return { ok: false, issues };

  if (manifest.digest !== undefined && manifest.digest !== source.digest) {
    issues.push({
      rule: "digest",
      message: `The manifest digest starts ${manifest.digest.slice(0, 15)} but documents.jsonl hashes to ${source.digest.slice(0, 15)}; the file changed after the manifest was written, so generate the corpus again or correct "digest".`,
    });
  }

  const documents: CorpusDocument[] = [];
  const broken = new Set<number>();
  for (const { number, line } of jsonLines(source.documents)) {
    const before = issues.length;
    const document = parseDocument(line, number, manifest.offsets, issues);
    if (document === undefined) continue;
    if (issues.length > before) broken.add(documents.length);
    documents.push(document);
  }

  const corpus: Corpus = {
    format: manifest.format,
    name: manifest.name,
    ...(manifest.synthetic === undefined ? {} : { synthetic: manifest.synthetic }),
    offsets: "codepoint",
    ...(manifest.generator === undefined ? {} : { generator: manifest.generator }),
    ...(manifest.ocr === undefined ? {} : { ocr: manifest.ocr }),
    counts: manifest.counts ?? countCorpus(documents),
    digest: source.digest,
    documents,
  };
  issues.push(...checkCorpus(corpus, broken));
  return issues.length === 0 ? { ok: true, corpus } : { ok: false, issues };
}

function shape(message: string, document?: string): ValidationIssue {
  return { rule: "shape", ...(document === undefined ? {} : { document }), message };
}

function parseManifest(text: string, issues: ValidationIssue[]): Manifest | undefined {
  const parsed = parseJson(text);
  if (parsed === undefined || !isObject(parsed.value)) {
    issues.push({
      rule: "json",
      message: "manifest.json is not a JSON object; write it as the corpus format reference shows.",
    });
    return undefined;
  }
  const raw = parsed.value;
  const before = issues.length;
  const bad = (field: string, expected: string) =>
    issues.push(shape(`manifest.json: "${field}" must be ${expected}.`));

  if (typeof raw.format !== "number") bad("format", "the number 1");
  if (typeof raw.name !== "string" || raw.name === "") bad("name", "a non-empty string");
  if (raw.offsets === undefined) {
    bad("offsets", `one of ${OFFSET_UNITS.map((unit) => `"${unit}"`).join(", ")}`);
  } else if (!isOffsetUnit(raw.offsets)) {
    issues.push({
      rule: "offsets",
      message: `manifest.json: "offsets" is not a known unit; use ${OFFSET_UNITS.map((unit) => `"${unit}"`).join(", ")}.`,
    });
  }
  if (raw.synthetic !== undefined && typeof raw.synthetic !== "boolean") {
    bad("synthetic", "true or false");
  }
  if (raw.digest !== undefined && (typeof raw.digest !== "string" || !DIGEST.test(raw.digest))) {
    bad("digest", '"sha256:" followed by 64 lowercase hex digits');
  }
  const counts = raw.counts === undefined ? undefined : parseCounts(raw.counts);
  if (raw.counts !== undefined && counts === undefined) {
    bad("counts", 'an object with "documents", "entities", "decoys" and "byType" as counts');
  }
  const generator = raw.generator === undefined ? undefined : parseGenerator(raw.generator);
  if (raw.generator !== undefined && generator === undefined) {
    bad("generator", "the object the generator writes (see the corpus format reference)");
  }
  const ocr = raw.ocr === undefined ? undefined : parseOcr(raw.ocr);
  if (raw.ocr !== undefined && ocr === undefined) {
    bad("ocr", "the object the ocr command writes (see the corpus format reference)");
  }
  if (issues.length > before) return undefined;
  return {
    format: raw.format as number,
    name: raw.name as string,
    ...(raw.synthetic === undefined ? {} : { synthetic: raw.synthetic as boolean }),
    offsets: raw.offsets as OffsetUnit,
    ...(generator === undefined ? {} : { generator }),
    ...(ocr === undefined ? {} : { ocr }),
    ...(counts === undefined ? {} : { counts }),
    ...(raw.digest === undefined ? {} : { digest: raw.digest as string }),
  };
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function parseCounts(value: unknown): CorpusCounts | undefined {
  if (!isObject(value) || !isObject(value.byType)) return undefined;
  const { documents, entities, decoys } = value;
  if (!isCount(documents) || !isCount(entities) || !isCount(decoys)) return undefined;
  const byType: Record<string, number> = {};
  for (const [type, count] of Object.entries(value.byType)) {
    if (!isCount(count)) return undefined;
    byType[type] = count;
  }
  return { documents, entities, decoys, byType };
}

function parseOcr(value: unknown): OcrInfo | undefined {
  if (!isObject(value)) return undefined;
  const { engine, version, font, dpi, misread, unreadable } = value;
  if (
    typeof engine !== "string" ||
    typeof version !== "string" ||
    typeof font !== "string" ||
    !isCount(dpi) ||
    !isCount(misread) ||
    !isCount(unreadable)
  ) {
    return undefined;
  }
  return { engine, version, font, dpi, misread, unreadable };
}

function parseGenerator(value: unknown): GeneratorInfo | undefined {
  if (!isObject(value) || !isObject(value.noise) || !Array.isArray(value.templates)) {
    return undefined;
  }
  const { version, generatorVersion, profile, seed, docs } = value;
  const templates: unknown[] = value.templates;
  const noise = Object.entries(value.noise);
  if (
    typeof version !== "string" ||
    !isCount(generatorVersion) ||
    typeof profile !== "string" ||
    typeof seed !== "string" ||
    !isCount(docs) ||
    !templates.every((template) => typeof template === "string") ||
    !noise.every(([, probability]) => typeof probability === "number")
  ) {
    return undefined;
  }
  return {
    version,
    generatorVersion,
    profile,
    seed,
    docs,
    templates: templates as string[],
    noise: Object.fromEntries(noise) as Record<string, number>,
  };
}

function optionalString(raw: JsonObject, field: string, bad: (field: string) => void) {
  const value = raw[field];
  if (value === undefined) return undefined;
  if (typeof value === "string") return value;
  bad(field);
  return undefined;
}

function parseDocument(
  line: string,
  number: number,
  unit: OffsetUnit,
  issues: ValidationIssue[],
): CorpusDocument | undefined {
  const at = `Line ${number} of documents.jsonl`;
  const parsed = parseJson(line);
  if (parsed === undefined || !isObject(parsed.value)) {
    issues.push({
      rule: "json",
      message: `${at} is not a JSON object; write one document per line, with no blank lines.`,
    });
    return undefined;
  }
  const raw = parsed.value;
  if (typeof raw.id !== "string" || raw.id === "") {
    issues.push(shape(`${at}: "id" must be a non-empty string.`));
    return undefined;
  }
  const id = raw.id;
  if (typeof raw.text !== "string") {
    issues.push(shape(`Document "${id}": "text" must be a string.`, id));
    return undefined;
  }
  const text = raw.text;
  const where = `Document "${id}"`;
  const badString = (field: string) =>
    issues.push(shape(`${where}: "${field}" must be a string when present.`, id));

  const base = optionalString(raw, "base", badString);
  const variant = optionalString(raw, "variant", badString);
  const template = optionalString(raw, "template", badString);

  const table = boundaries(text, unit);
  const spansOf = (owner: string, value: unknown): Span[] => {
    if (!Array.isArray(value)) {
      issues.push(shape(`${where}: ${owner} must have "spans", an array of {start, end}.`, id));
      return [];
    }
    const spans: Span[] = [];
    for (const item of value as unknown[]) {
      if (!isObject(item) || typeof item.start !== "number" || typeof item.end !== "number") {
        issues.push(shape(`${where}: every span of ${owner} must be {start, end} numbers.`, id));
        continue;
      }
      const start = toCodePointOffset(table, item.start);
      const end = toCodePointOffset(table, item.end);
      if (start === undefined || end === undefined) {
        issues.push({
          rule: "span-range",
          document: id,
          message: `${where}: ${owner} has the span [${item.start}, ${item.end}) in ${unit} offsets, which lies outside the text (0 to ${table[table.length - 1]}) or inside a character; correct the span or the manifest's "offsets".`,
        });
        continue;
      }
      spans.push({ start, end });
    }
    return spans;
  };

  const list = (field: string): JsonObject[] => {
    const value = raw[field];
    if (value === undefined) return [];
    if (!Array.isArray(value) || !(value as unknown[]).every(isObject)) {
      issues.push(shape(`${where}: "${field}" must be an array of objects when present.`, id));
      return [];
    }
    return value as JsonObject[];
  };

  const entities: Entity[] = [];
  for (const [index, item] of list("entities").entries()) {
    if (typeof item.id !== "string" || item.id === "") {
      issues.push(shape(`${where}: entity ${index + 1} must have "id", a non-empty string.`, id));
      continue;
    }
    const owner = `entity "${item.id}"`;
    if (typeof item.type !== "string" || item.type === "") {
      issues.push(shape(`${where}: ${owner} must have "type", a non-empty string.`, id));
      continue;
    }
    const badField = (field: string) =>
      issues.push(shape(`${where}: ${owner} has "${field}", which must be a string.`, id));
    const ref = optionalString(item, "ref", badField);
    const mention = optionalString(item, "mention", badField);
    const canonical = optionalString(item, "canonical", badField);
    let noise: string[] | undefined;
    if (item.noise !== undefined) {
      if (
        Array.isArray(item.noise) &&
        (item.noise as unknown[]).every((n) => typeof n === "string")
      ) {
        noise = item.noise as string[];
      } else {
        issues.push(
          shape(`${where}: ${owner} has "noise", which must be an array of strings.`, id),
        );
      }
    }
    entities.push({
      id: item.id,
      type: item.type,
      spans: spansOf(owner, item.spans),
      ...(ref === undefined ? {} : { ref }),
      ...(mention === undefined ? {} : { mention: mention as Mention }),
      ...(canonical === undefined ? {} : { canonical }),
      ...(noise === undefined ? {} : { noise: noise as NoiseModel[] }),
    });
  }

  const markers = (field: "decoys" | "neutral", label: string): Marker[] => {
    const found: Marker[] = [];
    for (const [index, item] of list(field).entries()) {
      if (typeof item.id !== "string" || item.id === "") {
        issues.push(
          shape(`${where}: ${label} ${index + 1} must have "id", a non-empty string.`, id),
        );
        continue;
      }
      const owner = `${label} "${item.id}"`;
      const kind = optionalString(item, "kind", (name) =>
        issues.push(shape(`${where}: ${owner} has "${name}", which must be a string.`, id)),
      );
      found.push({
        id: item.id,
        ...(kind === undefined ? {} : { kind }),
        spans: spansOf(owner, item.spans),
      });
    }
    return found;
  };

  return {
    id,
    ...(base === undefined ? {} : { base }),
    ...(variant === undefined ? {} : { variant: variant as Variant }),
    ...(template === undefined ? {} : { template }),
    text,
    entities,
    decoys: markers("decoys", "decoy"),
    neutral: markers("neutral", "neutral span"),
  };
}
