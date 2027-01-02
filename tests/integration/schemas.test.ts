// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generateCorpus } from "../../src/adapters/generate.js";
import { parseBaseline } from "../../src/domain/baseline.js";
import { parseConfig } from "../../src/domain/config.js";
import { serializeDocument, serializeManifest } from "../../src/domain/corpus-serialize.js";
import { fixture } from "../support/cli.js";

// The schemas in schemas/, and the small validator `task lint:schemas` runs them with.

interface Validator {
  validate(value: unknown, schema: unknown): string[];
  checkSchema(schema: unknown): void;
}

const validatorUrl = new URL("../../scripts/json-schema.mjs", import.meta.url).href;
const { validate, checkSchema } = (await import(validatorUrl)) as Validator;

function schema(name: string): unknown {
  return JSON.parse(
    readFileSync(new URL(`../../schemas/${name}.schema.json`, import.meta.url), "utf8"),
  );
}

function json(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(fixture(path), "utf8")) as Record<string, unknown>;
}

function lines(path: string): Record<string, unknown>[] {
  return readFileSync(fixture(path), "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe("the schemas", () => {
  it.each([
    "manifest",
    "document",
    "prediction",
    "report",
    "run",
    "doctor",
    "config",
    "baseline",
    "protocol-hello",
    "protocol-ready",
    "protocol-redact",
    "protocol-result",
    "protocol-error",
    "protocol-bye",
  ])("%s uses only keywords the validator checks", (name) => {
    // Act
    const act = () => checkSchema(schema(name));

    // Assert
    expect(act).not.toThrow();
  });

  it("accept the fixtures and the goldens", () => {
    // Act
    const problems = [
      ...validate(json("corpus-spec-example/manifest.json"), schema("manifest")),
      ...validate(json("corpus-handmade/manifest.json"), schema("manifest")),
      ...lines("corpus-handmade/documents.jsonl").flatMap((line) =>
        validate(line, schema("document")),
      ),
      ...lines("runs/handmade-mixed/predictions.jsonl").flatMap((line) =>
        validate(line, schema("prediction")),
      ),
      ...validate(json("goldens/handmade-mixed.report.json"), schema("report")),
      ...validate(json("runs/handmade-mixed/run.json"), schema("run")),
      ...validate(json("doctor/lies-about-offsets.doctor.json"), schema("doctor")),
      ...validate(json("config/spec-example.config.json"), schema("config")),
      ...validate(json("config/handmade.config.json"), schema("config")),
      ...validate(json("baseline/spec-example.baseline.json"), schema("baseline")),
      ...validate(json("goldens/handmade-mixed.baseline.json"), schema("baseline")),
      ...validate(json("goldens/handmade-mixed.gate.report.json"), schema("report")),
      ...lines("goldens/node-regex.predictions.jsonl").flatMap((line) =>
        validate(line, schema("prediction")),
      ),
      ...["hello", "ready", "redact", "error", "bye"].flatMap((message) =>
        validate(json(`protocol/${message}.json`), schema(`protocol-${message}`)),
      ),
      ...["spans", "redacted", "redacted-diff", "masked"].flatMap((mode) =>
        validate(json(`protocol/result-${mode}.json`), schema("protocol-result")),
      ),
    ];

    // Assert
    expect(problems).toEqual([]);
  });

  it("accept a generated corpus", () => {
    // Arrange
    const corpus = generateCorpus({ seed: "schemas", docs: 12 });

    // Act
    const problems = [
      ...validate(JSON.parse(serializeManifest(corpus)), schema("manifest")),
      ...corpus.documents.flatMap((document) =>
        validate(JSON.parse(serializeDocument(document)), schema("document")),
      ),
    ];

    // Assert
    expect(problems).toEqual([]);
  });

  it.each([
    {
      name: "a manifest in another format",
      kind: "manifest",
      value: () => ({ ...json("corpus-spec-example/manifest.json"), format: 2 }),
      says: "$.format must be 1",
    },
    {
      name: "a manifest with an unknown unit",
      kind: "manifest",
      value: () => ({ ...json("corpus-spec-example/manifest.json"), offsets: "utf32" }),
      says: '$.offsets must be one of "codepoint", "utf16", "utf8"',
    },
    {
      name: "a manifest with a short digest",
      kind: "manifest",
      value: () => ({ ...json("corpus-spec-example/manifest.json"), digest: "sha256:abc" }),
      says: "$.digest must match",
    },
    {
      name: "a document without text",
      kind: "document",
      value: () => ({ id: "intake-000003" }),
      says: '$ must have "text"',
    },
    {
      name: "a document with a negative offset",
      kind: "document",
      value: () => ({
        id: "intake-000003",
        text: "Jane Doe",
        entities: [{ id: "e1", type: "PERSON", spans: [{ start: -1, end: 8 }] }],
      }),
      says: "$.entities[0].spans[0].start must be at least 0",
    },
    {
      name: "a document with an unknown noise model",
      kind: "document",
      value: () => ({
        id: "intake-000003",
        text: "Jane Doe",
        entities: [{ id: "e1", type: "PERSON", spans: [], noise: ["smudge"] }],
      }),
      says: "$.entities[0].noise[0] must be one of",
    },
    {
      name: "a prediction with both spans and an error",
      kind: "prediction",
      value: () => ({ id: "intake-000003", spans: [], error: "timeout", message: "Too slow." }),
      says: "$ matches none of the alternatives",
    },
    {
      name: "a prediction with an unknown error kind",
      kind: "prediction",
      value: () => ({ id: "intake-000003", error: "exploded", message: "It broke." }),
      says: "$.error must be one of",
    },
    {
      name: "a run with a key it should not have",
      kind: "run",
      value: () => ({ ...json("runs/handmade-mixed/run.json"), predictions: [] }),
      says: '$ must not have "predictions"',
    },
    {
      name: "a run with an unknown mode",
      kind: "run",
      value: () => {
        const run = json("runs/handmade-mixed/run.json");
        return { ...run, redactor: { ...(run.redactor as object), mode: "labels" } };
      },
      says: "$.redactor.mode must be one of",
    },
    {
      name: "a run without its start time",
      kind: "run",
      value: () => {
        const { startedAt: _, ...rest } = json("runs/handmade-mixed/run.json");
        return rest;
      },
      says: '$ must have "startedAt"',
    },
    {
      name: "a doctor report with a status that is not a word it knows",
      kind: "doctor",
      value: () => {
        const report = json("doctor/lies-about-offsets.doctor.json");
        const [first, ...rest] = report.checks as Record<string, unknown>[];
        return { ...report, checks: [{ ...first, status: "OK" }, ...rest] };
      },
      says: "$.checks[0].status must be one of",
    },
    {
      name: "a doctor report with a check missing",
      kind: "doctor",
      value: () => {
        const report = json("doctor/lies-about-offsets.doctor.json");
        return { ...report, checks: (report.checks as unknown[]).slice(1) };
      },
      says: "$.checks must have at least 5 item(s)",
    },
    {
      name: "a config with a key it does not know",
      kind: "config",
      value: () => ({ ...json("config/spec-example.config.json"), threshold: 0.9 }),
      says: '$ must not have "threshold"',
    },
    {
      name: "a config with a misspelled gate key",
      kind: "config",
      value: () => ({ gate: { recal: { min: 1 } } }),
      says: '$.gate must not have "recal"',
    },
    {
      name: "a config with a threshold above 1",
      kind: "config",
      value: () => ({ gate: { recall: { byType: { US_SSN: 95 } } } }),
      says: "$.gate.recall.byType.US_SSN must be at most 1",
    },
    {
      name: "a config with two redactors",
      kind: "config",
      value: () => ({ redactor: { builtin: "noop", command: ["node", "redactor.mjs"] } }),
      says: "$.redactor matches none of the alternatives",
    },
    {
      name: "a config whose command has options",
      kind: "config",
      value: () => ({ redactor: { command: ["node", "redactor.mjs"], options: {} } }),
      says: "$.redactor matches none of the alternatives",
    },
    {
      name: "a baseline without its scope",
      kind: "baseline",
      value: () => {
        const { scope: _, ...rest } = json("baseline/spec-example.baseline.json");
        return rest;
      },
      says: '$ must have "scope"',
    },
    {
      name: "a baseline with a recall that is not a number",
      kind: "baseline",
      value: () => ({
        ...json("baseline/spec-example.baseline.json"),
        recall: { all: null, byType: {} },
      }),
      says: "$.recall.all must be number",
    },
    {
      name: "a ready message without offsets",
      kind: "protocol-ready",
      value: () => ({ type: "ready", protocol: 1, name: "my-redactor" }),
      says: '$ must have "offsets"',
    },
    {
      name: "a ready message in another protocol",
      kind: "protocol-ready",
      value: () => ({ ...json("protocol/ready.json"), protocol: 2 }),
      says: "$.protocol must be 1",
    },
    {
      name: "a result with two modes",
      kind: "protocol-result",
      value: () => ({ ...json("protocol/result-spans.json"), masked: "####" }),
      says: "$ matches 2 of the alternatives",
    },
    {
      name: "a result with no mode",
      kind: "protocol-result",
      value: () => ({ type: "result", id: "intake-000003.noisy" }),
      says: "$ matches none of the alternatives",
    },
    {
      name: "a redacted result without its sentinel",
      kind: "protocol-result",
      value: () => ({ type: "result", id: "letter-000001", redacted: "Email" }),
      says: "$ matches none of the alternatives",
    },
    {
      name: "a redacted result with an empty sentinel",
      kind: "protocol-result",
      value: () => ({ ...json("protocol/result-redacted-diff.json"), sentinel: "" }),
      says: "$ matches none of the alternatives",
    },
    {
      name: "a redact message without text",
      kind: "protocol-redact",
      value: () => ({ type: "redact", id: "letter-000001" }),
      says: '$ must have "text"',
    },
    {
      name: "a report with a key missing",
      kind: "report",
      value: () => {
        const { pairs: _, ...rest } = json("goldens/handmade-mixed.report.json");
        return rest;
      },
      says: '$ must have "pairs"',
    },
    {
      name: "a report with a key it should not have",
      kind: "report",
      value: () => ({ ...json("goldens/handmade-mixed.report.json"), text: "Jane Doe" }),
      says: '$ must not have "text"',
    },
    {
      name: "a report with a ratio above 1",
      kind: "report",
      value: () => {
        const report = json("goldens/handmade-mixed.report.json");
        return { ...report, summary: { ...(report.summary as object), recall: 1.2 } };
      },
      says: "$.summary.recall must be at most 1",
    },
    {
      name: "a report with an interval of one number",
      kind: "report",
      value: () => {
        const report = json("goldens/handmade-mixed.report.json");
        return { ...report, summary: { ...(report.summary as object), recallInterval: [0.2] } };
      },
      says: "$.summary.recallInterval matches none of the alternatives",
    },
  ])("reject $name", ({ kind, value, says }) => {
    // Act
    const problems = validate(value(), schema(kind));

    // Assert
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join("\n")).toContain(says);
  });
});

