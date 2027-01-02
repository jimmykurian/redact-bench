// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cli, double, fixture, inlineScript, NODE_EXAMPLE } from "../support/cli.js";

// `doctor` against real child processes, and against a built-in run inline.

const LATENCY = /^latency: median [0-9]+\.[0-9] ms, slowest [0-9]+\.[0-9] ms \(probe-[a-z-]+\)$/;

function withoutLatency(stdout: string): string[] {
  const lines = stdout.trimEnd().split("\n");
  expect(lines.filter((line) => LATENCY.test(line))).toHaveLength(1);
  return lines.filter((line) => !LATENCY.test(line));
}

describe("doctor", () => {
  it("passes the example redactor, one line per check, in words", async () => {
    // Act
    const result = await cli(["doctor", ...NODE_EXAMPLE]);

    // Assert
    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
    expect(withoutLatency(result.stdout)).toEqual([
      "handshake: PASS; name node-regex, version 1.0.0, offsets utf16, mode spans",
      "results: PASS; 16 of 16 answers are well formed, in range and alignable",
      "offsets: PASS; 12 span(s) sit on a probe value read as utf16",
      "determinism: PASS; every probe answered the same twice",
      "verdict: PASS",
    ]);
  });

  it("names the real unit of the double that lies about its offsets, and exits 1", async () => {
    // Act
    const result = await cli(["doctor", ...double("lies-about-offsets")]);

    // Assert
    expect(result.code).toBe(1);
    expect(withoutLatency(result.stdout)).toEqual([
      "handshake: PASS; name lies-about-offsets, version 0.3.1, offsets codepoint, mode spans",
      "results: PASS; 16 of 16 answers are well formed, in range and alignable",
      'offsets: FAIL; the offsets look like utf16, not the declared codepoint: 12 span(s) sit on a probe value read as utf16 and 10 read as codepoint; declare "utf16" or convert the offsets',
      "determinism: PASS; every probe answered the same twice",
      "verdict: FAIL",
    ]);
  });

  it("fails the double that answers differently each time, and exits 1", async () => {
    // Act
    const result = await cli(["doctor", ...double("nondeterministic")]);

    // Assert
    expect(result.code).toBe(1);
    expect(result.stdout).toContain(
      "determinism: FAIL; 7 probe(s) answered differently the second time: probe-ascii, probe-astral, probe-combining, probe-crlf, probe-large, probe-split-ssn, probe-split-card\n",
    );
    expect(result.stdout).toMatch(/verdict: FAIL\n$/);
  });

  it.each([
    { mode: "redacted", says: "mode redacted" },
    { mode: "masked", says: "mode masked" },
    { mode: "diff", says: "mode diff" },
  ])("passes answers in $mode mode, and checks no offsets", async ({ mode, says }) => {
    // Act
    const result = await cli(["doctor", ...double("modes", mode)]);

    // Assert
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(says);
    expect(result.stdout).toContain(
      "results: PASS; 16 of 16 answers are well formed, in range and alignable\n",
    );
    expect(result.stdout).toContain("offsets: not checked; no answer came in spans mode");
  });

  it("says mixed when the modes differ, which also fails determinism", async () => {
    // Act
    const result = await cli(["doctor", ...double("modes", "mixed")]);

    // Assert
    expect(result.code).toBe(1);
    expect(result.stdout).toContain("offsets codepoint, mode mixed\n");
    expect(result.stdout).toContain(
      "determinism: FAIL; 8 probe(s) answered differently the second time",
    );
  });

  it("fails the results check for a redactor that errors on a probe, and names the probe", async () => {
    // Act
    const result = await cli([
      "doctor",
      ...double("refuses", "probe-crlf", "probe-empty", "probe-large"),
    ]);

    // Assert
    expect(result.code).toBe(1);
    expect(result.stdout).toContain(
      "results: FAIL; 6 of 16 answers ended in an error: probe-crlf redactor-error, probe-empty protocol, probe-large malformed-span\n",
    );
    expect(result.stderr).toBe("");
  });

  it("records a timeout on the probe a redactor hangs on, and exits 1", async () => {
    // Act
    const result = await cli(["doctor", "--timeout", "1", ...double("hangs", "probe-empty")]);

    // Assert
    expect(result.code).toBe(1);
    expect(result.stdout).toContain(
      "results: FAIL; 2 of 16 answers ended in an error: probe-empty timeout\n",
    );
    expect(result.stdout).toMatch(
      /latency: median [0-9.]+ ms, slowest 1[0-9]{3}\.[0-9] ms \(probe-empty\)\n/,
    );
  });

  it("prints the same findings as JSON with --format json, and keeps the exit code", async () => {
    // Act
    const text = await cli(["doctor", ...double("lies-about-offsets")]);
    const json = await cli(["doctor", "--format", "json", ...double("lies-about-offsets")]);
    const parsed = JSON.parse(json.stdout) as {
      verdict: string;
      redactor: object;
      checks: { name: string; status: string; detail: string }[];
    };

    // Assert
    expect(json.code).toBe(1);
    expect(json.stderr).toBe("");
    expect(parsed.verdict).toBe("FAIL");
    expect(parsed.redactor).toEqual({
      name: "lies-about-offsets",
      version: "0.3.1",
      offsets: "codepoint",
      mode: "spans",
    });
    const shown = text.stdout.split("\n");
    for (const check of parsed.checks.filter(({ name }) => name !== "latency")) {
      const status = check.status === "INFO" ? "" : `${check.status}; `;
      expect(shown).toContain(`${check.name}: ${status}${check.detail}`);
    }
    expect(parsed.checks.at(-1)).toMatchObject({ name: "latency", status: "INFO" });
  });

  it("prints JSON that matches the fixture, apart from the latency", async () => {
    // Arrange
    const fixed = JSON.parse(
      readFileSync(fixture("doctor/lies-about-offsets.doctor.json"), "utf8"),
    ) as { checks: { name: string }[] };

    // Act
    const json = await cli(["doctor", "--format", "json", ...double("lies-about-offsets")]);
    const parsed = JSON.parse(json.stdout) as { checks: { name: string }[] };

    // Assert
    const withoutLatencyCheck = (report: { checks: { name: string }[] }) => ({
      ...report,
      checks: report.checks.filter(({ name }) => name !== "latency"),
    });
    expect(withoutLatencyCheck(parsed)).toEqual(withoutLatencyCheck(fixed));
  });

  it("never judges recall: a redactor that finds nothing passes", async () => {
    // Act
    const result = await cli(["doctor", "--redactor", "noop"]);

    // Assert
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(
      "offsets: not checked; no returned span sat on a probe value in any unit\n",
    );
    expect(result.stdout).toMatch(/verdict: PASS\n$/);
  });

  it("passes regex-baseline", async () => {
    // Act
    const result = await cli(["doctor", "--redactor", "regex-baseline"]);

    // Assert
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(
      "offsets: PASS; 12 span(s) sit on a probe value read as utf16\n",
    );
  });

  it("prints no probe value", async () => {
    // Act
    const result = await cli(["doctor", ...double("lies-about-offsets")]);

    // Assert
    expect(result.stdout + result.stderr).not.toMatch(/jane|harborlink|536-48|4539/);
  });

  it.each([
    {
      name: "a redactor that cannot start",
      argv: ["--", "redact-bench-no-such-program"],
      says: "could not be started (ENOENT)",
    },
    {
      name: "a redactor that hangs on every probe",
      argv: ["--timeout", "0.2", ...double("hangs")],
      says: "needed a fourth restart in one run",
    },
    {
      name: "a redactor that speaks another protocol",
      argv: inlineScript(
        `console.log('{"type":"ready","protocol":7,"name":"x","offsets":"utf8"}');setInterval(()=>{},1000)`,
      ),
      says: "speaks protocol 1",
    },
    { name: "no redactor", argv: [], says: "No redactor was given" },
    {
      name: "the markdown format",
      argv: ["--redactor", "noop", "--format", "markdown"],
      says: "--format must be one of: text, json.",
    },
    {
      name: "a flag doctor does not take",
      argv: ["--corpus", fixture("corpus-handmade"), "--redactor", "noop"],
      says: '"--corpus" is not a flag of this command.',
    },
  ])("exits 2 for $name", async ({ argv, says }) => {
    // Act
    const result = await cli(["doctor", ...argv]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(says);
  });
});
