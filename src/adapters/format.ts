// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The pieces every renderer shares (docs/reference/reports.md): percentages with one decimal, the word
// for a ratio that does not exist, the short digest, and the verdict as a word.

import type { Report, Row } from "../domain/report.js";
import { tenThousandths } from "../domain/statistics.js";

/** What a renderer writes for a ratio with a zero denominator. */
export const NONE = "none";

/** A ratio as a percentage with one decimal, or the word `none` for a null ratio. */
export function percent(value: number | null): string {
  if (value === null) return NONE;
  const tenths = Math.round(tenThousandths(value) / 10);
  return `${Math.floor(tenths / 10)}.${tenths % 10}%`;
}

/**
 * A ratio as a percentage with two decimals, which shows every ten-thousandth a baseline
 * records, or the word `none`.
 */
export function exactPercent(value: number | null): string {
  if (value === null) return NONE;
  const hundredths = tenThousandths(value);
  return `${Math.floor(hundredths / 100)}.${String(hundredths % 100).padStart(2, "0")}%`;
}

/** The 95% interval of a row, as `low to high`. */
export function interval(row: Pick<Row, "recallInterval">): string {
  return row.recallInterval === null
    ? NONE
    : `${percent(row.recallInterval[0])} to ${percent(row.recallInterval[1])}`;
}

/** A redactor's options as `key=value` pairs, in the order they were given. */
export function optionPairs(values: Readonly<Record<string, unknown>>): string[] {
  return Object.entries(values).map(
    ([key, value]) => `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`,
  );
}

/** A digest as `sha256:` and its first eight hex digits. */
export function shortDigest(digest: string): string {
  return digest.slice(0, "sha256:".length + 8);
}

/** The verdict as a word. */
export function verdict(passed: boolean): "PASS" | "FAIL" {
  return passed ? "PASS" : "FAIL";
}

/** A redactor as plain words: its name, its version when it has one, and its options. */
export function redactorWords(redactor: Report["redactor"]): string {
  const pairs = optionPairs(redactor.options);
  return [
    redactor.name,
    ...(redactor.version === null ? [] : [redactor.version]),
    ...(pairs.length === 0 ? [] : [`(${pairs.join(", ")})`]),
  ].join(" ");
}

/** Text as a markdown code span, fenced so that a backtick inside it cannot end it. */
export function code(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

/** A redactor for markdown: the name and each option as code, as docs/reference/reports.md shows it. */
export function redactorMarkdown(redactor: Report["redactor"]): string {
  const pairs = optionPairs(redactor.options).map(code);
  return [
    code(redactor.name),
    ...(redactor.version === null ? [] : [redactor.version]),
    ...(pairs.length === 0 ? [] : [`(${pairs.join(", ")})`]),
  ].join(" ");
}

/**
 * One table cell: a pipe is escaped and a line break becomes a space, so the cell cannot
 * break the table. Markdown pairs backslashes before it looks at a pipe, so a run of
 * backslashes right before a pipe is doubled too, or it would cancel the escape. Other
 * backslashes are left alone: inside a code span a doubled one would show as two.
 */
function cell(text: string): string {
  return text.replace(/(\\*)\|/g, (_, run: string) => `${run}${run}\\|`).replace(/\r?\n/g, " ");
}

/** A markdown table with a header row. A pipe or a line break inside a cell is escaped. */
export function table(header: readonly string[], rows: readonly (readonly string[])[]): string[] {
  const line = (cells: readonly string[]) => `| ${cells.map(cell).join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)];
}
