// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// doctor (docs/reference/doctor.md): eight fixed probe documents, and what a redactor's answers to them
// say about its results, its offsets and its determinism. It never judges recall.

import type { RedactorReady } from "./protocol.js";
import { type RedactorResult, type ResultMode, resolveResult } from "./redactor.js";
import type { ErrorKind, RunMode } from "./run.js";
import { runMode } from "./run-record.js";
import type { Span } from "./spans.js";
import {
  boundaries,
  codePointLength,
  OFFSET_UNITS,
  type OffsetUnit,
  toCodePointOffset,
} from "./text.js";

/** One probe document, and where its easy values sit, in code points. */
export interface Probe {
  readonly id: string;
  readonly text: string;
  readonly values: readonly Span[];
}

type Part = string | { readonly value: string };

function probe(id: string, parts: readonly Part[]): Probe {
  let text = "";
  const values: Span[] = [];
  for (const part of parts) {
    if (typeof part === "string") {
      text += part;
      continue;
    }
    const start = codePointLength(text);
    text += part.value;
    values.push({ start, end: codePointLength(text) });
  }
  return { id, text, values };
}

// The synthetic values of the reference's worked examples (tests/fixtures/README.md).
const EMAIL = { value: "jane.doe@harborlink.net" };
const SSN = { value: "536-48-1297" };
const FILLER = "The clinic is open on weekdays and closed on public holidays.\n";
/** The size of the large probe, in UTF-16 units before its two values. */
export const LARGE_PROBE_SIZE = 200 * 1024;

/** The eight probes, in the order they are sent. Every call builds the same documents. */
export function doctorProbes(): Probe[] {
  return [
    probe("probe-ascii", ["Email: ", EMAIL, "\nSSN: ", SSN, "\n"]),
    probe("probe-astral", ["\u{1F600} Email ", EMAIL, ", SSN ", SSN, "."]),
    probe("probe-combining", ["Café visit. Email ", EMAIL, ", SSN ", SSN, "."]),
    probe("probe-crlf", ["Email: ", EMAIL, "\r\nSSN: ", SSN, "\r\n"]),
    probe("probe-empty", []),
    probe("probe-large", [
      FILLER.repeat(Math.ceil(LARGE_PROBE_SIZE / FILLER.length)),
      "Email: ",
      EMAIL,
      "\nSSN: ",
      SSN,
      "\n",
    ]),
    probe("probe-split-ssn", ["Email: ", EMAIL, "\nSSN: ", { value: "536-48-\n1297" }, "\n"]),
    probe("probe-split-card", ["Card: ", { value: "4539 1488\n0343 6467" }, "\nEmail: ", EMAIL]),
  ];
}

/** One answer to one probe. */
export type ProbeAnswer =
  | {
      readonly ok: true;
      readonly mode: ResultMode;
      readonly result: RedactorResult;
      readonly ms: number;
    }
  | { readonly ok: false; readonly error: ErrorKind; readonly ms: number };

/** A probe and the two answers it got. */
export interface ProbeRecord {
  readonly probe: Probe;
  readonly answers: readonly [ProbeAnswer, ProbeAnswer];
}

/** One line of the doctor's report. `passed` is `null` for a line that judges nothing. */
export interface DoctorCheck {
  readonly name: "handshake" | "results" | "offsets" | "determinism" | "latency";
  readonly passed: boolean | null;
  readonly detail: string;
}

/** The format of the JSON `doctor --format json` prints. */
export const DOCTOR_FORMAT = 1;

