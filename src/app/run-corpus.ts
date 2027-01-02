// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The run use case (docs/reference/reports.md): hands every document of a corpus to a started redactor,
// or shares them out between its copies, one at a time each, and records what came back.

import type { Corpus } from "../domain/corpus.js";
import { resolveResult } from "../domain/redactor.js";
import type { RedactorKind, Run } from "../domain/run.js";
import {
  buildRun,
  type DocumentRecord,
  serializePredictions,
  serializeRun,
} from "../domain/run-record.js";
import { type ScoredRun, type ScoreOptions, scoreRunWithLabels } from "../domain/scoring.js";
import type { OffsetUnit } from "../domain/text.js";
import { type CorpusPorts, loadCorpus } from "./load-corpus.js";
import type { RedactorLink, Surroundings } from "./ports.js";
import {
  CopyStopped,
  type Limits,
  MAX_RESTARTS,
  needsRestart,
  outOfRestarts,
  type RedactorSession,
  type SessionAnswer,
  superviseCopies,
} from "./session.js";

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

/** The started copies of one redactor: one, unless `--concurrency` asked for more. */
export type Copies = readonly [RedactorSession, ...RedactorSession[]];

// Hands out the documents and gathers one record for each, in corpus order.
async function shareOut(
  { documents }: Corpus,
  copies: Copies,
  surroundings: Surroundings,
  diagnostics?: Diagnostics,
): Promise<DocumentRecord[]> {
  const records: (DocumentRecord | undefined)[] = documents.map(() => undefined);
  const said = new Map<number, string>();
  let next = 0;
  let printed = 0;
  let broken = 0;
  const failures: unknown[] = [];
  const reviving = new Set<RedactorSession>();

  function print(index: number): void {
    const detail = said.get(index);
    if (detail === undefined) return;
    said.delete(index);
    diagnostics?.(`Document "${documents[index]?.id}": the redactor said: ${detail}`);
  }

  // A copy that broke takes no document until it is back, so that the others can have them
  // all. False when it was stopped first, because they did or because the run failed.
  async function back(copy: RedactorSession): Promise<boolean> {
    reviving.add(copy);
    try {
      await copy.revive();
      return true;
    } catch (error) {
      if (error instanceof CopyStopped) return false;
      throw error;
    } finally {
      reviving.delete(copy);
    }
  }

  async function work(copy: RedactorSession): Promise<void> {
    let down = false;
    while (failures.length === 0 && next < documents.length) {
      // A single copy is started again by `redact`.
      if (down && copies.length > 1 && !(await back(copy))) return;
      if (failures.length > 0) return;
      const index = next;
      const document = documents[index];
      if (document === undefined) return;
      next += 1;
      if (next === documents.length) for (const other of reviving) void other.stop();
      const before = surroundings.now();
      const answer = await copy.redact(document.id, document.text);
      const ms = surroundings.now() - before;
      down = needsRestart(answer);
      // A copy that was stopped has nothing true to say about the document it held.
      if (failures.length > 0) return;
      if (!answer.ok && answer.detail !== undefined) said.set(index, answer.detail);
      records[index] = recordAnswer(document, answer, copy.ready().offsets, ms);
      for (; records[printed] !== undefined; printed += 1) print(printed);
      // A single copy counts its own restarts; several share one budget, counted here.
      if (copies.length > 1 && down && index < documents.length - 1) {
        broken += 1;
        if (broken > MAX_RESTARTS) throw outOfRestarts(copy.ready().name);
      }
    }
  }

  await Promise.all(
    copies.map(async (copy) => {
      try {
        await work(copy);
      } catch (error) {
        failures.push(error);
        if (failures.length > 1) return;
        await Promise.all(copies.filter((other) => other !== copy).map((other) => other.stop()));
      }
    }),
  );
  if (failures.length > 0) {
    for (; printed < documents.length; printed += 1) print(printed);
    throw failures[0];
  }
  return records.filter((record) => record !== undefined);
}

/**
 * Runs a redactor over a corpus. Each copy that is free takes the next document, and
 * everything recorded or printed is in corpus order. Rejects when the run cannot go on,
 * once every copy has let go of its document.
 */
export async function runCorpus(
  corpus: Corpus,
  copies: Copies,
  choice: RedactorChoice,
  surroundings: Surroundings,
  diagnostics?: Diagnostics,
): Promise<Run> {
  const startedAt = surroundings.startedAt();
  const begun = surroundings.now();
  const records = await shareOut(corpus, copies, surroundings, diagnostics);
  const { name, version, offsets } = copies[0].ready();
  return buildRun(
    {
      corpus: { name: corpus.name, digest: corpus.digest },
      redactor: { name, version, kind: choice.kind, options: choice.options, offsets },
      environment: surroundings.environment(),
      startedAt,
      totalMs: surroundings.now() - begun,
      concurrency: copies.length,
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
  /** Makes a link to the redactor. Called once for each copy. */
  readonly link: () => RedactorLink;
  /** How many copies to run at once. No more are started than there are documents. */
  readonly concurrency: number;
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
  const count = Math.max(1, Math.min(request.concurrency, corpus.documents.length));
  const links = Array.from({ length: count }, () => request.link());
  const copies = (await superviseCopies(links, request.limits)) as [
    RedactorSession,
    ...RedactorSession[],
  ];
  let run: Run;
  try {
    run = await runCorpus(corpus, copies, request.choice, ports.surroundings, ports.diagnostics);
  } finally {
    await Promise.all(copies.map((copy) => copy.close()));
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
): Promise<ScoredRun & { readonly run: Run }> {
  const { corpus, run } = await runDirectory(request, ports);
  return { run, ...scoreRunWithLabels(corpus, run, request.score) };
}
