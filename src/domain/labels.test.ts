// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { corpusOf, runOf, SPEC_DOCUMENT } from "../../tests/support/builders.js";
import { RedactBenchError } from "./errors.js";
import { BUILTIN_LABEL_MAPS } from "./label-maps.js";
import { chooseLabelMap, corpusTypes, readLabel } from "./labels.js";

// The eighteen types of the generator's profiles (docs/reference/generator.md): the thirteen
// of us-medical and the five that generic adds.
const PROFILE_TYPES = [
  "BANK_ACCOUNT",
  "IP_ADDRESS",
  "US_DRIVERS_LICENSE",
  "US_PASSPORT",
  "USERNAME",
  "ACCOUNT_NUMBER",
  "CITY",
  "CREDIT_CARD",
  "DATE_OF_BIRTH",
  "EMAIL",
  "MEDICARE_MBI",
  "MEMBER_ID",
  "MRN",
  "PERSON",
  "PHONE",
  "STREET_ADDRESS",
  "US_SSN",
  "ZIP_CODE",
];

// The document of docs/reference/corpus-format.md: PERSON, US_SSN and CREDIT_CARD.
const corpus = corpusOf([SPEC_DOCUMENT]);
const types = corpusTypes(corpus);

function builtinRun(name: string) {
  return runOf([{ id: SPEC_DOCUMENT.id, spans: [] }], {
    redactor: {
      name,
      version: "1.2.3",
      kind: "builtin",
      options: {},
      offsets: "utf16",
      mode: "spans",
    },
  });
}

const commandRun = runOf([{ id: SPEC_DOCUMENT.id, spans: [] }]);

describe("the built-in label maps", () => {
  it.each([...BUILTIN_LABEL_MAPS])("%s names only types of the generator's profiles", (_, map) => {
    // Act
    const named = new Set([...map.values()].flat());

    // Assert
    expect([...named].filter((type) => !PROFILE_TYPES.includes(type))).toEqual([]);
  });

  it.each([
    { name: "openredaction", label: "IPV6", types: ["IP_ADDRESS"] },
    { name: "openredaction", label: "DRIVING_LICENSE_US", types: ["US_DRIVERS_LICENSE"] },
    { name: "openredaction", label: "PASSPORT_US", types: ["US_PASSPORT"] },
    { name: "openredaction", label: "IBAN", types: ["BANK_ACCOUNT"] },
    { name: "openredaction", label: "XBOX_GAMERTAG", types: ["USERNAME"] },
    { name: "openredaction", label: "UTILITY_BILL_ACCOUNT", types: ["ACCOUNT_NUMBER"] },
    { name: "openredaction", label: "DRIVING_LICENSE_UK", types: [] },
    { name: "presidio", label: "IP_ADDRESS", types: ["IP_ADDRESS"] },
    { name: "presidio", label: "US_DRIVER_LICENSE", types: ["US_DRIVERS_LICENSE"] },
    { name: "presidio", label: "US_PASSPORT", types: ["US_PASSPORT"] },
    { name: "presidio", label: "US_BANK_NUMBER", types: ["BANK_ACCOUNT"] },
    { name: "presidio", label: "UK_PASSPORT", types: [] },
  ])("maps the $name label $label as the label page lists it", ({ name, label, types: meant }) => {
    // Act
    const map = BUILTIN_LABEL_MAPS.get(name);

    // Assert
    expect(map?.get(label)).toEqual(meant);
  });

  it("has a map for each built-in that gives labels, and for no other", () => {
    // Act
    const mapped = [...BUILTIN_LABEL_MAPS.keys()].sort();

    // Assert
    expect(mapped).toEqual(["openredaction", "presidio", "regex-baseline"]);
  });

  it("maps regex-baseline's six pattern names as the label page lists them", () => {
    // Act
    const map = Object.fromEntries(BUILTIN_LABEL_MAPS.get("regex-baseline") ?? []);

    // Assert
    expect(map).toEqual({
      EMAIL: ["EMAIL"],
      PHONE: ["PHONE"],
      SSN: ["US_SSN"],
      CARD: ["CREDIT_CARD"],
      DATE: ["DATE_OF_BIRTH"],
      ZIP: ["ZIP_CODE"],
    });
  });
});

