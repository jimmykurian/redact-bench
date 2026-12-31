// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { generateCorpus, writeCorpus } from "../../src/adapters/generate.js";
import { sha256 } from "../../src/adapters/sha256.js";
import { readCorpus } from "../../src/adapters/storage.js";
import { NOISE_MODELS } from "../../src/domain/corpus.js";
import { serializeDocuments } from "../../src/domain/corpus-serialize.js";
import type { Report } from "../../src/domain/report.js";
import { cli } from "../support/cli.js";

// `generate` with the real hasher and the real file system. The pinned digests, three
// for each profile, run on Linux, macOS and Windows: a change to any means the generator's
// output changed, and GENERATOR_VERSION has to be bumped in the same pull request.

const PIN_A = "sha256:9902be24ad1d98ec5cc69f408bbb515004e762d7ba09ddea748f30f7d9050743";
const PIN_B = "sha256:44555914a44f584a0782af73a9bc6b206f1827ea3718b3e554bb60e9cf38306b";
const PIN_C = "sha256:0f178499a0f2669d58c85704b1c2eff74ef2140713d7b75b20b8f11001993ac1";
const GENERIC_PIN_A = "sha256:44267df6fb3f1e5d53a156df3260fe1113d6763a590afdae4352d6e4766087e4";
const GENERIC_PIN_B = "sha256:ff0c94e80c440930eeb0c3494aea35b6ed8cd6d800832160f1c90fed1fc3a405";
const GENERIC_PIN_C = "sha256:b836af6553686b9e0f1b46c22c2714600d999872fd42f8780b5af8203b0e570b";

