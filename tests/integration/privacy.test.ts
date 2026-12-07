// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readCorpus } from "../../src/adapters/storage.js";
import { cli, double } from "../support/cli.js";

// Reports, errors and logs carry ids, types, counts and offsets, never values (docs/architecture/README.md).
// This runs every command that scores on a generated corpus and looks for each entity's
// canonical value in everything they print and write. `explain` is the one exception, by
// design, and is not run here.

const temp = mkdtempSync(join(tmpdir(), "redact-bench-privacy-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

const corpusDir = join(temp, "corpus");
const CORPUS = ["--corpus", corpusDir];
const produced: { readonly from: string; readonly text: string }[] = [];
let values: string[] = [];

async function record(name: string, argv: readonly string[]): Promise<number> {
  const result = await cli(argv);
  produced.push({ from: `${name} stdout`, text: result.stdout });
  produced.push({ from: `${name} stderr`, text: result.stderr });
  return result.code;
}

function recordFiles(dir: string): void {
  for (const name of readdirSync(dir)) {
    produced.push({ from: join(dir, name), text: readFileSync(join(dir, name), "utf8") });
  }
}

beforeAll(async () => {
  const generated = await cli([
    "generate",
    "--seed",
    "privacy",
    "--docs",
    "24",
    "--out",
    corpusDir,
  ]);
  expect(generated.code).toBe(0);
  const corpus = await readCorpus(corpusDir);
  values = [
    ...new Set(
      corpus.documents.flatMap((document) =>
        document.entities.flatMap((entity) =>
          entity.canonical === undefined ? [] : [entity.canonical],
        ),
      ),
    ),
  ];

  // Three runs: one that finds things, one that errors on some documents, one that
  // cannot be scored at all.
  const regex = join(temp, "regex");
  const hangs = join(temp, "hangs");
  const baseline = join(temp, "baseline.json");
  const config = join(temp, "redact-bench.config.json");
  writeFileSync(
    config,
    JSON.stringify({
      corpus: corpusDir,
      redactor: { builtin: "regex-baseline" },
      out: join(temp, "configured"),
      gate: { recall: { min: 1, byType: { PERSON: 1, US_SSN: 1 } }, overRedaction: { max: 0 } },
    }),
  );
  await record("validate", ["validate", ...CORPUS]);
  await record("bench regex-baseline", [
    "bench",
    ...CORPUS,
    "--redactor",
    "regex-baseline",
    "--out",
    regex,
    "--min-recall",
    "1",
    "--max-leaks",
    "1000",
  ]);
  await record("bench hangs", [
    "bench",
    ...CORPUS,
    "--out",
    hangs,
    "--timeout",
    "0.2",
    ...double("hangs", "letter-000003"),
  ]);
  await record("bench redact-all", [
    "bench",
    ...CORPUS,
    "--redactor",
    "redact-all",
    "--out",
    join(temp, "all"),
  ]);
  for (const format of ["text", "json", "markdown"]) {
    await record(`score ${format}`, ["score", ...CORPUS, "--run", regex, "--format", format]);
    await record(`compare ${format}`, [
      "compare",
      ...CORPUS,
      "--run",
      regex,
      "--run",
      hangs,
      "--run",
      join(temp, "all"),
      "--format",
      format,
      "--out",
      join(temp, `leaderboard.${format}`),
    ]);
  }
  await record("bench from the config", ["bench", "--config", config]);
  await record("baseline", ["baseline", "--report", join(regex, "report.json"), "--out", baseline]);
  await record("score above the baseline", [
    "score",
    ...CORPUS,
    "--run",
    join(temp, "all"),
    "--baseline",
    baseline,
    "--out",
    join(temp, "all"),
  ]);
  await record("score below the baseline", [
    "score",
    ...CORPUS,
    "--run",
    hangs,
    "--baseline",
    baseline,
  ]);
  await record("baseline refused", [
    "baseline",
    "--report",
    join(hangs, "report.json"),
    "--out",
    baseline,
  ]);
  // Errors: a type the corpus does not have, a run on another corpus, a bad config.
  await record("score a missing type", ["score", ...CORPUS, "--run", regex, "--types", "IBAN"]);
  await record("score a bad gate", [
    "score",
    "--config",
    config,
    "--run",
    regex,
    "--types",
    "PHONE",
  ]);
  await record("doctor", ["doctor", "--redactor", "regex-baseline"]);
  for (const dir of [regex, hangs, join(temp, "all"), join(temp, "configured")]) recordFiles(dir);
  for (const format of ["text", "json", "markdown"]) {
    const file = join(temp, `leaderboard.${format}`);
    produced.push({ from: file, text: readFileSync(file, "utf8") });
  }
  produced.push({ from: baseline, text: readFileSync(baseline, "utf8") });
}, 120_000);

describe("what scoring a corpus prints and writes", () => {
  it("looks for values that really are in the corpus", () => {
    // Act: the same search, on the one file that must hold them.
    const documents = readFileSync(join(corpusDir, "documents.jsonl"), "utf8");
    const present = values.filter((value) =>
      documents.includes(JSON.stringify(value).slice(1, -1)),
    );

    // Assert
    expect(present).toEqual(values);
  });

  it("covers every scoring command, every format and every file", () => {
    // Assert
    expect(values.length).toBeGreaterThan(150);
    expect(produced.length).toBeGreaterThan(50);
    const sources = produced.map((item) => item.from).join("\n");
    for (const name of ["report.json", "report.md", "run.json", "predictions.jsonl"]) {
      expect(sources).toContain(name);
    }
    const all = produced.map((item) => item.text).join("\n");
    expect(all).toContain("verdict: FAIL");
    expect(all).toContain("## redact-bench: comparison");
    expect(all).toContain('"error":"timeout"');
    expect(all).toContain("gate baseline.recall: FAIL");
    expect(all).toContain("status: not recorded");
    expect(all).toContain("note: recall is ");
    expect(all).toContain('No entity in corpus "us-medical-privacy" has the type "IBAN"');
    expect(all).toContain('The gate has a recall threshold for the type "PERSON"');
  });

  it("holds no canonical value of any entity", () => {
    // Act
    const found = produced.flatMap(({ from, text }) =>
      values.filter((value) => text.includes(value)).map(() => from),
    );

    // Assert: the message names where a value turned up, never the value.
    expect([...new Set(found)]).toEqual([]);
  });
});
