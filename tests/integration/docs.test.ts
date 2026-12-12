// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { parseConfig } from "../../src/domain/config.js";
import type { Report } from "../../src/domain/report.js";
import { cli } from "../support/cli.js";

// The docs are held to the code: every relative link points at a file that exists, and
// the examples in the guides run as they are printed.

const root = fileURLToPath(new URL("../../", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "redact-bench-docs-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

function markdownFiles(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return markdownFiles(path);
    return entry.name.endsWith(".md") ? [path] : [];
  });
}

const pages = [
  "README.md",
  "AGENTS.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "ACCESSIBILITY.md",
  "CODE_OF_CONDUCT.md",
  "CHANGELOG.md",
  ...markdownFiles("docs"),
  join("tests", "fixtures", "README.md"),
];

/** The slug GitHub gives a heading. */
function slug(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[`*]/g, "")
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replace(/ /g, "-");
}

function anchors(path: string): Set<string> {
  let fenced = false;
  const found = new Set<string>();
  for (const line of readFileSync(join(root, path), "utf8").split("\n")) {
    if (line.startsWith("```")) fenced = !fenced;
    const heading = /^#{1,6} (.+)$/.exec(line);
    if (!fenced && heading?.[1] !== undefined) found.add(slug(heading[1]));
  }
  return found;
}

function guide(name: string): string {
  return readFileSync(join(root, "docs", "guides", name), "utf8");
}

describe("the docs", () => {
  it("have the pages the reference index and the guide index name", () => {
    // Assert
    for (const page of [
      "corpus-format",
      "scoring",
      "protocol",
      "redactors",
      "generator",
      "noise-models",
      "reports",
      "gate",
      "cli",
      "doctor",
      "api",
      "scoreboard",
    ]) {
      expect(pages).toContain(join("docs", "reference", `${page}.md`));
    }
    for (const page of [
      "getting-started",
      "write-an-adapter",
      "gate-in-ci",
      "bring-your-own-corpus",
      "reading-a-report",
      "why",
    ]) {
      expect(pages).toContain(join("docs", "guides", `${page}.md`));
    }
    expect(existsSync(join(root, "docs", "SPEC.md"))).toBe(false);
    expect(existsSync(join(root, "docs", "PLAN.md"))).toBe(false);
  });

  it.each(pages)("%s links only to files and headings that exist", (page) => {
    // Arrange
    const text = readFileSync(join(root, page), "utf8").replace(/```[\s\S]*?```/g, "");
    const links = [...text.matchAll(/\]\(([^)\s]+)\)/g)]
      .map((match) => match[1] ?? "")
      .filter((target) => !/^(https?:|mailto:)/.test(target));

    // Act
    const broken = links.filter((target) => {
      const [file = "", anchor] = target.split("#");
      const path = file === "" ? page : join(dirname(page), file);
      if (!existsSync(resolve(root, path))) return true;
      return anchor !== undefined && path.endsWith(".md") && !anchors(path).has(anchor);
    });

    // Assert
    expect(broken).toEqual([]);
  });

  it("no longer point at the specification or the plan", () => {
    // Act: the decision records keep the words they were written with.
    const stale = pages
      .filter((page) => !page.includes(join("architecture", "decisions")))
      .filter((page) =>
        /SPEC\.md|PLAN\.md|SPEC [0-9]/.test(readFileSync(join(root, page), "utf8")),
      );

    // Assert
    expect(stale).toEqual([]);
  });
});

describe("the guides", () => {
  it("give a smallest corpus that validates and scores", async () => {
    // Arrange: the manifest and the first document of the guide, saved as they are printed.
    const text = guide("bring-your-own-corpus.md");
    const blocks = [...text.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => match[1] ?? "");
    const [manifest = "", ...documents] = blocks;
    const dir = join(temp, "my-corpus");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "manifest.json"), manifest);
    writeFileSync(join(dir, "documents.jsonl"), documents.join(""));

    // Act
    const validated = await cli(["validate", "--corpus", dir]);
    const benched = await cli([
      "bench",
      "--corpus",
      dir,
      "--redactor",
      "regex-baseline",
      "--out",
      join(temp, "my-out"),
      "--format",
      "json",
    ]);
    const report = JSON.parse(benched.stdout) as Report;

    // Assert
    expect(documents).toHaveLength(2);
    expect(validated.stderr).toBe("");
    expect(validated.stdout).toMatch(
      /^verdict: PASS\ncorpus: my-letters\ndocuments: 2\nentities: 3\ndecoys: 1\n/,
    );
    expect(report.byType.US_SSN?.recall).toBe(1);
    expect(report.summary.decoyHits).toBe(1);
  });

  it("give an adapter that works as it is printed, and takes options", async () => {
    // Arrange
    const found = /```js\n(\/\/ redactor\.mjs\n[\s\S]*?)```/.exec(guide("write-an-adapter.md"));
    const file = join(temp, "redactor.mjs");
    writeFileSync(file, found?.[1] ?? "");

    // Act
    const examined = await cli(["doctor", "--adapter", file]);
    const benched = await cli([
      "bench",
      "--corpus",
      "us-medical-v1",
      "--adapter",
      file,
      "--opt",
      "strict=true",
      "--out",
      join(temp, "adapter-out"),
      "--format",
      "json",
    ]);
    const report = JSON.parse(benched.stdout) as Report;

    // Assert
    expect(found).not.toBeNull();
    expect(examined.stdout).toContain("verdict: PASS\n");
    expect(report.redactor).toEqual({
      name: "my-redactor",
      version: "1.0.0",
      options: { strict: true },
    });
    expect(report.byType.US_SSN?.recall).toBeGreaterThan(0.3);
  });

  it("give a CI config that the parser accepts", () => {
    // Arrange
    const found = /```json\n(\{\n {2}"corpus"[\s\S]*?)```/.exec(guide("gate-in-ci.md"));

    // Act
    const config = parseConfig(found?.[1] ?? "", "redact-bench.config.json");

    // Assert
    expect(config.redactor).toEqual({ command: ["python3", "redactor.py"] });
    expect(config.gate?.recall).toEqual({ min: 0.95, byType: { US_SSN: 1, CREDIT_CARD: 1 } });
    expect(config.gate?.baseline).toBe(".redact-bench-baseline.json");
  });

  it("quote report lines that the report really prints", async () => {
    // Arrange: every line of the guide's examples that comes from one run.
    const quoted = [...guide("reading-a-report.md").matchAll(/```\n([\s\S]*?)```/g)]
      .flatMap((match) => (match[1] ?? "").trimEnd().split("\n"))
      .filter((line) =>
        /^(recall|partially|missed|documents with|precision|over-redaction|decoys|type |noise |label |found with|spans with):?/.test(
          line,
        ),
      );

    // Act
    const result = await cli([
      "bench",
      "--corpus",
      "us-medical-v1",
      "--redactor",
      "openredaction",
      "--out",
      join(temp, "quoted"),
    ]);
    const printed = result.stdout.split("\n");

    // Assert
    expect(quoted.length).toBeGreaterThanOrEqual(15);
    for (const line of quoted) expect(printed).toContain(line);
  });
});
