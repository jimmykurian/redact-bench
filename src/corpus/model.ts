// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The document model: prose lines, field blocks and tables, with marks on the stretches
// that are entities, decoys or neutral spans. A model is rendered to text once per
// variant; both renderings give every mark the same id.

import type { Mention } from "../domain/corpus.js";
import { type Placed, toPoints } from "./edit.js";

/** A marked stretch of a line. */
export interface Mark {
  readonly role: "entity" | "decoy" | "neutral";
  /** The entity type, or the kind of a decoy or neutral span. */
  readonly type: string;
  readonly text: string;
  readonly ref?: string;
  readonly mention?: Mention;
}

/** A line, or part of one: plain text and marks. */
export type Inline = readonly (string | Mark)[];

/** A label and its value. */
export interface Field {
  readonly label: string;
  readonly value: Inline;
}

/** A column of a table: its title and whether its cells sit to the right. */
export interface Column {
  readonly title: string;
  readonly right?: boolean;
}

/** One part of a document. */
export type Block =
  | { readonly kind: "lines"; readonly lines: readonly Inline[] }
  | { readonly kind: "fields"; readonly fields: readonly Field[] }
  | {
      readonly kind: "table";
      readonly columns: readonly Column[];
      readonly rows: readonly (readonly Inline[])[];
    };

/** How a field block writes a label and its value on one line. */
export const FIELD_STYLES = ["colon", "aligned", "dash"] as const;
/** One of {@link FIELD_STYLES}. */
export type FieldStyle = (typeof FIELD_STYLES)[number];

/** The three forms of the label-split noise model (docs/reference/noise-models.md). */
export const SPLIT_FORMS = ["value-after", "labels-then-values", "value-before"] as const;
/** One of {@link SPLIT_FORMS}. */
export type SplitForm = (typeof SPLIT_FORMS)[number];

/** A document before it is rendered. Blocks are separated by one empty line. */
export interface DocumentModel {
  readonly blocks: readonly Block[];
  readonly fieldStyle: FieldStyle;
  /** The name of the layout variant the template chose. It is not written anywhere. */
  readonly layout: string;
}

/** A mark with its id and where it landed, in code points. */
export interface PlacedMark {
  readonly id: string;
  readonly mark: Mark;
  start: number;
  end: number;
  /** Whether the mark is a value in a field block that was split. */
  readonly split: boolean;
}

/** A rendered document: its text as code points, every mark on it, and where each block is. */
export interface Rendered {
  points: string[];
  spans: PlacedMark[];
  blocks: Placed[];
}

/** An entity mark. A value next to its label is `labeled`; any other appearance is `bare`. */
export function entity(type: string, text: string, ref: string, mention: Mention): Mark {
  return { role: "entity", type, text, ref, mention };
}

/** A decoy mark: it looks like an identifier and must be kept. */
export function decoy(kind: string, text: string): Mark {
  return { role: "decoy", type: kind, text };
}

/** A neutral mark: redacting it is neither required nor penalized. */
export function neutral(kind: string, text: string): Mark {
  return { role: "neutral", type: kind, text };
}

/** A block of lines. */
export function lines(...content: readonly (string | Inline)[]): Block {
  return {
    kind: "lines",
    lines: content.map((line) => (typeof line === "string" ? [line] : line)),
  };
}

/** A block of labels and values. */
export function fields(...content: readonly Field[]): Block {
  return { kind: "fields", fields: content };
}

const PREFIX = { entity: "e", decoy: "d", neutral: "n" } as const;

function width(inline: Inline): number {
  return inline.reduce(
    (sum, part) => sum + toPoints(typeof part === "string" ? part : part.text).length,
    0,
  );
}

/** The index of every field block of a model, in order: what label-split chooses among. */
export function fieldBlocks(model: DocumentModel): number[] {
  return model.blocks.flatMap((block, index) => (block.kind === "fields" ? [index] : []));
}

/**
 * The stretches of a model that the columns noise model can set in two columns, as the first
 * and the last block of each: the blocks between two tables, when they have at least three
 * lines with text in the clean document.
 */
