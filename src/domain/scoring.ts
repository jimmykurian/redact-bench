// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Scoring (docs/reference/scoring.md): per document, then pooled into the report's rows.

import type { Baseline } from "./baseline.js";
import {
  byName,
  type Corpus,
  type CorpusDocument,
  DEFAULT_NOISE_MODELS,
  type Entity,
  MENTIONS,
  type Mention,
  NOISE_MODELS,
  type NoiseModel,
  VARIANTS,
  type Variant,
} from "./corpus.js";
import { RedactBenchError } from "./errors.js";
import { evaluateGate, type GateConfig } from "./gate.js";
import {
  chooseLabelMap,
  corpusTypes,
  countUnknownLabels,
  type LabelOutcome,
  labelOutcomes,
  labelReader,
  type UnknownLabel,
  unknownLabelList,
} from "./labels.js";
import {
  DEFAULT_MAX_LEAKS,
  type LabelCounts,
  type Leak,
  type Outcome,
  type PairCounts,
  REPORT_FORMAT,
  type Report,
  type Row,
} from "./report.js";
import type { PredictedSpan, Run } from "./run.js";
import { countCovered, coverageMask, type Span, toCodePointSpans } from "./spans.js";
import { ratio, wilsonInterval } from "./statistics.js";
import { codePointLength, significantMask } from "./text.js";

/** What to score and how to judge it. */
export interface ScoreOptions {
  /** The entity types in scope. Every type in the corpus when absent. */
  readonly types?: readonly string[];
  /** The thresholds for the report's `gate`. */
  readonly gate?: GateConfig;
  /** The baseline the gate compares recall with, when one is set. */
  readonly baseline?: Baseline;
  /** How many leaks the report lists. */
  readonly maxLeaks?: number;
  /**
   * Label map entries, laid over the built-in map of a built-in redactor: each label to one
   * corpus type or a list of them (docs/reference/labels.md).
   */
  readonly labels?: Readonly<Record<string, string | readonly string[]>>;
}

/** One in-scope entity of a scored document. */
export interface EntityScore {
  readonly entity: Entity;
  readonly outcome: Outcome;
  /** The significant positions of the entity that were covered: c in docs/reference/scoring.md. */
  readonly covered: number;
  /** The significant positions of the entity: the size of S in docs/reference/scoring.md. */
  readonly size: number;
}

/** The counts of one document (docs/reference/scoring.md). */
export interface DocumentScore {
  readonly entities: readonly EntityScore[];
  readonly tp: number;
  readonly fp: number;
  /** The size of K: significant positions in no entity and no neutral span. */
  readonly other: number;
  readonly spuriousSpans: number;
  readonly decoys: number;
  readonly decoyHits: number;
}

/**
 * Scores one document against predicted spans in code points. `scope` is the set of
 * entity types being scored; an entity outside it is treated like a neutral span.
 */
export function scoreDocument(
  document: CorpusDocument,
  predicted: readonly Span[],
  scope: ReadonlySet<string>,
): DocumentScore {
  const length = codePointLength(document.text);
  const significant = significantMask(document.text);
  const covered = coverageMask(length, predicted);
  const inScope = document.entities.filter((entity) => scope.has(entity.type));

  // 1 where a significant position belongs to an in-scope entity.
  const scored = coverageMask(
    length,
    inScope.flatMap((entity) => entity.spans),
  );
  // 1 where a position belongs to any entity or to a neutral span: never part of K.
  const claimed = coverageMask(length, [
    ...document.entities.flatMap((entity) => entity.spans),
    ...document.neutral.flatMap((marker) => marker.spans),
  ]);

  let tp = 0;
  let fp = 0;
  let other = 0;
  for (let position = 0; position < length; position += 1) {
    if (significant[position] !== 1) continue;
    if (scored[position] === 1 && covered[position] === 1) tp += 1;
    if (claimed[position] !== 1) {
      other += 1;
      if (covered[position] === 1) fp += 1;
    }
  }

  const entities = inScope.map((entity): EntityScore => {
    const size = countCovered(entity.spans, significant, significant);
    const count = countCovered(entity.spans, covered, significant);
    const outcome = count === size ? "redacted" : count === 0 ? "missed" : "partial";
    return { entity, outcome, covered: count, size };
  });

  let spuriousSpans = 0;
  for (const span of predicted) {
    let hitsOther = false;
    let hitsEntity = false;
    for (
      let position = Math.max(0, span.start);
      position < Math.min(length, span.end);
      position += 1
    ) {
      if (significant[position] !== 1) continue;
      if (scored[position] === 1) hitsEntity = true;
      else if (claimed[position] !== 1) hitsOther = true;
    }
    if (hitsOther && !hitsEntity) spuriousSpans += 1;
  }

  const decoyHits = document.decoys.filter(
    (decoy) => countCovered(decoy.spans, covered, significant) > 0,
  ).length;

  return { entities, tp, fp, other, spuriousSpans, decoys: document.decoys.length, decoyHits };
}

