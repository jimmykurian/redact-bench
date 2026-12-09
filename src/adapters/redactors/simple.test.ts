// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { doctorProbes } from "../../domain/doctor.js";
import { RedactBenchError } from "../../domain/errors.js";
import type { Redactor } from "../../domain/redactor.js";
import { BUILTIN_REDACTORS, builtinRedactor } from "./index.js";
import { checkOptions } from "./options.js";
import { noop, redactAll, regexBaseline } from "./simple.js";

/** The stretches of text a redactor would remove. Every value is from tests/fixtures/README.md. */
function removed(redactor: Redactor, text: string): string[] {
  const result = redactor.redact(text);
  if (result instanceof Promise || !("spans" in result)) throw new Error("Expected spans.");
  return result.spans
    .map(({ start, end }) => ({ start, end }))
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .map(({ start, end }) => text.slice(start, end));
}

describe("noop and redact-all", () => {
  it("redacts nothing, and everything", () => {
    // Arrange
    const text = "\u{1F600} Jane Doe";

    // Act
    const nothing = noop("1.2.3").redact(text);
    const everything = redactAll("1.2.3").redact(text);

    // Assert
    expect(nothing).toEqual({ spans: [] });
    expect(everything).toEqual({ spans: [{ start: 0, end: 11 }] });
  });

  it("gives an empty text no span", () => {
    // Act
    const result = redactAll("1.2.3").redact("");

    // Assert
    expect(result).toEqual({ spans: [] });
  });

  it("declares UTF-16 offsets and the package version", () => {
    // Act
    const declared = [noop("1.2.3"), redactAll("1.2.3"), regexBaseline("1.2.3")].map(
      ({ name, version, offsets }) => ({ name, version, offsets }),
    );

    // Assert
    expect(declared).toEqual([
      { name: "noop", version: "1.2.3", offsets: "utf16" },
      { name: "redact-all", version: "1.2.3", offsets: "utf16" },
      { name: "regex-baseline", version: "1.2.3", offsets: "utf16" },
    ]);
  });
});

describe("regex-baseline", () => {
  const baseline = regexBaseline("1.2.3");

  it.each([
    {
      pattern: "an email address",
      text: "Email jane.doe@harborlink.net today.",
      finds: ["jane.doe@harborlink.net"],
    },
    { pattern: "a US phone number", text: "Call (312) 555-0142.", finds: ["(312) 555-0142"] },
    {
      pattern: "a US phone number with dashes",
      text: "Call 312-555-0142 now",
      finds: ["312-555-0142"],
    },
    {
      pattern: "a US phone number with a country code",
      text: "Call +1 312-555-0142 now",
      finds: ["+1 312-555-0142"],
    },
    { pattern: "an SSN in 3-2-4 groups", text: "SSN: 536-48-1297", finds: ["536-48-1297"] },
    {
      pattern: "a card number that passes the Luhn check",
      text: "Card: 4539 1488 0343 6467",
      finds: ["4539 1488 0343 6467"],
    },
    {
      pattern: "a regrouped card number",
      text: "Card: 45391488 0343 6467",
      finds: ["45391488 0343 6467"],
    },
    {
      pattern: "a numeric date",
      text: "Seen 03/14/2024 and 2024-03-14 and 3-14-24.",
      finds: ["03/14/2024", "2024-03-14", "3-14-24"],
    },
    {
      pattern: "a ZIP code, with and without its extension",
      text: "Code 99213-0142 or 99213.",
      finds: ["99213-0142", "99213"],
    },
  ])("finds $pattern", ({ text, finds }) => {
    // Act
    const found = removed(baseline, text);

    // Assert
    expect(found).toEqual(finds);
  });

  it("labels each span with the name of its pattern", () => {
    // Arrange
    const text =
      "Email jane.doe@harborlink.net, call (312) 555-0142, SSN 536-48-1297, card 4539 1488 0343 6467, seen 03/14/2024, ZIP 99213.";

    // Act
    const result = baseline.redact(text);

    // Assert
    if (result instanceof Promise || !("spans" in result)) throw new Error("Expected spans.");
    expect(result.spans.map(({ start, end, label }) => [text.slice(start, end), label])).toEqual([
      ["jane.doe@harborlink.net", "EMAIL"],
      ["(312) 555-0142", "PHONE"],
      ["536-48-1297", "SSN"],
      ["4539 1488 0343 6467", "CARD"],
      ["03/14/2024", "DATE"],
      ["99213", "ZIP"],
    ]);
  });

  it.each([
    { what: "a name", text: "Patient: Jane Doe" },
    { what: "a facility", text: "Lakeshore Family Clinic" },
    { what: "an amount", text: "Total $184.00" },
    { what: "an SSN split across a line", text: "SSN: 536-48-\n1297" },
    { what: "sixteen digits that fail the Luhn check", text: "Ref 4539 1488 0343 6468" },
    { what: "an SSN inside a longer number", text: "Ref 1536-48-1297." },
    { what: "four digits", text: "Room 1297" },
  ])("does not find $what", ({ text }) => {
    // Act
    const found = removed(baseline, text);

    // Assert
    expect(found).toEqual([]);
  });

  it("finds a procedure code, because a five-digit code has the shape of a ZIP code", () => {
    // Act
    const found = removed(baseline, "CPT 99213");

    // Assert
    expect(found).toEqual(["99213"]);
  });

  it("answers the same twice, since its patterns keep no state between calls", () => {
    // Arrange
    const text = "SSN: 536-48-1297, jane.doe@harborlink.net";

    // Act
    const first = baseline.redact(text);
    const second = baseline.redact(text);

    // Assert
    expect(second).toEqual(first);
  });

  it("gets through the 200 KB doctor probe in well under a second", () => {
    // Arrange
    const large = doctorProbes().find((probe) => probe.id === "probe-large")?.text ?? "";
    const before = performance.now();

    // Act
    const found = removed(baseline, large);

    // Assert
    expect(found).toEqual(["jane.doe@harborlink.net", "536-48-1297"]);
    expect(performance.now() - before).toBeLessThan(1000);
  });
});

