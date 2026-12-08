// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import {
  code,
  exactPercent,
  optionPairs,
  redactorMarkdown,
  redactorWords,
  shortDigest,
  table,
} from "./format.js";

describe("exactPercent", () => {
  it.each([
    { value: 0.9312, text: "93.12%" },
    { value: 0.9311, text: "93.11%" },
    { value: 1, text: "100.00%" },
    { value: 0, text: "0.00%" },
    { value: 0.0005, text: "0.05%" },
    { value: 0.5, text: "50.00%" },
    { value: null, text: "none" },
  ])("writes $value as $text, so every ten-thousandth shows", ({ value, text }) => {
    // Act
    const result = exactPercent(value);

    // Assert
    expect(result).toBe(text);
  });
});

describe("code", () => {
  const tick = "`";

  it.each([
    { name: "plain text", text: "openredaction", written: "`openredaction`" },
    {
      name: "a backtick inside",
      text: `a${tick}b`,
      written: `${tick}${tick}a${tick}b${tick}${tick}`,
    },
    {
      name: "a backtick at the start",
      text: `${tick}a`,
      written: `${tick}${tick} ${tick}a ${tick}${tick}`,
    },
    {
      name: "two backticks in a row",
      text: `a${tick}${tick}b`,
      written: `${tick.repeat(3)}a${tick}${tick}b${tick.repeat(3)}`,
    },
  ])("fences $name so that it stays one code span", ({ text, written }) => {
    // Act
    const result = code(text);

    // Assert
    expect(result).toBe(written);
  });
});

describe("table", () => {
  it("writes a header row, a rule and one line per row", () => {
    // Act
    const lines = table(
      ["Type", "Entities"],
      [
        ["PERSON", "4"],
        ["US_SSN", "2"],
      ],
    );

    // Assert
    expect(lines).toEqual([
      "| Type | Entities |",
      "| --- | --- |",
      "| PERSON | 4 |",
      "| US_SSN | 2 |",
    ]);
  });

  it("escapes a pipe and joins a line break, so a cell cannot break the table", () => {
    // Act
    const lines = table(["Type"], [["A|B"], ["two\nlines"]]);

    // Assert
    expect(lines.slice(2)).toEqual(["| A\\|B |", "| two lines |"]);
  });

  it.each([
    { name: "a backslash before a pipe", text: "a\\|b", cell: "a\\\\\\|b" },
    { name: "two backslashes before a pipe", text: "a\\\\|b", cell: "a\\\\\\\\\\|b" },
    { name: "a backslash away from a pipe", text: "C:\\x", cell: "C:\\x" },
  ])("keeps $name from breaking the cell", ({ text, cell }) => {
    // Act
    const lines = table(["Value"], [[text]]);

    // Assert
    expect(lines[2]).toBe(`| ${cell} |`);
  });
});

describe("a redactor in words", () => {
  const redactor = { name: "openredaction", version: "2.0.2", options: { preset: "hipaa" } };

  it.each([
    {
      name: "a version and options",
      redactor,
      words: "openredaction 2.0.2 (preset=hipaa)",
      markdown: "`openredaction` 2.0.2 (`preset=hipaa`)",
    },
    {
      name: "no version and no options",
      redactor: { name: "my-redactor", version: null, options: {} },
      words: "my-redactor",
      markdown: "`my-redactor`",
    },
    {
      name: "options that are not strings",
      redactor: { name: "redactpii", version: "1.0.19", options: { aggressive: true, depth: 2 } },
      words: "redactpii 1.0.19 (aggressive=true, depth=2)",
      markdown: "`redactpii` 1.0.19 (`aggressive=true`, `depth=2`)",
    },
  ])("writes $name", ({ redactor: given, words, markdown }) => {
    // Assert
    expect(redactorWords(given)).toBe(words);
    expect(redactorMarkdown(given)).toBe(markdown);
  });

  it("writes option pairs in the order given, and a digest as its first eight hex digits", () => {
    // Assert
    expect(optionPairs({ b: 1, a: "x" })).toEqual(["b=1", "a=x"]);
    expect(shortDigest(`sha256:${"3f9c21ab".repeat(8)}`)).toBe("sha256:3f9c21ab");
  });
});
