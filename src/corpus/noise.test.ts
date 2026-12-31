// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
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
  DEFAULT_NOISE,
  dropSpace,
  hasDiacritic,
  insertSpace,
  NOISE_ORDER,
  regroup,
  stripDiacritics,
} from "./noise.js";
import { randomFrom, seedHash } from "./prng.js";
import { FAMILY_NAMES, GIVEN_NAMES_MR, GIVEN_NAMES_MS } from "./vocabulary.js";

// Every value is from tests/fixtures/README.md.
const SSN = "536-48-1297";
const CARD = "4539 1488 0343 6467";
const PHONE = "(312) 555-0142";

function variants(
  change: (value: string, random: ReturnType<typeof randomFrom>) => string,
  value: string,
): Set<string> {
  const seen = new Set<string>();
  for (let index = 0; index < 400; index += 1)
    seen.add(change(value, randomFrom(seedHash(`v${index}`))));
  return seen;
}

const letters = (value: string) => value.replace(/[^\p{L}\p{N}]/gu, "");

describe("the defaults", () => {
  it("are the probabilities of docs/reference/noise-models.md, applied in the order of that page", () => {
    // Assert
    expect(DEFAULT_NOISE).toEqual({
      "label-split": 0.3,
      linebreak: 0.12,
      regroup: 0.25,
      confusable: 0.1,
      "space-drop": 0,
      "space-insert": 0,
      case: 0,
      diacritics: 0,
      columns: 0,
    });
    expect(NOISE_ORDER).toEqual([
      "label-split",
      "regroup",
      "confusable",
      "diacritics",
      "case",
      "space-insert",
      "space-drop",
      "linebreak",
      "columns",
    ]);
  });
});

describe("regroup", () => {
  it.each([
    { type: "US_SSN", value: SSN, can: true },
    { type: "PHONE", value: PHONE, can: true },
    { type: "CREDIT_CARD", value: CARD, can: true },
    { type: "ACCOUNT_NUMBER", value: "186310267", can: true },
    { type: "MEMBER_ID", value: "XKP482913077", can: true },
    { type: "MEDICARE_MBI", value: "4KW7-UF2-QH10", can: true },
    { type: "ZIP_CODE", value: "60614-1234", can: true },
    { type: "ZIP_CODE", value: "60614", can: false },
    { type: "DATE_OF_BIRTH", value: "03/14/1961", can: true },
    { type: "DATE_OF_BIRTH", value: "1961-03-14", can: true },
    { type: "DATE_OF_BIRTH", value: "March 14, 1961", can: false },
    { type: "DATE_OF_BIRTH", value: "14-MAR-1961", can: false },
    { type: "PERSON", value: "Jane Doe", can: false },
    { type: "MRN", value: "8557784", can: false },
    { type: "EMAIL", value: "jane.doe@harborlink.net", can: false },
  ])("applies to $type $value: $can", ({ type, value, can }) => {
    // Assert
    expect(canRegroup(type, value)).toBe(can);
  });

  it("writes the SSN of docs/reference/noise-models.md with no separators, with spaces put in, or with other separators", () => {
    // Act
    const seen = variants(regroup, SSN);

    // Assert
    expect(seen.has("536481297")).toBe(true);
    expect(seen.has("536 48 1297")).toBe(true);
    expect(seen.has("536.48.1297")).toBe(true);
    expect([...seen].some((value) => /^[0-9 ]+$/.test(value) && value !== "536 48 1297")).toBe(
      true,
    );
  });

  it("can write the card of docs/reference/noise-models.md as 45391488 0343 6467", () => {
    // Act
    const seen = new Set<string>();
    for (let index = 0; index < 20_000 && !seen.has("45391488 0343 6467"); index += 1) {
      seen.add(regroup(CARD, randomFrom(seedHash(`card${index}`))));
    }

    // Assert
    expect(seen.has("45391488 0343 6467")).toBe(true);
  });

  it("never leaves a value unchanged, and never changes a letter or a digit", () => {
    const value = fc.constantFrom(
      SSN,
      "536 48 1297",
      "536481297",
      CARD,
      PHONE,
      "312.555.0142",
      "03/14/1961",
      "60614-1234",
      "XKP482913077",
      "4KW7UF2QH10",
      "1863-1026-7",
    );
    fc.assert(
      fc.property(value, fc.string(), (original, seed) => {
        // Act
        const made = regroup(original, randomFrom(seedHash(seed)));

        // Assert
        expect(made).not.toBe(original);
        expect(letters(made)).toBe(letters(original));
        expect(made).not.toMatch(/ {2}|^ | $/);
      }),
      { numRuns: 600 },
    );
  });
});

