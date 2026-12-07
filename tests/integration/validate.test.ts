// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sha256 } from "../../src/adapters/sha256.js";
import { readCorpus } from "../../src/adapters/storage.js";
import { VALIDATION_RULES } from "../../src/domain/corpus.js";
import { serializeDocuments } from "../../src/domain/corpus-serialize.js";
import { CorpusValidationError } from "../../src/domain/errors.js";
import { SPEC_DOCUMENT } from "../support/builders.js";
import { cli, fixture } from "../support/cli.js";

describe("validate, on the fixture corpora", () => {
  it("accepts corpus-spec-example and prints its counts and digest", async () => {
    // Arrange
    const bytes = readFileSync(fixture("corpus-spec-example/documents.jsonl"));

    // Act
    const result = await cli(["validate", "--corpus", fixture("corpus-spec-example")]);

    // Assert
    expect(result).toEqual({
      code: 0,
      stdout: [
        "verdict: PASS",
        "corpus: corpus-spec-example",
        "documents: 1",
        "entities: 3",
        "decoys: 2",
        "type CREDIT_CARD: 1",
        "type PERSON: 1",
        "type US_SSN: 1",
        `digest: ${sha256(bytes)}`,
        "",
      ].join("\n"),
      stderr: "",
    });
  });

  it("accepts corpus-handmade, which declares utf16 and has no counts or digest", async () => {
    // Act
    const result = await cli(["validate", "--corpus", fixture("corpus-handmade")]);

    // Assert
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("documents: 5\nentities: 11\ndecoys: 6\n");
    expect(result.stdout).toMatch(/digest: sha256:[0-9a-f]{64}\n$/);
  });

  // One small invalid corpus per rule; the folder is named after the rule it breaks.
  const invalid = readdirSync(fixture("invalid")).sort();

  it("has an invalid corpus for every rule", () => {
    // Assert
    expect(invalid).toEqual([...VALIDATION_RULES].sort());
  });

  it.each(invalid)("exits 2 on invalid/%s and names the rule and the document", async (rule) => {
    // Act
    const result = await cli(["validate", "--corpus", fixture(join("invalid", rule))]);

    // Assert
    const lines = result.stderr.trimEnd().split("\n");
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(lines.slice(0, -1).every((line) => line.startsWith(`${rule}: `))).toBe(true);
    expect(lines.at(-1)).toMatch(/^verdict: FAIL; the corpus at .+ has \d+ problem\(s\)\.$/);
    // Rules about the manifest have no document to name; a line that is not JSON has no id.
    const named = ["format", "offsets", "digest", "counts"].includes(rule)
      ? /manifest|counts|corpus has format/
      : rule === "json"
        ? /Line 2 of documents\.jsonl/
        : /intake-000003/;
    expect(lines[0]).toMatch(named);
    expect(result.stderr).not.toMatch(/Jane|536-48/);
  });

  it("exits 2 with the missing file when the directory is not a corpus", async () => {
    // Act
    const result = await cli(["validate", "--corpus", fixture("runs/spec-example-6-3")]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stderr).toMatch(
      /^Cannot read .*manifest\.json: there is no such file; a corpus is/,
    );
  });

  it("exits 2 with the usage line when --corpus is missing", async () => {
    // Act
    const result = await cli(["validate"]);

    // Assert
    expect(result).toEqual({
      code: 2,
      stdout: "",
      stderr:
        'No corpus was given; pass --corpus, or set "corpus" in the config. Usage: redact-bench validate --corpus C [--config FILE]\n',
    });
  });
});

describe("readCorpus", () => {
  it("reads the docs/reference/corpus-format.md document, and the serializer writes the same bytes back", async () => {
    // Arrange
    const bytes = readFileSync(fixture("corpus-spec-example/documents.jsonl"), "utf8");

    // Act
    const corpus = await readCorpus(fixture("corpus-spec-example"));

    // Assert
    expect(corpus.documents).toEqual([SPEC_DOCUMENT]);
    expect(serializeDocuments(corpus.documents)).toBe(bytes);
    expect(corpus.digest).toBe(sha256(new TextEncoder().encode(bytes)));
  });

  it("converts the astral document of corpus-handmade to code points", async () => {
    // Act
    const corpus = await readCorpus(fixture("corpus-handmade"));

    // Assert: [7, 18) in the file's utf16 offsets is [6, 17) in code points (docs/reference/corpus-format.md).
    const astral = corpus.documents.find((document) => document.id === "letter-000001");
    expect(astral?.text.codePointAt(0)).toBe(0x1f600);
    expect(astral?.entities[0]?.spans).toEqual([{ start: 6, end: 17 }]);
    expect(corpus.offsets).toBe("codepoint");
  });

  it("rejects an invalid corpus with every issue", async () => {
    // Act
    const reading = readCorpus(fixture("invalid/counts"));

    // Assert
    await expect(reading).rejects.toBeInstanceOf(CorpusValidationError);
    await expect(reading).rejects.toMatchObject({
      code: "invalid-corpus",
      issues: [{ rule: "counts" }, { rule: "counts" }],
    });
  });
});