interface Tally {
  entities: number;
  redacted: number;
  partial: number;
  missed: number;
  covered: number;
  size: number;
}

interface PairTally {
  paired: number;
  cleanRedacted: number;
  lost: number;
}

const tally = (): Tally => ({
  entities: 0,
  redacted: 0,
  partial: 0,
  missed: 0,
  covered: 0,
  size: 0,
});
const pairTally = (): PairTally => ({ paired: 0, cleanRedacted: 0, lost: 0 });

interface LabelTally {
  found: number;
  right: number;
  wrong: number;
  unlabeled: number;
}

const labelTally = (): LabelTally => ({ found: 0, right: 0, wrong: 0, unlabeled: 0 });

function addLabel(target: LabelTally, outcome: LabelOutcome): void {
  target.found += 1;
  target[outcome] += 1;
}

function labelCounts(source: LabelTally): LabelCounts {
  return { ...source, agreement: ratio(source.right, source.right + source.wrong) };
}

function add(target: Tally, score: EntityScore): void {
  target.entities += 1;
  target[score.outcome] += 1;
  target.covered += score.covered;
  target.size += score.size;
}

function row(source: Tally): Row {
  return {
    entities: source.entities,
    redacted: source.redacted,
    partial: source.partial,
    missed: source.missed,
    recall: ratio(source.redacted, source.entities),
    recallInterval: wilsonInterval(source.redacted, source.entities),
    charRecall: ratio(source.covered, source.size),
  };
}

function pairs(source: PairTally): PairCounts {
  return {
    paired: source.paired,
    cleanRedacted: source.cleanRedacted,
    lost: source.lost,
    lostRate: ratio(source.lost, source.cleanRedacted),
  };
}

function addPair(target: PairTally, clean: EntityScore, noisy: EntityScore): void {
  target.paired += 1;
  if (clean.outcome !== "redacted") return;
  target.cleanRedacted += 1;
  if (noisy.outcome !== "redacted") target.lost += 1;
}

function mismatch(message: string): RedactBenchError {
  return new RedactBenchError("run-mismatch", message);
}

function known<T extends string>(values: readonly T[], value: string | undefined): value is T {
  return value !== undefined && (values as readonly string[]).includes(value);
}

/** The types to score: the ones asked for, or every type in the corpus, sorted by name. */
function scopeOf(corpus: Corpus, requested: readonly string[] | undefined): string[] {
  const present = new Set(corpus.documents.flatMap((doc) => doc.entities.map((e) => e.type)));
  if (requested === undefined) return [...present].sort(byName);
  if (requested.length === 0) {
    throw new RedactBenchError("usage", "The list of types is empty; name at least one type.");
  }
  for (const type of requested) {
    if (!present.has(type)) {
      throw new RedactBenchError(
        "usage",
        `No entity in corpus "${corpus.name}" has the type "${type}"; use one or more of: ${[...present].sort(byName).join(", ")}.`,
      );
    }
  }
  return [...new Set(requested)].sort(byName);
}

