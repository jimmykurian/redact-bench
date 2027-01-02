// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  checkBrowser,
  checkEntry,
  checkLayout,
  checkLockfile,
  checkPurity,
  checkRings,
  RINGS,
  type SourceFile,
} from "./rules.js";

// The rules, run on the real tree.

const root = new URL("../../", import.meta.url);

function sources(): SourceFile[] {
  return readdirSync(new URL("src/", root), { recursive: true, encoding: "utf8" })
    .map((entry) => `src/${entry.replaceAll("\\", "/")}`)
    .filter((path) => path.endsWith(".ts"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((path) => ({ path, text: readFileSync(new URL(path, root), "utf8") }));
}

describe("the source tree", () => {
  const files = sources();

  it("has the entry points and a module in each of the five layers", () => {
    // Assert
    expect(files.map((file) => file.path)).toEqual(
      expect.arrayContaining(["src/index.ts", "src/browser.ts"]),
    );
    for (const ring of RINGS) {
      expect(files.some((file) => file.path.startsWith(`src/${ring}/`))).toBe(true);
    }
  });

  it.each([
    { name: "layout", check: checkLayout },
    { name: "ring", check: checkRings },
    { name: "purity", check: checkPurity },
    { name: "entry point", check: checkEntry },
    { name: "browser", check: checkBrowser },
  ])("keeps the $name rule", ({ check }) => {
    // Act
    const violations = check(files);

    // Assert
    expect(violations.map((violation) => violation.message)).toEqual([]);
  });
});

describe("pnpm-lock.yaml", () => {
  it("has no tarball URL and no sha1 integrity", () => {
    // Arrange
    const text = readFileSync(new URL("pnpm-lock.yaml", root), "utf8");

    // Act
    const violations = checkLockfile(text);

    // Assert
    expect(violations.map((violation) => violation.message)).toEqual([]);
  });
});
