// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readAction } from "../support/action.js";

// action.yml against its contract, docs/reference/action.md, and against the release.

const root = new URL("../../", import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, root), "utf8");
}

/** The first column and the second of each row of the table under a `## heading`. */
function table(page: string, heading: string): Map<string, string> {
  const section = page.split(`\n## ${heading}\n`)[1]?.split("\n## ")[0] ?? "";
  const rows = new Map<string, string>();
  for (const line of section.split("\n")) {
    const cells = line.split("|").map((cell) => cell.trim());
    const name = /^`([\w-]+)`$/.exec(cells[1] ?? "")?.[1];
    if (name !== undefined) rows.set(name, cells[2] ?? "");
  }
  return rows;
}

describe("action.yml", () => {
  const action = readAction();
  const page = read("docs/reference/action.md");

  it("has only inputs the reference page lists, with the defaults it gives", () => {
    // Arrange
    const listed = table(page, "Inputs");
    // How the page writes a default: each release writes the version's, and an expression
    // such as ${{ github.token }} is written without its braces.
    const written = (input: { name: string; default: string }) =>
      input.name === "version"
        ? "the action's own version"
        : input.default === ""
          ? "none"
          : `\`${input.default.replace(/^\$\{\{\s*(.+?)\s*\}\}$/, "$1")}\``;

    // Act
    const mismatched = action.inputs.filter((input) => listed.get(input.name) !== written(input));

    // Assert
    expect(mismatched).toEqual([]);
    expect(action.inputs.length).toBeGreaterThan(0);
  });

  it("has only outputs the reference page lists", () => {
    // Arrange
    const listed = table(page, "Outputs");

    // Act
    const unlisted = Object.keys(action.outputs).filter((name) => !listed.has(name));

    // Assert
    expect(unlisted).toEqual([]);
    expect(Object.keys(action.outputs).length).toBeGreaterThan(0);
  });

  it("installs the package of its own version by default, which each release writes", () => {
    // Arrange
    const manifest = JSON.parse(read("package.json")) as { version: string };
    const config = JSON.parse(read(".github/release-please-config.json")) as {
      packages: Record<string, { "extra-files"?: unknown[] }>;
    };

    // Act
    const version = action.inputs.find((input) => input.name === "version");

    // Assert
    expect(version?.default).toBe(manifest.version);
    expect(action.versionLine).toMatch(/# x-release-please-version$/);
    expect(config.packages["."]?.["extra-files"]).toContainEqual({
      type: "generic",
      path: "action.yml",
    });
  });

  it("installs with the pnpm this repository builds with", () => {
    // Arrange
    const manifest = JSON.parse(read("package.json")) as { packageManager: string };
    const install = action.steps.find((step) => step.id === "install");

    // Act
    const pinned = install?.run.match(/npx --yes (pnpm@[^\s]+) add /)?.[1];

    // Assert
    expect(pinned).toBe(manifest.packageManager);
  });

  it("passes every input to its steps through the environment, never inside a script", () => {
    // Act
    const inScripts = action.steps.filter((step) => step.run.includes("${{"));

    // Assert
    expect(inScripts.map((step) => step.id)).toEqual([]);
  });
});
