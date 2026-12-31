// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { parseCorpus } from "../domain/corpus-parse.js";
import { serializeDocuments, serializeManifest } from "../domain/corpus-serialize.js";
import { validateCorpus } from "../domain/corpus-validate.js";
import { RedactBenchError } from "../domain/errors.js";
import { type GenerateOptions, generateCorpusWith, generateDirectory } from "./generate.js";
import type { Storage } from "./ports.js";

const DIGEST = `sha256:${"cd".repeat(32)}`;
const hashed: Uint8Array[] = [];
const ports = {
  version: "9.9.9",
  digest: (bytes: Uint8Array) => {
    hashed.push(bytes);
    return DIGEST;
  },
};

function usage(options: GenerateOptions): string {
  try {
    generateCorpusWith(options, ports);
  } catch (error) {
    if (error instanceof RedactBenchError && error.code === "usage") return error.message;
    throw error;
  }
  throw new Error("The call did not throw.");
}

function storage(existing: readonly string[] = []) {
  const written = new Map<string, Readonly<Record<string, string>>>();
  const fake: Storage = {
    readCorpus: () => Promise.reject(new Error("not used")),
    readRun: () => Promise.reject(new Error("not used")),
    removeFiles: () => Promise.reject(new Error("not used")),
    readFile: () => Promise.reject(new Error("not used")),
    writeFile: () => Promise.reject(new Error("not used")),
    exists: async (path) => existing.includes(path),
    writeFiles: async (dir, files) => {
      written.set(dir, files);
    },
  };
  return { fake, written };
}

describe("generateCorpusWith", () => {
  it("defaults to 200 base documents of us-medical with the noise of docs/reference/noise-models.md", () => {
    // Act
    const corpus = generateCorpusWith({ seed: "1" }, ports);

    // Assert
    expect(corpus).toMatchObject({
      format: 1,
      name: "us-medical-1",
      synthetic: true,
      offsets: "codepoint",
      digest: DIGEST,
      generator: {
        version: "9.9.9",
        generatorVersion: 2,
        profile: "us-medical",
        seed: "1",
        docs: 200,
        templates: ["statement", "intake", "letter", "card"],
        noise: { "label-split": 0.3, linebreak: 0.12, regroup: 0.25, confusable: 0.1 },
      },
    });
    expect(corpus.documents).toHaveLength(400);
    expect(corpus.counts.documents).toBe(400);
  });

  it("generates the generic profile with its three templates, named after it and the seed", () => {
    // Act
    const corpus = generateCorpusWith({ seed: "7", profile: "generic", docs: 6 }, ports);

    // Assert
    expect(corpus.name).toBe("generic-7");
    expect(corpus.generator).toMatchObject({
      profile: "generic",
      templates: ["letter", "form", "ticket"],
    });
    expect(corpus.documents.map((document) => document.id)).toEqual([
      "letter-000001.clean",
      "letter-000001.noisy",
      "form-000002.clean",
      "form-000002.noisy",
      "ticket-000003.clean",
      "ticket-000003.noisy",
      "letter-000004.clean",
      "letter-000004.noisy",
      "form-000005.clean",
      "form-000005.noisy",
      "ticket-000006.clean",
      "ticket-000006.noisy",
    ]);
    expect(validateCorpus(corpus)).toEqual([]);
  });

  it("takes the digest over the UTF-8 bytes of documents.jsonl", () => {
    // Arrange
    hashed.length = 0;

    // Act
    const corpus = generateCorpusWith({ seed: "1", docs: 3 }, ports);

    // Assert
    expect(hashed).toHaveLength(1);
    expect(new TextDecoder().decode(hashed[0])).toBe(serializeDocuments(corpus.documents));
  });

  it("counts what it generated, with one entry per type, sorted by name", () => {
    // Act
    const { counts, documents } = generateCorpusWith({ seed: "1", docs: 12 }, ports);

    // Assert
    expect(counts.entities).toBe(
      documents.reduce((sum, document) => sum + document.entities.length, 0),
    );
    expect(counts.decoys).toBe(
      documents.reduce((sum, document) => sum + document.decoys.length, 0),
    );
    expect(Object.keys(counts.byType)).toEqual([...Object.keys(counts.byType)].sort());
    expect(Object.values(counts.byType).reduce((sum, count) => sum + count, 0)).toBe(
      counts.entities,
    );
  });

  it("passes every rule of docs/reference/corpus-format.md", () => {
    // Act
    const issues = validateCorpus(generateCorpusWith({ seed: "1", docs: 40 }, ports));

    // Assert
    expect(issues).toEqual([]);
  });

  it("overrides only the noise models that are named, and records them all", () => {
    // Act
    const corpus = generateCorpusWith(
      { seed: "1", docs: 2, noise: { "label-split": 0.5, linebreak: 0 } },
      ports,
    );

    // Assert
    expect(corpus.generator?.noise).toEqual({
      "label-split": 0.5,
      linebreak: 0,
      regroup: 0.25,
      confusable: 0.1,
      "space-drop": 0,
      "space-insert": 0,
      case: 0,
      diacritics: 0,
      columns: 0,
    });
  });

  it("writes clean documents only, and records no noise, when noise is false", () => {
    // Act
    const corpus = generateCorpusWith({ seed: "1", docs: 5, noise: false }, ports);

    // Assert
    expect(corpus.documents.map((document) => document.variant)).toEqual([
      "clean",
      "clean",
      "clean",
      "clean",
      "clean",
    ]);
    expect(corpus.generator).toMatchObject({ docs: 5, noise: {} });
  });

  it("uses the name it is given", () => {
    // Act
    const corpus = generateCorpusWith({ seed: "1", docs: 1, name: "us-medical-v1" }, ports);

    // Assert
    expect(corpus.name).toBe("us-medical-v1");
  });

  it.each([
    {
      name: "an empty seed",
      options: { seed: "" },
      says: "The seed must be a string that is not empty.",
    },
    {
      name: "a seed that is not a string",
      options: { seed: 1 as unknown as string },
      says: "The seed must be a string",
    },
    {
      name: "an empty name",
      options: { seed: "1", name: "" },
      says: "The name must be a string that is not empty; leave it out for the default.",
    },
    {
      name: "a name that is not a string",
      options: { seed: "1", name: 1 as unknown as string },
      says: "The name must be a string",
    },
    {
      name: "another profile",
      options: { seed: "1", profile: "uk-medical" },
      says: '"uk-medical" is not a profile. The profiles are "generic" and "us-medical".',
    },
    {
      name: "no documents",
      options: { seed: "1", docs: 0 },
      says: "The number of documents must be a whole number from 1 to 999999.",
    },
    {
      name: "half a document",
      options: { seed: "1", docs: 2.5 },
      says: "The number of documents must be a whole number",
    },
    {
      name: "a million documents",
      options: { seed: "1", docs: 1_000_000 },
      says: "from 1 to 999999",
    },
    {
      name: "an unknown noise model",
      options: { seed: "1", noise: { smudge: 0.1 } as never },
      says: '"smudge" is not a noise model. Use one of: label-split, linebreak, regroup, confusable, space-drop, space-insert, case, diacritics, columns.',
    },
    {
      name: "a probability above 1",
      options: { seed: "1", noise: { regroup: 1.5 } },
      says: 'The probability of the noise model "regroup" must be a number from 0 to 1.',
    },
    {
      name: "a probability that is not a number",
      options: { seed: "1", noise: { regroup: Number.NaN } },
      says: 'The probability of the noise model "regroup"',
    },
  ])("refuses $name as a usage error", ({ options, says }) => {
    // Assert
    expect(usage(options)).toContain(says);
  });
});

