// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import {
  alignMasked,
  alignRedacted,
  applySentinel,
  describeRedactor,
  readResult,
  resolveResult,
} from "./redactor.js";

const S = "";
const SPEC_7_3 = "Email jane.doe@harborlink.net or call (312) 555-0142.";
const ASTRAL = "\u{1F600} SSN 536-48-1297";

describe("readResult", () => {
  it.each([
    { name: "spans", raw: { spans: [{ start: 1, end: 2, label: "NAME" }] }, mode: "spans" },
    { name: "redacted with a sentinel", raw: { redacted: "a", sentinel: S }, mode: "redacted" },
    { name: "redacted with a null sentinel", raw: { redacted: "a", sentinel: null }, mode: "diff" },
    { name: "masked", raw: { masked: "###" }, mode: "masked" },
    {
      name: "a result with fields it does not know",
      raw: { type: "result", id: "x", spans: [] },
      mode: "spans",
    },
  ])("reads $name", ({ raw, mode }) => {
    // Act
    const read = readResult(raw);

    // Assert
    expect(read).toMatchObject({ ok: true, mode });
  });

  it("keeps only start, end and a string label of each span", () => {
    // Act
    const read = readResult({ spans: [{ start: 1, end: 2, label: 7, score: 0.9 }] });

    // Assert
    expect(read).toEqual({ ok: true, mode: "spans", result: { spans: [{ start: 1, end: 2 }] } });
  });

  it.each([
    { name: "no mode", raw: { id: "x" }, error: "protocol", says: "none of" },
    { name: "two modes", raw: { spans: [], masked: "" }, error: "protocol", says: "several of" },
    {
      name: "a value that is not an object",
      raw: "spans",
      error: "protocol",
      says: "not an object",
    },
    { name: "an array", raw: [], error: "protocol", says: "not an object" },
    {
      name: "spans that is not an array",
      raw: { spans: "1-2" },
      error: "protocol",
      says: "not an array",
    },
    {
      name: "redacted without a sentinel",
      raw: { redacted: "a" },
      error: "protocol",
      says: "sentinel",
    },
    {
      name: "redacted with an empty sentinel",
      raw: { redacted: "a", sentinel: "" },
      error: "protocol",
      says: "sentinel",
    },
    {
      name: "redacted that is not a string, with a null sentinel",
      raw: { redacted: 3, sentinel: null },
      error: "protocol",
      says: "sentinel",
    },
    {
      name: "masked that is not a string",
      raw: { masked: 3 },
      error: "protocol",
      says: "not a string",
    },
    {
      name: "a span without an end",
      raw: { spans: [{ start: 1 }] },
      error: "malformed-span",
      says: "Span 1",
    },
    {
      name: "a span that is a number",
      raw: { spans: [{ start: 0, end: 1 }, 5] },
      error: "malformed-span",
      says: "Span 2",
    },
    {
      name: "a span with a text offset",
      raw: { spans: [{ start: "0", end: 1 }] },
      error: "malformed-span",
      says: "Span 1",
    },
  ])("refuses $name as $error", ({ raw, error, says }) => {
    // Act
    const read = readResult(raw);

    // Assert
    expect(read).toMatchObject({ ok: false, error });
    expect(read.ok ? "" : read.message).toContain(says);
  });
});

describe("resolveResult, redacted mode with a null sentinel", () => {
  it("gives the spans of the diff, whatever unit was declared", () => {
    // Act
    const resolved = resolveResult(ASTRAL, { redacted: "SSN [SSN]", sentinel: null }, "utf8");

    // Assert
    expect(resolved).toEqual({ ok: true, spans: [{ start: 6, end: 17 }] });
  });

  it("ends in unalignable when no word is kept, and the message shows no text", () => {
    // Act
    const resolved = resolveResult(
      "Patient: Jane Doe",
      { redacted: "Internal error", sentinel: null },
      "utf16",
    );

    // Assert
    expect(resolved).toMatchObject({ ok: false, error: "unalignable" });
    expect(resolved.ok ? "" : resolved.message).not.toMatch(/Jane|Doe|Internal/);
  });
});