describe("builtinRedactor", () => {
  it("lists the six names of docs/reference/redactors.md in order", () => {
    // Assert
    expect(BUILTIN_REDACTORS).toEqual([
      "noop",
      "redact-all",
      "regex-baseline",
      "openredaction",
      "redactpii",
      "presidio",
    ]);
  });

  it.each(["noop", "redact-all", "regex-baseline"])(
    "builds %s with the package version",
    async (name) => {
      // Act
      const redactor = await builtinRedactor(name);

      // Assert
      expect(redactor.name).toBe(name);
      expect(redactor.version).toMatch(/^[0-9]+\.[0-9]+\.[0-9]+/);
    },
  );

  it.each([
    {
      name: "nope",
      options: {},
      says: '"nope" is not a built-in redactor. Use one of: noop, redact-all, regex-baseline, openredaction, redactpii, presidio.',
    },
    { name: "toString", options: {}, says: '"toString" is not a built-in redactor.' },
    {
      name: "noop",
      options: { level: 3 },
      says: 'The redactor "noop" has no option "level"; it takes no options.',
    },
    {
      name: "redactpii",
      options: { apiKey: "x" },
      says: 'The redactor "redactpii" has no option "apiKey"; its options are: aggressive, rules.',
    },
    { name: "redactpii", options: { anonymize: true }, says: 'has no option "anonymize"' },
    {
      name: "openredaction",
      options: { learningStorePath: "x" },
      says: 'has no option "learningStorePath"',
    },
    { name: "openredaction", options: { enableCache: true }, says: 'has no option "enableCache"' },
    {
      name: "presidio",
      options: { timeout: 3 },
      says: 'has no option "timeout"; its options are: url, language, score_threshold, entities, version.',
    },
    {
      name: "presidio",
      options: { score_threshold: "high" },
      says: 'The option "score_threshold" of the redactor "presidio" must be a number.',
    },
    {
      name: "presidio",
      options: { entities: "PERSON" },
      says: 'The option "entities" of the redactor "presidio" must be a JSON array of strings',
    },
    {
      name: "presidio",
      options: { url: 5002 },
      says: 'The option "url" of the redactor "presidio" must be a string.',
    },
  ])("refuses $name with $options as a usage error", async ({ name, options, says }) => {
    // Act
    const error: unknown = await builtinRedactor(name, options).catch((reason: unknown) => reason);

    // Assert
    expect(error).toBeInstanceOf(RedactBenchError);
    expect((error as RedactBenchError).code).toBe("usage");
    expect((error as RedactBenchError).message).toContain(says);
  });
});

describe("checkOptions", () => {
  it("accepts every listed option and no options at all", () => {
    // Act
    const act = () => {
      checkOptions("presidio", { url: "http://localhost:5002", language: "en" }, [
        "url",
        "language",
      ]);
      checkOptions("noop", {}, []);
    };

    // Assert
    expect(act).not.toThrow();
  });
});
