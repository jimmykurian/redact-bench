// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The OCR use case (docs/reference/ocr.md): draws each document of a corpus as a page, reads
// it back, and writes the clean documents and what was read as a corpus.

import {
  CORPUS_FORMAT,
  type Corpus,
  type CorpusDocument,
  countCorpus,
  type OcrInfo,
} from "../domain/corpus.js";
import { serializeDocuments } from "../domain/corpus-serialize.js";
import { validateCorpus } from "../domain/corpus-validate.js";
import { CorpusValidationError, RedactBenchError } from "../domain/errors.js";
import { type ReadDocument, readBack } from "../domain/ocr.js";
import { writeCorpusTo } from "./generate.js";
import { type CorpusPorts, loadCorpus } from "./load-corpus.js";
import type { OcrEngine } from "./ports.js";

/** The default of `--font`. */
export const DEFAULT_FONT = "DejaVu Sans Mono";
/** The default of `--dpi`. */
export const DEFAULT_DPI = 150;
const MIN_DPI = 100;
const MAX_DPI = 600;

/** What the ocr command is asked to do. */
export interface OcrRequest {
  /** A corpus directory, or the name of a frozen corpus. */
  readonly corpus: string;
  readonly out: string;
  /** Whether to write into a directory that already exists. */
  readonly force: boolean;
  readonly font?: string;
  readonly dpi?: number;
  /** The name of the new corpus: the name of the old one, a hyphen and `ocr` when absent. */
  readonly name?: string;
}

/** A corpus that OCR made: its manifest always says how. */
export type OcrCorpus = Corpus & { readonly ocr: OcrInfo };

const noisyId = (document: CorpusDocument) => `${document.base ?? document.id}.noisy`;

/** Reads every document, a few at a time, and keeps their order. */
async function readAll(
  documents: readonly CorpusDocument[],
  engine: OcrEngine,
  page: { readonly font: string; readonly dpi: number },
): Promise<ReadDocument[]> {
  const results: ReadDocument[] = [];
  let next = 0;
  let failed = false;
  const work = async () => {
    while (!failed && next < documents.length) {
      const index = next;
      next += 1;
      const document = documents[index] as CorpusDocument;
      try {
        const reading = await engine.read({ id: document.id, text: document.text, ...page });
        results[index] = readBack(document, noisyId(document), reading);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  const workers = Array.from({ length: Math.min(engine.parallel, documents.length) }, work);
  // Every worker has to stop before the engine is closed, also when one of them fails.
  const ended = await Promise.allSettled(workers);
  for (const end of ended) if (end.status === "rejected") throw end.reason;
  return results;
}

/**
 * Draws and reads a corpus, and writes the result to a directory. Refuses a path that already
 * exists unless `force` is set, before anything is drawn.
 */
export async function ocrDirectory(
  request: OcrRequest,
  ports: CorpusPorts & { readonly ocr: () => OcrEngine },
): Promise<OcrCorpus> {
  const { font = DEFAULT_FONT, dpi = DEFAULT_DPI } = request;
  if (!Number.isInteger(dpi) || dpi < MIN_DPI || dpi > MAX_DPI) {
    throw new RedactBenchError(
      "usage",
      `--dpi must be a whole number from ${MIN_DPI} to ${MAX_DPI}.`,
    );
  }
  if (request.name === "") {
    throw new RedactBenchError("usage", "--name must not be empty; leave it out for the default.");
  }
  if (!request.force && (await ports.storage.exists(request.out))) {
    throw new RedactBenchError(
      "usage",
      `${request.out} already exists; choose another --out, or pass --force to write the corpus into it.`,
    );
  }
  const source = await loadCorpus(request.corpus, ports);
  const clean = source.documents
    .filter((document) => document.variant !== "noisy")
    .map((document) => ({
      ...document,
      base: document.base ?? document.id,
      variant: "clean" as const,
    }));
  if (clean.length === 0) {
    throw new RedactBenchError(
      "usage",
      `The corpus "${source.name}" has only noisy documents; ocr reads the others, so give it a corpus with clean ones.`,
    );
  }
  // A corpus made by hand can use one of the new ids, or give two documents the same base.
  const ids = new Set(clean.map((document) => document.id));
  for (const document of clean) {
    const id = noisyId(document);
    if (ids.has(id)) {
      throw new RedactBenchError(
        "usage",
        `The noisy document of "${document.id}" would be "${id}", and that id is taken; rename the document that has it, or give the two their own "base".`,
      );
    }
    ids.add(id);
  }

  const engine = ports.ocr();
  let version: string;
  let read: ReadDocument[];
  try {
    version = await engine.open();
    read = await readAll(clean, engine, { font, dpi });
  } finally {
    await engine.close();
  }

  const documents = clean.flatMap((document, index) => [
    document,
    (read[index] as ReadDocument).document,
  ]);
  const total = (key: "misread" | "unreadable") => read.reduce((sum, one) => sum + one[key], 0);
  const corpus: OcrCorpus = {
    format: CORPUS_FORMAT,
    name: request.name ?? `${source.name}-ocr`,
    ...(source.synthetic === undefined ? {} : { synthetic: source.synthetic }),
    offsets: "codepoint",
    ...(source.generator === undefined ? {} : { generator: source.generator }),
    ocr: {
      engine: engine.name,
      version,
      font,
      dpi,
      misread: total("misread"),
      unreadable: total("unreadable"),
    },
    counts: countCorpus(documents),
    digest: ports.digest(new TextEncoder().encode(serializeDocuments(documents))),
    documents,
  };
  // The spans were moved: nothing is written unless every rule still holds.
  const issues = validateCorpus(corpus);
  if (issues.length > 0) throw new CorpusValidationError(issues);
  await writeCorpusTo(request.out, corpus, ports.storage);
  return corpus;
}
