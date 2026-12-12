// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { parseConfig } from "./config.js";
import { RedactBenchError } from "./errors.js";

const FILE = "redact-bench.config.json";

/** The config of docs/reference/gate.md. */
const SPEC_CONFIG = {
  corpus: "us-medical-v1",
  redactor: { command: ["node", "scripts/redactor.mjs"] },
  out: "redact-bench-out",
  scope: { types: ["PERSON", "US_SSN"] },
  gate: {
    recall: { min: 0.95, byType: { US_SSN: 1 } },
    precision: { min: 0.5 },
    overRedaction: { max: 0.05 },
    decoyHitRate: { max: 0.1 },
    maxErrors: 0,
    baseline: ".redact-bench-baseline.json",
    tolerance: 0,
  },
  labels: { NAME: "PERSON", LOCATION: ["STREET_ADDRESS", "CITY", "ZIP_CODE"], IP_ADDRESS: [] },
};

describe("parseConfig", () => {
  it("reads the config of docs/reference/gate.md as it is written", () => {
    // Act
    const config = parseConfig(JSON.stringify(SPEC_CONFIG), FILE);

    // Assert
    expect(config).toEqual(SPEC_CONFIG);
  });

  it.each([
    { name: "an empty object", source: {}, config: {} },
    {
      name: "a built-in with no options",
      source: { redactor: { builtin: "regex-baseline" } },
      config: { redactor: { builtin: "regex-baseline", options: {} } },
    },
    {
      name: "a built-in with options",
      source: { redactor: { builtin: "openredaction", options: { preset: "hipaa" } } },
      config: { redactor: { builtin: "openredaction", options: { preset: "hipaa" } } },
    },
    {
      name: "an adapter",
      source: { redactor: { adapter: "./redactor.mjs", options: { strict: true } } },
      config: { redactor: { adapter: "./redactor.mjs", options: { strict: true } } },
    },
    { name: "a scope with no types", source: { scope: {} }, config: { scope: {} } },
    { name: "an empty gate", source: { gate: {} }, config: { gate: {} } },
    { name: "an empty label map", source: { labels: {} }, config: { labels: {} } },
    {
      name: "a label called __proto__, as an ordinary label",
      source: JSON.parse('{"labels": {"__proto__": "PERSON"}}') as object,
      config: JSON.parse('{"labels": {"__proto__": "PERSON"}}') as object,
    },
    {
      name: "thresholds with nothing in them",
      source: { gate: { recall: {}, precision: {}, overRedaction: {}, decoyHitRate: {} } },
      config: { gate: { recall: {}, precision: {}, overRedaction: {}, decoyHitRate: {} } },
    },
  ])("reads $name", ({ source, config }) => {
    // Act
    const read = parseConfig(JSON.stringify(source), FILE);

    // Assert
    expect(read).toEqual(config);
  });

  it.each([
    {
      source: { corpse: "x" },
      key: "corpse",
      beside: "corpus, redactor, out, scope, gate, labels",
    },
    {
      source: { gate: { recal: { min: 1 } } },
      key: "gate.recal",
      beside: 'the keys of "gate" are recall, precision, overRedaction, decoyHitRate, maxErrors',
    },
    {
      source: { gate: { recall: { max: 1 } } },
      key: "gate.recall.max",
      beside: 'the keys of "gate.recall" are min, byType',
    },
    {
      source: { gate: { precision: { max: 1 } } },
      key: "gate.precision.max",
      beside: 'the keys of "gate.precision" are min',
    },
    {
      source: { gate: { overRedaction: { min: 0 } } },
      key: "gate.overRedaction.min",
      beside: 'the keys of "gate.overRedaction" are max',
    },
    { source: { scope: { type: ["PERSON"] } }, key: "scope.type", beside: "types" },
    {
      source: { redactor: { builtin: "noop", timeout: 5 } },
      key: "redactor.timeout",
      beside: "builtin, adapter, command, options",
    },
  ])("names the unknown key $key and the keys beside it", ({ source, key, beside }) => {
    // Act
    const act = () => parseConfig(JSON.stringify(source), FILE);

    // Assert
    expect(act).toThrow(RedactBenchError);
    expect(act).toThrow(`The config ${FILE} has a problem at "${key}": it is not a config key`);
    expect(act).toThrow(beside);
  });

  it.each([
    { source: { corpus: 7 }, key: "corpus", says: "must be a string that is not empty" },
    { source: { out: "" }, key: "out", says: "must be a string that is not empty" },
    { source: { scope: [] }, key: "scope", says: "must be an object" },
    { source: { scope: { types: [] } }, key: "scope.types", says: "at least one type name" },
    { source: { scope: { types: ["PERSON", 7] } }, key: "scope.types", says: "type name" },
    { source: { gate: 1 }, key: "gate", says: "must be an object" },
    { source: { gate: { recall: 0.9 } }, key: "gate.recall", says: "must be an object" },
    { source: { gate: { recall: { min: 95 } } }, key: "gate.recall.min", says: "from 0 to 1" },
    { source: { gate: { recall: { min: "1" } } }, key: "gate.recall.min", says: "from 0 to 1" },
    {
      source: { gate: { recall: { byType: { US_SSN: 1.5 } } } },
      key: "gate.recall.byType.US_SSN",
      says: "from 0 to 1",
    },
    {
      source: { gate: { recall: { byType: ["US_SSN"] } } },
      key: "gate.recall.byType",
      says: "must be an object",
    },
    { source: { gate: { precision: { min: -1 } } }, key: "gate.precision.min", says: "from 0" },
    {
      source: { gate: { overRedaction: { max: 2 } } },
      key: "gate.overRedaction.max",
      says: "from 0 to 1",
    },
    {
      source: { gate: { decoyHitRate: { max: null } } },
      key: "gate.decoyHitRate.max",
      says: "from 0 to 1",
    },
    { source: { gate: { maxErrors: 1.5 } }, key: "gate.maxErrors", says: "whole number" },
    { source: { gate: { maxErrors: -1 } }, key: "gate.maxErrors", says: "whole number" },
    { source: { gate: { baseline: true } }, key: "gate.baseline", says: "must be a string" },
    { source: { gate: { tolerance: 5 } }, key: "gate.tolerance", says: "from 0 to 1" },
    { source: { redactor: "noop" }, key: "redactor", says: "must be an object" },
    { source: { redactor: {} }, key: "redactor", says: "exactly one of" },
    {
      source: { redactor: { builtin: "noop", command: ["node"] } },
      key: "redactor",
      says: "exactly one of",
    },
    { source: { redactor: { builtin: "" } }, key: "redactor.builtin", says: "not empty" },
    { source: { redactor: { adapter: 3 } }, key: "redactor.adapter", says: "must be a string" },
    { source: { redactor: { command: [] } }, key: "redactor.command", says: "list of strings" },
    { source: { redactor: { command: "node x" } }, key: "redactor.command", says: "list of" },
    {
      source: { redactor: { command: ["node"], options: {} } },
      key: "redactor.options",
      says: "pass a command's options in its argument list",
    },
    {
      source: { redactor: { builtin: "noop", options: [] } },
      key: "redactor.options",
      says: "must be an object",
    },
    { source: { labels: ["NAME"] }, key: "labels", says: "must be an object of labels" },
    { source: { labels: { NAME: "" } }, key: "labels.NAME", says: "a type name, or a list" },
    { source: { labels: { NAME: 7 } }, key: "labels.NAME", says: "a type name, or a list" },
    { source: { labels: { NAME: ["PERSON", ""] } }, key: "labels.NAME", says: "type names" },
    { source: { labels: { NAME: null } }, key: "labels.NAME", says: "which may be empty" },
  ])("refuses $source, and names $key", ({ source, key, says }) => {
    // Act
    const act = () => parseConfig(JSON.stringify(source), FILE);

    // Assert
    expect(act).toThrow(RedactBenchError);
    expect(act).toThrow(`The config ${FILE} has a problem at "${key}": it `);
    expect(act).toThrow(says);
  });

  it.each([
    { name: "text that is not JSON", source: "{ corpus:", says: "is not JSON" },
    { name: "an array", source: "[]", says: "is not a JSON object" },
    { name: "a string", source: '"us-medical-v1"', says: "is not a JSON object" },
  ])("refuses $name, and names the file and the keys", ({ source, says }) => {
    // Act
    const act = () => parseConfig(source, FILE);

    // Assert
    expect(act).toThrow(RedactBenchError);
    expect(act).toThrow(`The config ${FILE} ${says}`);
    expect(act).toThrow("corpus, redactor, out, scope, gate, labels");
  });

  it("carries the code that exits 2", () => {
    // Act
    let caught: unknown;
    try {
      parseConfig("{", FILE);
    } catch (error) {
      caught = error;
    }

    // Assert
    expect(caught).toBeInstanceOf(RedactBenchError);
    expect((caught as RedactBenchError).code).toBe("config");
  });
});