describe("resolveResult, spans mode", () => {
  it.each([
    { unit: "codepoint", start: 6, end: 17 },
    { unit: "utf16", start: 7, end: 18 },
    { unit: "utf8", start: 9, end: 20 },
  ] as const)("converts $unit offsets to code points", ({ unit, start, end }) => {
    // Act
    const resolved = resolveResult(ASTRAL, { spans: [{ start, end, label: "SSN" }] }, unit);

    // Assert
    expect(resolved).toEqual({ ok: true, spans: [{ start: 6, end: 17, label: "SSN" }] });
  });

  it("sorts by start then end, and drops a span of no length", () => {
    // Arrange
    const spans = [
      { start: 6, end: 9 },
      { start: 3, end: 3 },
      { start: 0, end: 5 },
      { start: 0, end: 2 },
    ];

    // Act
    const resolved = resolveResult("Jane Doe 99213", { spans }, "codepoint");

    // Assert
    expect(resolved).toEqual({
      ok: true,
      spans: [
        { start: 0, end: 2 },
        { start: 0, end: 5 },
        { start: 6, end: 9 },
      ],
    });
  });

  it.each([
    {
      name: "out of range",
      span: { start: 0, end: 99 },
      unit: "codepoint",
      says: "lies outside the text",
    },
    {
      name: "reversed",
      span: { start: 5, end: 2 },
      unit: "codepoint",
      says: "ends before it starts",
    },
    {
      name: "inside a character",
      span: { start: 1, end: 5 },
      unit: "utf16",
      says: "inside a character",
    },
    {
      name: "a fraction",
      span: { start: 0.5, end: 2 },
      unit: "codepoint",
      says: "not a whole number",
    },
    { name: "negative", span: { start: -1, end: 2 }, unit: "utf8", says: "lies outside the text" },
  ] as const)("ends in malformed-span for a span that is $name", ({ span, unit, says }) => {
    // Act
    const resolved = resolveResult(ASTRAL, { spans: [span] }, unit);

    // Assert
    expect(resolved).toMatchObject({ ok: false, error: "malformed-span" });
    expect(resolved.ok ? "" : resolved.message).toContain(says);
    expect(resolved.ok ? "" : resolved.message).toContain(`"${unit}"`);
  });
});

describe("resolveResult, redacted mode", () => {
  it("recovers the spans of the docs/reference/redactors.md example: [6, 29) and [38, 52)", () => {
    // Arrange
    const redacted = `Email ${S} or call ${S}.`;

    // Act
    const resolved = resolveResult(SPEC_7_3, { redacted, sentinel: S }, "utf16");

    // Assert
    expect(resolved).toEqual({
      ok: true,
      spans: [
        { start: 6, end: 29 },
        { start: 38, end: 52 },
      ],
    });
  });

  it("answers in code points whatever unit was declared", () => {
    // Act
    const resolved = resolveResult(ASTRAL, { redacted: `\u{1F600} SSN ${S}`, sentinel: S }, "utf8");

    // Assert
    expect(resolved).toEqual({ ok: true, spans: [{ start: 6, end: 17 }] });
  });

  it.each([
    { name: "output with no sentinel that equals the text", redacted: "Jane Doe", spans: [] },
    { name: "the whole text removed", redacted: S, spans: [{ start: 0, end: 8 }] },
    { name: "a removed prefix", redacted: `${S} Doe`, spans: [{ start: 0, end: 4 }] },
    { name: "a removed suffix", redacted: `Jane ${S}`, spans: [{ start: 5, end: 8 }] },
    {
      name: "two sentinels side by side",
      redacted: `Ja${S}${S}oe`,
      spans: [
        { start: 2, end: 3 },
        { start: 3, end: 6 },
      ],
    },
  ])("aligns $name", ({ redacted, spans }) => {
    // Act
    const resolved = resolveResult("Jane Doe", { redacted, sentinel: S }, "utf16");

    // Assert
    expect(resolved).toEqual({ ok: true, spans });
  });

  it("uses the leftmost position when a kept piece also occurs inside a removed stretch", () => {
    // Arrange: the redactor removed "a-a" and kept the last "-", but the first "-" also fits.
    const text = "a-a-b";

    // Act
    const aligned = alignRedacted(text, `${S}-${S}`, S);

    // Assert
    expect(aligned).toEqual([
      { start: 0, end: 1 },
      { start: 2, end: 5 },
    ]);
  });

  it.each([
    { name: "output with no sentinel that differs from the text", redacted: "Jane Roe" },
    { name: "a first piece that is not a prefix", redacted: `John ${S}` },
    { name: "a last piece that is not a suffix", redacted: `${S} Roe` },
    { name: "a middle piece that is not in the text", redacted: `J${S}xx${S}e` },
    { name: "a sentinel that removed nothing", redacted: `Jane ${S}Doe` },
    { name: "a sentinel that removed nothing at the end", redacted: `Jane Doe${S}` },
    { name: "a changed character outside the sentinels", redacted: `jane ${S}` },
    { name: "an empty output", redacted: "" },
  ])("ends in unalignable for $name", ({ redacted }) => {
    // Act
    const resolved = resolveResult("Jane Doe", { redacted, sentinel: S }, "utf16");

    // Assert
    expect(resolved).toMatchObject({ ok: false, error: "unalignable" });
  });

  it("ends in sentinel-in-text when the document holds the sentinel", () => {
    // Act
    const resolved = resolveResult(
      "Jane [X] Doe",
      { redacted: "[X] [X] Doe", sentinel: "[X]" },
      "utf16",
    );

    // Assert
    expect(resolved).toMatchObject({ ok: false, error: "sentinel-in-text" });
  });

  it("never puts the text into a message", () => {
    // Act
    const resolved = resolveResult("Jane Doe", { redacted: "Jane Roe", sentinel: S }, "utf16");

    // Assert
    expect(resolved.ok ? "" : resolved.message).not.toMatch(/Jane|Doe|Roe/);
  });
});

