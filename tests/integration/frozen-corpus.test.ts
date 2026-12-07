// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generateCorpus } from "../../src/adapters/generate.js";
import { sha256 } from "../../src/adapters/sha256.js";
import { corpusDirectory, FROZEN_CORPORA, readCorpus } from "../../src/adapters/storage.js";
import { GENERATOR_VERSION } from "../../src/corpus/generator-version.js";
import { serializeDocuments } from "../../src/domain/corpus-serialize.js";
import { cli } from "../support/cli.js";

// The frozen corpus `us-medical-v1` (docs/reference/generator.md). It is an artifact: published numbers cite
// its digest, so it never changes. The digest is pinned here as well as in its manifest,
// so that editing both together still fails a test.

const DIGEST = "sha256:48fc85cd361bf0047e9faafeabdf24d396e0ff97a573745db839ff9a9238c40a";
const dir = new URL("../../corpora/us-medical-v1/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as {
  name: string;
  digest: string;
  generator: {
    generatorVersion: number;
    profile: string;
    seed: string;
    docs: number;
    noise: Record<string, number>;
  };
  counts: { documents: number; entities: number };
};
const documents = readFileSync(new URL("documents.jsonl", dir));

describe("us-medical-v1", () => {
  it("has the digest that is pinned, in its manifest and in its bytes", () => {
    // Assert
    expect(manifest.digest).toBe(DIGEST);
    expect(sha256(documents)).toBe(DIGEST);
  });

  it("is the corpus of docs/reference/generator.md: profile us-medical, seed 1, 500 base documents, default noise", () => {
    // Assert
    expect(manifest.name).toBe("us-medical-v1");
    expect(manifest.generator).toMatchObject({
      profile: "us-medical",
      seed: "1",
      docs: 500,
      noise: { "label-split": 0.3, linebreak: 0.12, regroup: 0.25, confusable: 0.1 },
    });
    expect(manifest.counts).toMatchObject({ documents: 1000, entities: 8394 });
  });

  it("is written with LF only and ends with a newline", () => {
    // Act
    const text = documents.toString("utf8");

    // Assert
    expect(text).not.toContain("\r");
    expect(text.endsWith("}\n")).toBe(true);
    expect(text.trimEnd().split("\n")).toHaveLength(1000);
  });

  it("validates, and is found by its name from the CLI and from readCorpus", async () => {
    // Act
    const validated = await cli(["validate", "--corpus", "us-medical-v1"]);
    const corpus = await readCorpus("us-medical-v1");

    // Assert
    expect(validated.stderr).toBe("");
    expect(validated.code).toBe(0);
    expect(validated.stdout).toMatch(/^verdict: PASS\ncorpus: us-medical-v1\ndocuments: 1000\n/);
    expect(validated.stdout).toContain(`digest: ${DIGEST}\n`);
    expect(corpus.name).toBe("us-medical-v1");
    expect(corpus.digest).toBe(DIGEST);
    expect(corpus.documents).toHaveLength(1000);
  });

  // When the generator moves on, v1 stays as it is and this stops applying to it.
  it.runIf(manifest.generator.generatorVersion === GENERATOR_VERSION)(
    "is what the generator still writes for that seed, byte for byte",
    () => {
      // Act
      const again = generateCorpus({ seed: "1", docs: 500, name: "us-medical-v1" });

      // Assert
      expect(again.digest).toBe(DIGEST);
      expect(serializeDocuments(again.documents)).toBe(documents.toString("utf8"));
    },
  );

  it("pairs every base, and gives no clean entity a noise model", async () => {
    // Act
    const corpus = await readCorpus("us-medical-v1");
    const clean = corpus.documents.filter((document) => document.variant === "clean");
    const noisy = corpus.documents.filter((document) => document.variant === "noisy");

    // Assert
    expect(clean).toHaveLength(500);
    expect(noisy.map((document) => document.base)).toEqual(clean.map((document) => document.base));
    expect(
      clean.every((document) => document.entities.every((entity) => entity.noise?.length === 0)),
    ).toBe(true);
  });
});

describe("corpusDirectory", () => {
  it("lists one frozen corpus", () => {
    // Assert
    expect(FROZEN_CORPORA).toEqual(["us-medical-v1"]);
  });

  it.each(["corpus", "./us-medical-v1", "corpora/us-medical-v1", "us-medical-v2", ""])(
    "leaves %j as the directory path it is",
    (value) => {
      // Act
      const directory = corpusDirectory(value);

      // Assert
      expect(directory).toBe(value);
    },
  );

  it("turns the name us-medical-v1 into the directory shipped in the package", () => {
    // Act
    const directory = corpusDirectory("us-medical-v1");

    // Assert
    expect(directory.replaceAll("\\", "/")).toMatch(/\/corpora\/us-medical-v1$/);
    expect(directory).not.toBe("us-medical-v1");
  });
});
