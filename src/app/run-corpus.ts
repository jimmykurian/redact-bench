// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The run use case (docs/reference/reports.md): hands every document of a corpus to a started redactor,
// one at a time, and records what came back.

import type { Corpus } from "../domain/corpus.js";
import { resolveResult } from "../domain/redactor.js";
import type { Report } from "../domain/report.js";
import type { RedactorKind, Run } from "../domain/run.js";
import {
  buildRun,
  type DocumentRecord,
  serializePredictions,
  serializeRun,
} from "../domain/run-record.js";
import { type ScoreOptions, scoreRun } from "../domain/scoring.js";
import type { OffsetUnit } from "../domain/text.js";
import { type CorpusPorts, loadCorpus } from "./load-corpus.js";
import type { RedactorLink, Surroundings } from "./ports.js";
import { type Limits, type RedactorSession, type SessionAnswer, superviseLink } from "./session.js";

/** How the redactor was chosen, as `run.json` records it. */
export interface RedactorChoice {
  readonly kind: RedactorKind;
  readonly options: Readonly<Record<string, unknown>>;
}

/** Receives what a redactor said about a document it refused. For the terminal only. */
export type Diagnostics = (line: string) => void;

/** Turns one answer into the line `predictions.jsonl` holds for the document. */
export function recordAnswer(
  document: { readonly id: string; readonly text: string },
  answer: SessionAnswer,
  unit: OffsetUnit,
  ms: number,
): DocumentRecord {
  const { id } = document;
  if (!answer.ok) return { prediction: { id, error: answer.error, message: answer.message }, ms };
  const resolved = resolveResult(document.text, answer.result, unit);
  return resolved.ok
    ? { prediction: { id, spans: resolved.spans }, mode: answer.mode, ms }
    : {
        prediction: { id, error: resolved.error, message: resolved.message },
        mode: answer.mode,
        ms,
      };
}

/** Runs a started redactor over a corpus. Rejects when the run cannot go on. */
export async function runCorpus(
  corpus: Corpus,
  session: RedactorSession,
  choice: RedactorChoice,
  surroundings: Surroundings,
  diagnostics?: Diagnostics,
): Promise<Run> {
  const startedAt = surroundings.startedAt();
  const begun = surroundings.now();
  const records: DocumentRecord[] = [];
  for (const document of corpus.documents) {
    const before = surroundings.now();
    const answer = await session.redact(document.id, document.text);
    const ms = surroundings.now() - before;
    if (!answer.ok && answer.detail !== undefined) {
      diagnostics?.(`Document "${document.id}": the redactor said: ${answer.detail}`);
    }
    records.push(recordAnswer(document, answer, session.ready().offsets, ms));
  }
  const { name, version, offsets } = session.ready();
  return buildRun(
    {
      corpus: { name: corpus.name, digest: corpus.digest },
      redactor: { name, version, kind: choice.kind, options: choice.options, offsets },
      environment: surroundings.environment(),
      startedAt,
      totalMs: surroundings.now() - begun,
    },
    records,
  );
}

/** The report files `score` and `bench` write beside a run. */
const STALE_REPORTS = ["report.json", "report.md"] as const;

/** What the run use case is asked to do. */
export interface RunRequest {
  readonly corpus: string;
  readonly out: string;
  readonly link: RedactorLink;
  readonly choice: RedactorChoice;
  readonly limits: Limits;
}

/** What the run use case needs. */
export interface RunPorts extends CorpusPorts {
  readonly surroundings: Surroundings;
  readonly diagnostics?: Diagnostics;
}

/**
 * Reads a corpus, starts the redactor, runs it over every document and writes
 * `run.json` and `predictions.jsonl` to the output directory. A `report.json` or
 * `report.md` already there is removed, so a report never sits beside a run it was not
 * scored from.
 */
export async function runDirectory(
  request: RunRequest,
  ports: RunPorts,
): Promise<{ readonly corpus: Corpus; readonly run: Run }> {
  const corpus = await loadCorpus(request.corpus, ports);
  const session = await superviseLink(request.link, request.limits);
  let run: Run;
  try {
    run = await runCorpus(corpus, session, request.choice, ports.surroundings, ports.diagnostics);
  } finally {
    await session.close();
  }
  // A report an earlier bench left here was scored from another run.
  await ports.storage.removeFiles(request.out, STALE_REPORTS);
  await ports.storage.writeFiles(request.out, {
    "run.json": serializeRun(run),
    "predictions.jsonl": serializePredictions(run.predictions),
  });
  return { corpus, run };
}

/** The bench use case: {@link runDirectory}, then the score of that run. */
export async function benchDirectory(
  request: RunRequest & { readonly score: ScoreOptions },
  ports: RunPorts,
): Promise<{ readonly run: Run; readonly report: Report }> {
  const { corpus, run } = await runDirectory(request, ports);
  return { run, report: scoreRun(corpus, run, request.score) };
}
