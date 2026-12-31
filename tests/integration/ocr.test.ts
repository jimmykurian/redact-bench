// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeCorpus } from "../../src/adapters/generate.js";
import { sha256 } from "../../src/adapters/sha256.js";
import { readCorpus } from "../../src/adapters/storage.js";
import { tesseractEngine } from "../../src/adapters/tesseract.js";
import type { CorpusDocument } from "../../src/domain/corpus.js";
import { serializeDocuments } from "../../src/domain/corpus-serialize.js";
import { corpusOf, document, entity } from "../support/builders.js";
import { cli, fixture } from "../support/cli.js";

// The ocr command with programs that stand in for text2image and tesseract. With
// REDACT_BENCH_OCR_FONT set (the adapters workflow sets it), one more test runs the real ones.

const REAL_FONT = process.env.REDACT_BENCH_OCR_FONT;
const GOLDEN = fixture("corpus-generic-golden");

/** The stand-ins, each with the way it should misbehave, if any. */
function standIns(modes: { tesseract?: string; text2image?: string } = {}) {
  const start = (name: "tesseract" | "text2image"): [string, ...string[]] => {
    const mode = modes[name];
    return [process.execPath, fixture(`ocr/${name}.mjs`), ...(mode === undefined ? [] : [mode])];
  };
  return () => tesseractEngine({ tesseract: start("tesseract"), text2image: start("text2image") });
}

let dir = "";
let out = "";
let temporary = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "redact-bench-ocr-test-"));
  out = join(dir, "out");
  temporary = join(dir, "tmp");
  mkdirSync(temporary);
  for (const name of ["TMPDIR", "TEMP", "TMP"]) vi.stubEnv(name, temporary);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

function manifest(): Record<string, unknown> {
  return JSON.parse(readFileSync(join(out, "manifest.json"), "utf8")) as Record<string, unknown>;
}

/** Writes a corpus of these documents, and returns where. */
async function corpusAt(documents: readonly CorpusDocument[]): Promise<string> {
  const path = join(dir, "source");
  const digest = sha256(new TextEncoder().encode(serializeDocuments(documents)));
  await writeCorpus(path, corpusOf(documents, { digest }));
  return path;
}

const TEXT = "SSN 536-48-1297\nEmail jane.doe@harborlink.net";
const HAND_MADE = document("intake-1", TEXT, {
  entities: [entity(TEXT, "e1", "US_SSN", "536-48-1297")],
});