describe("the validator", () => {
  it("refuses a schema keyword it does not check, instead of passing silently", () => {
    // Arrange
    const unsupported = { type: "object", properties: { id: { type: "string", format: "uuid" } } };

    // Act
    const act = () => checkSchema(unsupported);

    // Assert
    expect(act).toThrow(/uses "format", which scripts\/json-schema\.mjs does not check/);
  });

  it("refuses a $ref that points at nothing", () => {
    // Act
    const act = () => checkSchema({ $ref: "#/$defs/missing" });

    // Assert
    expect(act).toThrow(/points at nothing/);
  });

  it.each([
    {
      name: "an integer where a number is asked",
      value: 3,
      schema: { type: "number" },
      valid: true,
    },
    {
      name: "a fraction where an integer is asked",
      value: 3.5,
      schema: { type: "integer" },
      valid: false,
    },
    {
      name: "null in a list of types",
      value: null,
      schema: { type: ["number", "null"] },
      valid: true,
    },
    {
      name: "an array where an object is asked",
      value: [],
      schema: { type: "object" },
      valid: false,
    },
    {
      name: "two matching alternatives",
      value: 1,
      schema: { oneOf: [{ type: "number" }, { type: "integer" }] },
      valid: false,
    },
    { name: "too many items", value: [1, 2, 3], schema: { maxItems: 2 }, valid: false },
    { name: "an empty string under minLength", value: "", schema: { minLength: 1 }, valid: false },
    {
      name: "an extra property checked against a schema",
      value: { PERSON: -1 },
      schema: { type: "object", additionalProperties: { minimum: 0 } },
      valid: false,
    },
  ])("handles $name", ({ value, schema: rule, valid }) => {
    // Act
    const problems = validate(value, rule);

    // Assert
    expect(problems.length === 0).toBe(valid);
  });
});

