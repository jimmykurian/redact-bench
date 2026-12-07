// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import {
  diagnose,
  doctorJson,
  doctorLines,
  doctorProbes,
  LARGE_PROBE_SIZE,
  type Probe,
  type ProbeAnswer,
  type ProbeRecord,
} from "./doctor.js";
import type { RedactorReady } from "./protocol.js";
import type { RedactorResult } from "./redactor.js";
import { boundaries, codePoints, type OffsetUnit } from "./text.js";

const READY: RedactorReady = { name: "my-redactor", version: "0.3.1", offsets: "codepoint" };

function valuesOf(probe: Probe): string[] {
  const points = codePoints(probe.text);
  return probe.values.map(({ start, end }) => String.fromCodePoint(...points.slice(start, end)));
}

/** The probe's values as spans in one unit: what a correct redactor in that unit answers. */
function spansIn(probe: Probe, unit: OffsetUnit): RedactorResult {
  const table = boundaries(probe.text, unit);
  return {
    spans: probe.values.map(({ start, end }) => ({
      start: table[start] ?? 0,
      end: table[end] ?? 0,
    })),
  };
}

function answered(result: RedactorResult, ms = 1): ProbeAnswer {
  const mode = "spans" in result ? "spans" : "redacted" in result ? "redacted" : "masked";
  return { ok: true, mode, result, ms };
}

function records(answer: (probe: Probe, round: number) => ProbeAnswer): ProbeRecord[] {
  return doctorProbes().map((probe) => ({ probe, answers: [answer(probe, 0), answer(probe, 1)] }));
}

describe("doctorProbes", () => {
  it("builds the eight probes of docs/reference/doctor.md, the same every time", () => {
    // Act
    const probes = doctorProbes();

    // Assert
    expect(probes.map((probe) => probe.id)).toEqual([
      "probe-ascii",
      "probe-astral",
      "probe-combining",
      "probe-crlf",
      "probe-empty",
      "probe-large",
      "probe-split-ssn",
      "probe-split-card",
    ]);
    expect(doctorProbes()).toEqual(probes);
  });

  it("gives each probe the property it is named for", () => {
    // Act
    const byId = new Map(doctorProbes().map((probe) => [probe.id, probe.text]));

    // Assert
    expect(byId.get("probe-ascii")).toMatch(/^[\x20-\x7e\n]+$/);
    expect(byId.get("probe-astral")?.codePointAt(0)).toBe(0x1f600);
    expect(byId.get("probe-combining")).toContain("é");
    expect(byId.get("probe-crlf")).toContain("\r\n");
    expect(byId.get("probe-empty")).toBe("");
    expect(byId.get("probe-large")?.length).toBeGreaterThanOrEqual(LARGE_PROBE_SIZE);
    expect(byId.get("probe-split-ssn")).toContain("536-48-\n1297");
    expect(byId.get("probe-split-card")).toContain("4539 1488\n0343 6467");
  });

  it("marks where the synthetic values sit, in code points", () => {
    // Act
    const values = doctorProbes().map((probe) => [probe.id, valuesOf(probe)]);

    // Assert
    expect(Object.fromEntries(values)).toEqual({
      "probe-ascii": ["jane.doe@harborlink.net", "536-48-1297"],
      "probe-astral": ["jane.doe@harborlink.net", "536-48-1297"],
      "probe-combining": ["jane.doe@harborlink.net", "536-48-1297"],
      "probe-crlf": ["jane.doe@harborlink.net", "536-48-1297"],
      "probe-empty": [],
      "probe-large": ["jane.doe@harborlink.net", "536-48-1297"],
      "probe-split-ssn": ["jane.doe@harborlink.net", "536-48-\n1297"],
      "probe-split-card": ["4539 1488\n0343 6467", "jane.doe@harborlink.net"],
    });
  });

  it("holds no private-use character, so any of them is a safe sentinel", () => {
    // Act
    const texts = doctorProbes().map((probe) => probe.text);

    // Assert
    for (const text of texts) expect(text).not.toMatch(/[-]/);
  });
});

