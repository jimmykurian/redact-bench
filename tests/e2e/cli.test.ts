// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

// Runs the built CLI as a process, then installs the packed tarball into a temp project
// and runs it from there. `task test:e2e` builds and packs first.

const root = fileURLToPath(new URL("../../", import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  version: string;
};
const windows = process.platform === "win32";

function node(script: string, args: readonly string[], cwd: string) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

// npm is a .cmd shim on Windows, which only starts through a shell.
function npm(args: readonly string[], cwd: string) {
  const quoted = windows ? args.map((arg) => `"${arg}"`) : [...args];
  return spawnSync("npm", quoted, { cwd, encoding: "utf8", shell: windows });
}

describe("the built CLI", () => {
  const cli = join(root, "dist", "cli", "main.js");

  it("starts with a shebang line", () => {
    // Act
    const first = readFileSync(cli, "utf8").split("\n", 1)[0];

    // Assert
    expect(first).toBe("#!/usr/bin/env node");
  });

  it("prints its version and exits 0", () => {
    // Act
    const result = node(cli, ["version"], root);

    // Assert
    expect(result).toEqual({ status: 0, stdout: `redact-bench ${manifest.version}\n`, stderr: "" });
  });

  it("exits 2 on a command that is not implemented, with the reason on stderr", () => {
    // Act
    const result = node(cli, ["score", "--corpus", "us-medical-v1"], root);

    // Assert
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      'The command "score" is not implemented in this pre-release. Only "version" works so far.\n',
    );
  });

  it("exits 2 with no command", () => {
    // Act
    const result = node(cli, [], root);

    // Assert
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/^No command was given\. Use one of: generate, /);
  });
});

describe("the packed tarball", () => {
  const project = mkdtempSync(join(tmpdir(), "redact-bench-e2e-"));
  afterAll(() => rmSync(project, { recursive: true, force: true }));

  it("installs into an empty project and runs `redact-bench version`", () => {
    // Arrange
    const tarballs = readdirSync(join(root, "artifacts")).filter((name) =>
      /^redact-bench-.*\.tgz$/.test(name),
    );
    expect(tarballs).toHaveLength(1);
    const tarball = join(root, "artifacts", tarballs[0] ?? "");
    writeFileSync(join(project, "package.json"), '{ "name": "e2e-project", "private": true }\n');

    // Act
    const install = npm(
      ["install", "--offline", "--no-audit", "--no-fund", "--ignore-scripts", tarball],
      project,
    );
    const installed = join(project, "node_modules", "redact-bench");
    const direct = node(join(installed, "dist", "cli", "main.js"), ["version"], project);
    const viaBin = npm(["exec", "--offline", "--", "redact-bench", "version"], project);

    // Assert
    expect(install.stderr + install.stdout).not.toMatch(/npm error/i);
    expect(install.status).toBe(0);
    expect(direct).toEqual({ status: 0, stdout: `redact-bench ${manifest.version}\n`, stderr: "" });
    expect(viaBin.status).toBe(0);
    expect(viaBin.stdout.trim()).toBe(`redact-bench ${manifest.version}`);
  });

  it("ships the build and no tests or sources", () => {
    // Arrange
    const installed = join(project, "node_modules", "redact-bench");

    // Act
    const files = readdirSync(installed, { recursive: true, encoding: "utf8" }).map((entry) =>
      entry.replaceAll("\\", "/"),
    );

    // Assert
    expect(files).toContain("dist/index.js");
    expect(files).toContain("dist/index.d.ts");
    expect(files).toContain("dist/cli/main.js");
    expect(files).toContain("LICENSE");
    expect(files).toContain("README.md");
    expect(files.filter((name) => name.includes(".test."))).toEqual([]);
    expect(files.filter((name) => name.startsWith("src/") || name.startsWith("tests/"))).toEqual(
      [],
    );
  });
});