/** What doctor found. */
export interface DoctorReport {
  /** What the redactor declared at the handshake, and the mode its answers came in. */
  readonly redactor: RedactorReady & { readonly mode: RunMode };
  readonly checks: readonly DoctorCheck[];
  readonly passed: boolean;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function modeOf(records: readonly ProbeRecord[]): RunMode {
  return runMode(
    records.flatMap(({ answers }) => answers.flatMap((answer) => (answer.ok ? [answer.mode] : []))),
  );
}

function checkResults(records: readonly ProbeRecord[], unit: OffsetUnit): DoctorCheck {
  const problems: string[] = [];
  let total = 0;
  let bad = 0;
  for (const { probe: sent, answers } of records) {
    for (const answer of answers) {
      total += 1;
      const resolved = answer.ok ? resolveResult(sent.text, answer.result, unit) : answer;
      if (resolved.ok) continue;
      bad += 1;
      problems.push(`${sent.id} ${resolved.error}`);
    }
  }
  return bad === 0
    ? {
        name: "results",
        passed: true,
        detail: `${total} of ${total} answers are well formed, in range and alignable`,
      }
    : {
        name: "results",
        passed: false,
        detail: `${bad} of ${total} answers ended in an error: ${unique(problems).join(", ")}`,
      };
}

// How many returned spans equal a probe value when the offsets are read in one unit.
function spansOnValues(records: readonly ProbeRecord[], unit: OffsetUnit): number {
  let count = 0;
  for (const { probe: sent, answers } of records) {
    const [answer] = answers;
    if (!answer.ok || !("spans" in answer.result)) continue;
    // One table per probe: a redactor may return thousands of spans on the large one.
    const table = boundaries(sent.text, unit);
    for (const span of answer.result.spans) {
      const start = toCodePointOffset(table, span.start);
      const end = toCodePointOffset(table, span.end);
      if (sent.values.some((value) => value.start === start && value.end === end)) count += 1;
    }
  }
  return count;
}

function checkOffsets(records: readonly ProbeRecord[], declared: OffsetUnit): DoctorCheck {
  const inSpansMode = records.some(({ answers }) => answers[0].ok && "spans" in answers[0].result);
  if (!inSpansMode) {
    return {
      name: "offsets",
      passed: null,
      detail: "not checked; no answer came in spans mode, and the other modes carry no offsets",
    };
  }
  const sitting = spansOnValues(records, declared);
  let best: { unit: OffsetUnit; count: number } | undefined;
  for (const unit of OFFSET_UNITS) {
    if (unit === declared) continue;
    const count = spansOnValues(records, unit);
    if (count > sitting && (best === undefined || count > best.count)) best = { unit, count };
  }
  if (best !== undefined) {
    return {
      name: "offsets",
      passed: false,
      detail: `the offsets look like ${best.unit}, not the declared ${declared}: ${best.count} span(s) sit on a probe value read as ${best.unit} and ${sitting} read as ${declared}; declare "${best.unit}" or convert the offsets`,
    };
  }
  return sitting === 0
    ? {
        name: "offsets",
        passed: null,
        detail: "not checked; no returned span sat on a probe value in any unit",
      }
    : {
        name: "offsets",
        passed: true,
        detail: `${sitting} span(s) sit on a probe value read as ${declared}`,
      };
}

function checkDeterminism(records: readonly ProbeRecord[]): DoctorCheck {
  const differing = records
    .filter(({ answers: [first, second] }) => {
      const a = first.ok ? JSON.stringify(first.result) : first.error;
      const b = second.ok ? JSON.stringify(second.result) : second.error;
      return first.ok !== second.ok || a !== b;
    })
    .map(({ probe: sent }) => sent.id);
  return differing.length === 0
    ? { name: "determinism", passed: true, detail: "every probe answered the same twice" }
    : {
        name: "determinism",
        passed: false,
        detail: `${differing.length} probe(s) answered differently the second time: ${differing.join(", ")}`,
      };
}

function checkLatency(records: readonly ProbeRecord[]): DoctorCheck {
  const timed = records
    .map(({ probe: sent, answers }) => ({
      id: sent.id,
      ms: Math.max(answers[0].ms, answers[1].ms),
    }))
    .sort((a, b) => a.ms - b.ms);
  const median = timed[Math.ceil(timed.length / 2) - 1];
  const slowest = timed[timed.length - 1];
  return {
    name: "latency",
    passed: null,
    detail:
      median === undefined || slowest === undefined
        ? "no probe was sent"
        : `median ${median.ms.toFixed(1)} ms, slowest ${slowest.ms.toFixed(1)} ms (${slowest.id})`,
  };
}

/** Reads the answers to the probes. `ready` is what the redactor declared at the handshake. */
export function diagnose(ready: RedactorReady, records: readonly ProbeRecord[]): DoctorReport {
  const checks: DoctorCheck[] = [
    {
      name: "handshake",
      passed: true,
      detail: `name ${ready.name}, ${ready.version === null ? "no version declared" : `version ${ready.version}`}, offsets ${ready.offsets}, mode ${modeOf(records)}`,
    },
    checkResults(records, ready.offsets),
    checkOffsets(records, ready.offsets),
    checkDeterminism(records),
    checkLatency(records),
  ];
  return {
    redactor: { ...ready, mode: modeOf(records) },
    checks,
    passed: checks.every((check) => check.passed !== false),
  };
}

/** One line per check, in words: `name: PASS; detail`, `name: FAIL; detail` or `name: detail`. */
export function doctorLines(report: DoctorReport): string[] {
  return [
    ...report.checks.map(({ name, passed, detail }) =>
      passed === null ? `${name}: ${detail}` : `${name}: ${passed ? "PASS" : "FAIL"}; ${detail}`,
    ),
    `verdict: ${report.passed ? "PASS" : "FAIL"}`,
  ];
}

function verdict(passed: boolean): "PASS" | "FAIL" {
  return passed ? "PASS" : "FAIL";
}

/**
 * Everything {@link doctorLines} shows, as JSON: two spaces, LF. A check that judges
 * nothing has the status `INFO`.
 */
export function doctorJson(report: DoctorReport): string {
  const { name, version, offsets, mode } = report.redactor;
  const ordered = {
    format: DOCTOR_FORMAT,
    verdict: verdict(report.passed),
    redactor: { name, version, offsets, mode },
    checks: report.checks.map((check) => ({
      name: check.name,
      status: check.passed === null ? "INFO" : verdict(check.passed),
      detail: check.detail,
    })),
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}