const temp = mkdtempSync(join(tmpdir(), "redact-bench-generate-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

let counter = 0;
function outDir(): string {
  counter += 1;
  return join(temp, `corpus-${counter}`);
}

function digestLine(stdout: string): string {
  return stdout.trimEnd().split("\n").at(-1) ?? "";
}

describe("the pinned digests", () => {
  it("gives --seed pin-a --docs 8 its pinned digest", async () => {
    // Act
    const result = await cli(["generate", "--seed", "pin-a", "--docs", "8", "--out", outDir()]);

    // Assert
    expect(result.stderr).toBe("");
    expect(digestLine(result.stdout)).toBe(`digest: ${PIN_A}`);
  });

  it("gives --seed pin-b --docs 8 --no-noise its pinned digest", async () => {
    // Act
    const result = await cli([
      "generate",
      "--seed",
      "pin-b",
      "--docs",
      "8",
      "--no-noise",
      "--out",
      outDir(),
    ]);

    // Assert
    expect(result.stderr).toBe("");
    expect(digestLine(result.stdout)).toBe(`digest: ${PIN_B}`);
  });

  it("gives the same digests through the public API", () => {
    // Act
    const a = generateCorpus({ seed: "pin-a", docs: 8 });
    const b = generateCorpus({ seed: "pin-b", docs: 8, noise: false });

    // Assert
    expect([a.digest, b.digest]).toEqual([PIN_A, PIN_B]);
    expect(a.documents).toHaveLength(16);
    expect(b.documents).toHaveLength(8);
  });

  it("gives --profile generic --seed pin-a --docs 8 its pinned digest", async () => {
    // Act
    const result = await cli([
      "generate",
      "--profile",
      "generic",
      "--seed",
      "pin-a",
      "--docs",
      "8",
      "--out",
      outDir(),
    ]);

    // Assert
    expect(result.stderr).toBe("");
    expect(digestLine(result.stdout)).toBe(`digest: ${GENERIC_PIN_A}`);
  });

  it("gives --profile generic --seed pin-b --docs 8 --no-noise its pinned digest", async () => {
    // Act
    const result = await cli([
      "generate",
      "--profile",
      "generic",
      "--seed",
      "pin-b",
      "--docs",
      "8",
      "--no-noise",
      "--out",
      outDir(),
    ]);

    // Assert
    expect(result.stderr).toBe("");
    expect(digestLine(result.stdout)).toBe(`digest: ${GENERIC_PIN_B}`);
  });

  it("gives the generic digests through the public API", () => {
    // Act
    const a = generateCorpus({ seed: "pin-a", profile: "generic", docs: 8 });
    const b = generateCorpus({ seed: "pin-b", profile: "generic", docs: 8, noise: false });

    // Assert
    expect([a.digest, b.digest]).toEqual([GENERIC_PIN_A, GENERIC_PIN_B]);
    expect(a.generator?.templates).toEqual(["letter", "form", "ticket"]);
    expect(a.documents).toHaveLength(16);
    expect(b.documents).toHaveLength(8);
  });

  it.each([
    { profile: "us-medical", pin: PIN_C },
    { profile: "generic", pin: GENERIC_PIN_C },
  ])(
    "gives --profile $profile --seed pin-c --docs 8 with every noise model at 0.5 its pinned digest",
    async ({ profile, pin }) => {
      // Act
      const result = await cli([
        "generate",
        "--profile",
        profile,
        "--seed",
        "pin-c",
        "--docs",
        "8",
        "--noise",
        NOISE_MODELS.map((model) => `${model}=0.5`).join(","),
        "--out",
        outDir(),
      ]);

      // Assert
      expect(result.stderr).toBe("");
      expect(digestLine(result.stdout)).toBe(`digest: ${pin}`);
    },
  );

  it("gives another seed another digest", () => {
    // Act
    const other = generateCorpus({ seed: "pin-c", docs: 8 });

    // Assert
    expect(other.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(other.digest).not.toBe(PIN_A);
  });
});

describe("generate", () => {
  it("writes a corpus, prints its counts and its digest, and exits 0", async () => {
    // Arrange
    const out = outDir();

    // Act
    const result = await cli(["generate", "--seed", "dev", "--docs", "12", "--out", out]);

    // Assert
    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
    expect(readdirSync(out).sort()).toEqual(["documents.jsonl", "manifest.json"]);
    const lines = result.stdout.trimEnd().split("\n");
    expect(lines.slice(0, 3)).toEqual(["corpus: us-medical-dev", `out: ${out}`, "documents: 24"]);
    expect(lines.at(-1)).toBe(`digest: ${sha256(readFileSync(join(out, "documents.jsonl")))}`);
    expect(result.stdout).toMatch(/\ntype PERSON: [0-9]+\n/);
  });

  it("writes the same bytes twice", async () => {
    // Arrange
    const first = outDir();
    const second = outDir();

    // Act
    await cli(["generate", "--seed", "dev", "--docs", "20", "--out", first]);
    await cli(["generate", "--seed", "dev", "--docs", "20", "--out", second]);

    // Assert
    expect(readFileSync(join(second, "documents.jsonl"))).toEqual(
      readFileSync(join(first, "documents.jsonl")),
    );
    expect(readFileSync(join(second, "manifest.json"))).toEqual(
      readFileSync(join(first, "manifest.json")),
    );
  });

  it("writes UTF-8 with LF and a final newline, one document per line", async () => {
    // Arrange
    const out = outDir();

    // Act
    await cli(["generate", "--seed", "dev", "--docs", "10", "--out", out]);
    const documents = readFileSync(join(out, "documents.jsonl"), "utf8");

    // Assert
    expect(documents.endsWith("\n")).toBe(true);
    expect(documents).not.toContain("\r");
    expect(documents.trimEnd().split("\n")).toHaveLength(20);
    expect(Object.keys(JSON.parse(documents.split("\n")[0] ?? ""))).toEqual([
      "id",
      "base",
      "variant",
      "template",
      "text",
      "entities",
      "decoys",
      "neutral",
    ]);
  });

  it("writes a corpus that validate passes and readCorpus reads back", async () => {
    // Arrange
    const out = outDir();
    await cli(["generate", "--seed", "dev", "--docs", "40", "--out", out]);

    // Act
    const validated = await cli(["validate", "--corpus", out]);
    const corpus = await readCorpus(out);

    // Assert
    expect(validated.code).toBe(0);
    expect(validated.stdout).toMatch(/^verdict: PASS\ncorpus: us-medical-dev\ndocuments: 80\n/);
    expect(corpus.documents).toHaveLength(80);
    expect(serializeDocuments(corpus.documents)).toBe(
      readFileSync(join(out, "documents.jsonl"), "utf8"),
    );
  });

  it("records the name, the seed and the noise in the manifest", async () => {
    // Arrange
    const out = outDir();

    // Act
    await cli([
      "generate",
      "--seed",
      "dev",
      "--docs",
      "4",
      "--name",
      "my-corpus",
      "--noise",
      "label-split=0.5, linebreak=0",
      "--out",
      out,
    ]);
    const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8")) as Record<
      string,
      unknown
    >;

    // Assert
    expect(manifest).toMatchObject({
      format: 1,
      name: "my-corpus",
      synthetic: true,
      offsets: "codepoint",
      generator: {
        generatorVersion: 2,
        profile: "us-medical",
        seed: "dev",
        docs: 4,
        noise: { "label-split": 0.5, linebreak: 0, regroup: 0.25, confusable: 0.1 },
      },
    });
  });

  it("writes clean documents only with --no-noise", async () => {
    // Arrange
    const out = outDir();

    // Act
    const result = await cli([
      "generate",
      "--seed",
      "dev",
      "--docs",
      "6",
      "--no-noise",
      "--out",
      out,
    ]);
    const corpus = await readCorpus(out);

    // Assert
    expect(result.stdout).toContain("documents: 6\n");
    expect(corpus.documents.every((document) => document.variant === "clean")).toBe(true);
  });

  it("refuses an existing --out, and writes into it with --force", async () => {
    // Arrange
    const out = outDir();
    await cli(["generate", "--seed", "dev", "--docs", "2", "--out", out]);
    writeFileSync(join(out, "notes.txt"), "kept\n");

    // Act
    const refused = await cli(["generate", "--seed", "other", "--docs", "2", "--out", out]);
    const forced = await cli([
      "generate",
      "--seed",
      "other",
      "--docs",
      "2",
      "--out",
      out,
      "--force",
    ]);

    // Assert
    expect(refused.code).toBe(2);
    expect(refused.stdout).toBe("");
    expect(refused.stderr).toBe(
      `${out} already exists; choose another --out, or pass --force to write the corpus into it.\n`,
    );
    expect(forced.code).toBe(0);
    expect(forced.stdout).toContain("corpus: us-medical-other\n");
    expect(readdirSync(out).sort()).toEqual(["documents.jsonl", "manifest.json", "notes.txt"]);
    expect((await readCorpus(out)).name).toBe("us-medical-other");
  });

  it.each([
    { name: "no seed", argv: ["--out", "x"], says: "The flag --seed is required." },
    { name: "no --out", argv: ["--seed", "1"], says: "The flag --out is required." },
    {
      name: "another profile",
      argv: ["--seed", "1", "--out", "x", "--profile", "uk-medical"],
      says: '"uk-medical" is not a profile. The profiles are "generic" and "us-medical".',
    },
    {
      name: "no documents",
      argv: ["--seed", "1", "--out", "x", "--docs", "0"],
      says: "The number of documents must be a whole number from 1 to 999999.",
    },
    {
      name: "a count that is not a number",
      argv: ["--seed", "1", "--out", "x", "--docs", "many"],
      says: "--docs must be a whole number, zero or more.",
    },
    {
      name: "an unknown noise model",
      argv: ["--seed", "1", "--out", "x", "--noise", "smudge=0.2"],
      says: '"smudge" is not a noise model.',
    },
    {
      name: "a noise pair without a number",
      argv: ["--seed", "1", "--out", "x", "--noise", "regroup"],
      says: '--noise takes model=probability pairs separated by commas, and "regroup" is not one.',
    },
    {
      name: "a probability above 1",
      argv: ["--seed", "1", "--out", "x", "--noise", "regroup=2"],
      says: "must be a number from 0 to 1.",
    },
    {
      name: "--noise with --no-noise",
      argv: ["--seed", "1", "--out", "x", "--noise", "regroup=1", "--no-noise"],
      says: "--noise and --no-noise cannot be given together.",
    },
    {
      name: "a value after a switch",
      argv: ["--seed", "1", "--out", "x", "--force=yes"],
      says: "The flags could not be read",
    },
  ])("exits 2 for $name, and writes nothing", async ({ argv, says }) => {
    // Act
    const result = await cli(["generate", ...argv]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(says);
  });
});

describe("the floor and the ceiling on a generated corpus", () => {
  it("scores noop at recall 0, and redact-all at recall 1 and over-redaction 1", async () => {
    // Arrange
    const corpus = outDir();
    await cli(["generate", "--seed", "dev", "--docs", "40", "--out", corpus]);

    // Act
    const floor = await cli([
      "bench",
      "--corpus",
      corpus,
      "--out",
      outDir(),
      "--format",
      "json",
      "--redactor",
      "noop",
    ]);
    const ceiling = await cli([
      "bench",
      "--corpus",
      corpus,
      "--out",
      outDir(),
      "--format",
      "json",
      "--redactor",
      "redact-all",
    ]);

    // Assert
    expect((JSON.parse(floor.stdout) as Report).summary).toMatchObject({
      recall: 0,
      redacted: 0,
      errors: 0,
    });
    expect((JSON.parse(ceiling.stdout) as Report).summary).toMatchObject({
      recall: 1,
      missed: 0,
      partial: 0,
      overRedaction: 1,
      decoyHitRate: 1,
      errors: 0,
    });
  });

  it("scores regex-baseline lower on the noisy documents than on the clean ones", async () => {
    // Arrange
    const corpus = outDir();
    await cli(["generate", "--seed", "dev", "--docs", "40", "--out", corpus]);

    // Act
    const result = await cli([
      "bench",
      "--corpus",
      corpus,
      "--out",
      outDir(),
      "--format",
      "json",
      "--redactor",
      "regex-baseline",
    ]);
    const report = JSON.parse(result.stdout) as Report;

    // Assert
    expect(report.byVariant.clean?.recall ?? 0).toBeGreaterThan(
      report.byVariant.noisy?.recall ?? 1,
    );
    expect(report.byType.PERSON?.recall).toBe(0);
    expect(report.byType.EMAIL?.recall ?? 0).toBeGreaterThan(0.8);
  });
});

describe("the generic profile, end to end", () => {
  it("writes a corpus that validate passes, and that bench scores with labels", async () => {
    // Arrange
    const corpus = outDir();
    const generated = await cli([
      "generate",
      "--profile",
      "generic",
      "--seed",
      "dev",
      "--docs",
      "30",
      "--out",
      corpus,
    ]);

    // Act
    const validated = await cli(["validate", "--corpus", corpus]);
    const result = await cli([
      "bench",
      "--corpus",
      corpus,
      "--out",
      outDir(),
      "--format",
      "json",
      "--redactor",
      "regex-baseline",
    ]);
    const report = JSON.parse(result.stdout) as Report;

    // Assert
    expect(generated.stdout).toContain("corpus: generic-dev\n");
    expect(validated.code).toBe(0);
    expect(validated.stdout).toMatch(/^verdict: PASS\ncorpus: generic-dev\ndocuments: 60\n/);
    expect(result.code).toBe(0);
    expect(Object.keys(report.byType)).toEqual(
      expect.arrayContaining(["IP_ADDRESS", "USERNAME", "BANK_ACCOUNT", "PERSON", "EMAIL"]),
    );
    expect(report.byType.EMAIL?.recall ?? 0).toBeGreaterThan(0.8);
    expect(report.byType.USERNAME?.recall).toBe(0);
  });
});

describe("the hand-checked generic corpus", () => {
  // tests/fixtures/corpus-generic-golden: every span of its six documents was checked by
  // hand against docs/reference/generator.md. It changes only with GENERATOR_VERSION,
  // and then it is written again with the command in tests/fixtures/README.md and checked
  // by hand again.
  const dir = join("tests", "fixtures", "corpus-generic-golden");

  it("is what the generator writes for its seed, byte for byte", () => {
    // Arrange
    const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as {
      generator: Record<string, unknown>;
    };

    // Act
    const again = generateCorpus({
      seed: "golden-17",
      profile: "generic",
      docs: 3,
      name: "generic-golden",
    });

    // Assert
    expect(serializeDocuments(again.documents)).toBe(
      readFileSync(join(dir, "documents.jsonl"), "utf8"),
    );
    expect({ ...manifest.generator, version: "" }).toEqual({ ...again.generator, version: "" });
  });

  it("has every type of the profile and every noise model", async () => {
    // Act
    const corpus = await readCorpus(dir);
    const noise = new Set(
      corpus.documents.flatMap((document) =>
        document.entities.flatMap((entity) => entity.noise ?? []),
      ),
    );

    // Assert
    expect(Object.keys(corpus.counts.byType)).toHaveLength(15);
    expect([...noise].sort()).toEqual(["confusable", "label-split", "linebreak", "regroup"]);
  });
});

describe("writeCorpus", () => {
  it("writes a corpus that readCorpus reads back as it was", async () => {
    // Arrange
    const out = outDir();
    const corpus = generateCorpus({ seed: "api", docs: 5 });

    // Act
    await writeCorpus(out, corpus);
    const read = await readCorpus(out);

    // Assert
    expect(read).toEqual(corpus);
  });
});
