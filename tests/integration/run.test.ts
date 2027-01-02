// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { Report } from "../../src/domain/report.js";
import { cli, double, fixture, inlineScript, NODE_EXAMPLE } from "../support/cli.js";

// `run` and `bench` against real child processes: the example redactor and the doubles
// in tests/fixtures/redactors/. Built-in redactors and adapter modules run inline here;
// tests/e2e/ runs them in the worker thread.

const CORPUS = ["--corpus", fixture("corpus-handmade")];
const temp = mkdtempSync(join(tmpdir(), "redact-bench-run-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

let counter = 0;
function outDir(): string {
  counter += 1;
  return join(temp, `out-${counter}`);
}

interface RunJson {
  redactor: {
    name: string;
    version: string | null;
    kind: string;
    options: object;
    offsets: string;
    mode: string;
  };
  documents: number;
  errors: number;
  timing: { totalMs: number; p50Ms: number; p95Ms: number };
  environment: { node: string; platform: string; arch: string };
  startedAt: string;
}

function runJson(dir: string): RunJson {
  return JSON.parse(readFileSync(join(dir, "run.json"), "utf8")) as RunJson;
}

function predictions(dir: string): string {
  return readFileSync(join(dir, "predictions.jsonl"), "utf8");
}

function lines(dir: string): Record<string, unknown>[] {
  return predictions(dir)
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

async function run(redactor: readonly string[], ...more: string[]) {
  const out = outDir();
  const result = await cli(["run", ...CORPUS, "--out", out, ...more, ...redactor]);
  return { ...result, out };
}

describe("run, with the example redactor", () => {
  it("writes the run directory and exits 0", async () => {
    // Act
    const { code, stdout, stderr, out } = await run(NODE_EXAMPLE);

    // Assert
    expect(stderr).toBe("");
    expect(code).toBe(0);
    expect(stdout).toBe(
      [
        `run: ${out}`,
        "corpus: corpus-handmade",
        "redactor: node-regex",
        "redactor version: 1.0.0",
        "mode: spans",
        "documents: 5",
        "errors: 0",
        "",
      ].join("\n"),
    );
    expect(readdirSync(out).sort()).toEqual(["predictions.jsonl", "run.json"]);
  });

  it("writes predictions in code points, the same bytes as the golden", async () => {
    // Act
    const { out } = await run(NODE_EXAMPLE);

    // Assert: the example answers in UTF-16 units, and letter-000001 starts with U+1F600.
    expect(lines(out)[0]).toEqual({
      id: "letter-000001",
      spans: [{ start: 6, end: 17, label: "US_SSN" }],
    });
    expect(predictions(out)).not.toContain("\r");
    await expect(predictions(out)).toMatchFileSnapshot(
      fixture("goldens/node-regex.predictions.jsonl"),
    );
  });

  it("writes the same predictions on a second run", async () => {
    // Act
    const first = await run(NODE_EXAMPLE);
    const second = await run(NODE_EXAMPLE);

    // Assert
    expect(predictions(second.out)).toBe(predictions(first.out));
  });

  it("records the redactor, the counts, the timing and the environment in run.json", async () => {
    // Act
    const { out } = await run(NODE_EXAMPLE);
    const written = runJson(out);

    // Assert
    expect(written).toMatchObject({
      format: 1,
      corpus: {
        name: "corpus-handmade",
        digest: "sha256:6de14b7a90e56e3631a6a3971ef343db06c40678e999957a8efdc51ed0109913",
      },
      redactor: {
        name: "node-regex",
        version: "1.0.0",
        kind: "command",
        options: {},
        offsets: "utf16",
        mode: "spans",
      },
      documents: 5,
      errors: 0,
      environment: { node: process.versions.node, platform: process.platform, arch: process.arch },
    });
    expect(written.startedAt).toMatch(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z$/);
    expect(written.timing.p50Ms).toBeLessThanOrEqual(written.timing.p95Ms);
    expect(written.timing.p95Ms).toBeLessThanOrEqual(written.timing.totalMs);
  });

  it("writes a run that score reads", async () => {
    // Arrange
    const { out } = await run(NODE_EXAMPLE);

    // Act
    const scored = await cli(["score", ...CORPUS, "--run", out, "--format", "json"]);

    // Assert
    expect(scored.code).toBe(0);
    expect((JSON.parse(scored.stdout) as Report).summary).toMatchObject({
      entities: 11,
      redacted: 3,
      recall: 0.2727,
      precision: 1,
      errors: 0,
    });
  });
});

describe("bench", () => {
  it("writes the run and the report, prints what score prints, and exits 0", async () => {
    // Arrange
    const out = outDir();

    // Act
    const benched = await cli(["bench", ...CORPUS, "--out", out, ...NODE_EXAMPLE]);
    const scored = await cli(["score", ...CORPUS, "--run", out]);

    // Assert
    expect(benched.stderr).toBe("");
    expect(benched.code).toBe(0);
    expect(readdirSync(out).sort()).toEqual([
      "predictions.jsonl",
      "report.json",
      "report.md",
      "run.json",
    ]);
    expect(benched.stdout).toBe(scored.stdout);
    expect(benched.stdout).toMatch(/^verdict: PASS\nredactor: node-regex 1\.0\.0\n/);
  });

  it("prints report.json with --format json, the same bytes as the file", async () => {
    // Arrange
    const out = outDir();

    // Act
    const benched = await cli([
      "bench",
      ...CORPUS,
      "--out",
      out,
      "--format",
      "json",
      ...NODE_EXAMPLE,
    ]);

    // Assert
    expect(benched.stdout).toBe(readFileSync(join(out, "report.json"), "utf8"));
  });

  it("exits 1 when the gate fails, and still writes everything", async () => {
    // Arrange
    const out = outDir();

    // Act
    const benched = await cli([
      "bench",
      ...CORPUS,
      "--out",
      out,
      "--min-recall",
      "0.5",
      ...NODE_EXAMPLE,
    ]);

    // Assert
    expect(benched.code).toBe(1);
    expect(benched.stdout).toMatch(/^verdict: FAIL\n/);
    expect(benched.stdout).toContain("gate recall: FAIL; required 50.0%, actual 27.3%\n");
    expect(readdirSync(out).sort()).toEqual([
      "predictions.jsonl",
      "report.json",
      "report.md",
      "run.json",
    ]);
  });

  it("scores only the types in --types", async () => {
    // Act
    const benched = await cli([
      "bench",
      ...CORPUS,
      "--out",
      outDir(),
      "--format",
      "json",
      "--types",
      "US_SSN",
      ...NODE_EXAMPLE,
    ]);

    // Assert
    const report = JSON.parse(benched.stdout) as Report;
    expect(report.scope.types).toEqual(["US_SSN"]);
    expect(report.summary).toMatchObject({ entities: 4, redacted: 2, recall: 0.5 });
  });

  it("replaces what an earlier bench left in the directory", async () => {
    // Arrange
    const out = outDir();
    await cli(["bench", ...CORPUS, "--out", out, ...NODE_EXAMPLE]);

    // Act
    const again = await cli(["bench", ...CORPUS, "--out", out, "--redactor", "noop"]);

    // Assert
    expect(again.code).toBe(0);
    expect(runJson(out).redactor.name).toBe("noop");
    expect(JSON.parse(readFileSync(join(out, "report.json"), "utf8")).redactor.name).toBe("noop");
  });

  it("removes the report of an earlier bench when run writes a new run there", async () => {
    // Arrange
    const out = outDir();
    await cli(["bench", ...CORPUS, "--out", out, ...NODE_EXAMPLE]);
    writeFileSync(join(out, "notes.txt"), "kept\n");

    // Act
    const again = await cli(["run", ...CORPUS, "--out", out, "--redactor", "noop"]);

    // Assert
    expect(again.code).toBe(0);
    expect(readdirSync(out).sort()).toEqual(["notes.txt", "predictions.jsonl", "run.json"]);
  });

  it("leaves no report beside a new run when bench cannot score it", async () => {
    // Arrange
    const out = outDir();
    await cli(["bench", ...CORPUS, "--out", out, ...NODE_EXAMPLE]);

    // Act: the type is not in the corpus, so the run is written and scoring exits 2.
    const again = await cli([
      "bench",
      ...CORPUS,
      "--out",
      out,
      "--types",
      "IBAN",
      "--redactor",
      "noop",
    ]);

    // Assert
    expect(again.code).toBe(2);
    expect(readdirSync(out).sort()).toEqual(["predictions.jsonl", "run.json"]);
    expect(runJson(out).redactor.name).toBe("noop");
  });

  it("keeps the earlier run and report when the new run cannot start", async () => {
    // Arrange
    const out = outDir();
    await cli(["bench", ...CORPUS, "--out", out, ...NODE_EXAMPLE]);

    // Act
    const again = await cli(["bench", ...CORPUS, "--out", out, "--redactor", "nope"]);

    // Assert
    expect(again.code).toBe(2);
    expect(readdirSync(out).sort()).toEqual([
      "predictions.jsonl",
      "report.json",
      "report.md",
      "run.json",
    ]);
    expect(runJson(out).redactor.name).toBe("node-regex");
  });

  it.each([
    { name: "noop", recall: 0, overRedaction: 0 },
    { name: "redact-all", recall: 1, overRedaction: 1 },
  ])(
    "gives $name recall $recall and over-redaction $overRedaction",
    async ({ name, recall, overRedaction }) => {
      // Act
      const benched = await cli([
        "bench",
        ...CORPUS,
        "--out",
        outDir(),
        "--format",
        "json",
        "--redactor",
        name,
      ]);

      // Assert
      const report = JSON.parse(benched.stdout) as Report;
      expect(benched.code).toBe(0);
      expect(report.summary).toMatchObject({ recall, overRedaction, errors: 0 });
      expect(report.redactor.name).toBe(name);
    },
  );

  it("puts regex-baseline between the floor and the ceiling", async () => {
    // Act
    const benched = await cli([
      "bench",
      ...CORPUS,
      "--out",
      outDir(),
      "--format",
      "json",
      "--redactor",
      "regex-baseline",
    ]);

    // Assert: no names, and neither value that noise broke.
    const report = JSON.parse(benched.stdout) as Report;
    expect(report.byType.PERSON?.recall).toBe(0);
    expect(report.byType.PHONE?.recall).toBe(1);
    expect(report.summary.recall).toBeGreaterThan(0);
    expect(report.summary.recall).toBeLessThan(1);
    expect(report.summary.decoyHits).toBeGreaterThan(0);
  });
});

describe("run, in each result mode", () => {
  it.each([
    { answers: "redacted", mode: "redacted" },
    { answers: "masked", mode: "masked" },
    { answers: "mixed", mode: "mixed" },
    { answers: "diff", mode: "diff" },
    { answers: "some-diff", mode: "diff" },
  ])(
    "records mode $mode for $answers answers, and the spans it recovered",
    async ({ answers, mode }) => {
      // Act
      const answered = await run(double("modes", answers));
      const asSpans = await run(
        double("crashes-on-third"),
        "--corpus",
        fixture("corpus-spec-example"),
      );

      // Assert
      expect(answered.code).toBe(0);
      expect(runJson(answered.out)).toMatchObject({
        errors: 0,
        redactor: { mode, offsets: "codepoint" },
      });
      expect(lines(answered.out)[0]).toEqual({
        id: "letter-000001",
        spans: [{ start: 6, end: 17 }],
      });
      expect(lines(answered.out)[2]).toEqual({
        id: "intake-000003.clean",
        spans: [{ start: 47, end: 58 }],
      });
      expect(asSpans.code).toBe(0);
    },
  );

  it("recovers the same spans from redacted, masked and spans answers", async () => {
    // Act
    const redacted = await run(double("modes", "redacted"));
    const masked = await run(double("modes", "masked"));
    const spans = await run(double("nondeterministic"), "--corpus", fixture("corpus-handmade"));

    // Assert: the spans double drops a span on every second request, so compare the rest.
    expect(predictions(masked.out)).toBe(predictions(redacted.out));
    expect(lines(spans.out)[0]).toEqual(lines(redacted.out)[0]);
    expect(lines(spans.out)[2]).toEqual(lines(redacted.out)[2]);
  });

  it("scores an adapter module that cannot set a sentinel through the diff", async () => {
    // Act
    const { code, out } = await run(["--adapter", fixture("redactors/no-sentinel-adapter.mjs")]);

    // Assert
    expect(code).toBe(0);
    expect(runJson(out)).toMatchObject({ errors: 0, redactor: { kind: "adapter", mode: "diff" } });
    expect(lines(out)[0]).toEqual({ id: "letter-000001", spans: [{ start: 6, end: 17 }] });
  });

  it("runs an adapter module, and records it as an adapter", async () => {
    // Act
    const { code, out } = await run(["--adapter", fixture("redactors/plain-adapter.mjs")]);

    // Assert
    expect(code).toBe(0);
    expect(runJson(out).redactor).toEqual({
      name: "plain-adapter",
      version: null,
      kind: "adapter",
      options: {},
      offsets: "utf16",
      mode: "masked",
    });
    expect(lines(out)[0]).toEqual({
      id: "letter-000001",
      spans: [
        { start: 6, end: 9 },
        { start: 10, end: 12 },
        { start: 13, end: 17 },
      ],
    });
  });

  it("hands --opt values to an adapter that is a function, and records them", async () => {
    // Act: the marker is in no document, so the adapter answers every one.
    const { code, out } = await run([
      "--adapter",
      fixture("redactors/sync-hang-adapter.mjs"),
      "--opt",
      "contains=no such text",
      "--opt",
      "level=3",
    ]);

    // Assert
    expect(code).toBe(0);
    expect(runJson(out).redactor).toMatchObject({
      name: "sync-hang-adapter",
      kind: "adapter",
      options: { contains: "no such text", level: 3 },
    });
  });
});

describe("run, when documents end in an error", () => {
  it("records timeout for the documents a redactor hangs on, and still finishes", async () => {
    // Act
    const { code, stdout, out } = await run(double("hangs", "intake-000003"), "--timeout", "1");

    // Assert
    expect(code).toBe(0);
    expect(stdout).toContain("documents: 5\nerrors: 2\n");
    expect(lines(out)).toEqual([
      { id: "letter-000001", spans: [] },
      { id: "intake-000002", spans: [] },
      {
        id: "intake-000003.clean",
        error: "timeout",
        message: "No result arrived within 1 second.",
      },
      {
        id: "intake-000003.noisy",
        error: "timeout",
        message: "No result arrived within 1 second.",
      },
      { id: "statement-000004", spans: [] },
    ]);
  });

  it("exits 2 on a fourth restart, and writes no run", async () => {
    // Act
    const { code, stdout, stderr, out } = await run(double("hangs"), "--timeout", "0.2");

    // Assert
    expect(code).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toBe(
      'The redactor "hangs" needed a fourth restart in one run: 4 documents ended in a timeout, a crash or a protocol error; fix the redactor and run again.\n',
    );
    expect(() => readdirSync(out)).toThrow();
  });

  it("records crashed for the document a redactor dies on, and starts it again", async () => {
    // Act
    const { code, out } = await run(double("crashes-on-third"));

    // Assert
    expect(code).toBe(0);
    expect(lines(out).map((line) => line.error ?? "spans")).toEqual([
      "spans",
      "spans",
      "crashed",
      "spans",
      "spans",
    ]);
    expect(lines(out)[2]).toEqual({
      id: "intake-000003.clean",
      error: "crashed",
      message: "The redactor exited with code 3 before answering.",
    });
  });

  it("records protocol for a line on stdout that is not JSON, and starts the redactor again", async () => {
    // Act
    const { code, out } = await run(double("garbage"));

    // Assert: after the restart the double is on its second document again at the fourth.
    expect(code).toBe(0);
    expect(lines(out).map((line) => line.error ?? "spans")).toEqual([
      "spans",
      "protocol",
      "spans",
      "protocol",
      "spans",
    ]);
    expect(lines(out)[1]?.message).toBe("The redactor sent a line that is not a JSON object.");
    expect(runJson(out).errors).toBe(2);
  });

  it("records redactor-error, protocol and malformed-span, each for its own document", async () => {
    // Act
    const { code, stderr, out } = await run(
      double("refuses", "intake-000002", "intake-000003.clean", "statement"),
    );

    // Assert
    expect(code).toBe(0);
    expect(lines(out)).toEqual([
      { id: "letter-000001", spans: [] },
      {
        id: "intake-000002",
        error: "redactor-error",
        message: "The redactor answered this document with an error.",
      },
      {
        id: "intake-000003.clean",
        error: "protocol",
        message:
          'The result carries several of "spans", "redacted" and "masked"; it must carry exactly one.',
      },
      { id: "intake-000003.noisy", spans: [] },
      {
        id: "statement-000004",
        error: "malformed-span",
        message: 'Span 1 ends before it starts, read in the declared unit "codepoint".',
      },
    ]);
    expect(stderr).toBe('Document "intake-000002": the redactor said: out of memory\n');
  });

  it("says none for the mode when every document errored", async () => {
    // Act
    const { out } = await run(double("refuses", ""));

    // Assert
    expect(runJson(out)).toMatchObject({ documents: 5, errors: 5, redactor: { mode: "none" } });
  });

  it("fails the gate of bench on any error, unless --max-errors allows it", async () => {
    // Arrange
    const hanging = double("hangs", "intake-000003");

    // Act
    const strict = await cli(["bench", ...CORPUS, "--out", outDir(), "--timeout", "1", ...hanging]);
    const lenient = await cli([
      "bench",
      ...CORPUS,
      "--out",
      outDir(),
      "--timeout",
      "1",
      "--max-errors",
      "2",
      ...hanging,
    ]);

    // Assert
    expect(strict.code).toBe(1);
    expect(strict.stdout).toContain("gate errors: FAIL; required 0, actual 2\n");
    expect(lenient.code).toBe(0);
  });
});

describe("run, when the redactor cannot start", () => {
  it.each([
    {
      name: "a program that does not exist",
      redactor: ["--", "redact-bench-no-such-program"],
      says: /^The redactor command "redact-bench-no-such-program" cannot be used: it could not be started \(ENOENT\); check that the program is installed and on the PATH\./,
    },
    {
      name: "another protocol version",
      redactor: inlineScript(
        `console.log(JSON.stringify({type:"ready",protocol:2,name:"my-redactor",offsets:"utf8"}));setInterval(()=>{},1000)`,
      ),
      says: /cannot be used: its "ready" message has "protocol" 2; this version of redact-bench speaks protocol 1\.\n$/,
    },
    {
      name: "no offsets in ready",
      redactor: inlineScript(
        `console.log(JSON.stringify({type:"ready",protocol:1,name:"my-redactor"}));setInterval(()=>{},1000)`,
      ),
      says: /must declare "offsets" as "codepoint", "utf16" or "utf8"; there is no default\.\n$/,
    },
    {
      name: "a log line on stdout before ready",
      redactor: inlineScript(`console.log("loading model");setInterval(()=>{},1000)`),
      says: /its first line on stdout was not a "ready" message; stdout carries protocol messages only, so send logs to stderr\.\n$/,
    },
    {
      name: "a process that exits at once",
      redactor: inlineScript("process.exit(4)"),
      says: /cannot be used: it ended before it sent "ready"\. The redactor exited with code 4 before answering\.\n$/,
    },
  ])("exits 2 for $name", async ({ redactor, says }) => {
    // Act
    const { code, stdout, stderr, out } = await run(redactor);

    // Assert
    expect(code).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toMatch(says);
    expect(() => readdirSync(out)).toThrow();
  });

  it("exits 2 when ready does not arrive within --startup-timeout", async () => {
    // Act
    const { code, stderr } = await run(
      inlineScript("setInterval(()=>{},1000)"),
      "--startup-timeout",
      "0.3",
    );

    // Assert
    expect(code).toBe(2);
    expect(stderr).toBe(
      "The redactor was not ready within 0.3 seconds; check that it starts, or raise --startup-timeout.\n",
    );
  });

  it.each([
    {
      name: "an unknown built-in",
      redactor: ["--redactor", "nope"],
      says: '"nope" is not a built-in redactor.',
    },
    {
      name: "an unknown option",
      redactor: ["--redactor", "noop", "--opt", "level=3"],
      says: 'The redactor "noop" has no option "level"; it takes no options.',
    },
    {
      name: "an adapter file that does not exist",
      redactor: ["--adapter", fixture("redactors/no-such-adapter.mjs")],
      says: "could not be loaded",
    },
    {
      name: "an adapter module that exports no redactor",
      redactor: ["--adapter", fixture("redactors/protocol.mjs")],
      says: 'must be an object with a "redact" function.',
    },
  ])("exits 2 for $name", async ({ redactor, says }) => {
    // Act
    const { code, stdout, stderr } = await run(redactor);

    // Assert
    expect(code).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toContain(says);
  });
});

describe("run and bench, usage", () => {
  it.each([
    {
      name: "run without a redactor",
      argv: ["run", ...CORPUS, "--out", "x"],
      says: "No redactor was given",
    },
    {
      name: "run without --out",
      argv: ["run", ...CORPUS, "--redactor", "noop"],
      says: 'No output directory was given; pass --out, or set "out" in the config.',
    },
    {
      name: "run without --corpus",
      argv: ["run", "--out", "x", "--redactor", "noop"],
      says: 'No corpus was given; pass --corpus, or set "corpus" in the config.',
    },
    {
      name: "run with a gate flag",
      argv: ["run", ...CORPUS, "--out", "x", "--redactor", "noop", "--min-recall", "1"],
      says: '"--min-recall" is not a flag of this command.',
    },
    {
      name: "bench with two redactors",
      argv: ["bench", ...CORPUS, "--redactor", "noop", "--adapter", "a.mjs"],
      says: "More than one redactor was given",
    },
    {
      name: "bench with an unknown format",
      argv: ["bench", ...CORPUS, "--redactor", "noop", "--format", "yaml"],
      says: "--format must be one of: text, json, markdown.",
    },
    {
      name: "bench with a bad threshold",
      argv: ["bench", ...CORPUS, "--redactor", "noop", "--min-recall", "95"],
      says: "--min-recall must be a number from 0 to 1",
    },
  ])("exits 2 for $name, with the usage line", async ({ argv, says }) => {
    // Act
    const result = await cli(argv);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(says);
    expect(result.stderr).toContain(`Usage: redact-bench ${argv[0]} --corpus C`);
  });

  it.each([
    {
      flag: "--baseline",
      value: fixture("runs/handmade-all/run.json"),
      says: "run.json is not a baseline this version reads",
    },
    {
      flag: "--config",
      value: "no-such-file",
      says: "Cannot read the config no-such-file: there is no such file; check the path given to --config.",
    },
    {
      flag: "--max-leaks",
      value: "many",
      says: "--max-leaks must be a whole number, zero or more.",
    },
  ])(
    "exits 2 for bench with a bad $flag, before the redactor starts",
    async ({ flag, value, says }) => {
      // Act
      const result = await cli([
        "bench",
        ...CORPUS,
        "--out",
        outDir(),
        flag,
        value,
        "--",
        "redact-bench-no-such-program",
      ]);

      // Assert: a redactor that could not start would give another message.
      expect(result.code).toBe(2);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain(says);
    },
  );

  it("writes the run and the report before it exits 2 on a baseline that is not recorded yet", async () => {
    // Arrange
    const out = outDir();
    const baseline = join(outDir(), "baseline.json");
    const bench = ["bench", ...CORPUS, "--out", out, "--baseline", baseline, ...NODE_EXAMPLE];

    // Act: the first bench says how to record the baseline, and that command works.
    const first = await cli(bench);
    const recorded = await cli([
      "baseline",
      "--report",
      join(out, "report.json"),
      "--out",
      baseline,
    ]);
    const second = await cli(bench);

    // Assert
    expect(first.code).toBe(2);
    expect(first.stdout).toBe("");
    expect(first.stderr).toBe(
      `The baseline ${baseline} does not exist, so the gate has nothing to compare with; the report is written, so record it with "redact-bench baseline --report ${out}/report.json --out ${baseline}".\n`,
    );
    expect(recorded.code).toBe(0);
    expect(second.code).toBe(0);
    expect(second.stderr).toBe("");
    expect(readdirSync(out).sort()).toEqual([
      "predictions.jsonl",
      "report.json",
      "report.md",
      "run.json",
    ]);
  });

  it("exits 2 on an invalid corpus before it starts the redactor", async () => {
    // Act: a redactor that could not start would give another message.
    const result = await cli([
      "run",
      "--corpus",
      fixture("invalid/mention"),
      "--out",
      outDir(),
      "--",
      "redact-bench-no-such-program",
    ]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stderr).toMatch(/^Document "intake-000003": entity "e1" has a "mention"/);
  });

  it("exits 2 on a type the corpus does not have, after the run is written", async () => {
    // Arrange
    const out = outDir();

    // Act
    const result = await cli([
      "bench",
      ...CORPUS,
      "--out",
      out,
      "--types",
      "IBAN",
      "--redactor",
      "noop",
    ]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stderr).toContain("IBAN");
    expect(readdirSync(out).sort()).toEqual(["predictions.jsonl", "run.json"]);
  });
});
