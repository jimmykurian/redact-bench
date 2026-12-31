// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Fixes the bytes of documents.jsonl (docs/reference/corpus-format.md): one document per line, keys in the
// documented order, LF, final newline. The digest is taken over the UTF-8 of this text.

import type { Corpus, CorpusDocument, Entity, Marker } from "./corpus.js";
import type { Span } from "./spans.js";

function spans(list: readonly Span[]) {
  return list.map(({ start, end }) => ({ start, end }));
}

function entity(value: Entity) {
  return {
    id: value.id,
    type: value.type,
    spans: spans(value.spans),
    ref: value.ref,
    mention: value.mention,
    canonical: value.canonical,
    noise: value.noise,
  };
}

function marker(value: Marker) {
  return { id: value.id, kind: value.kind, spans: spans(value.spans) };
}

/** One document as its line of `documents.jsonl`, without the newline. */
export function serializeDocument(document: CorpusDocument): string {
  // JSON.stringify leaves out a key whose value is undefined, so absent fields stay absent.
  return JSON.stringify({
    id: document.id,
    base: document.base,
    variant: document.variant,
    template: document.template,
    text: document.text,
    entities: document.entities.map(entity),
    decoys: document.decoys.map(marker),
    neutral: document.neutral.map(marker),
  });
}

/** The text of `documents.jsonl` for a list of documents. */
export function serializeDocuments(documents: readonly CorpusDocument[]): string {
  return documents.map((document) => `${serializeDocument(document)}\n`).join("");
}

/**
 * The text of `manifest.json` for a corpus: keys in the order of docs/reference/corpus-format.md, two spaces, LF.
 * Absent fields stay absent.
 */
export function serializeManifest(corpus: Corpus): string {
  const { generator, ocr, counts } = corpus;
  const ordered = {
    format: corpus.format,
    name: corpus.name,
    synthetic: corpus.synthetic,
    offsets: corpus.offsets,
    generator:
      generator === undefined
        ? undefined
        : {
            version: generator.version,
            generatorVersion: generator.generatorVersion,
            profile: generator.profile,
            seed: generator.seed,
            docs: generator.docs,
            templates: generator.templates,
            noise: generator.noise,
          },
    ocr:
      ocr === undefined
        ? undefined
        : {
            engine: ocr.engine,
            version: ocr.version,
            font: ocr.font,
            dpi: ocr.dpi,
            misread: ocr.misread,
            unreadable: ocr.unreadable,
          },
    counts: {
      documents: counts.documents,
      entities: counts.entities,
      decoys: counts.decoys,
      byType: counts.byType,
    },
    digest: corpus.digest,
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}
