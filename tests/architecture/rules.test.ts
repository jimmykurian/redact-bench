// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import {
  checkBrowser,
  checkEntry,
  checkLayout,
  checkLockfile,
  checkPurity,
  checkRings,
  importsOf,
  type SourceFile,
  stripStrings,
} from "./rules.js";

// Each rule is shown to fail on a deliberate violation and to pass on the allowed case
// beside it.

const file = (path: string, text: string): SourceFile => ({ path, text });

describe("importsOf", () => {
  it("finds static, type, re-exported, side-effect, dynamic and required specifiers", () => {
    // Arrange
    const text = [
      'import { a } from "./a.js";',
      'import type { B } from "../b.js";',
      'export { c } from "./c.js";',
      'export * from "./d.js";',
      'import "./e.js";',
      'const f = await import("node:fs");',
      'const g = require("./g.js");',
      "const h = await import(`./h.js`);",
      'const i = await import("./i.json", { with: { type: "json" } });',
      '// import { no } from "./comment.js";',
      '/* import "./block.js"; */',
    ].join("\n");

    // Act
    const found = importsOf(text);

    // Assert
    expect(found.sort()).toEqual([
      "../b.js",
      "./a.js",
      "./c.js",
      "./d.js",
      "./e.js",
      "./g.js",
      "./h.js",
      "./i.json",
      "node:fs",
    ]);
  });
});

describe("the ring rule", () => {
  it.each([
    { from: "src/domain/span.ts", to: "../corpus/prng.js", outer: "corpus" },
    { from: "src/corpus/template.ts", to: "../app/generate.js", outer: "app" },
    { from: "src/app/score.ts", to: "../adapters/files.js", outer: "adapters" },
    { from: "src/adapters/files.ts", to: "../cli/run.js", outer: "cli" },
    { from: "src/domain/span.test.ts", to: "../cli/run.js", outer: "cli" },
  ])("fails when $from imports $outer", ({ from, to, outer }) => {
    // Arrange
    const files = [file(from, `import { x } from "${to}";`)];

    // Act
    const violations = checkRings(files);

    // Assert
    expect(violations).toHaveLength(1);
    expect(violations[0]?.rule).toBe("ring");
    expect(violations[0]?.message).toContain(`from ${outer}`);
  });

  it.each([
    { from: "src/cli/run.ts", to: "../adapters/files.js" },
    { from: "src/cli/run.ts", to: "../domain/errors.js" },
    { from: "src/adapters/files.ts", to: "../app/ports.js" },
    { from: "src/app/score.ts", to: "../corpus/prng.js" },
    { from: "src/corpus/prng.ts", to: "../domain/span.js" },
    { from: "src/domain/span.ts", to: "./text.js" },
    { from: "src/index.ts", to: "./cli/run.js" },
  ])("passes when $from imports $to", ({ from, to }) => {
    // Arrange
    const files = [file(from, `import { x } from "${to}";`)];

    // Act
    const violations = checkRings(files);

    // Assert
    expect(violations).toEqual([]);
  });
});

describe("the purity rule", () => {
  it.each([
    { name: "a node: import", text: 'import { readFileSync } from "node:fs";', says: '"node:fs"' },
    { name: "a bare builtin import", text: 'import { join } from "path";', says: '"path"' },
    { name: "a package import", text: 'import fc from "fast-check";', says: '"fast-check"' },
    {
      name: "a dynamic import",
      text: 'const c = await import("node:crypto");',
      says: '"node:crypto"',
    },
    { name: "Math.random", text: "export const r = Math.random();", says: "Math.random" },
    { name: "the clock", text: "export const now = Date.now();", says: "Date" },
    { name: "Intl", text: "export const c = new Intl.Collator();", says: "Intl" },
    {
      name: "localeCompare",
      text: "export const s = (a: string) => a.localeCompare(a);",
      says: "localeCompare",
    },
    {
      name: "toLocaleString",
      text: "export const s = (n: number) => n.toLocaleString();",
      says: "toLocale",
    },
    { name: "process", text: "export const e = process.env;", says: "process" },
    { name: "fetch", text: 'export const r = fetch("http://localhost");', says: "fetch" },
  ])("fails on $name in domain and in corpus", ({ text, says }) => {
    // Arrange
    const files = [file("src/domain/thing.ts", text), file("src/corpus/thing.ts", text)];

    // Act
    const violations = checkPurity(files);

    // Assert
    expect(violations).toHaveLength(2);
    for (const violation of violations) {
      expect(violation.rule).toBe("purity");
      expect(violation.message).toContain(says);
    }
  });

  it.each([
    {
      name: "a domain file importing a domain file",
      path: "src/domain/a.ts",
      text: 'import { b } from "./b.js";',
    },
    {
      name: "a corpus file importing domain",
      path: "src/corpus/a.ts",
      text: 'import { b } from "../domain/b.js";',
    },
    {
      name: "a test beside the code using vitest",
      path: "src/domain/a.test.ts",
      text: 'import { it } from "vitest";',
    },
    {
      name: "an adapter using node:fs",
      path: "src/adapters/a.ts",
      text: 'import { readFileSync } from "node:fs";',
    },
    {
      name: "the word Date in a comment",
      path: "src/domain/a.ts",
      text: "// A Date is never used here.\nexport const a = 1;",
    },
  ])("passes on $name", ({ path, text }) => {
    // Act
    const violations = checkPurity([file(path, text)]);

    // Assert
    expect(violations).toEqual([]);
  });
});

