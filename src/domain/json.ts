// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Small readers for values that came out of JSON.parse.

/** A JSON object: not null, not an array. */
export type JsonObject = Readonly<Record<string, unknown>>;

/** Whether a parsed JSON value is an object. */
export function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parses one JSON value, or returns `undefined` when the text is not JSON. */
export function parseJson(text: string): { readonly value: unknown } | undefined {
  try {
    return { value: JSON.parse(text) as unknown };
  } catch {
    return undefined;
  }
}

/** The lines of a JSON Lines file with their 1-based numbers, without the final empty one. */
export function jsonLines(text: string): { readonly number: number; readonly line: string }[] {
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines.map((line, index) => ({ number: index + 1, line }));
}