describe("chooseLabelMap", () => {
  it("has no map for a run that is not a built-in, when none is given", () => {
    // Act
    const chosen = chooseLabelMap(corpus, commandRun);

    // Assert
    expect(chosen.source).toBe("none");
    expect(chosen.map.size).toBe(0);
  });

  it("takes the built-in map of a built-in redactor", () => {
    // Act
    const chosen = chooseLabelMap(corpus, builtinRun("regex-baseline"));

    // Assert
    expect(chosen.source).toBe("builtin");
    expect(chosen.map.get("SSN")).toEqual(["US_SSN"]);
    expect(chosen.map.get("CARD")).toEqual(["CREDIT_CARD"]);
  });

  it("has no map for a built-in that gives no labels", () => {
    // Act
    const chosen = chooseLabelMap(corpus, builtinRun("redact-all"));

    // Assert
    expect(chosen.source).toBe("none");
  });

  it("leaves a built-in entry whose types the corpus lacks out of a hand-made corpus, and keeps one that means none", () => {
    // Act
    const { map } = chooseLabelMap(corpus, builtinRun("openredaction"));

    // Assert
    expect(map.get("NAME")).toEqual(["PERSON"]);
    expect(map.has("PHONE_US")).toBe(false);
    expect(map.has("HEALTH_PLAN_NUMBER")).toBe(false);
    expect(map.get("CUSIP")).toEqual([]);
  });

  it("maps a built-in entry whose types the corpus lacks to no type on a generated corpus", () => {
    // Arrange
    const generated = corpusOf([SPEC_DOCUMENT], {
      generator: {
        version: "1.0.0",
        generatorVersion: 2,
        profile: "us-medical",
        seed: "1",
        docs: 1,
        templates: ["intake"],
        noise: {},
      },
    });

    // Act
    const { map } = chooseLabelMap(generated, builtinRun("openredaction"));

    // Assert
    expect(map.get("NAME")).toEqual(["PERSON"]);
    expect(map.get("PHONE_US")).toEqual([]);
    expect(map.get("HEALTH_PLAN_NUMBER")).toEqual([]);
    expect(map.get("IPV4")).toEqual([]);
    expect(map.get("CUSIP")).toEqual([]);
  });

  it("lays given entries over the built-in map, entry by entry", () => {
    // Act
    const chosen = chooseLabelMap(corpus, builtinRun("openredaction"), { SSN: "CREDIT_CARD" });

    // Assert
    expect(chosen.source).toBe("config");
    expect(chosen.map.get("SSN")).toEqual(["CREDIT_CARD"]);
    expect(chosen.map.get("NAME")).toEqual(["PERSON"]);
  });

  it("takes one type or a list, without repeats, sorted by name", () => {
    // Act
    const { map } = chooseLabelMap(corpus, commandRun, {
      NAME: "PERSON",
      NUMBER: ["US_SSN", "CREDIT_CARD", "US_SSN"],
      ZIP: [],
    });

    // Assert
    expect(Object.fromEntries(map)).toEqual({
      NAME: ["PERSON"],
      NUMBER: ["CREDIT_CARD", "US_SSN"],
      ZIP: [],
    });
  });

  it("refuses a given type that no entity in the corpus has, naming the label and the types", () => {
    // Act
    const act = () => chooseLabelMap(corpus, commandRun, { ZIP: "ZIP_CODE" });

    // Assert
    expect(act).toThrow(RedactBenchError);
    try {
      act();
    } catch (error) {
      expect((error as RedactBenchError).code).toBe("usage");
      expect((error as RedactBenchError).message).toBe(
        'The label map gives the label "ZIP" the type "ZIP_CODE", which no entity in corpus "corpus-test" has; use one or more of: CREDIT_CARD, PERSON, US_SSN.',
      );
    }
  });
});

describe("readLabel", () => {
  const map = new Map([
    ["NAME", ["PERSON"]],
    ["ZIP", []],
  ]);

  it.each([
    { label: undefined, reading: { kind: "none" }, why: "no label" },
    { label: "NAME", reading: { kind: "known", types: ["PERSON"] }, why: "a label the map lists" },
    { label: "ZIP", reading: { kind: "known", types: [] }, why: "a label that means no type" },
    { label: "US_SSN", reading: { kind: "known", types: ["US_SSN"] }, why: "a type's own name" },
    { label: "SSN", reading: { kind: "unknown" }, why: "anything else" },
    { label: "constructor", reading: { kind: "unknown" }, why: "a name objects have" },
    { label: "", reading: { kind: "unknown" }, why: "an empty label" },
  ])("reads $why", ({ label, reading }) => {
    // Act
    const read = readLabel(label, map, types);

    // Assert
    expect(read).toEqual(reading);
  });

  it("prefers the map to a type's own name", () => {
    // Act
    const read = readLabel("PERSON", new Map([["PERSON", []]]), types);

    // Assert
    expect(read).toEqual({ kind: "known", types: [] });
  });
});