describe("diagnose", () => {
  it("passes a redactor that answers every probe on its values in the declared unit", () => {
    // Act
    const report = diagnose(
      READY,
      records((probe) => answered(spansIn(probe, "codepoint"))),
    );

    // Assert
    expect(doctorLines(report)).toEqual([
      "handshake: PASS; name my-redactor, version 0.3.1, offsets codepoint, mode spans",
      "results: PASS; 16 of 16 answers are well formed, in range and alignable",
      "offsets: PASS; 14 span(s) sit on a probe value read as codepoint",
      "determinism: PASS; every probe answered the same twice",
      "latency: median 1.0 ms, slowest 1.0 ms (probe-split-card)",
      "verdict: PASS",
    ]);
    expect(report.passed).toBe(true);
  });

  it.each([
    { declared: "codepoint", real: "utf16" },
    { declared: "codepoint", real: "utf8" },
    { declared: "utf16", real: "codepoint" },
    { declared: "utf16", real: "utf8" },
    { declared: "utf8", real: "utf16" },
    { declared: "utf8", real: "codepoint" },
  ] as const)(
    "names $real as the real unit of a redactor that declares $declared",
    ({ declared, real }) => {
      // Act
      const report = diagnose(
        { ...READY, offsets: declared },
        records((probe) => answered(spansIn(probe, real))),
      );

      // Assert
      const offsets = report.checks.find((check) => check.name === "offsets");
      expect(offsets?.passed).toBe(false);
      expect(offsets?.detail).toMatch(
        new RegExp(`^the offsets look like ${real}, not the declared ${declared}: 14 span`),
      );
      expect(report.passed).toBe(false);
    },
  );

  it("does not check offsets when no answer came in spans mode", () => {
    // Act
    const report = diagnose(
      READY,
      records((probe) => answered({ masked: probe.text })),
    );

    // Assert
    expect(doctorLines(report)).toContain(
      "offsets: not checked; no answer came in spans mode, and the other modes carry no offsets",
    );
    expect(doctorLines(report)[0]).toContain("mode masked");
    expect(report.passed).toBe(true);
  });

  it("does not check offsets when no span sits on a probe value, and never judges recall", () => {
    // Act
    const report = diagnose(
      READY,
      records(() => answered({ spans: [] })),
    );

    // Assert
    expect(doctorLines(report)).toContain(
      "offsets: not checked; no returned span sat on a probe value in any unit",
    );
    expect(report.passed).toBe(true);
  });

  it("fails the results check for an error or a span out of range, and names the probes", () => {
    // Arrange
    const answers = records((probe) => {
      if (probe.id === "probe-large") return { ok: false, error: "timeout", ms: 30000 };
      if (probe.id === "probe-empty") return answered({ spans: [{ start: 0, end: 4 }] });
      return answered(spansIn(probe, "codepoint"));
    });

    // Act
    const report = diagnose(READY, answers);

    // Assert
    expect(doctorLines(report)).toContain(
      "results: FAIL; 4 of 16 answers ended in an error: probe-empty malformed-span, probe-large timeout",
    );
    expect(doctorLines(report)).toContain(
      "latency: median 1.0 ms, slowest 30000.0 ms (probe-large)",
    );
    expect(doctorLines(report).at(-1)).toBe("verdict: FAIL");
  });

  it("fails the results check for redacted output that cannot be aligned", () => {
    // Act
    const report = diagnose(
      READY,
      records(() => answered({ redacted: "Email ", sentinel: "" })),
    );

    // Assert
    const results = report.checks.find((check) => check.name === "results");
    expect(results?.passed).toBe(false);
    expect(results?.detail).toContain("probe-ascii unalignable");
  });

  it("fails determinism when a probe answers differently the second time", () => {
    // Arrange
    const answers = records((probe, round) =>
      probe.id === "probe-crlf" && round === 1
        ? answered({ spans: [] })
        : answered(spansIn(probe, "codepoint")),
    );

    // Act
    const report = diagnose(READY, answers);

    // Assert
    expect(doctorLines(report)).toContain(
      "determinism: FAIL; 1 probe(s) answered differently the second time: probe-crlf",
    );
  });

  it("fails determinism when a probe errors once and answers once", () => {
    // Arrange
    const answers = records((probe, round) =>
      probe.id === "probe-ascii" && round === 0
        ? { ok: false, error: "crashed", ms: 1 }
        : answered(spansIn(probe, "codepoint")),
    );

    // Act
    const report = diagnose(READY, answers);

    // Assert
    expect(report.checks.find((check) => check.name === "determinism")?.detail).toContain(
      "probe-ascii",
    );
  });

  it("says when no version was declared, and mixed when the modes differ", () => {
    // Arrange
    const answers = records((probe, round) =>
      answered(round === 0 ? { spans: [] } : { masked: probe.text }),
    );

    // Act
    const [handshake] = doctorLines(diagnose({ ...READY, version: null }, answers));

    // Assert
    expect(handshake).toBe(
      "handshake: PASS; name my-redactor, no version declared, offsets codepoint, mode mixed",
    );
  });

  it("reads thousands of spans on the large probe quickly", () => {
    // Arrange: one span per line of the large probe, as a greedy redactor returns.
    const answers = records((probe) => {
      const spans = [...probe.text.matchAll(/weekdays/g)].map((match) => ({
        start: match.index,
        end: match.index + match[0].length,
      }));
      return answered({ spans });
    });
    const before = performance.now();

    // Act
    const report = diagnose({ ...READY, offsets: "utf16" }, answers);

    // Assert
    expect(report.passed).toBe(true);
    expect(performance.now() - before).toBeLessThan(2000);
  });

  it("carries in JSON everything the text shows, with INFO for a check that judges nothing", () => {
    // Arrange
    const report = diagnose(
      READY,
      records((probe) => answered(spansIn(probe, "utf16"))),
    );

    // Act
    const text = doctorJson(report);
    const parsed = JSON.parse(text) as {
      checks: { name: string; status: string; detail: string }[];
    };

    // Assert
    expect(Object.keys(parsed)).toEqual(["format", "verdict", "redactor", "checks"]);
    expect(parsed).toMatchObject({
      format: 1,
      verdict: "FAIL",
      redactor: { name: "my-redactor", version: "0.3.1", offsets: "codepoint", mode: "spans" },
    });
    expect(parsed.checks.map(({ name, status }) => `${name} ${status}`)).toEqual([
      "handshake PASS",
      "results PASS",
      "offsets FAIL",
      "determinism PASS",
      "latency INFO",
    ]);
    const lines = doctorLines(report);
    for (const [index, check] of parsed.checks.entries()) {
      expect(lines[index]?.endsWith(check.detail)).toBe(true);
    }
    expect(text.endsWith("}\n")).toBe(true);
    expect(text).not.toContain("\r");
  });

  it("writes every line without a probe value", () => {
    // Act
    const lines = doctorLines(
      diagnose(
        READY,
        records((probe) => answered(spansIn(probe, "utf16"))),
      ),
    );

    // Assert
    expect(lines.join("\n")).not.toMatch(/jane|harborlink|536|4539/);
  });
});
