// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The generator (docs/reference/generator.md): builds each base document from its content stream, renders it
// clean, and renders it again with noise. Pure: the same request gives the same documents.

import type { CorpusDocument, Entity, Marker, NoiseModel } from "../domain/corpus.js";
import { replaceRange, textOf } from "./edit.js";
import {
  type DocumentModel,
  fieldBlocks,
  type Rendered,
  render,
  SPLIT_FORMS,
  type SplitForm,
} from "./model.js";
import {
  breakLine,
  canBreak,
  canConfuse,
  canRegroup,
  confuse,
  NOISE_ORDER,
  type NoiseLevels,
  regroup,
} from "./noise.js";
import { type Random, streamFor } from "./prng.js";
import { card } from "./templates/card.js";
import { intake } from "./templates/intake.js";
import { letter } from "./templates/letter.js";
import { statement } from "./templates/statement.js";

/** The one profile of v0.1. */
export const PROFILE = "us-medical";

/** The templates of the profile. Base document `i` uses template `i mod 4`. */
export const TEMPLATES = ["statement", "intake", "letter", "card"] as const;
/** One of {@link TEMPLATES}. */
export type Template = (typeof TEMPLATES)[number];

const BUILDERS: Readonly<Record<Template, (random: Random) => DocumentModel>> = {
  statement,
  intake,
  letter,
  card,
};

/** What to generate. */
export interface GenerateRequest {
  readonly seed: string;
  readonly profile: string;
  /** The number of base documents. */
  readonly docs: number;
  /** The probability of each noise model, or `null` to write clean documents only. */
  readonly noise: NoiseLevels | null;
}

/** The id of base document `index`: its template and six digits, from 000001. */
export function baseId(index: number): string {
  return `${TEMPLATES[index % TEMPLATES.length]}-${String(index + 1).padStart(6, "0")}`;
}

function toDocument(
  base: string,
  variant: "clean" | "noisy",
  rendered: Rendered,
  noise: ReadonlyMap<string, readonly NoiseModel[]>,
): CorpusDocument {
  const entities: Entity[] = [];
  const decoys: Marker[] = [];
  const neutral: Marker[] = [];
  const byId = [...rendered.spans].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  for (const { id, mark, start, end } of byId) {
    const spans = [{ start, end }];
    if (mark.role === "decoy") decoys.push({ id, kind: mark.type, spans });
    else if (mark.role === "neutral") neutral.push({ id, kind: mark.type, spans });
    else {
      entities.push({
        id,
        type: mark.type,
        spans,
        ...(mark.ref === undefined ? {} : { ref: mark.ref }),
        ...(mark.mention === undefined ? {} : { mention: mark.mention }),
        canonical: mark.text,
        noise: noise.get(id) ?? [],
      });
    }
  }
  return {
    id: `${base}.${variant}`,
    base,
    variant,
    template: base.slice(0, base.indexOf("-")),
    text: rendered.points.join(""),
    entities,
    decoys,
    neutral,
  };
}

/** Renders a model with noise, and says which models touched each entity. */
export function renderNoisy(
  model: DocumentModel,
  levels: NoiseLevels,
  streams: (stream: "layout" | "regroup" | "confusable" | "linebreak", entity?: string) => Random,
): { rendered: Rendered; noise: Map<string, NoiseModel[]> } {
  // Layout noise: one decision and one form per field block, always both drawn.
  const layout = streams("layout");
  const splits = new Map<number, SplitForm>();
  for (const block of fieldBlocks(model)) {
    const hit = layout.chance(levels["label-split"]);
    const form = layout.pick(SPLIT_FORMS);
    if (hit) splits.set(block, form);
  }
  const rendered = render(model, splits);
  const touched = new Map<string, Set<NoiseModel>>();
  const record = (id: string, model_: NoiseModel) => {
    touched.set(id, (touched.get(id) ?? new Set()).add(model_));
  };

  const entities = rendered.spans.filter((span) => span.mark.role === "entity");
  for (const span of entities) {
    if (span.split && span.mark.mention === "labeled") record(span.id, "label-split");
  }
  // Character noise, model by model. Whether a model applies is read from the clean
  // value, and each entity has its own stream per model, so no model sees another.
  const models = [
    { name: "regroup", can: canRegroup, change: regroup },
    { name: "confusable", can: canConfuse, change: confuse },
    {
      name: "linebreak",
      can: (_type: string, value: string) => canBreak(value),
      change: breakLine,
    },
  ] as const;
  for (const { name, can, change } of models) {
    for (const span of entities) {
      if (!can(span.mark.type, span.mark.text)) continue;
      const random = streams(name, span.id);
      if (!random.chance(levels[name])) continue;
      const before = textOf(rendered.points, span);
      const after = change(before, random);
      if (after === before) continue;
      replaceRange(rendered, span.start, span.end, after);
      record(span.id, name);
    }
  }
  const noise = new Map<string, NoiseModel[]>();
  for (const [id, models_] of touched) {
    noise.set(
      id,
      NOISE_ORDER.filter((name) => models_.has(name)),
    );
  }
  return { rendered, noise };
}

/** The documents of base `index`: clean, then noisy unless the request has no noise. */
export function generateBase(request: GenerateRequest, index: number): CorpusDocument[] {
  const { seed, profile, noise } = request;
  const template = TEMPLATES[index % TEMPLATES.length] ?? "statement";
  const model = BUILDERS[template](streamFor({ seed, profile, index, stream: "content" }));
  const base = baseId(index);
  const clean = toDocument(base, "clean", render(model), new Map());
  if (noise === null) return [clean];
  const noisy = renderNoisy(model, noise, (stream, entity) =>
    streamFor({ seed, profile, index, stream, ...(entity === undefined ? {} : { entity }) }),
  );
  return [clean, toDocument(base, "noisy", noisy.rendered, noisy.noise)];
}

/** Every document of a corpus, in order: each base clean, then noisy. */
export function generateDocuments(request: GenerateRequest): CorpusDocument[] {
  const documents: CorpusDocument[] = [];
  for (let index = 0; index < request.docs; index += 1) {
    documents.push(...generateBase(request, index));
  }
  return documents;
}
