// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { Report } from "../../src/domain/report.js";
import { cli, fixture } from "../support/cli.js";

// `score` on the hand-written runs. The goldens are the bytes of stdout, the same on
// every OS; `task test -- -u` rewrites them.

const SPEC = [
  "--corpus",
  fixture("corpus-spec-example"),
  "--run",
  fixture("runs/spec-example-6-3"),
];
const MIXED = ["--corpus", fixture("corpus-handmade"), "--run", fixture("runs/handmade-mixed")];
const ALL = ["--corpus", fixture("corpus-handmade"), "--run", fixture("runs/handmade-all")];
// The corpus, the scope and every threshold of the gate come from the config.
const GATED = [
  "--config",
  fixture("config/handmade.config.json"),
  "--run",
  fixture("runs/handmade-mixed"),
];

// The spans of the scoring example carry the labels of docs/reference/labels.md, which no map knows
// unless the config gives one.
const NO_MAP_NOTE =
  'note: 3 spans have labels the label map does not know: NAME (1), SSN (1), ZIP (1). Map them under "labels" in the config to count them.\n';
const CONFIG_MAP_NOTE =
  'note: 1 span has a label the label map does not know: ZIP (1). Map it under "labels" in the config to count it.\n';

const temp = mkdtempSync(join(tmpdir(), "redact-bench-score-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

describe("score, against the goldens", () => {
  it.each([
    {
      golden: "spec-example-6-3.report.json",
      args: [...SPEC, "--format", "json"],
      code: 0,
      stderr: NO_MAP_NOTE,
    },
    { golden: "spec-example-6-3.report.txt", args: SPEC, code: 0, stderr: NO_MAP_NOTE },
    {
      golden: "spec-example-6-3.min-recall.report.json",
      args: [...SPEC, "--format", "json", "--min-recall", "0.5"],
      code: 1,
      stderr: NO_MAP_NOTE,
    },
    {
      golden: "spec-example-6-3.min-recall.report.txt",
      args: [...SPEC, "--format", "text", "--min-recall", "0.5", "--min-precision", "0.75"],
      code: 1,
      stderr: NO_MAP_NOTE,
    },
    {
      golden: "handmade-mixed.report.json",
      args: [...MIXED, "--format", "json"],
      code: 1,
      stderr: NO_MAP_NOTE,
    },
    { golden: "handmade-mixed.report.txt", args: MIXED, code: 1, stderr: NO_MAP_NOTE },
    {
      golden: "handmade-mixed.types.report.json",
      args: [...MIXED, "--format", "json", "--types", "US_SSN,PERSON", "--max-errors", "1"],
      code: 0,
      stderr: NO_MAP_NOTE,
    },
    {
      golden: "handmade-all.report.json",
      args: [...ALL, "--format", "json", "--min-recall", "1", "--min-precision", "1"],
      code: 0,
      stderr: "",
    },
    { golden: "handmade-all.report.txt", args: [...ALL, "--min-recall", "1"], code: 0, stderr: "" },
    {
      golden: "spec-example-6-3.report.md",
      args: [...SPEC, "--format", "markdown"],
      code: 0,
      stderr: NO_MAP_NOTE,
    },
    {
      golden: "spec-example-6-3.min-recall.report.md",
      args: [...SPEC, "--format", "markdown", "--min-recall", "0.5", "--min-precision", "0.75"],
      code: 1,
      stderr: NO_MAP_NOTE,
    },
    {
      golden: "handmade-mixed.report.md",
      args: [...MIXED, "--format", "markdown"],
      code: 1,
      stderr: NO_MAP_NOTE,
    },
    {
      golden: "handmade-all.report.md",
      args: [...ALL, "--format", "markdown", "--min-recall", "1"],
      code: 0,
      stderr: "",
    },
    {
      golden: "handmade-mixed.gate.report.json",
      args: [...GATED, "--format", "json"],
      code: 1,
      stderr: CONFIG_MAP_NOTE,
    },
    { golden: "handmade-mixed.gate.report.txt", args: GATED, code: 1, stderr: CONFIG_MAP_NOTE },
    {
      golden: "handmade-mixed.gate.report.md",
      args: [...GATED, "--format", "markdown"],
      code: 1,
      stderr: CONFIG_MAP_NOTE,
    },
  ])("writes $golden and exits $code", async ({ golden, args, code, stderr }) => {
    // Act
    const result = await cli(["score", ...args]);

    // Assert
    expect(result.stderr).toBe(stderr);
    expect(result.code).toBe(code);
    expect(result.stdout).not.toContain("\r");
    await expect(result.stdout).toMatchFileSnapshot(fixture(`goldens/${golden}`));
  });

  it("reproduces docs/reference/scoring.md on corpus-spec-example", async () => {
    // Act
    const result = await cli(["score", ...SPEC, "--format", "json"]);
    const report = JSON.parse(result.stdout) as Report;

    // Assert
    expect(report.summary).toMatchObject({
      recall: 0.3333,
      charRecall: 0.375,
      precision: 0.6,
      overRedaction: 0.2963,
      decoyHitRate: 0.5,
      spuriousSpans: 1,
      leakingDocuments: 1,
    });
  });

  it("scores the clean and noisy pair of corpus-handmade", async () => {
    // Act
    const result = await cli(["score", ...MIXED, "--format", "json"]);
    const report = JSON.parse(result.stdout) as Report;

    // Assert: the pair is caught when clean; noise loses the SSN and the card.
    expect(report.pairs).toEqual({ paired: 3, cleanRedacted: 3, lost: 2, lostRate: 0.6667 });
    expect(report.summary.errors).toBe(1);
    expect(report.gate.failures).toEqual([{ check: "errors", required: 0, actual: 1 }]);
    expect(report.byVariant.clean.recall).toBe(1);
    expect(report.byMention.bare).toMatchObject({ entities: 2, missed: 2 });
  });

  it("never prints a value from the corpus", async () => {
    // Act
    const outputs = await Promise.all(
      [SPEC, MIXED, ALL, GATED].flatMap((args) => [
        cli(["score", ...args]),
        cli(["score", ...args, "--format", "json"]),
        cli(["score", ...args, "--format", "markdown"]),
      ]),
    );

    // Assert
    for (const { stdout, stderr } of outputs) {
      expect(stdout + stderr).not.toMatch(/Jane|Doe|536|1297|4539|6467|0142|Lakeshore|99213|184/);
    }
  });
});

describe("score --max-leaks", () => {
  it.each([
    { cap: "1", listed: 1 },
    { cap: "0", listed: 0 },
    { cap: "500", listed: 6 },
  ])(
    "lists $listed leak(s) under --max-leaks $cap, and counts the same",
    async ({ cap, listed }) => {
      // Act
      const result = await cli(["score", ...MIXED, "--format", "json", "--max-leaks", cap]);
      const report = JSON.parse(result.stdout) as Report;

      // Assert
      expect(report.leaks).toHaveLength(listed);
      expect(report.summary).toMatchObject({ entities: 11, redacted: 5, partial: 1, missed: 5 });
    },
  );
});

describe("score --out", () => {
  it("writes report.json and report.md, the bytes of each format, whatever the format", async () => {
    // Arrange
    const out = join(temp, "nested", "out");

    // Act
    const text = await cli(["score", ...SPEC, "--out", out]);
    const json = await cli(["score", ...SPEC, "--format", "json"]);
    const markdown = await cli(["score", ...SPEC, "--format", "markdown"]);

    // Assert
    expect(text.code).toBe(0);
    expect(text.stdout).toMatch(/^verdict: PASS\n/);
    expect(readdirSync(out).sort()).toEqual(["report.json", "report.md"]);
    expect(readFileSync(join(out, "report.json"), "utf8")).toBe(json.stdout);
    expect(readFileSync(join(out, "report.md"), "utf8")).toBe(markdown.stdout);
  });
});

describe("score, when no score is possible", () => {
  it.each([
    {
      name: "a run made on another corpus",
      args: ["--corpus", fixture("corpus-handmade"), "--run", fixture("runs/spec-example-6-3")],
      says: /^The run was made on a corpus with digest sha256:1d802c11, but corpus "corpus-handmade" has sha256:[0-9a-f]{8}; run the redactor again on this corpus\.\n$/,
    },
    {
      name: "an invalid corpus",
      args: [
        "--corpus",
        fixture("invalid/span-overlap"),
        "--run",
        fixture("runs/spec-example-6-3"),
      ],
      says: /^Document "intake-000003": entity "e1" \[9, 17\) overlaps entity "e2" \[14, 21\)/,
    },
    {
      name: "a directory that is not a run",
      args: ["--corpus", fixture("corpus-spec-example"), "--run", fixture("corpus-spec-example")],
      says: /^Cannot read .*run\.json: there is no such file; a run is a directory with run\.json and predictions\.jsonl\.\n$/,
    },
    {
      name: "a type the corpus does not have",
      args: [...SPEC, "--types", "PHONE"],
      says: /^No entity in corpus "corpus-spec-example" has the type "PHONE"; use one or more of: CREDIT_CARD, PERSON, US_SSN\.\n$/,
    },
    {
      name: "a threshold that is not a ratio",
      args: [...SPEC, "--min-recall", "95"],
      says: /^--min-recall must be a number from 0 to 1, such as 0\.95\. Usage: redact-bench score /,
    },
    {
      name: "a format that is not known",
      args: [...SPEC, "--format", "xml"],
      says: /^--format must be one of: text, json, markdown\./,
    },
    {
      name: "a leak cap that is not a whole number",
      args: [...SPEC, "--max-leaks", "1.5"],
      says: /^--max-leaks must be a whole number, zero or more\./,
    },
  ])("exits 2 on $name", async ({ args, says }) => {
    // Act
    const result = await cli(["score", ...args]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(says);
  });

  it.each([
    {
      name: "a missing line",
      keep: (lines: string[]) => lines.slice(1),
      says: /no prediction for document "letter-000001" \(4 lines for 5 documents\)/,
    },
    {
      name: "a repeated line",
      keep: (lines: string[]) => [...lines, lines[0] ?? ""],
      says: /more than one prediction for document "letter-000001"/,
    },
    {
      name: "a line that is not JSON",
      keep: (lines: string[]) => ["{", ...lines],
      says: /^Line 1 of predictions\.jsonl is not a JSON object/,
    },
  ])("exits 2 on a run with $name", async ({ keep, says }) => {
    // Arrange: a copy of the handmade-all run with its prediction lines changed.
    const dir = mkdtempSync(join(temp, "run-"));
    const source = fixture("runs/handmade-all");
    const lines = readFileSync(join(source, "predictions.jsonl"), "utf8").trimEnd().split("\n");
    writeFileSync(join(dir, "run.json"), readFileSync(join(source, "run.json")));
    writeFileSync(join(dir, "predictions.jsonl"), `${keep(lines).join("\n")}\n`);

    // Act
    const result = await cli(["score", "--corpus", fixture("corpus-handmade"), "--run", dir]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(says);
  });
});