describe("confusable", () => {
  it.each([
    { type: "PERSON", value: "Jane Doe", can: false },
    { type: "PERSON", value: "Daniela Shah", can: true },
    { type: "PERSON", value: "Ng", can: false },
    { type: "PERSON", value: "Smith-Jones", can: true },
    { type: "PERSON", value: "Ji-woo", can: true },
    { type: "US_SSN", value: SSN, can: true },
    { type: "US_SSN", value: "346-47-9673", can: false },
    { type: "MRN", value: "3467-9673", can: true },
    { type: "CITY", value: "Chicago", can: false },
  ])("applies to $type $value: $can", ({ type, value, can }) => {
    // Assert
    expect(canConfuse(type, value)).toBe(can);
  });

  it.each([
    { value: "0", reads: ["O"] },
    { value: "O", reads: ["0"] },
    { value: "1", reads: ["I", "l"] },
    { value: "l", reads: ["1"] },
    { value: "I", reads: ["1"] },
    { value: "5", reads: ["S"] },
    { value: "S", reads: ["5"] },
    { value: "8", reads: ["B"] },
    { value: "B", reads: ["8"] },
    { value: "2", reads: ["Z"] },
    { value: "Z", reads: ["2"] },
    { value: "m", reads: ["rn"] },
    { value: "d", reads: ["cl"] },
    { value: "w", reads: ["vv"] },
    { value: "-", reads: ["–"] },
    { value: "fi", reads: ["ﬁ"] },
    { value: "fl", reads: ["ﬂ", "f1"] },
  ])("reads $value as one of $reads", ({ value, reads }) => {
    // Act
    const seen = variants(confuse, value);

    // Assert
    expect([...seen].sort()).toEqual([...reads].sort());
  });

  it.each([
    { value: "rn", reads: "m" },
    { value: "cl", reads: "d" },
    { value: "vv", reads: "w" },
  ])("can read $value as $reads", ({ value, reads }) => {
    // Assert
    expect(variants(confuse, value).has(reads)).toBe(true);
  });

  it("replaces one or two characters, and always changes the value", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(SSN, CARD, PHONE, "jane.doe@harborlink.net", "Lakeshore Family Clinic"),
        fc.string(),
        (original, seed) => {
          // Act
          const made = confuse(original, randomFrom(seedHash(seed)));

          // Assert: at most two places differ, and each grows the value by at most one character.
          expect(made).not.toBe(original);
          expect(Math.abs(made.length - original.length)).toBeLessThanOrEqual(2);
          expect(made).not.toMatch(/[-]/);
          expect(made.normalize("NFC")).toBe(made);
          expect(/[\p{L}\p{N}]/u.test(made)).toBe(true);
        },
      ),
      { numRuns: 600 },
    );
  });
});

describe("diacritics", () => {
  it.each([
    { value: "Zoë Núñez", bare: "Zoe Nunez" },
    { value: "de la Cruz, María", bare: "de la Cruz, Maria" },
    { value: "ØSTERGÅRD, Søren", bare: "OSTERGARD, Soren" },
    { value: "Jane Doe", bare: "Jane Doe" },
  ])("writes $value as $bare", ({ value, bare }) => {
    // Assert
    expect(stripDiacritics(value)).toBe(bare);
    expect(hasDiacritic(value)).toBe(value !== bare);
  });

  it("leaves no name of the word lists with a letter outside ASCII, and keeps every length", () => {
    // Assert
    for (const name of [...GIVEN_NAMES_MS, ...GIVEN_NAMES_MR, ...FAMILY_NAMES]) {
      expect(stripDiacritics(name)).toMatch(/^[ -~]+$/);
      expect([...stripDiacritics(name)]).toHaveLength([...name].length);
    }
  });
});

describe("case", () => {
  it.each([
    { value: "Jane Doe", can: true },
    { value: "jane.doe@harborlink.net", can: true },
    { value: "Zoë", can: true },
    { value: "XKP482913077", can: true },
    { value: "S1234567", can: false },
    { value: "lIZ", can: false },
    { value: "rncl", can: false },
    { value: SSN, can: false },
    { value: "60614", can: false },
  ])("applies to $value: $can", ({ value, can }) => {
    // Assert
    expect(canChangeCase(value)).toBe(can);
  });

  it("writes a name in upper case, in lower case, or with one letter in its other case", () => {
    // Act
    const seen = [...variants(changeCase, "Zoë D")];

    // Assert
    expect(seen.sort()).toEqual(["ZOË D", "ZOë D", "ZoË D", "Zoë d", "zoë D", "zoë d"].sort());
  });

  it("does not choose a form that leaves the value as it is", () => {
    // Assert
    expect([...variants(changeCase, "AB")].sort()).toEqual(["Ab", "aB", "ab"].sort());
  });

  it("leaves a ligature as it is, and keeps the length", () => {
    // Assert
    expect(variants(changeCase, "Gri\uFB01th").has("GRI\uFB01TH")).toBe(true);
    for (const value of variants(changeCase, "Gri\uFB01th")) expect(value).toHaveLength(6);
  });

  it("always finds a letter to change after confusable, on a value it applies to", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("Jane Doe", "Ivan", "Bill Li", "XKP482913077", "SB4 A"),
        fc.string(),
        (original, seed) => {
          // Act
          const confused = confuse(original, randomFrom(seedHash(seed)));

          // Assert
          expect(canChangeCase(original)).toBe(true);
          expect(changeCase(confused, randomFrom(seedHash(`${seed}c`)))).not.toBe(confused);
        },
      ),
      { numRuns: 400 },
    );
  });
});

