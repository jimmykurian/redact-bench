// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cli, fixture } from "../support/cli.js";

// `explain` (docs/reference/reports.md): the only command that prints the text of a document. Its format
// is frozen by the goldens; `task test -- -u` rewrites them.

const SPEC = [
  "--corpus",
  fixture("corpus-spec-example"),
  "--run",
  fixture("runs/spec-example-6-3"),
];
const MIXED = ["--corpus", fixture("corpus-handmade"), "--run", fixture("runs/handmade-mixed")];

describe("explain", () => {
  it.each([
    {
      golden: "spec-example-6-3.explain.txt",
      args: [...SPEC, "--doc", "intake-000003.noisy"],
      what: "the document of docs/reference/corpus-format.md under the spans of docs/reference/scoring.md",
    },
    {
      golden: "handmade-mixed.labels.explain.txt",
      args: [...MIXED, "--doc", "intake-000003.noisy"],
      what: "predicted spans that carry labels",
    },
    {
      golden: "handmade-mixed.error.explain.txt",
      args: [...MIXED, "--doc", "intake-000002"],
      what: "a document that ended in an error",
    },
    {
      golden: "handmade-mixed.scope.explain.txt",
      args: [
        "--config",
        fixture("config/handmade.config.json"),
        "--run",
        fixture("runs/handmade-mixed"),
        "--doc",
        "intake-000002",
      ],
      what: "an entity outside the scope of the config",
    },
  ])("writes $golden: $what", async ({ golden, args }) => {
    // Act
    const result = await cli(["explain", ...args]);

    // Assert
    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
    await expect(result.stdout).toMatchFileSnapshot(fixture(`goldens/${golden}`));
  });

  it("prints what docs/reference/reports.md shows, byte for byte", async () => {
    // Arrange
    const spec = readFileSync(new URL("../../docs/reference/reports.md", import.meta.url), "utf8");
    const start = spec.indexOf("```\ndocument: intake-000003.noisy\n") + "```\n".length;
    const shown = spec.slice(start, spec.indexOf("```", start));

    // Act
    const result = await cli(["explain", ...SPEC, "--doc", "intake-000003.noisy"]);

    // Assert
    expect(shown.length).toBeGreaterThan(500);
    expect(result.stdout).toBe(shown);
  });

  it("shows the text with a marker before and after each entity, decoy and predicted span", async () => {
    // Act
    const result = await cli(["explain", ...SPEC, "--doc", "intake-000003.noisy"]);

    // Assert
    expect(result.stdout).toContain(
      "entity e2: type US_SSN; mention labeled; outcome partial; covered 5 of 9 significant characters; noise linebreak\n",
    );
    expect(result.stdout).toContain("decoy d1: kind procedure-code; outcome hit; ");
    expect(result.stdout).toContain("SSN</p2>: <e2><p3>536-48-</p3>\n1297</e2>\n");
    expect(result.stdout).not.toContain(String.fromCharCode(27));
  });

  it("puts the markers in the right place after an astral character", async () => {
    // Act
    const result = await cli(["explain", ...MIXED, "--doc", "letter-000001"]);

    // Assert: the predicted span is [6, 17) in code points.
    expect(result.stdout).toContain("predicted p1: from 6 to 17; label none\n");
    expect(result.stdout).toContain(
      `${String.fromCodePoint(0x1f600)} SSN <e1><p1>536-48-1297</p1></e1>`,
    );
  });

  it.each([
    {
      name: "a document the corpus does not have",
      args: [...MIXED, "--doc", "intake-999999"],
      says: /^No document in corpus "corpus-handmade" has the id "intake-999999"; an id looks like "letter-000001"\.\n$/,
    },
    {
      name: "no --doc",
      args: MIXED,
      says: /^The flag --doc is required\. Usage: redact-bench explain --corpus C --run DIR --doc ID/,
    },
    {
      name: "a run made on another corpus",
      args: [
        "--corpus",
        fixture("corpus-handmade"),
        "--run",
        fixture("runs/spec-example-6-3"),
        "--doc",
        "intake-000003.noisy",
      ],
      says: /^The run was made on a corpus with digest sha256:1d802c11, but corpus "corpus-handmade" has /,
    },
    {
      name: "a flag it does not take",
      args: [...MIXED, "--doc", "intake-000002", "--format", "json"],
      says: /^"--format" is not a flag of this command\./,
    },
  ])("exits 2 on $name, and prints no text", async ({ args, says }) => {
    // Act
    const result = await cli(["explain", ...args]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(says);
    expect(result.stderr).not.toMatch(/Jane|Doe|536-48|4539/);
  });
});