describe("resolveResult, masked mode", () => {
  it("redacts every position whose character changed", () => {
    // Arrange
    const masked = "Email ####.###@##########.### or call (###) ###-####.";

    // Act
    const resolved = resolveResult(SPEC_7_3, { masked }, "utf16");

    // Assert
    expect(resolved).toEqual({
      ok: true,
      spans: [
        { start: 6, end: 10 },
        { start: 11, end: 14 },
        { start: 15, end: 25 },
        { start: 26, end: 29 },
        { start: 39, end: 42 },
        { start: 44, end: 47 },
        { start: 48, end: 52 },
      ],
    });
  });

  it("counts an astral character as one position", () => {
    // Act
    const spans = alignMasked(ASTRAL, "\u{1F600} SSN ***********");

    // Assert
    expect(spans).toEqual([{ start: 6, end: 17 }]);
  });

  it("finds nothing when the output equals the text, and everything when all of it changed", () => {
    // Act
    const same = alignMasked("Jane", "Jane");
    const all = alignMasked("Jane", "####");

    // Assert
    expect(same).toEqual([]);
    expect(all).toEqual([{ start: 0, end: 4 }]);
  });

  it.each([
    { name: "shorter", masked: "Jane" },
    { name: "longer", masked: "Jane Doe!" },
    { name: "the same length in UTF-16 units only", masked: "Jane \u{1F600}e" },
  ])("ends in length-mismatch for output that is $name", ({ masked }) => {
    // Act
    const resolved = resolveResult("Jane Doe", { masked }, "utf16");

    // Assert
    expect(resolved).toMatchObject({ ok: false, error: "length-mismatch" });
    expect(resolved.ok ? "" : resolved.message).toContain("the text is 8");
  });
});

describe("applySentinel", () => {
  it("puts the sentinel over each span", () => {
    // Act
    const output = applySentinel(
      SPEC_7_3,
      [
        { start: 6, end: 29 },
        { start: 38, end: 52 },
      ],
      S,
    );

    // Assert
    expect(output).toBe(`Email ${S} or call ${S}.`);
  });
});

describe("describeRedactor", () => {
  it("defaults the unit to utf16 and the version to null", () => {
    // Act
    const described = describeRedactor({ name: "my-redactor", redact: () => ({ spans: [] }) });

    // Assert
    expect(described).toEqual({
      ok: true,
      ready: { name: "my-redactor", version: null, offsets: "utf16" },
    });
  });

  it("reads the declared version and unit", () => {
    // Act
    const described = describeRedactor({
      name: "my-redactor",
      version: "0.3.1",
      offsets: "codepoint",
      redact: () => ({ spans: [] }),
    });

    // Assert
    expect(described).toEqual({
      ok: true,
      ready: { name: "my-redactor", version: "0.3.1", offsets: "codepoint" },
    });
  });

  it.each([
    { name: "a value that is not an object", value: 3, says: '"redact" function' },
    { name: "an object without redact", value: { name: "my-redactor" }, says: '"redact" function' },
    { name: "an object without a name", value: { redact: () => ({ spans: [] }) }, says: '"name"' },
    {
      name: "an unknown unit",
      value: { name: "my-redactor", offsets: "utf32", redact: () => 0 },
      says: '"offsets"',
    },
  ])("refuses $name", ({ value, says }) => {
    // Act
    const described = describeRedactor(value);

    // Assert
    expect(described.ok).toBe(false);
    expect(described.ok ? "" : described.message).toContain(says);
  });
});