describe("space-insert", () => {
  it.each([
    { type: "PERSON", value: "Jane Doe", can: true },
    { type: "PERSON", value: "Li, Mai", can: false },
    { type: "ZIP_CODE", value: "60614", can: true },
    { type: "EMAIL", value: "jane.doe@harborlink.net", can: true },
    { type: "MRN", value: "8557784", can: true },
    { type: "DATE_OF_BIRTH", value: "March 14, 1961", can: true },
    { type: "US_SSN", value: "536481297", can: false },
    { type: "ZIP_CODE", value: "60614-1234", can: false },
    { type: "PHONE", value: PHONE, can: false },
  ])("applies to $type $value: $can", ({ type, value, can }) => {
    // Assert
    expect(canInsertSpace(type, value)).toBe(can);
  });

  it("puts one space between two letters or digits, wherever two stand together", () => {
    // Assert
    expect([...variants(insertSpace, "Jane Doe")].sort()).toEqual([
      "J ane Doe",
      "Ja ne Doe",
      "Jan e Doe",
      "Jane D oe",
      "Jane Do e",
    ]);
  });

  it("still finds a place after confusable has merged two pairs of the shortest run", () => {
    // Act
    const merged = [...variants(confuse, "rncl")];

    // Assert
    expect(merged).toContain("md");
    for (const value of merged) {
      expect(insertSpace(value, randomFrom(seedHash("m")))).not.toBe(value);
    }
  });
});

describe("space-drop", () => {
  it.each([
    { type: "PERSON", value: "Jane Doe", can: true },
    { type: "PERSON", value: "Jane", can: false },
    { type: "STREET_ADDRESS", value: "1420 Alderbrook Ave, Apt 4B", can: true },
    { type: "DATE_OF_BIRTH", value: "March 14, 1961", can: true },
    { type: "CREDIT_CARD", value: CARD, can: false },
    { type: "PHONE", value: PHONE, can: false },
  ])("applies to $type $value: $can", ({ type, value, can }) => {
    // Assert
    expect(canDropSpace(type, value)).toBe(can);
  });

  it("removes one space, whichever it is", () => {
    // Assert
    expect([...variants(dropSpace, "March 14, 1961")].sort()).toEqual([
      "March 14,1961",
      "March14, 1961",
    ]);
  });

  it("never removes the space that space-insert put in", () => {
    // Act
    const seen = variants((value, random) => dropSpace(value, random, 6), "Jane D oe");

    // Assert
    expect([...seen]).toEqual(["JaneD oe"]);
  });
});

describe("linebreak", () => {
  it.each([
    { value: SSN, can: true },
    { value: "Jane Doe", can: true },
    { value: "99213", can: false },
    { value: "Li, Mai", can: false },
    { value: "60614", can: false },
    { value: "60614-1234", can: true },
  ])("applies to $value: $can", ({ value, can }) => {
    // Assert
    expect(canBreak(value)).toBe(can);
  });

  it("breaks after a hyphen, as docs/reference/noise-models.md shows for an SSN", () => {
    // Act
    const seen = [...variants(breakLine, SSN)].map((value) => value.replace(/\n +/, "\n"));

    // Assert
    expect([...new Set(seen)].sort()).toEqual(["536-\n48-1297", "536-48-\n1297"]);
  });

  it("replaces a space with the newline, as docs/reference/noise-models.md shows for a name", () => {
    // Act
    const seen = [...variants(breakLine, "Jane Doe")].map((value) => value.replace(/\n +/, "\n"));

    // Assert
    expect([...new Set(seen)]).toEqual(["Jane\nDoe"]);
  });

  it("puts a hyphen and a newline after at least three characters of a value with neither", () => {
    // Act
    const seen = variants(breakLine, "XKP482913077");

    // Assert
    for (const value of seen) expect(value).toMatch(/^XKP[0-9]*-\n {0,4}[0-9]{2,}$/);
    expect(seen.size).toBeGreaterThan(5);
  });

  it("starts the second line with no more than four spaces, and sometimes with none", () => {
    // Act
    const indents = new Set(
      [...variants(breakLine, SSN)].map((value) => /\n( *)/.exec(value)?.[1]?.length),
    );

    // Assert
    expect([...indents].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it("breaks once, and keeps every letter and digit", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(
          SSN,
          "536481297",
          "536 48 1297",
          CARD,
          PHONE,
          "Jane Doe",
          "de la Cruz, María",
          "1420 Alderbrook Ave, Apt 4B",
          "jane.doe@harborlink.net",
        ),
        fc.string(),
        (original, seed) => {
          // Act
          const made = breakLine(original, randomFrom(seedHash(seed)));

          // Assert
          expect(made.split("\n")).toHaveLength(2);
          expect(letters(made)).toBe(letters(original));
          expect(made).not.toMatch(/\r|^\n|\n$/);
        },
      ),
      { numRuns: 600 },
    );
  });
});