// The CLI reads these two files with its own parser, not with the schema. Both must
// accept and refuse the same files, or the schema an editor uses would lie.
describe("the config schema and the config parser", () => {
  it.each([
    {
      name: "the config of docs/reference/gate.md",
      valid: true,
      config: json("config/spec-example.config.json"),
    },
    { name: "an empty config", valid: true, config: {} },
    {
      name: "a built-in with options",
      valid: true,
      config: { redactor: { builtin: "openredaction", options: { preset: "hipaa" } } },
    },
    { name: "an adapter", valid: true, config: { redactor: { adapter: "./redactor.mjs" } } },
    { name: "empty thresholds", valid: true, config: { gate: { recall: {}, precision: {} } } },
    { name: "an unknown key", valid: false, config: { threshold: 1 } },
    { name: "an unknown gate key", valid: false, config: { gate: { recal: {} } } },
    { name: "an unknown threshold key", valid: false, config: { gate: { precision: { max: 1 } } } },
    { name: "a ratio above 1", valid: false, config: { gate: { recall: { min: 2 } } } },
    { name: "a negative tolerance", valid: false, config: { gate: { tolerance: -0.1 } } },
    { name: "a fractional maxErrors", valid: false, config: { gate: { maxErrors: 1.5 } } },
    { name: "an empty corpus", valid: false, config: { corpus: "" } },
    { name: "an empty list of types", valid: false, config: { scope: { types: [] } } },
    { name: "no redactor in the redactor", valid: false, config: { redactor: {} } },
    {
      name: "two redactors",
      valid: false,
      config: { redactor: { builtin: "noop", adapter: "./redactor.mjs" } },
    },
    {
      name: "a command with options",
      valid: false,
      config: { redactor: { command: ["node", "redactor.mjs"], options: {} } },
    },
    { name: "an empty command", valid: false, config: { redactor: { command: [] } } },
  ])("agree on $name", ({ config, valid }) => {
    // Act
    const problems = validate(config, schema("config"));
    let parsed = true;
    try {
      parseConfig(JSON.stringify(config), "redact-bench.config.json");
    } catch {
      parsed = false;
    }

    // Assert
    expect(problems.length === 0).toBe(valid);
    expect(parsed).toBe(valid);
  });
});