export function columnStretches(model: DocumentModel): { first: number; last: number }[] {
  const stretches: { first: number; last: number }[] = [];
  let first = 0;
  let filled = 0;
  const close = (end: number) => {
    if (filled >= 3) stretches.push({ first, last: end - 1 });
    first = end + 1;
    filled = 0;
  };
  for (const [index, block] of model.blocks.entries()) {
    if (block.kind === "table") close(index);
    else if (block.kind === "fields") filled += block.fields.length;
    else filled += block.lines.filter((line) => width(line) > 0).length;
  }
  close(model.blocks.length);
  return stretches;
}

/**
 * Renders a model to text. `splits` names the field blocks the label-split model changed
 * and the form of each; a clean rendering passes none. Ids are given in the order of the
 * model, not of the text, so a split block keeps the ids of the clean one.
 */
export function render(
  model: DocumentModel,
  splits: ReadonlyMap<number, SplitForm> = new Map(),
): Rendered {
  const counters = { entity: 0, decoy: 0, neutral: 0 };
  const ids = new Map<Mark, string>();
  const visit = (inline: Inline) => {
    for (const part of inline) {
      if (typeof part === "string") continue;
      counters[part.role] += 1;
      ids.set(part, `${PREFIX[part.role]}${counters[part.role]}`);
    }
  };
  for (const block of model.blocks) {
    if (block.kind === "lines") for (const line of block.lines) visit(line);
    else if (block.kind === "fields") for (const field of block.fields) visit(field.value);
    else for (const row of block.rows) for (const cell of row) visit(cell);
  }

  const points: string[] = [];
  const spans: PlacedMark[] = [];
  const blocks: Placed[] = [];
  let first = true;
  const write = (inline: Inline, split = false) => {
    if (!first) points.push("\n");
    first = false;
    for (const part of inline) {
      if (typeof part === "string") {
        points.push(...toPoints(part));
        continue;
      }
      const start = points.length;
      points.push(...toPoints(part.text));
      spans.push({ id: ids.get(part) ?? "", mark: part, start, end: points.length, split });
    }
  };

  for (const [index, block] of model.blocks.entries()) {
    if (index > 0) write([]);
    const start = first ? 0 : points.length + 1;
    if (block.kind === "lines") {
      for (const line of block.lines) write(line);
    } else if (block.kind === "fields") {
      const form = splits.get(index);
      if (form === undefined) {
        const longest = Math.max(...block.fields.map((field) => toPoints(field.label).length));
        for (const { label, value } of block.fields) {
          const gap = " ".repeat(longest - toPoints(label).length);
          if (model.fieldStyle === "colon") write([`${label}: `, ...value]);
          else if (model.fieldStyle === "aligned") write([`${label}:${gap}  `, ...value]);
          else write([`${label} - `, ...value]);
        }
      } else if (form === "labels-then-values") {
        for (const { label } of block.fields) write([`${label}:`]);
        for (const { value } of block.fields) write(value, true);
      } else {
        for (const { label, value } of block.fields) {
          if (form === "value-before") write(value, true);
          write([`${label}:`]);
          if (form === "value-after") write(value, true);
        }
      }
    } else {
      const widths = block.columns.map((column, at) =>
        Math.max(toPoints(column.title).length, ...block.rows.map((row) => width(row[at] ?? []))),
      );
      const row = (cells: readonly Inline[]): Inline => {
        const line: (string | Mark)[] = [];
        for (const [at, column] of block.columns.entries()) {
          const cell = cells[at] ?? [];
          const fill = " ".repeat((widths[at] ?? 0) - width(cell));
          const last = at === block.columns.length - 1;
          if (column.right === true) line.push(fill, ...cell);
          else line.push(...cell, last ? "" : fill);
          if (!last) line.push("  ");
        }
        return line.filter((part) => part !== "");
      };
      write(row(block.columns.map((column) => [column.title])));
      for (const cells of block.rows) write(row(cells));
    }
    blocks.push({ start, end: points.length });
  }
  return { points, spans, blocks };
}
