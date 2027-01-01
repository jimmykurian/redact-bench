// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { alignDiff, MAX_UNPAIRED_WORDS } from "./diff-alignment.js";

const EMAIL_AND_PHONE = "Email jane.doe@harborlink.net or call (312) 555-0142.";

function spans(...pairs: [number, number][]) {
  return pairs.map(([start, end]) => ({ start, end }));
}

describe("alignDiff", () => {
  // The worked examples of docs/reference/diff-alignment.md, in its order.
  it.each([
    {
      text: EMAIL_AND_PHONE,
      output: "Email [EMAIL] or call [PHONE].",
      expected: spans([6, 29], [39, 52]),
    },
    { text: EMAIL_AND_PHONE, output: "Email  or call .", expected: spans([6, 29], [39, 52]) },
    {
      text: EMAIL_AND_PHONE,
      output: "email <removed> or call (***) ***-0142.",
      expected: spans([6, 29], [39, 47]),
    },
    {
      text: EMAIL_AND_PHONE,
      output: "Email j***@harborlink.net or call [PHONE].",
      expected: spans([7, 14], [39, 52]),
    },
    {
      text: "SSN 536-48-1297, again 536-48-1297.",
      output: "SSN [SSN], again 536-48-1297.",
      expected: spans([4, 15]),
    },
    { text: "SSN 536-48-1297, 536-48-1297.", output: "SSN 536-48-1297, [SSN].", expected: [] },
    {
      text: "Patient: Jane Doe, SSN 536-48-1297",
      output: "Patient: <NAME_1>, SSN <SSN_1>",
      expected: spans([9, 17], [23, 29], [31, 34]),
    },
    { text: "Email \uFB03x", output: "Email ff***", expected: spans([7, 8]) },
    { text: "Patient: Jane Doe", output: "Internal error", expected: undefined },
  ])("gives the page's spans for $output", ({ text, output, expected }) => {
    // Act
    const aligned = alignDiff(text, output);

    // Assert
    expect(aligned).toEqual(expected);
  });

  it.each([
    { name: "the text unchanged", text: EMAIL_AND_PHONE, output: EMAIL_AND_PHONE, expected: [] },
    { name: "two empty texts", text: "", output: "", expected: [] },
    { name: "a text with no words", text: "--\n", output: "Nothing to redact", expected: [] },
    {
      name: "other case, spacing and punctuation",
      text: "Patient: Jane Doe",
      output: "PATIENT -  JANE\nDOE!",
      expected: [],
    },
    {
      name: "lost accents, composed or not",
      text: "cafe\u0301 entr\u00e9e",
      output: "cafe entree",
      expected: [],
    },
    {
      name: "a capital sigma at the end of a word",
      text: "\u039f\u0394\u039f\u03a3 1297",
      output: "\u03bf\u03b4\u03bf\u03c2 [ID]",
      expected: spans([5, 9]),
    },
    {
      name: "a replacement longer than the value",
      text: "Call Jane now",
      output: "Call [the name of the patient] now",
      expected: spans([5, 9]),
    },
    {
      name: "offsets after an astral character",
      text: "\u{1F600} SSN 536-48-1297",
      output: "\u{1F600} SSN [X]",
      expected: spans([6, 17]),
    },
    {
      name: "a kept part before the first pair",
      text: "1297 is the SSN",
      output: "**97 is the SSN",
      expected: spans([0, 2]),
    },
    {
      name: "a part kept at each end of a word",
      text: "SSN 536481297",
      output: "SSN 53****97",
      expected: spans([6, 11]),
    },
    {
      name: "a combining mark that goes with the kept letter before it",
      text: "Name e\u0301lan",
      output: "Name e***",
      expected: spans([7, 10]),
    },
  ])("aligns $name", ({ text, output, expected }) => {
    // Act
    const aligned = alignDiff(text, output);

    // Assert
    expect(aligned).toEqual(expected);
  });

  it("refuses an empty output for a text with words", () => {
    // Act
    const aligned = alignDiff("Patient: Jane Doe", "");

    // Assert
    expect(aligned).toBeUndefined();
  });

  it("aligns at the limit of unpaired words and refuses one more", () => {
    // Arrange
    const removed = (count: number) => `Start ${"Doe ".repeat(count)}end`;

    // Act
    const atLimit = alignDiff(removed(MAX_UNPAIRED_WORDS), "Start end");
    const past = alignDiff(removed(MAX_UNPAIRED_WORDS + 1), "Start end");

    // Assert
    expect(atLimit).toEqual(spans([6, 5 + MAX_UNPAIRED_WORDS * 4]));
    expect(past).toBeUndefined();
  });
});