describe("the baseline schema and the baseline parser", () => {
  const recorded = () => json("baseline/spec-example.baseline.json");

  it.each([
    { name: "the baseline of docs/reference/gate.md", valid: true, baseline: recorded },
    { name: "another format", valid: false, baseline: () => ({ ...recorded(), format: 2 }) },
    {
      name: "a short digest",
      valid: false,
      baseline: () => ({ ...recorded(), corpus: { name: "us-medical-v1", digest: "sha256:ab" } }),
    },
    { name: "no types", valid: false, baseline: () => ({ ...recorded(), scope: {} }) },
    {
      name: "a recall above 1",
      valid: false,
      baseline: () => ({ ...recorded(), recall: { all: 1.5, byType: {} } }),
    },
    {
      name: "a recall by type that is null",
      valid: false,
      baseline: () => ({ ...recorded(), recall: { all: 1, byType: { PERSON: null } } }),
    },
  ])("agree on $name", ({ baseline, valid }) => {
    // Act
    const problems = validate(baseline(), schema("baseline"));
    let parsed = true;
    try {
      parseBaseline(JSON.stringify(baseline()), ".redact-bench-baseline.json");
    } catch {
      parsed = false;
    }

    // Assert
    expect(problems.length === 0).toBe(valid);
    expect(parsed).toBe(valid);
  });
});