/** The predicted spans of each document by id, or `undefined` for an errored document. */
function predictionsOf(
  corpus: Corpus,
  run: Run,
): Map<string, readonly PredictedSpan[] | undefined> {
  if (run.corpus.digest !== corpus.digest) {
    throw mismatch(
      `The run was made on a corpus with digest ${run.corpus.digest.slice(0, 15)}, but corpus "${corpus.name}" has ${corpus.digest.slice(0, 15)}; run the redactor again on this corpus.`,
    );
  }
  const texts = new Map(corpus.documents.map((document) => [document.id, document.text]));
  const found = new Map<string, readonly PredictedSpan[] | undefined>();
  for (const prediction of run.predictions) {
    const text = texts.get(prediction.id);
    if (text === undefined) {
      throw mismatch(
        `The run has a prediction for document "${prediction.id}", which is not in corpus "${corpus.name}"; run the redactor again on this corpus.`,
      );
    }
    if (found.has(prediction.id)) {
      throw mismatch(
        `The run has more than one prediction for document "${prediction.id}"; a run has exactly one line per document, so run the redactor again.`,
      );
    }
    if ("error" in prediction) {
      found.set(prediction.id, undefined);
      continue;
    }
    // A span that cannot be placed makes the document an error (malformed-span, docs/reference/corpus-format.md).
    const converted = toCodePointSpans(text, prediction.spans, "codepoint");
    found.set(prediction.id, converted.ok ? converted.spans : undefined);
  }
  const missing = corpus.documents.find((document) => !found.has(document.id));
  if (missing !== undefined) {
    throw mismatch(
      `The run has no prediction for document "${missing.id}" (${found.size} lines for ${corpus.documents.length} documents); a run has exactly one line per document, so run the redactor again.`,
    );
  }
  return found;
}

/**
 * Scores a run against its corpus (docs/reference/scoring.md) and evaluates the gate. Throws a `run-mismatch`
 * error when the run was made on another corpus or does not have exactly one prediction
 * per document. The same corpus, run and options always give the same report.
 */
export function scoreRun(corpus: Corpus, run: Run, options: ScoreOptions = {}): Report {
  return scoreRunWithLabels(corpus, run, options).report;
}

/** A report, and the labels behind its `labels.unknownSpans`, which stay out of it. */
export interface ScoredRun {
  readonly report: Report;
  /** The labels the map does not know, most spans first, then by name. */
  readonly unknownLabels: readonly UnknownLabel[];
}

