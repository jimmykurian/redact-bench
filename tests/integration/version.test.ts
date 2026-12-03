// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cli } from "../support/cli.js";

describe("version, with the real package reader", () => {
  it("prints the name and version from package.json", async () => {
    // Arrange
    const manifest = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    ) as {
      name: string;
      version: string;
    };

    // Act
    const result = await cli(["version"]);

    // Assert
    expect(result.code).toBe(0);
    expect(result.stdout).toBe(`${manifest.name} ${manifest.version}\n`);
    expect(manifest.name).toBe("redact-bench");
  });
});
