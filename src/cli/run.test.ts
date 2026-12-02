// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { COMMANDS, runCli } from "./run.js";

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: { stdout: (line: string) => out.push(line), stderr: (line: string) => err.push(line) },
  };
}

const info = () => ({ name: "redact-bench", version: "9.9.9" });

describe("runCli", () => {
  it("lists the ten commands of SPEC 12 in order", () => {
    // Assert
    expect(COMMANDS).toEqual([
      "generate",
      "validate",
      "run",
      "score",
      "bench",
      "compare",
      "baseline",
      "doctor",
      "explain",
      "version",
    ]);
  });

  it("prints the name and version, and exits 0", () => {
    // Arrange
    const { io, out, err } = capture();

    // Act
    const code = runCli(["version"], io, info);

    // Assert
    expect(code).toBe(0);
    expect(out).toEqual(["redact-bench 9.9.9"]);
    expect(err).toEqual([]);
  });

  it.each(COMMANDS.filter((name) => name !== "version"))(
    "exits 2 and says %s is not implemented",
    (name) => {
      // Arrange
      const { io, out, err } = capture();

      // Act
      const code = runCli([name, "--corpus", "somewhere"], io, info);

      // Assert
      expect(code).toBe(2);
      expect(out).toEqual([]);
      expect(err).toEqual([
        `The command "${name}" is not implemented in this pre-release. Only "version" works so far.`,
      ]);
    },
  );

  it.each([
    { name: "no command", argv: [], starts: "No command was given." },
    {
      name: "an unknown command",
      argv: ["polish"],
      starts: '"polish" is not a redact-bench command.',
    },
  ])("exits 2 on $name and lists the commands", ({ argv, starts }) => {
    // Arrange
    const { io, out, err } = capture();

    // Act
    const code = runCli(argv, io, info);

    // Assert
    expect(code).toBe(2);
    expect(out).toEqual([]);
    expect(err).toHaveLength(1);
    expect(err[0]).toMatch(new RegExp(`^${starts.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    expect(err[0]).toContain(`Use one of: ${COMMANDS.join(", ")}.`);
  });

  it("exits 2 with the message when reading the package fails", () => {
    // Arrange
    const { io, err } = capture();
    const broken = () => {
      throw new Error("The package.json beside redact-bench has no name or version.");
    };

    // Act
    const code = runCli(["version"], io, broken);

    // Assert
    expect(code).toBe(2);
    expect(err).toEqual(["The package.json beside redact-bench has no name or version."]);
  });
});
