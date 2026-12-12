// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { Report } from "../../src/domain/report.js";
import { cli, fixture, NODE_EXAMPLE } from "../support/cli.js";

// The config file, the gate it holds, and the baseline ratchet (docs/reference/gate.md), through the CLI
// on the real file system.

const HANDMADE = ["--corpus", fixture("corpus-handmade")];
const MIXED = [...HANDMADE, "--run", fixture("runs/handmade-mixed")];
const ALL = [...HANDMADE, "--run", fixture("runs/handmade-all")];

const temp = mkdtempSync(join(tmpdir(), "redact-bench-gate-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

let counter = 0;
function place(name: string): string {
  counter += 1;
  return join(temp, `${counter}-${name}`);
}

function configFile(config: unknown): string {
  const path = place("redact-bench.config.json");
  writeFileSync(path, typeof config === "string" ? config : JSON.stringify(config));
  return path;
}

describe("the examples of docs/reference/gate.md", () => {
  const section = readFileSync(new URL("../../docs/reference/gate.md", import.meta.url), "utf8");
  const blocks = [...section.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => match[1] ?? "");
  const fixtureJson = (path: string) => JSON.parse(readFileSync(fixture(path), "utf8"));

  it("are the config and the baseline in the fixtures", () => {
    // Act
    const [config, baseline] = blocks.map((block) => JSON.parse(block));

    // Assert: the page elides the digest, and the fixture fills it in.
    expect(blocks).toHaveLength(2);
    expect(config).toEqual(fixtureJson("config/spec-example.config.json"));
    expect(baseline.corpus.digest).toBe("sha256:...");
    expect({
      ...baseline,
      corpus: fixtureJson("baseline/spec-example.baseline.json").corpus,
    }).toEqual(fixtureJson("baseline/spec-example.baseline.json"));
  });
});

describe("the config file", () => {
  it("runs bench end to end with nothing but a config, and exits by its gate", async () => {
    // Arrange
    const out = place("out");
    const config = {
      corpus: fixture("corpus-handmade"),
      redactor: { command: NODE_EXAMPLE.slice(1) },
      out,
      scope: { types: ["PHONE", "US_SSN"] },
      gate: { recall: { min: 0.5, byType: { PHONE: 1 } }, precision: { min: 0.5 } },
    };

    // Act
    const passed = await cli(["bench", "--config", configFile(config)]);
    const failed = await cli([
      "bench",
      "--config",
      configFile({ ...config, gate: { recall: { byType: { US_SSN: 1 } } } }),
    ]);

    // Assert
    expect(passed.stderr).toBe("");
    expect(passed.code).toBe(0);
    expect(passed.stdout).toMatch(/^verdict: PASS\nredactor: node-regex 1\.0\.0\n/);
    expect(passed.stdout).toContain("types: PHONE, US_SSN\n");
    expect(JSON.parse(readFileSync(join(out, "report.json"), "utf8")).scope.types).toEqual([
      "PHONE",
      "US_SSN",
    ]);
    expect(failed.code).toBe(1);
    expect(failed.stdout).toContain(
      "gate recall.byType.US_SSN: FAIL; required 100.0%, actual 50.0%\n",
    );
  });

  it("gives way to each flag that is given", async () => {
    // Arrange: the config asks for more than this run has, on two types.
    const config = configFile({
      corpus: fixture("corpus-spec-example"),
      scope: { types: ["PERSON", "US_SSN"] },
      gate: { recall: { min: 1, byType: { PERSON: 1 } }, precision: { min: 1 }, maxErrors: 0 },
    });
    const run = ["--run", fixture("runs/handmade-mixed"), "--format", "json"];

    // Act
    const configured = await cli(["score", "--config", config, ...run, ...HANDMADE]);
    const overridden = await cli([
      "score",
      "--config",
      config,
      ...run,
      ...HANDMADE,
      "--types",
      "PERSON,CREDIT_CARD",
      "--min-recall",
      "0.5",
      "--min-precision",
      "0.5",
      "--max-errors",
      "1",
    ]);

    // Assert: --corpus replaced the config's corpus in both.
    const before = JSON.parse(configured.stdout) as Report;
    const after = JSON.parse(overridden.stdout) as Report;
    expect(before.corpus.name).toBe("corpus-handmade");
    expect(before.scope.types).toEqual(["PERSON", "US_SSN"]);
    expect(before.gate.failures.map((failure) => failure.check)).toEqual([
      "recall",
      "recall.byType.PERSON",
      "precision",
      "errors",
    ]);
    expect(after.scope.types).toEqual(["CREDIT_CARD", "PERSON"]);
    // The per-type threshold has no flag, so it still comes from the config.
    expect(after.gate.failures).toEqual([
      { check: "recall.byType.PERSON", required: 1, actual: 0.5 },
    ]);
    expect(overridden.code).toBe(1);
  });

  it("lays --opt over the options the config gives an adapter, and a redactor flag replaces it", async () => {
    // Arrange: the marker is in no document, so the adapter answers every one.
    const out = place("out");
    const config = configFile({
      corpus: fixture("corpus-handmade"),
      redactor: {
        adapter: fixture("redactors/sync-hang-adapter.mjs"),
        options: { contains: "no such text", level: 3 },
      },
      out,
    });
    const recorded = () => JSON.parse(readFileSync(join(out, "run.json"), "utf8")).redactor;

    // Act
    const configured = await cli(["run", "--config", config]);
    const first = recorded();
    const overridden = await cli(["run", "--config", config, "--opt", "level=5"]);
    const second = recorded();
    const replaced = await cli(["run", "--config", config, "--redactor", "noop"]);
    const third = recorded();

    // Assert
    expect([configured.code, overridden.code, replaced.code]).toEqual([0, 0, 0]);
    expect(first).toMatchObject({
      name: "sync-hang-adapter",
      kind: "adapter",
      options: { contains: "no such text", level: 3 },
    });
    expect(second.options).toEqual({ contains: "no such text", level: 5 });
    expect(third).toMatchObject({ name: "noop", kind: "builtin", options: {} });
  });

  it.each([
    {
      name: "a key it does not know",
      config: { gate: { recal: { min: 1 } } },
      says: /has a problem at "gate\.recal": it is not a config key; the keys of "gate" are recall, precision, overRedaction, decoyHitRate, maxErrors, baseline, tolerance\.\n$/,
    },
    {
      name: "a threshold that is not a ratio",
      config: { gate: { recall: { min: 95 } } },
      says: /has a problem at "gate\.recall\.min": it must be a number from 0 to 1, such as 0\.95\.\n$/,
    },
    {
      name: "text that is not JSON",
      config: "{ corpus: us-medical-v1 }",
      says: /is not JSON; write it as a JSON object with the keys corpus, redactor, out, scope, gate, labels\.\n$/,
    },
    {
      name: "a threshold for a type that is not in scope",
      config: { gate: { recall: { byType: { IBAN: 1 } } } },
      says: /^The gate has a recall threshold for the type "IBAN", and no entity in scope has that type;/,
    },
  ])("exits 2 on $name, and names the file or the key", async ({ config, says }) => {
    // Arrange
    const path = configFile(config);

    // Act
    const result = await cli(["score", ...ALL, "--config", path]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(says);
  });

  it.each([
    { command: "generate", needs: ["--seed", "x", "--out", "unused"] },
    { command: "validate", needs: [] },
    { command: "run", needs: [] },
    { command: "score", needs: ["--run", "unused"] },
    { command: "bench", needs: [] },
    { command: "compare", needs: ["--run", "unused"] },
    { command: "baseline", needs: ["--report", "unused"] },
    { command: "doctor", needs: [] },
    { command: "explain", needs: ["--run", "unused", "--doc", "unused"] },
  ])(
    "is read by $command, which exits 2 when --config names no file",
    async ({ command, needs }) => {
      // Arrange
      const missing = join(temp, "no-such-config.json");

      // Act
      const result = await cli([command, ...needs, "--config", missing]);

      // Assert
      expect(result).toEqual({
        code: 2,
        stdout: "",
        stderr: `Cannot read the config ${missing}: there is no such file; check the path given to --config.\n`,
      });
    },
  );

  it("gives validate and doctor what they need", async () => {
    // Arrange
    const config = configFile({
      corpus: fixture("corpus-handmade"),
      redactor: { builtin: "regex-baseline" },
    });

    // Act
    const validated = await cli(["validate", "--config", config]);
    const examined = await cli(["doctor", "--config", config]);

    // Assert
    expect(validated.code).toBe(0);
    expect(validated.stdout).toMatch(/^verdict: PASS\ncorpus: corpus-handmade\n/);
    expect(examined.code).toBe(0);
    expect(examined.stdout).toMatch(/^handshake: PASS; name regex-baseline/);
  });
});

describe("the baseline ratchet", () => {
  // The mixed run labels spans as docs/reference/labels.md does, and no map knows those labels.
  const unknownLabels =
    'note: 3 spans have labels the label map does not know: NAME (1), SSN (1), ZIP (1). Map them under "labels" in the config to count them.\n';

  it("records, notes an improvement, refuses a regression, and gives way to --allow-regression", async () => {
    // Arrange
    const baseline = place("baseline.json");
    const mixed = place("mixed");
    const all = place("all");
    const gated = ["--baseline", baseline, "--max-errors", "1"];

    // Act 1: record.
    await cli(["score", ...MIXED, "--out", mixed]);
    const recorded = await cli([
      "baseline",
      "--report",
      join(mixed, "report.json"),
      "--out",
      baseline,
    ]);
    const first = readFileSync(baseline, "utf8");
    // Act 2: the same run passes its own baseline, with no note.
    const same = await cli(["score", ...MIXED, ...gated]);
    // Act 3: a better run passes, and the note says how to lock it in.
    const better = await cli(["score", ...ALL, ...gated, "--out", all]);
    const locked = await cli(["baseline", "--report", join(all, "report.json"), "--out", baseline]);
    // Act 4: the first run is now a regression, for score and for baseline.
    const worse = await cli(["score", ...MIXED, ...gated]);
    const refused = await cli([
      "baseline",
      "--report",
      join(mixed, "report.json"),
      "--out",
      baseline,
    ]);
    const kept = readFileSync(baseline, "utf8");
    // Act 5: unless it is allowed.
    const allowed = await cli([
      "baseline",
      "--report",
      join(mixed, "report.json"),
      "--out",
      baseline,
      "--allow-regression",
    ]);

    // Assert 1
    expect(recorded).toEqual({
      code: 0,
      stderr: "",
      stdout: [
        `baseline: ${baseline}`,
        "status: recorded",
        "redactor: my-redactor",
        "corpus: corpus-handmade",
        "digest: sha256:6de14b7a",
        "types: CREDIT_CARD, PERSON, PHONE, US_SSN",
        "recall: 45.45%",
        "recall CREDIT_CARD: 50.00%",
        "recall PERSON: 50.00%",
        "recall PHONE: 0.00%",
        "recall US_SSN: 50.00%",
        "",
      ].join("\n"),
    });
    await expect(first).toMatchFileSnapshot(fixture("goldens/handmade-mixed.baseline.json"));
    // Assert 2
    expect(same.code).toBe(0);
    expect(same.stderr).toBe(unknownLabels);
    // Assert 3
    expect(better.code).toBe(0);
    expect(better.stdout).toMatch(/^verdict: PASS\n/);
    expect(better.stderr).toBe(
      [
        "note: recall is 100.00%, above its baseline of 45.45%.",
        "note: recall of CREDIT_CARD is 100.00%, above its baseline of 50.00%.",
        "note: recall of PERSON is 100.00%, above its baseline of 50.00%.",
        "note: recall of PHONE is 100.00%, above its baseline of 0.00%.",
        "note: recall of US_SSN is 100.00%, above its baseline of 50.00%.",
        `note: to lock them in, run "redact-bench baseline --report ${all}/report.json --out ${baseline}".`,
        "",
      ].join("\n"),
    );
    expect(locked.code).toBe(0);
    expect(locked.stdout).toContain("status: replaced\n");
    expect(locked.stdout).toContain("recall: 100.00%\n");
    // Assert 4
    expect(worse.code).toBe(1);
    expect(worse.stderr).toBe(unknownLabels);
    expect(worse.stdout).toContain(
      [
        "gate: FAIL",
        "gate baseline.recall: FAIL; required 100.0%, actual 45.5%",
        "gate baseline.recall.byType.CREDIT_CARD: FAIL; required 100.0%, actual 50.0%",
        "gate baseline.recall.byType.PERSON: FAIL; required 100.0%, actual 50.0%",
        "gate baseline.recall.byType.PHONE: FAIL; required 100.0%, actual 0.0%",
        "gate baseline.recall.byType.US_SSN: FAIL; required 100.0%, actual 50.0%",
        "",
      ].join("\n"),
    );
    expect(refused).toEqual({
      code: 1,
      stderr: "",
      stdout: [
        `baseline: ${baseline}`,
        "status: not recorded; 5 numbers would go down",
        "recall: recorded 100.00%, this report 45.45%",
        "recall CREDIT_CARD: recorded 100.00%, this report 50.00%",
        "recall PERSON: recorded 100.00%, this report 50.00%",
        "recall PHONE: recorded 100.00%, this report 0.00%",
        "recall US_SSN: recorded 100.00%, this report 50.00%",
        "hint: pass --allow-regression to record it anyway",
        "",
      ].join("\n"),
    });
    expect(kept).not.toBe(first);
    // Assert 5
    expect(allowed.code).toBe(0);
    expect(allowed.stdout).toContain("status: replaced\n");
    expect(readFileSync(baseline, "utf8")).toBe(first);
  });

  it("takes the baseline and the tolerance from the config, in score and in bench", async () => {
    // Arrange: a baseline that asks for a little more than the example redactor gives.
    const baseline = place("baseline.json");
    const out = place("out");
    await cli(["bench", ...HANDMADE, "--out", out, ...NODE_EXAMPLE]);
    await cli(["baseline", "--report", join(out, "report.json"), "--out", baseline]);
    const recorded = JSON.parse(readFileSync(baseline, "utf8"));
    recorded.recall.all = Math.round((recorded.recall.all + 0.02) * 1e4) / 1e4;
    writeFileSync(baseline, JSON.stringify(recorded));
    const config = (tolerance: number) =>
      configFile({
        corpus: fixture("corpus-handmade"),
        redactor: { command: NODE_EXAMPLE.slice(1) },
        out,
        gate: { baseline, tolerance },
      });

    // Act
    const strict = await cli(["bench", "--config", config(0), "--format", "json"]);
    const lenient = await cli([
      "score",
      "--config",
      config(0.02),
      "--run",
      out,
      "--format",
      "json",
    ]);

    // Assert
    expect(strict.code).toBe(1);
    expect((JSON.parse(strict.stdout) as Report).gate.failures).toEqual([
      { check: "baseline.recall", required: recorded.recall.all, actual: 0.2727 },
    ]);
    expect(lenient.code).toBe(0);
    expect((JSON.parse(lenient.stdout) as Report).gate).toEqual({ passed: true, failures: [] });
  });

  it("writes the baseline where the config says, and .redact-bench-baseline.json by default", async () => {
    // Arrange
    const named = place("named-baseline.json");
    const report = place("report");
    await cli(["score", ...ALL, "--out", report]);

    // Act
    const result = await cli([
      "baseline",
      "--report",
      join(report, "report.json"),
      "--config",
      configFile({ gate: { baseline: named } }),
    ]);

    // Assert
    expect(result.code).toBe(0);
    expect(result.stdout.startsWith(`baseline: ${named}\n`)).toBe(true);
    expect(JSON.parse(readFileSync(named, "utf8")).recall.all).toBe(1);
  });

  it.each([
    {
      name: "a baseline file that does not exist",
      args: [...ALL, "--baseline", "no-such-baseline.json"],
      says: /^The baseline no-such-baseline\.json does not exist, so the gate has nothing to compare with; write a report with --out DIR, then record it with "redact-bench baseline --report DIR\/report\.json --out no-such-baseline\.json"\.\n$/,
    },
    {
      name: "a baseline recorded on another corpus",
      args: [
        "--corpus",
        fixture("corpus-spec-example"),
        "--run",
        fixture("runs/spec-example-6-3"),
        "--baseline",
        fixture("goldens/handmade-mixed.baseline.json"),
      ],
      says: /^The baseline cannot be compared with this report: it was recorded on a corpus with digest sha256:6de14b7a, and the report is on sha256:1d802c11; record it again with /,
    },
    {
      name: "a baseline recorded with another scope",
      args: [
        ...ALL,
        "--types",
        "PERSON",
        "--baseline",
        fixture("goldens/handmade-mixed.baseline.json"),
      ],
      says: /^The baseline cannot be compared with this report: it was recorded with the scope CREDIT_CARD, PERSON, PHONE, US_SSN, and the report has the scope PERSON; record it again with /,
    },
    {
      name: "a baseline file that is not a baseline",
      args: [...ALL, "--baseline", fixture("runs/handmade-all/run.json")],
      says: /run\.json is not a baseline this version reads: its "scope" must hold "types"/,
    },
  ])("exits 2 for score on $name", async ({ args, says }) => {
    // Act
    const result = await cli(["score", ...args]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(says);
  });

  it.each([
    {
      name: "another corpus",
      report: [
        "--corpus",
        fixture("corpus-spec-example"),
        "--run",
        fixture("runs/spec-example-6-3"),
      ],
      says: /cannot be compared with this report: it was recorded on a corpus with digest sha256:6de14b7a, and the report is on sha256:1d802c11; pass --allow-regression to replace it\.\n$/,
    },
    {
      name: "another scope",
      report: [...ALL, "--types", "PERSON"],
      says: /it was recorded with the scope CREDIT_CARD, PERSON, PHONE, US_SSN, and the report has the scope PERSON; pass --allow-regression to replace it\.\n$/,
    },
  ])(
    "refuses to replace a baseline with a report on $name, and exits 2, unless it is allowed",
    async ({ report, says }) => {
      // Arrange
      const baseline = place("baseline.json");
      const dir = place("report");
      writeFileSync(baseline, readFileSync(fixture("goldens/handmade-mixed.baseline.json")));
      await cli(["score", ...report, "--out", dir]);
      const args = ["baseline", "--report", join(dir, "report.json"), "--out", baseline];

      // Act
      const refused = await cli(args);
      const allowed = await cli([...args, "--allow-regression"]);

      // Assert
      expect(refused.code).toBe(2);
      expect(refused.stdout).toBe("");
      expect(refused.stderr).toMatch(says);
      expect(allowed.code).toBe(0);
      expect(allowed.stdout).toContain("status: replaced\n");
    },
  );

  it.each([
    {
      name: "a report file that does not exist",
      report: () => join(temp, "no-such-report.json"),
      says: /^Cannot read .*no-such-report\.json: there is no such file; write a report with /,
    },
    {
      name: "a file that is not a report",
      report: () => fixture("runs/handmade-all/run.json"),
      says: /run\.json is not a report this version reads: its "scope" must hold "types"/,
    },
  ])("exits 2 for baseline on $name", async ({ report, says }) => {
    // Act
    const result = await cli(["baseline", "--report", report(), "--out", place("baseline.json")]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(says);
  });
});
