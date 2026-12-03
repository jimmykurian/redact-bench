// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readPackageInfo } from "../../src/adapters/package-info.js";
import { corpusPorts } from "../../src/adapters/storage.js";
import { runCli } from "../../src/cli/run.js";

describe("version, with the real package reader", () => {
  it("prints the name and version from package.json", async () => {
    // Arrange
    const manifest = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    ) as {
      name: string;
      version: string;
    };
    const out: string[] = [];
    const io = { stdout: (line: string) => out.push(line), stderr: () => undefined };

    // Act
    const code = await runCli(["version"], io, {
      packageInfo: readPackageInfo,
      ports: corpusPorts,
    });

    // Assert
    expect(code).toBe(0);
    expect(out).toEqual([`${manifest.name} ${manifest.version}`]);
    expect(manifest.name).toBe("redact-bench");
  });
});