describe("the files of a generated corpus", () => {
  it("writes manifest.json with the keys of docs/reference/corpus-format.md in order, and reads back to the same corpus", () => {
    // Arrange
    const corpus = generateCorpusWith({ seed: "1", docs: 6 }, ports);

    // Act
    const manifest = serializeManifest(corpus);
    const parsed = parseCorpus({
      manifest,
      documents: serializeDocuments(corpus.documents),
      digest: DIGEST,
    });

    // Assert
    expect(Object.keys(JSON.parse(manifest))).toEqual([
      "format",
      "name",
      "synthetic",
      "offsets",
      "generator",
      "counts",
      "digest",
    ]);
    expect(Object.keys(JSON.parse(manifest).generator)).toEqual([
      "version",
      "generatorVersion",
      "profile",
      "seed",
      "docs",
      "templates",
      "noise",
    ]);
    expect(Object.keys(JSON.parse(manifest).generator.noise)).toEqual([
      "label-split",
      "linebreak",
      "regroup",
      "confusable",
      "space-drop",
      "space-insert",
      "case",
      "diacritics",
      "columns",
    ]);
    expect(manifest.endsWith("}\n")).toBe(true);
    expect(manifest).not.toContain("\r");
    expect(parsed).toEqual({ ok: true, corpus });
  });

  it("leaves out the generator of a corpus that has none", () => {
    // Arrange
    const {
      generator: _,
      synthetic: __,
      ...handmade
    } = generateCorpusWith({ seed: "1", docs: 1 }, ports);

    // Act
    const manifest = JSON.parse(serializeManifest(handmade)) as object;

    // Assert
    expect(Object.keys(manifest)).toEqual(["format", "name", "offsets", "counts", "digest"]);
  });
});

describe("generateDirectory", () => {
  it("writes the two files of a corpus into a new directory", async () => {
    // Arrange
    const { fake, written } = storage();

    // Act
    const corpus = await generateDirectory(
      { options: { seed: "1", docs: 2 }, out: "out/corpus", force: false },
      { ...ports, storage: fake },
    );

    // Assert
    expect([...written.keys()]).toEqual(["out/corpus"]);
    expect(written.get("out/corpus")).toEqual({
      "manifest.json": serializeManifest(corpus),
      "documents.jsonl": serializeDocuments(corpus.documents),
    });
  });

  it("refuses a path that already exists, and writes nothing", async () => {
    // Arrange
    const { fake, written } = storage(["out/corpus"]);

    // Act
    const act = generateDirectory(
      { options: { seed: "1", docs: 2 }, out: "out/corpus", force: false },
      { ...ports, storage: fake },
    );

    // Assert
    await expect(act).rejects.toThrow(
      "out/corpus already exists; choose another --out, or pass --force to write the corpus into it.",
    );
    expect(written.size).toBe(0);
  });

  it("writes into an existing directory with force", async () => {
    // Arrange
    const { fake, written } = storage(["out/corpus"]);

    // Act
    await generateDirectory(
      { options: { seed: "1", docs: 2 }, out: "out/corpus", force: true },
      { ...ports, storage: fake },
    );

    // Assert
    expect(written.has("out/corpus")).toBe(true);
  });

  it("refuses bad options before it looks at the directory", async () => {
    // Arrange
    const { fake, written } = storage();

    // Act
    const act = generateDirectory(
      { options: { seed: "" }, out: "out/corpus", force: false },
      { ...ports, storage: fake },
    );

    // Assert
    await expect(act).rejects.toThrow("The seed must be a string that is not empty.");
    expect(written.size).toBe(0);
  });
});