describe("stripStrings", () => {
  it.each([
    {
      name: "a double-quoted string",
      code: 'const label = "Statement Date"; const now = new Date();',
      stripped: 'const label = ""; const now = new Date();',
    },
    {
      name: "a single-quoted string",
      code: "const label = 'Due Date';",
      stripped: "const label = '';",
    },
    {
      name: "an escaped quote",
      code: 'pick(["a \\" Date", "b"]); Date.now();',
      stripped: 'pick(["", ""]); Date.now();',
    },
    {
      name: "the text of a template literal, keeping its expressions",
      code: "const line = `Statement Date: ${format(day)} and ${Date.now()}`;",
      stripped: "const line = `${format(day)}${Date.now()}`;",
    },
    {
      name: "a template literal inside an expression of another",
      code: 'const line = `a ${list.map((x) => `Date ${x}`).join("Date")} b`;',
      stripped: 'const line = `${list.map((x) => `${x}`).join("")}`;',
    },
    {
      name: "a single-quoted string that holds a double quote",
      code: "const b = '\"' + Date.now() + '\"';",
      stripped: "const b = '' + Date.now() + '';",
    },
    {
      name: "a regular expression that holds a quote, kept whole",
      code: 'const a = /"/.test(x) ? new Date() : "x";',
      stripped: 'const a = /"/.test(x) ? new Date() : "";',
    },
    {
      name: "a division, which is not a regular expression",
      code: 'const half = total / 2; const label = "Date / Time";',
      stripped: 'const half = total / 2; const label = "";',
    },
    {
      name: "an apostrophe in a trailing comment, left as code",
      code: "const now = 1; // don't call Date here",
      stripped: "const now = 1; // don't call Date here",
    },
  ])("empties $name", ({ code, stripped }) => {
    // Act
    const result = stripStrings(code);

    // Assert
    expect(result).toBe(stripped);
  });

  it.each([
    { name: "a label in double quotes", text: 'export const LABEL = "Due Date";', flagged: false },
    { name: "a label in single quotes", text: "export const LABEL = 'Due Date';", flagged: false },
    {
      name: "a label in a template literal",
      text: "export const l = `Statement Date: ${x}`;",
      flagged: false,
    },
    {
      name: "the clock beside a string",
      text: 'export const at = "x" + Date.now();',
      flagged: true,
    },
    {
      name: "the clock inside a template expression",
      text: "export const c = `${Date.now()}`;",
      flagged: true,
    },
    {
      name: "the clock after a regular expression that holds a quote",
      text: 'export const a = /"/.test(x) ? new Date() : "x";',
      flagged: true,
    },
    {
      name: "the clock between single-quoted strings that hold quotes",
      text: "export const b = '\"' + Date.now() + '\"';",
      flagged: true,
    },
    {
      name: "the clock named in a trailing comment with an apostrophe",
      text: "export const n = 1; // don't call Date",
      flagged: true,
    },
  ])("lets the purity rule read $name: flagged $flagged", ({ text, flagged }) => {
    // Act
    const violations = checkPurity([{ path: "src/corpus/sample.ts", text: `${text}\n` }]);

    // Assert
    expect(violations.length > 0).toBe(flagged);
  });
});

