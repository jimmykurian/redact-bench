// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import {
  CITIES,
  EMAIL_DOMAINS,
  FAMILY_NAMES,
  GIVEN_NAMES_MR,
  GIVEN_NAMES_MS,
  PLAIN_LETTERS,
  VOCABULARY,
} from "./vocabulary.js";

const ENTRIES = Object.entries(VOCABULARY);

describe("the vocabulary", () => {
  it.each(ENTRIES)("stores %s in Unicode Normalization Form C", (_name, words) => {
    // Assert
    for (const word of words) expect(word.normalize("NFC")).toBe(word);
  });

  it.each(ENTRIES)("has no empty, padded or private-use string in %s", (_name, words) => {
    // Assert
    expect(words.length).toBeGreaterThan(0);
    for (const word of words) {
      expect(word).not.toBe("");
      expect(word.trim()).toBe(word);
      expect(word).not.toMatch(/[-\r\n\t]/);
    }
  });

  it.each(ENTRIES.filter(([name]) => name !== "CITIES" && name !== "PLAIN_LETTERS"))(
    "lists nothing twice in %s",
    (_name, words) => {
      // Assert
      expect(new Set(words).size).toBe(words.length);
    },
  );

  it("has at least 150 given names and 150 family names", () => {
    // Act
    const given = new Set([...GIVEN_NAMES_MS, ...GIVEN_NAMES_MR]);

    // Assert
    expect(given.size).toBeGreaterThanOrEqual(150);
    expect(FAMILY_NAMES.length).toBeGreaterThanOrEqual(150);
  });

  it("has names with hyphens, apostrophes, particles and diacritics", () => {
    // Act
    const names = [...GIVEN_NAMES_MS, ...GIVEN_NAMES_MR, ...FAMILY_NAMES];

    // Assert
    expect(names.some((name) => name.includes("-"))).toBe(true);
    expect(names.some((name) => name.includes("'"))).toBe(true);
    expect(names.some((name) => /^(de|van|Da|De|St\.) /.test(name))).toBe(true);
    expect(names.filter((name) => /[^ -~]/.test(name)).length).toBeGreaterThanOrEqual(20);
  });

  it("writes every name with letters the uppercase form keeps one for one", () => {
    // Assert
    for (const name of [...GIVEN_NAMES_MS, ...GIVEN_NAMES_MR, ...FAMILY_NAMES]) {
      expect(name).toMatch(/^[\p{L}][\p{L} .'-]*$/u);
      expect(name.toUpperCase().length).toBe(name.length);
      expect(name.toUpperCase().normalize("NFC")).toBe(name.toUpperCase());
    }
  });

  it("has a plain letter for every letter with a diacritic in a name", () => {
    // Act
    const marked = new Set(
      [...GIVEN_NAMES_MS, ...GIVEN_NAMES_MR, ...FAMILY_NAMES].flatMap((name) =>
        [...name.toLowerCase()].filter((letter) => /[^ -~]/.test(letter)),
      ),
    );

    // Assert
    for (const letter of marked) expect(PLAIN_LETTERS[letter]).toMatch(/^[a-z]$/);
  });

  it("gives every city a state, a three-digit area code and a range of ZIP prefixes", () => {
    // Assert
    expect(CITIES.length).toBeGreaterThanOrEqual(40);
    for (const { city, state, areaCode, zipPrefix } of CITIES) {
      expect(city).not.toBe("");
      expect(state).toMatch(/^[A-Z]{2}$/);
      expect(areaCode).toMatch(/^[2-9][0-9]{2}$/);
      expect(zipPrefix[0]).toBeGreaterThan(0);
      expect(zipPrefix[1]).toBeGreaterThanOrEqual(zipPrefix[0]);
      expect(zipPrefix[1]).toBeLessThan(1000);
    }
  });

  it("uses no reserved example domain and no real mailbox provider", () => {
    // Assert
    for (const domain of EMAIL_DOMAINS) {
      expect(domain).toMatch(/^[a-z-]+\.(com|net|org)$/);
      expect(domain).not.toMatch(
        /example|test|invalid|localhost|gmail|yahoo|outlook|hotmail|icloud|aol|proton/,
      );
    }
  });
});
