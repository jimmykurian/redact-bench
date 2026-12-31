// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The generator (docs/reference/generator.md): builds each base document from its content stream, renders it
// clean, and renders it again with noise. Pure: the same request gives the same documents.

import type { CorpusDocument, Entity, Marker, NoiseModel } from "../domain/corpus.js";
import type { Span } from "../domain/spans.js";
import { COLUMN_FORMS, interleave } from "./columns.js";
import { replaceRange, textOf } from "./edit.js";
import {
  columnStretches,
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
  canChangeCase,
  canConfuse,
  canDropSpace,
  canInsertSpace,
  canRegroup,
  changeCase,
  confuse,
  dropSpace,
  hasDiacritic,
  insertSpace,
  NOISE_ORDER,
  type NoiseLevels,
  regroup,
  stripDiacritics,
} from "./noise.js";
import { type Random, type StreamName, streamFor } from "./prng.js";
import { card } from "./templates/card.js";
import { form } from "./templates/generic/form.js";
import { letter as genericLetter } from "./templates/generic/letter.js";
import { ticket } from "./templates/generic/ticket.js";
import { intake } from "./templates/intake.js";
import { letter } from "./templates/letter.js";
import { statement } from "./templates/statement.js";

type Builder = (random: Random) => DocumentModel;

/**
 * The templates of each profile, in order, by name: base document `i` uses template
 * `i mod n` (docs/reference/generator.md).
 */
const PROFILES: Readonly<Record<string, readonly (readonly [string, Builder])[]>> = {
  generic: [
    ["letter", genericLetter],
    ["form", form],
    ["ticket", ticket],
  ],
  "us-medical": [
    ["statement", statement],
    ["intake", intake],
    ["letter", letter],
    ["card", card],
  ],
};

/** The default profile, and the profile of the frozen corpus. */
export const PROFILE = "us-medical";

/** Every profile, by name. */
export const PROFILE_NAMES: readonly string[] = Object.keys(PROFILES).sort();

/** Whether a name is a profile. */
export function isProfile(name: string): boolean {
  return Object.hasOwn(PROFILES, name);
}

/** The names of a profile's templates, in order. */
export function templatesOf(profile: string): string[] {
  return (PROFILES[profile] ?? []).map(([name]) => name);
}

/** The templates of the default profile. Base document `i` uses template `i mod 4`. */
export const TEMPLATES = templatesOf(PROFILE);

/** What to generate. */
export interface GenerateRequest {
  readonly seed: string;
  readonly profile: string;
  /** The number of base documents. */
  readonly docs: number;
  /** The probability of each noise model, or `null` to write clean documents only. */
  readonly noise: NoiseLevels | null;
}

function templateAt(profile: string, index: number): readonly [string, Builder] {
  const templates = PROFILES[profile];
  if (templates === undefined) throw new Error(`"${profile}" is not a profile.`);
  return templates[index % templates.length] as readonly [string, Builder];
}

/** The id of base document `index`: its template and six digits, from 000001. */
export function baseId(index: number, profile: string = PROFILE): string {
  return `${templateAt(profile, index)[0]}-${String(index + 1).padStart(6, "0")}`;
}

function toDocument(
  base: string,
  variant: "clean" | "noisy",
  rendered: Rendered,
  noise: ReadonlyMap<string, readonly NoiseModel[]>,
  pieces: ReadonlyMap<string, readonly Span[]> = new Map(),
): CorpusDocument {
  const entities: Entity[] = [];
  const decoys: Marker[] = [];
  const neutral: Marker[] = [];
  const byId = [...rendered.spans].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  for (const { id, mark, start, end } of byId) {
    const spans = pieces.get(id) ?? [{ start, end }];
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
  streams: (stream: Exclude<StreamName, "content">, entity?: string) => Random,
): {
  rendered: Rendered;
  noise: Map<string, NoiseModel[]>;
  /** The spans of every mark, by id, when the columns model moved them. */
  pieces: Map<string, Span[]>;
} {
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
      name: "diacritics",
      can: (_type: string, value: string) => hasDiacritic(value),
      change: stripDiacritics,
    },
    {
      name: "case",
      can: (_type: string, value: string) => canChangeCase(value),
      change: changeCase,
    },
    { name: "space-insert", can: canInsertSpace, change: insertSpace },
    { name: "space-drop", can: canDropSpace, change: dropSpace },
    {
      name: "linebreak",
      can: (_type: string, value: string) => canBreak(value),
      change: breakLine,
    },
  ] as const;
  const inserted = new Map<string, number>();
  // The blocks move with the text, as the marks do.
  const edited = { points: rendered.points, spans: [...rendered.spans, ...rendered.blocks] };
  for (const { name, can, change } of models) {
    for (const span of entities) {
      if (!can(span.mark.type, span.mark.text)) continue;
      const random = streams(name, span.id);
      if (!random.chance(levels[name])) continue;
      const before = textOf(rendered.points, span);
      const after = change(before, random, inserted.get(span.id));
      if (after === before) continue;
      if (name === "space-insert") {
        inserted.set(
          span.id,
          [...after].findIndex((character, at) => character !== before[at]),
        );
      }
      replaceRange(edited, span.start, span.end, after);
      record(span.id, name);
    }
  }
  // Columns come last, because only they can cut a value in pieces. One decision and one
  // form per document, always both drawn.
  const pieces = new Map<string, Span[]>();
  const columns = streams("columns");
  const across = columns.chance(levels.columns);
  const form = columns.pick(COLUMN_FORMS);
  if (across) {
    const stretches = columnStretches(model).map(({ first, last }) => ({
      start: rendered.blocks[first]?.start ?? 0,
      end: rendered.blocks[last]?.end ?? 0,
    }));
    for (const span of entities) {
      if (stretches.some(({ start, end }) => span.start >= start && span.end <= end)) {
        record(span.id, "columns");
      }
    }
    const read = interleave(rendered.points, rendered.spans, stretches, form);
    rendered.points = read.points;
    for (const [at, span] of rendered.spans.entries()) pieces.set(span.id, read.spans[at] ?? []);
  }

  const noise = new Map<string, NoiseModel[]>();
  for (const [id, models_] of touched) {
    noise.set(
      id,
      NOISE_ORDER.filter((name) => models_.has(name)),
    );
  }
  return { rendered, noise, pieces };
}

/** The documents of base `index`: clean, then noisy unless the request has no noise. */
export function generateBase(request: GenerateRequest, index: number): CorpusDocument[] {
  const { seed, profile, noise } = request;
  const [, build] = templateAt(profile, index);
  const model = build(streamFor({ seed, profile, index, stream: "content" }));
  const base = baseId(index, profile);
  const clean = toDocument(base, "clean", render(model), new Map());
  if (noise === null) return [clean];
  const noisy = renderNoisy(model, noise, (stream, entity) =>
    streamFor({ seed, profile, index, stream, ...(entity === undefined ? {} : { entity }) }),
  );
  return [clean, toDocument(base, "noisy", noisy.rendered, noisy.noise, noisy.pieces)];
}

/** Every document of a corpus, in order: each base clean, then noisy. */
export function generateDocuments(request: GenerateRequest): CorpusDocument[] {
  const documents: CorpusDocument[] = [];
  for (let index = 0; index < request.docs; index += 1) {
    documents.push(...generateBase(request, index));
  }
  return documents;
}