describe("the entry point rule", () => {
  it.each([
    { name: "a declaration", text: "export const answer = 42;" },
    { name: "a function", text: "export function f() {\n  return 1;\n}" },
    { name: "an import", text: 'import { a } from "./domain/a.js";\nexport { a };' },
  ])("fails when src/index.ts holds $name", ({ text }) => {
    // Act
    const violations = checkEntry([file("src/index.ts", text)]);

    // Assert
    expect(violations.length).toBeGreaterThan(0);
    expect(violations[0]?.rule).toBe("entry");
  });

  it.each([
    { from: "src/cli/run.ts", to: "../index.js" },
    { from: "src/adapters/files.ts", to: "../index.js" },
    { from: "src/domain/deep/span.ts", to: "../../index.js" },
    { from: "src/adapters/files.ts", to: "../browser.js" },
  ])("fails when $from imports the entry point", ({ from, to }) => {
    // Act
    const violations = checkEntry([file(from, `import { x } from "${to}";`)]);

    // Assert
    expect(violations).toHaveLength(1);
    expect(violations[0]?.message).toContain("imports the public entry point");
  });

  it("passes on re-exports, type re-exports and an empty module", () => {
    // Arrange
    const text = [
      "// The public API.",
      "export {};",
      'export { scoreRun } from "./app/score.js";',
      "export type {",
      "  Corpus,",
      "  Span,",
      '} from "./domain/corpus.js";',
      'export * from "./domain/span.js";',
    ].join("\n");

    // Act
    const violations = checkEntry([
      file("src/index.ts", text),
      file("src/cli/run.ts", 'import "./main.js";'),
    ]);

    // Assert
    expect(violations).toEqual([]);
  });
});

describe("the browser rule", () => {
  const entry = file("src/browser.ts", 'export { a } from "./adapters/a.js";');
  const link = file("src/adapters/a.ts", 'export { b as a } from "../app/b.js";');

  it.each([
    { name: "a node: module", text: 'import { readFileSync } from "node:fs";' },
    { name: "a node: module by its bare name", text: 'import fs from "fs";' },
    { name: "a node: module loaded later", text: 'const os = await import("node:os");' },
    { name: "a node: module loaded from a template", text: "const fs = await import(`node:fs`);" },
    { name: "an import worked out from a name", text: "const x = await import(name);" },
    { name: "an import with a part filled in", text: "const x = await import(`node:${name}`);" },
    { name: "an import joined from strings", text: 'const x = await import("node:" + "fs");' },
    { name: "a package", text: 'import { x } from "left";' },
    {
      name: "require, even of a file that is fine",
      text: 'const a = require("../adapters/a.js");',
    },
    { name: "process", text: "export const b = process.version;" },
    { name: "Buffer", text: 'export const b = Buffer.from("a");' },
  ])("fails when a file two imports away uses $name", ({ text }) => {
    // Act
    const violations = checkBrowser([entry, link, file("src/app/b.ts", text)]);

    // Assert
    expect(violations).toHaveLength(1);
    expect(violations[0]?.path).toBe("src/app/b.ts");
    expect(violations[0]?.message).toContain("src/browser.ts > src/adapters/a.ts > src/app/b.ts");
  });

  it("follows an import loaded from a template", () => {
    // Act
    const violations = checkBrowser([
      entry,
      file("src/adapters/a.ts", "export const a = await import(`../app/b.js`);"),
      file("src/app/b.ts", 'import "node:fs";'),
    ]);

    // Assert
    expect(violations.map((violation) => violation.path)).toEqual(["src/app/b.ts"]);
  });

  it("passes on files that import each other, and on a node: import it does not reach", () => {
    // Act
    const violations = checkBrowser([
      entry,
      link,
      file("src/app/b.ts", 'import "../adapters/a.js";\n// process\nexport const b = "Buffer";'),
      file("src/adapters/files.ts", 'import "node:fs";'),
    ]);

    // Assert
    expect(violations).toEqual([]);
  });
});

describe("the layout rule", () => {
  it("fails on a file outside the five layers and passes on the entry points", () => {
    // Act
    const violations = checkLayout([
      file("src/helpers.ts", ""),
      file("src/util/text.ts", ""),
      file("src/index.ts", ""),
      file("src/browser.ts", ""),
      file("src/domain/text.ts", ""),
    ]);

    // Assert
    expect(violations.map((violation) => violation.path)).toEqual([
      "src/helpers.ts",
      "src/util/text.ts",
    ]);
  });
});

describe("the lockfile rule", () => {
  it("fails on a tarball URL and on a sha1 integrity, naming the line", () => {
    // Arrange
    const text = [
      "packages:",
      "  'left@1.0.0':",
      "    resolution: {integrity: sha1-rRyWu68qMAURBKGMqZj/V4Fi8MI=, tarball: https://feed.invalid/left/-/left-1.0.0.tgz}",
      "  'right@1.0.0':",
      "    resolution: {integrity: sha1-87NzIDiGyM93OyTiDE3HrU0CCi8=}",
    ].join("\n");

    // Act
    const violations = checkLockfile(text);

    // Assert
    expect(violations).toHaveLength(2);
    expect(violations[0]?.message).toContain("line 3 has a tarball URL");
    expect(violations[1]?.message).toContain("line 5 has a sha1 integrity");
  });

  it("passes on sha512 integrity with no URL", () => {
    // Arrange
    const text = "  'left@1.0.0':\n    resolution: {integrity: sha512-abc==}\n";

    // Act
    const violations = checkLockfile(text);

    // Assert
    expect(violations).toEqual([]);
  });
});
