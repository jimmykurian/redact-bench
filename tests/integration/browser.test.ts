// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { fileStorage } from "../../src/adapters/storage.js";
import { loadRun } from "../../src/app/score.js";
import * as browser from "../../src/browser.js";
import * as main from "../../src/index.js";

// The browser entry against the main one: the same names give the same results.

const root = new URL("../../", import.meta.url);
const bytes = (path: string) => new Uint8Array(readFileSync(new URL(path, root)));
const corpusFiles = (dir: string) => ({
  manifest: bytes(`${dir}/manifest.json`),
  documents: bytes(`${dir}/documents.jsonl`),
});
const runFiles = (dir: string) => ({
  run: bytes(`${dir}/run.json`),
  predictions: bytes(`${dir}/predictions.jsonl`),
});
const EXAMPLE = "tests/fixtures/corpus-spec-example";
const EXAMPLE_RUN = "tests/fixtures/runs/spec-example-6-3";

describe("the browser entry", () => {
  it.each([
    { seed: "pin-a", docs: 8 },
    { seed: "pin-b", docs: 8, noise: false as const },
    { seed: "pin-a", docs: 8, profile: "generic" },
  ])("generates what the main entry generates for %j, version and digest included", (options) => {
    // Act
    const corpus = browser.generateCorpus(options);

    // Assert
    expect(corpus).toEqual(main.generateCorpus(options));
  });

  it.each([{ dir: EXAMPLE }, { dir: "corpora/us-medical-v1" }])(
    "parses $dir as readCorpus reads it",
    async ({ dir }) => {
      // Act
      const corpus = browser.parseCorpus(corpusFiles(dir));

      // Assert
      expect(corpus).toEqual(await main.readCorpus(fileURLToPath(new URL(dir, root))));
    },
  );

  it("parses a run as score reads it, and scores it to the same report", async () => {
    // Arrange
    const corpus = browser.parseCorpus(corpusFiles(EXAMPLE));

    // Act
    const run = browser.parseRun(runFiles(EXAMPLE_RUN));

    // Assert
    expect(run).toEqual(await loadRun(fileURLToPath(new URL(EXAMPLE_RUN, root)), fileStorage));
    expect(browser.scoreRun(corpus, run)).toEqual(main.scoreRun(corpus, run));
  });

  it("refuses a corpus whose documents do not match the digest in its manifest", () => {
    // Arrange: the manifest of one corpus with the documents of another.
    const { manifest } = corpusFiles("corpora/us-medical-v1");
    const { documents } = corpusFiles(EXAMPLE);

    // Act
    const parse = () => browser.parseCorpus({ manifest, documents });

    // Assert
    expect(parse).toThrow(/documents\.jsonl hashes to/);
  });

  it("refuses files that are not UTF-8", () => {
    // Arrange
    const bad = Uint8Array.of(0xff);

    // Assert
    expect(() => browser.parseCorpus({ ...corpusFiles(EXAMPLE), documents: bad })).toThrow(
      "documents.jsonl is not valid UTF-8; save it as UTF-8.",
    );
    expect(() => browser.parseRun({ ...runFiles(EXAMPLE_RUN), predictions: bad })).toThrow(
      "not valid UTF-8; run the redactor again.",
    );
  });
});