// Each test starts several processes, which a busy machine is slow to do.
describe("ocr", { timeout: 30_000 }, () => {
  it("writes the clean documents and what was read, and says how it went", async () => {
    // Act
    const { code, stdout, stderr } = await cli(
      ["ocr", "--corpus", GOLDEN, "--out", out],
      standIns(),
    );

    // Assert
    expect(stderr).toBe("");
    expect(code).toBe(0);
    const source = await readCorpus(GOLDEN);
    const corpus = await readCorpus(out);
    const clean = source.documents.filter(({ variant }) => variant === "clean");
    expect(corpus.documents.filter(({ variant }) => variant === "clean")).toEqual(clean);
    expect(corpus.documents.map(({ id }) => id)).toEqual(
      clean.flatMap(({ id, base }) => [id, `${base}.noisy`]),
    );
    const noisy = corpus.documents.filter(({ variant }) => variant === "noisy");
    for (const [index, { text, entities }] of noisy.entries()) {
      expect(text).toBe(clean[index]?.text.replaceAll("5", "S").replaceAll("@", ""));
      for (const { canonical = "", noise } of entities) {
        expect(noise).toEqual(/[5@]/.test(canonical) ? ["ocr"] : []);
      }
    }
    const values = clean.reduce((sum, one) => sum + one.entities.length, 0);
    const misread = noisy.flatMap((one) => one.entities).filter(({ noise }) => noise?.length);
    expect(stdout).toContain(
      `engine: tesseract 5.5.2\nmisread: ${misread.length} of ${values}\nunreadable: 0 of ${values}\ndigest: ${corpus.digest}\n`,
    );
    expect(corpus.name).toBe("generic-golden-ocr");
    expect(corpus.generator).toEqual(source.generator);
    expect(corpus.ocr).toEqual({
      engine: "tesseract",
      version: "5.5.2",
      font: "DejaVu Sans Mono",
      dpi: 150,
      misread: misread.length,
      unreadable: 0,
    });
  });

  it("gives the same corpus twice, and leaves nothing in the temporary directory", async () => {
    // Act
    const argv = ["ocr", "--corpus", GOLDEN, "--out", out, "--force"];
    const before = await cli(argv, standIns());
    const first = manifest().digest;
    rmSync(out, { recursive: true });
    const after = await cli(argv, standIns());

    // Assert
    expect([before.code, after.code]).toEqual([0, 0]);
    expect(manifest().digest).toBe(first);
    expect(readdirSync(temporary)).toEqual([]);
    expect(existsSync("fonts.conf")).toBe(false);
  });

  it("gives its corpus a row for ocr in a report", async () => {
    // Arrange
    await cli(["ocr", "--corpus", GOLDEN, "--out", out], standIns());

    // Act
    const { code, stdout } = await cli([
      "bench",
      "--corpus",
      out,
      "--redactor",
      "regex-baseline",
      "--out",
      join(dir, "bench"),
    ]);

    // Assert
    expect(code).toBe(0);
    expect(stdout).toMatch(/^noise ocr: entities \d+; recall/m);
  });

  it("reads a corpus made by hand, and takes the font, the resolution and the name", async () => {
    // Arrange
    const corpus = await corpusAt([HAND_MADE]);

    // Act
    const { code } = await cli(
      [
        "ocr",
        "--corpus",
        corpus,
        "--out",
        out,
        "--font",
        "Lucida",
        "--dpi",
        "300",
        "--name",
        "mine",
      ],
      standIns(),
    );

    // Assert
    expect(code).toBe(0);
    const read = await readCorpus(out);
    expect(read.name).toBe("mine");
    expect(read.generator).toBeUndefined();
    expect(read.ocr).toMatchObject({ font: "Lucida", dpi: 300 });
    expect(read.documents.map(({ id, base, variant }) => [id, base, variant])).toEqual([
      ["intake-1", "intake-1", "clean"],
      ["intake-1.noisy", "intake-1", "noisy"],
    ]);
  });

  it("leaves out and counts what cannot be read, and draws no page for an empty text", async () => {
    // Arrange
    const corpus = await corpusAt([HAND_MADE, document("intake-2", " \n")]);

    // Act
    const { code, stdout } = await cli(
      ["ocr", "--corpus", corpus, "--out", out],
      standIns({ tesseract: "blind" }),
    );

    // Assert
    expect(code).toBe(0);
    expect(stdout).toContain("misread: 0 of 1\nunreadable: 1 of 1\n");
    const [, noisy, , empty] = (await readCorpus(out)).documents;
    expect(noisy?.entities).toEqual([]);
    expect(empty?.text).toBe("");
  });

  it.each([
    { name: "a low resolution", argv: ["--dpi", "99"], says: "whole number from 100 to 600" },
    { name: "a high resolution", argv: ["--dpi", "601"], says: "whole number from 100 to 600" },
    { name: "an empty name", argv: ["--name", ""], says: "--name must not be empty" },
    { name: "no such font", argv: ["--font", "No Such Font"], says: 'the font "No Such Font"' },
  ])("exits 2 for $name", async ({ argv, says }) => {
    // Act
    const { code, stderr } = await cli(
      ["ocr", "--corpus", GOLDEN, "--out", out, ...argv],
      standIns(),
    );

    // Assert
    expect(code).toBe(2);
    expect(stderr).toContain(says);
    expect(existsSync(out)).toBe(false);
  });

  it.each([
    { name: "an old Tesseract", modes: { tesseract: "old" }, says: "is 4.1.1; install a newer" },
    { name: "no eng data", modes: { tesseract: "no-eng" }, says: "tesseract has no eng data" },
    {
      name: "a page that cannot be drawn",
      modes: { text2image: "crash" },
      says: 'text2image could not draw document "intake-1": it ended with 3',
    },
    {
      name: "a page that cannot be read",
      modes: { tesseract: "crash" },
      says: 'tesseract could not read document "intake-1": it ended with 1',
    },
    {
      name: "a program that writes nothing",
      modes: { tesseract: "silent" },
      says: 'Tesseract left no result for document "intake-1"',
    },
  ])("exits 2 for $name, without the text, and cleans up", async ({ modes, says }) => {
    // Arrange
    const corpus = await corpusAt([HAND_MADE]);

    // Act
    const { code, stdout, stderr } = await cli(
      ["ocr", "--corpus", corpus, "--out", out],
      standIns(modes),
    );

    // Assert
    expect(code).toBe(2);
    expect(stderr).toContain(says);
    expect(stdout + stderr).not.toContain("1297");
    expect(existsSync(out)).toBe(false);
    expect(readdirSync(temporary)).toEqual([]);
  });

  it.each(["tesseract", "text2image"] as const)(
    "exits 2 and names %s when it is not installed",
    async (name) => {
      // Arrange
      const programs = {
        tesseract: [process.execPath, fixture("ocr/tesseract.mjs")] as [string, ...string[]],
        text2image: [process.execPath, fixture("ocr/text2image.mjs")] as [string, ...string[]],
        [name]: ["redact-bench-no-such-program"],
      };

      // Act
      const { code, stderr } = await cli(["ocr", "--corpus", GOLDEN, "--out", out], () =>
        tesseractEngine(programs),
      );

      // Assert
      expect(code).toBe(2);
      expect(stderr).toContain(`ocr needs the program ${name}, which is not on the PATH`);
    },
  );

  it("refuses an --out that exists, without --force", async () => {
    // Act
    const { code, stderr } = await cli(["ocr", "--corpus", GOLDEN, "--out", dir], standIns());

    // Assert
    expect(code).toBe(2);
    expect(stderr).toContain("pass --force");
  });

  it("refuses a corpus with only noisy documents", async () => {
    // Arrange
    const corpus = await corpusAt([{ ...HAND_MADE, variant: "noisy" }]);

    // Act
    const { code, stderr } = await cli(["ocr", "--corpus", corpus, "--out", out], standIns());

    // Assert
    expect(code).toBe(2);
    expect(stderr).toContain("has only noisy documents");
  });

  it.each([
    { name: "a document has a new id", first: {}, other: { id: "intake-1.noisy" }, id: "intake-1" },
    {
      name: "two have the same base",
      first: { base: "b" },
      other: { id: "a", base: "b" },
      id: "b",
    },
    {
      name: "the base of one is the id of the other",
      first: {},
      other: { id: "a", base: "intake-1" },
      id: "intake-1",
    },
  ] as const)(
    "refuses a corpus where $name, before it starts a program",
    async ({ first, other, id }) => {
      // Arrange
      const corpus = await corpusAt([
        { ...HAND_MADE, ...first },
        { ...HAND_MADE, ...other },
      ]);
      const engine = vi.fn(standIns());

      // Act
      const { code, stderr } = await cli(["ocr", "--corpus", corpus, "--out", out], engine);

      // Assert
      expect(code).toBe(2);
      expect(stderr).toContain(`would be "${id}.noisy", and that id is taken`);
      expect(engine).not.toHaveBeenCalled();
    },
  );

  it("is not a noise model of generate", async () => {
    // Act
    const { code, stderr } = await cli([
      "generate",
      "--seed",
      "x",
      "--noise",
      "ocr=0.5",
      "--out",
      out,
    ]);

    // Assert
    expect(code).toBe(2);
    expect(stderr).toContain('"ocr" is not a noise model');
  });

  it.runIf(REAL_FONT !== undefined)(
    "draws and reads the generic golden corpus with the installed programs",
    { timeout: 60_000 },
    async () => {
      // Act
      const argv = ["ocr", "--corpus", GOLDEN, "--out", out, "--font", REAL_FONT ?? "", "--force"];
      const { code, stderr } = await cli(argv);
      const first = manifest();
      rmSync(out, { recursive: true });
      const again = await cli(argv);

      // Assert
      expect(again.code).toBe(0);
      expect(stderr).toBe("");
      expect(code).toBe(0);
      expect(manifest().digest).toBe(first.digest);
      const { documents, ocr } = await readCorpus(out);
      const values = documents
        .filter(({ variant }) => variant === "clean")
        .reduce((sum, one) => sum + one.entities.length, 0);
      expect(ocr?.unreadable).toBe(0);
      // Most of a page at 150 dpi is read right, whatever the font and the build.
      expect(ocr?.misread).toBeLessThan(values / 2);
    },
  );
});