/** {@link scoreRun}, also giving the labels the map does not know, for a note on the terminal. */
export function scoreRunWithLabels(
  corpus: Corpus,
  run: Run,
  options: ScoreOptions = {},
): ScoredRun {
  const predictions = predictionsOf(corpus, run);
  const types = scopeOf(corpus, options.types);
  const scope = new Set(types);
  const labelMap = chooseLabelMap(corpus, run, options.labels);
  const read = labelReader(labelMap, corpusTypes(corpus));

  const all = tally();
  const byType = new Map(
    types.map((type) => [
      type,
      { all: tally(), labeled: tally(), bare: tally(), labels: labelTally() },
    ]),
  );
  const allLabels = labelTally();
  const unknown = new Map<string, number>();
  const byVariant: Record<Variant, Tally> = { clean: tally(), noisy: tally() };
  const byMention: Record<Mention, Tally> = { labeled: tally(), bare: tally() };
  const named = new Set<string>(DEFAULT_NOISE_MODELS);
  for (const { entities } of corpus.documents) {
    for (const { noise = [] } of entities) for (const model of noise) named.add(model);
  }
  const noiseRows = ["none", ...NOISE_MODELS.filter((model) => named.has(model))] as const;
  const byNoise = new Map(
    noiseRows.map((name) => [name as string, { row: tally(), pairs: pairTally() }]),
  );
  const allPairs = pairTally();
  const bases = new Map<string, Partial<Record<Variant, Map<string, EntityScore>>>>();
  const leaks: Leak[] = [];

  let tp = 0;
  let fp = 0;
  let other = 0;
  let spuriousSpans = 0;
  let decoys = 0;
  let decoyHits = 0;
  let leakingDocuments = 0;
  let errors = 0;

  const noiseOf = (entity: Entity): readonly ("none" | NoiseModel)[] | undefined => {
    if (entity.noise === undefined) return undefined;
    const models = NOISE_MODELS.filter((model) => entity.noise?.includes(model));
    return entity.noise.length === 0 ? ["none"] : models;
  };

  for (const document of corpus.documents) {
    const predicted = predictions.get(document.id);
    if (predicted === undefined) errors += 1;
    const score = scoreDocument(document, predicted ?? [], scope);
    const labelOutcomeOf = labelOutcomes(predicted ?? [], significantMask(document.text), read);
    countUnknownLabels(predicted ?? [], read, unknown);
    tp += score.tp;
    fp += score.fp;
    other += score.other;
    spuriousSpans += score.spuriousSpans;
    decoys += score.decoys;
    decoyHits += score.decoyHits;
    if (score.entities.some((entity) => entity.outcome !== "redacted")) leakingDocuments += 1;

    const variant = known(VARIANTS, document.variant) ? document.variant : undefined;
    for (const entityScore of score.entities) {
      const { entity } = entityScore;
      const mention = known(MENTIONS, entity.mention) ? entity.mention : undefined;
      add(all, entityScore);
      const typeRows = byType.get(entity.type);
      if (typeRows !== undefined) {
        add(typeRows.all, entityScore);
        if (mention !== undefined) add(typeRows[mention], entityScore);
      }
      if (entityScore.outcome !== "missed") {
        const outcome = labelOutcomeOf(entity);
        addLabel(allLabels, outcome);
        if (typeRows !== undefined) addLabel(typeRows.labels, outcome);
      }
      if (variant !== undefined) add(byVariant[variant], entityScore);
      if (mention !== undefined) add(byMention[mention], entityScore);
      if (variant === "noisy") {
        for (const name of noiseOf(entity) ?? []) {
          const target = byNoise.get(name);
          if (target !== undefined) add(target.row, entityScore);
        }
      }
      if (entityScore.outcome !== "redacted") {
        leaks.push({
          doc: document.id,
          entity: entity.id,
          type: entity.type,
          outcome: entityScore.outcome,
          coverage: ratio(entityScore.covered, entityScore.size) ?? 0,
          variant: variant ?? null,
          mention: mention ?? null,
          noise: NOISE_MODELS.filter((model) => entity.noise?.includes(model)),
        });
      }
    }

    if (document.base !== undefined && variant !== undefined) {
      const base = bases.get(document.base) ?? {};
      base[variant] = new Map(score.entities.map((entity) => [entity.entity.id, entity]));
      bases.set(document.base, base);
    }
  }

  for (const { clean, noisy } of bases.values()) {
    if (clean === undefined || noisy === undefined) continue;
    for (const [id, noisyScore] of noisy) {
      const cleanScore = clean.get(id);
      if (cleanScore === undefined) continue;
      addPair(allPairs, cleanScore, noisyScore);
      for (const name of noiseOf(noisyScore.entity) ?? []) {
        const target = byNoise.get(name);
        if (target !== undefined) addPair(target.pairs, cleanScore, noisyScore);
      }
    }
  }

  leaks.sort((a, b) => byName(a.doc, b.doc) || byName(a.entity, b.entity));
  const summary = {
    ...row(all),
    precision: ratio(tp, tp + fp),
    overRedaction: ratio(fp, other),
    spuriousSpans,
    decoys,
    decoyHits,
    decoyHitRate: ratio(decoyHits, decoys),
    documents: corpus.documents.length,
    leakingDocuments,
    docLeakRate: ratio(leakingDocuments, corpus.documents.length),
    errors,
  };

  const noiseEntries = noiseRows.map((name) => {
    const source = byNoise.get(name);
    return [
      name,
      { ...row(source?.row ?? tally()), ...pairs(source?.pairs ?? pairTally()) },
    ] as const;
  });

  const scored = {
    corpus: { name: corpus.name, digest: corpus.digest, documents: corpus.documents.length },
    scope: { types },
    summary,
    byType: Object.fromEntries(
      [...byType].map(([type, rows]) => [
        type,
        {
          ...row(rows.all),
          byMention: { labeled: row(rows.labeled), bare: row(rows.bare) },
          labels: labelCounts(rows.labels),
        },
      ]),
    ),
  };

  const unknownLabels = unknownLabelList(unknown);
  const report: Report = {
    format: REPORT_FORMAT,
    corpus: scored.corpus,
    redactor: {
      name: run.redactor.name,
      version: run.redactor.version,
      options: run.redactor.options,
    },
    scope: scored.scope,
    summary,
    byType: scored.byType,
    byVariant: { clean: row(byVariant.clean), noisy: row(byVariant.noisy) },
    byNoise: Object.fromEntries(noiseEntries) as Report["byNoise"],
    byMention: { labeled: row(byMention.labeled), bare: row(byMention.bare) },
    pairs: pairs(allPairs),
    labels: {
      map: labelMap.source,
      ...labelCounts(allLabels),
      unknownSpans: unknownLabels.reduce((sum, { spans }) => sum + spans, 0),
    },
    gate: evaluateGate(scored, options.gate, options.baseline),
    leaks: leaks.slice(0, options.maxLeaks ?? DEFAULT_MAX_LEAKS),
  };
  return { report, unknownLabels };
}
