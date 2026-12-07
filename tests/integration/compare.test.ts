// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Comparison } from "../../src/domain/comparison.js";
import { cli, fixture } from "../support/cli.js";

// `compare` (docs/reference/reports.md). The goldens are the bytes of stdout for the fixture runs, and
// `task test -- -u` rewrites them. The order of the leaderboard is tested on runs of the
// three built-in redactors that need no library.

const CORPUS = ["--corpus", fixture("corpus-handmade")];
const temp = mkdtempSync(join(tmpdir(), "redact-bench-compare-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

const run = (name: string) => join(temp, name);
// Given in an order that is not the order of the leaderboard.
const RUNS = ["noop", "redact-all", "regex-baseline"].flatMap((name) => ["--run", run(name)]);
const FIXTURE_RUNS = ["handmade-none", "handmade-mixed", "handmade-all"].flatMap((name) => [
  "--run",
  fixture(`runs/${name}`),
]);

beforeAll(async () => {
  for (const name of ["noop", "redact-all", "regex-baseline"]) {
    const result = await cli(["run", ...CORPUS, "--redactor", name, "--out", run(name)]);
    expect(result.code).toBe(0);
  }
});

describe("compare", () => {
  it.each([
    { golden: "handmade.compare.txt", format: "text" },
    { golden: "handmade.compare.md", format: "markdown" },
    { golden: "handmade.compare.json", format: "json" },
  ])("writes $golden, and exits 0", async ({ golden, format }) => {
    // Act
    const result = await cli(["compare", ...CORPUS, ...FIXTURE_RUNS, "--format", format]);

    // Assert
    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
    expect(result.stdout).not.toContain("\r");
    await expect(result.stdout).toMatchFileSnapshot(fixture(`goldens/${golden}`));
  });

  it("lists redact-all, then regex-baseline, then noop: by recall, best first", async () => {
    // Act
    const result = await cli(["compare", ...CORPUS, ...RUNS, "--format", "json"]);
    const comparison = JSON.parse(result.stdout) as Comparison;

    // Assert
    expect(comparison.rows.map((row) => row.redactor.name)).toEqual([
      "redact-all",
      "regex-baseline",
      "noop",
    ]);
    expect(comparison.rows.map((row) => row.recall)).toEqual([1, 0.4545, 0]);
    expect(comparison.byType.US_SSN).toEqual([1, 0.5, 0]);
    expect(comparison.byNoise.linebreak).toEqual([1, 0, 0]);
  });

  it("prints text by default, the same whatever order the runs are given in", async () => {
    // Act
    const forward = await cli(["compare", ...CORPUS, ...RUNS]);
    const backward = await cli([
      "compare",
      ...CORPUS,
      "--run",
      run("regex-baseline"),
      "--run",
      run("redact-all"),
      "--run",
      run("noop"),
    ]);

    // Assert
    expect(forward.stdout).toMatch(/^corpus: corpus-handmade\n/);
    expect(forward.stdout).toContain("\nrank 1: redact-all ");
    expect(backward.stdout).toBe(forward.stdout);
  });

  it("writes what it prints to --out FILE, in the same format", async () => {
    // Arrange
    const file = join(temp, "nested", "leaderboard.md");

    // Act
    const result = await cli([
      "compare",
      ...CORPUS,
      ...RUNS,
      "--format",
      "markdown",
      "--out",
      file,
    ]);

    // Assert
    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/^## redact-bench: comparison\n/);
    expect(readFileSync(file, "utf8")).toBe(result.stdout);
  });

  it("takes the corpus and the scope from the config", async () => {
    // Act
    const result = await cli([
      "compare",
      "--config",
      fixture("config/handmade.config.json"),
      ...RUNS,
      "--format",
      "json",
    ]);
    const comparison = JSON.parse(result.stdout) as Comparison;

    // Assert
    expect(result.code).toBe(0);
    expect(comparison.scope.types).toEqual(["CREDIT_CARD", "PERSON", "US_SSN"]);
    expect(Object.keys(comparison.byType)).toEqual(["CREDIT_CARD", "PERSON", "US_SSN"]);
  });

  it("compares one run with itself", async () => {
    // Act
    const result = await cli(["compare", ...CORPUS, "--run", run("noop")]);

    // Assert
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("redactors: 1\n");
  });

  it.each([
    {
      name: "a run made on another corpus, and names its directory",
      args: [
        ...CORPUS,
        "--run",
        fixture("runs/handmade-all"),
        "--run",
        fixture("runs/spec-example-6-3"),
      ],
      says: /^Run directory .*spec-example-6-3: The run was made on a corpus with digest sha256:1d802c11, but corpus "corpus-handmade" has sha256:6de14b7a; run the redactor again on this corpus\.\n$/,
    },
    {
      name: "no run",
      args: CORPUS,
      says: /^No run was given; pass --run DIR once for each run to compare\. Usage: redact-bench compare /,
    },
    {
      name: "no corpus",
      args: ["--run", fixture("runs/handmade-all")],
      says: /^No corpus was given; pass --corpus, or set "corpus" in the config\. Usage: redact-bench compare /,
    },
    {
      name: "a directory that is not a run",
      args: [...CORPUS, "--run", fixture("corpus-handmade")],
      says: /^Cannot read .*run\.json: there is no such file; a run is a directory with run\.json and predictions\.jsonl\.\n$/,
    },
    {
      name: "a format that is not known",
      args: [...CORPUS, "--run", fixture("runs/handmade-all"), "--format", "html"],
      says: /^--format must be one of: text, json, markdown\./,
    },
  ])("exits 2 on $name", async ({ args, says }) => {
    // Act
    const result = await cli(["compare", ...args]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(says);
  });

  it("never prints a value from the corpus", async () => {
    // Act
    const outputs = await Promise.all(
      ["text", "json", "markdown"].map((format) =>
        cli(["compare", ...CORPUS, ...RUNS, "--format", format]),
      ),
    );

    // Assert
    for (const { stdout, stderr } of outputs) {
      expect(stdout + stderr).not.toMatch(/Jane|Doe|536|1297|4539|6467|0142|Lakeshore|99213|184/);
    }
  });
});
