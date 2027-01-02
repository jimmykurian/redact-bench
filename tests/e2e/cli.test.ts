// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

// Runs the built CLI as a process, then installs the packed tarball into a temp project
// and runs it from there. `task test:e2e` builds and packs first.

const root = fileURLToPath(new URL("../../", import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  version: string;
};
const windows = process.platform === "win32";
const fixtures = join(root, "tests", "fixtures");
const specExample = [
  "--corpus",
  join(fixtures, "corpus-spec-example"),
  "--run",
  join(fixtures, "runs", "spec-example-6-3"),
];

function node(script: string, args: readonly string[], cwd: string) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const handmade = ["--corpus", join(fixtures, "corpus-handmade")];
// The spans of the scoring example carry labels that no map knows (docs/reference/labels.md).
const specExampleNote =
  'note: 3 spans have labels the label map does not know: NAME (1), SSN (1), ZIP (1). Map them under "labels" in the config to count them.\n';
const doubles = join(fixtures, "redactors");
const nodeExample = ["--", "node", join("examples", "node-regex", "redactor.mjs")];
// The Python example runs only where `python3` exists.
const python =
  spawnSync("python3", ["--version"], { encoding: "utf8" }).status === 0 ? "python3" : undefined;

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

function predictionLines(dir: string): Record<string, unknown>[] {
  return readFileSync(join(dir, "predictions.jsonl"), "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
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

  it("compares the fixture runs, the same bytes as the goldens in each format", () => {
    // Arrange
    const runs = ["handmade-none", "handmade-mixed", "handmade-all"].flatMap((name) => [
      "--run",
      join(fixtures, "runs", name),
    ]);

    for (const [format, extension] of [
      ["text", "txt"],
      ["markdown", "md"],
      ["json", "json"],
    ] as const) {
      // Act
      const result = node(cli, ["compare", ...handmade, ...runs, "--format", format], root);

      // Assert
      const golden = readFileSync(
        join(fixtures, "goldens", `handmade.compare.${extension}`),
        "utf8",
      );
      expect(result).toEqual({ status: 0, stdout: golden, stderr: "" });
    }
  });

  it("explains one document, the same bytes as the golden", () => {
    // Arrange
    const golden = readFileSync(join(fixtures, "goldens", "spec-example-6-3.explain.txt"), "utf8");

    // Act
    const result = node(cli, ["explain", ...specExample, "--doc", "intake-000003.noisy"], root);

    // Assert
    expect(result).toEqual({ status: 0, stdout: golden, stderr: "" });
  });

  it("prints the pull request summary with --format markdown, the same bytes as the golden", () => {
    // Arrange
    const golden = readFileSync(join(fixtures, "goldens", "spec-example-6-3.report.md"), "utf8");

    // Act
    const result = node(cli, ["score", ...specExample, "--format", "markdown"], root);

    // Assert
    expect(result).toEqual({ status: 0, stdout: golden, stderr: specExampleNote });
  });

  it("scores corpus-spec-example as docs/reference/scoring.md says, the same bytes as the golden", () => {
    // Arrange
    const golden = readFileSync(join(fixtures, "goldens", "spec-example-6-3.report.json"), "utf8");

    // Act
    const result = node(cli, ["score", ...specExample, "--format", "json"], root);

    // Assert
    expect(result).toEqual({ status: 0, stdout: golden, stderr: specExampleNote });
    expect(JSON.parse(result.stdout).summary).toMatchObject({
      recall: 0.3333,
      charRecall: 0.375,
      precision: 0.6,
      overRedaction: 0.2963,
      decoyHitRate: 0.5,
    });
  });

  it("exits 1 under --min-recall 0.5, with the failed check in the report", () => {
    // Arrange
    const golden = readFileSync(
      join(fixtures, "goldens", "spec-example-6-3.min-recall.report.json"),
      "utf8",
    );

    // Act
    const result = node(
      cli,
      ["score", ...specExample, "--format", "json", "--min-recall", "0.5"],
      root,
    );

    // Assert
    expect(result).toEqual({ status: 1, stdout: golden, stderr: specExampleNote });
    expect(JSON.parse(result.stdout).gate).toEqual({
      passed: false,
      failures: [{ check: "recall", required: 0.5, actual: 0.3333 }],
    });
  });

  it("validates a corpus, and exits 2 on an invalid one with the document and the rule", () => {
    // Act
    const valid = node(cli, ["validate", "--corpus", join(fixtures, "corpus-handmade")], root);
    const invalid = node(cli, ["validate", "--corpus", join(fixtures, "invalid", "mention")], root);

    // Assert
    expect(valid.status).toBe(0);
    expect(valid.stdout).toMatch(/^verdict: PASS\ncorpus: corpus-handmade\n/);
    expect(invalid.status).toBe(2);
    expect(invalid.stdout).toBe("");
    expect(invalid.stderr).toMatch(
      /^mention: Document "intake-000003": entity "e1" has a "mention"/,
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

describe("the built CLI, with redactors", () => {
  const cli = join(root, "dist", "cli", "main.js");
  const work = mkdtempSync(join(tmpdir(), "redact-bench-e2e-run-"));
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  it("benches the Node example into redact-bench-out/ in the current directory, and exits 0", () => {
    // Arrange: run from a copy of the example's folder.
    const cwd = mkdtempSync(join(work, "cwd-"));
    const example = join(root, "examples", "node-regex", "redactor.mjs");

    // Act
    const result = node(cli, ["bench", ...handmade, "--", "node", example], cwd);

    // Assert
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^verdict: PASS\nredactor: node-regex 1\.0\.0\n/);
    expect(readdirSync(join(cwd, "redact-bench-out")).sort()).toEqual([
      "predictions.jsonl",
      "report.json",
      "report.md",
      "run.json",
    ]);
    expect(readFileSync(join(cwd, "redact-bench-out", "predictions.jsonl"), "utf8")).toBe(
      readFileSync(join(fixtures, "goldens", "node-regex.predictions.jsonl"), "utf8"),
    );
  });

  it("runs bench with nothing but redact-bench.config.json in the current directory, and exits by its gate", () => {
    // Arrange
    const cwd = mkdtempSync(join(work, "cwd-"));
    const config = {
      corpus: join(fixtures, "corpus-handmade"),
      redactor: { command: ["node", join(root, "examples", "node-regex", "redactor.mjs")] },
      out: "results",
      gate: { recall: { min: 0.25 }, precision: { min: 0.5 } },
    };
    const write = (gate: object) =>
      writeFileSync(join(cwd, "redact-bench.config.json"), JSON.stringify({ ...config, gate }));

    // Act
    write(config.gate);
    const passed = node(cli, ["bench"], cwd);
    write({ ...config.gate, recall: { min: 0.25, byType: { US_SSN: 1 } } });
    const failed = node(cli, ["bench"], cwd);
    write({ recal: { min: 1 } });
    const broken = node(cli, ["bench"], cwd);

    // Assert
    expect(passed.stderr).toBe("");
    expect(passed.status).toBe(0);
    expect(passed.stdout).toMatch(/^verdict: PASS\nredactor: node-regex 1\.0\.0\n/);
    expect(readdirSync(join(cwd, "results")).sort()).toEqual([
      "predictions.jsonl",
      "report.json",
      "report.md",
      "run.json",
    ]);
    expect(failed.status).toBe(1);
    expect(failed.stdout).toContain(
      "gate recall.byType.US_SSN: FAIL; required 100.0%, actual 50.0%\n",
    );
    expect(broken.status).toBe(2);
    expect(broken.stdout).toBe("");
    expect(broken.stderr).toMatch(
      /^The config redact-bench\.config\.json has a problem at "gate\.recal": it is not a config key;/,
    );
  });

  it("works the ratchet in order: record, improve, regress, allow", () => {
    // Arrange
    const cwd = mkdtempSync(join(work, "cwd-"));
    const example = ["--", "node", join(root, "examples", "node-regex", "redactor.mjs")];
    const report = join("redact-bench-out", "report.json");
    writeFileSync(
      join(cwd, "redact-bench.config.json"),
      JSON.stringify({ corpus: join(fixtures, "corpus-handmade") }),
    );
    const gated = ["--baseline", ".redact-bench-baseline.json"];

    // Act 1: record what the example redactor scores.
    const first = node(cli, ["bench", ...example], cwd);
    const recorded = node(cli, ["baseline", "--report", report], cwd);
    // Act 2: a redactor that catches more passes, and the note says how to lock it in.
    const better = node(cli, ["bench", ...gated, "--redactor", "redact-all"], cwd);
    const locked = node(cli, ["baseline", "--report", report], cwd);
    // Act 3: the example redactor is now a regression, for bench and for baseline.
    const worse = node(cli, ["bench", ...gated, ...example], cwd);
    const refused = node(cli, ["baseline", "--report", report], cwd);
    // Act 4: unless it is allowed.
    const allowed = node(cli, ["baseline", "--report", report, "--allow-regression"], cwd);
    const again = node(cli, ["bench", ...gated, ...example], cwd);

    // Assert 1
    expect(first.status).toBe(0);
    expect(recorded.status).toBe(0);
    expect(recorded.stdout).toMatch(
      /^baseline: \.redact-bench-baseline\.json\nstatus: recorded\nredactor: node-regex\n/,
    );
    expect(recorded.stdout).toContain("recall: 27.27%\n");
    // Assert 2
    expect(better.status).toBe(0);
    expect(better.stderr).toContain("note: recall is 100.00%, above its baseline of 27.27%.\n");
    expect(better.stderr).toMatch(
      /note: to lock them in, run "redact-bench baseline --report redact-bench-out\/report\.json --out \.redact-bench-baseline\.json"\.\n$/,
    );
    expect(locked.stdout).toContain("status: replaced\n");
    // Assert 3
    expect(worse.status).toBe(1);
    expect(worse.stderr).toBe("");
    expect(worse.stdout).toContain("gate baseline.recall: FAIL; required 100.0%, actual 27.3%\n");
    expect(refused.status).toBe(1);
    expect(refused.stdout).toContain("status: not recorded; ");
    expect(refused.stdout).toContain("recall: recorded 100.00%, this report 27.27%\n");
    expect(refused.stdout).toContain("hint: pass --allow-regression to record it anyway\n");
    // Assert 4
    expect(allowed.status).toBe(0);
    expect(allowed.stdout).toContain("status: replaced\n");
    expect(again.status).toBe(0);
    expect(again.stderr).toBe("");
  });

  it("benches the example by the relative path the README gives", () => {
    // Act
    const result = node(
      cli,
      ["bench", ...handmade, "--out", join(work, "relative"), ...nodeExample],
      root,
    );

    // Assert
    expect(result.status).toBe(0);
    expect(readJson(join(work, "relative", "run.json")).redactor).toMatchObject({
      name: "node-regex",
      kind: "command",
      offsets: "utf16",
    });
  });

  it.skipIf(python === undefined)(
    "gives the same report with the Python example, including on the astral document",
    () => {
      // Arrange
      const example = join(root, "examples", "python-regex", "redactor.py");
      const out = { node: join(work, "node"), python: join(work, "python") };

      // Act
      const viaNode = node(
        cli,
        ["bench", ...handmade, "--out", out.node, "--format", "json", ...nodeExample],
        root,
      );
      const viaPython = node(
        cli,
        [
          "bench",
          ...handmade,
          "--out",
          out.python,
          "--format",
          "json",
          "--",
          python ?? "",
          example,
        ],
        root,
      );

      // Assert: the two declare different units, and the reports differ only in the name.
      const { redactor: nodeRedactor, ...nodeReport } = JSON.parse(viaNode.stdout);
      const { redactor: pythonRedactor, ...pythonReport } = JSON.parse(viaPython.stdout);
      expect(viaPython.stderr).toBe("");
      expect(viaPython.status).toBe(0);
      expect(pythonReport).toEqual(nodeReport);
      expect(nodeRedactor.name).toBe("node-regex");
      expect(pythonRedactor.name).toBe("python-regex");
      expect(readJson(join(out.python, "run.json")).redactor).toMatchObject({
        offsets: "codepoint",
      });
      expect(readJson(join(out.node, "run.json")).redactor).toMatchObject({ offsets: "utf16" });
      expect(predictionLines(out.python)).toEqual(predictionLines(out.node));
      expect(predictionLines(out.python)[0]).toEqual({
        id: "letter-000001",
        spans: [{ start: 6, end: 17, label: "US_SSN" }],
      });
    },
  );

  it.skipIf(python === undefined)("passes doctor with the Python example", () => {
    // Act
    const result = node(
      cli,
      ["doctor", "--", python ?? "", join("examples", "python-regex", "redactor.py")],
      root,
    );

    // Assert
    expect(result.stdout).toContain(
      "handshake: PASS; name python-regex, version 1.0.0, offsets codepoint, mode spans\n",
    );
    expect(result.stdout).toContain(
      "offsets: PASS; 12 span(s) sit on a probe value read as codepoint\n",
    );
    expect(result.status).toBe(0);
  });

  it("names the real unit of the double that lies about its offsets", () => {
    // Act
    const result = node(
      cli,
      ["doctor", "--", "node", join(doubles, "lies-about-offsets.mjs")],
      root,
    );

    // Assert
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(
      "offsets: FAIL; the offsets look like utf16, not the declared codepoint",
    );
    expect(result.stdout).toMatch(/verdict: FAIL\n$/);
  });

  it("runs a built-in redactor in the worker thread", () => {
    // Act
    const out = join(work, "baseline");
    const result = node(
      cli,
      ["bench", ...handmade, "--out", out, "--format", "json", "--redactor", "regex-baseline"],
      root,
    );

    // Assert: the handmade corpus has no ZIP_CODE, so the ZIP label means nothing there.
    expect(result.stderr).toBe(
      'note: 3 spans have a label the label map does not know: ZIP (3). Map it under "labels" in the config to count it.\n',
    );
    expect(result.status).toBe(0);
    expect(readJson(join(out, "run.json")).redactor).toEqual({
      name: "regex-baseline",
      version: manifest.version,
      kind: "builtin",
      options: {},
      offsets: "utf16",
      mode: "spans",
    });
    expect(JSON.parse(result.stdout).summary.errors).toBe(0);
  });

  it("gives noop recall 0 and redact-all recall 1 through the worker thread", () => {
    // Act
    const floor = node(
      cli,
      ["bench", ...handmade, "--out", join(work, "noop"), "--format", "json", "--redactor", "noop"],
      root,
    );
    const ceiling = node(
      cli,
      [
        "bench",
        ...handmade,
        "--out",
        join(work, "all"),
        "--format",
        "json",
        "--redactor",
        "redact-all",
      ],
      root,
    );

    // Assert
    expect(JSON.parse(floor.stdout).summary).toMatchObject({ recall: 0, overRedaction: 0 });
    expect(JSON.parse(ceiling.stdout).summary).toMatchObject({ recall: 1, overRedaction: 1 });
  });

  it.each(["openredaction", "redactpii"])(
    "runs %s in the worker thread and records its version",
    (name) => {
      // Act
      const out = join(work, name);
      const result = node(cli, ["run", ...handmade, "--out", out, "--redactor", name], root);

      // Assert
      expect(result.stderr).toBe("");
      expect(result.status).toBe(0);
      expect(readJson(join(out, "run.json"))).toMatchObject({
        errors: 0,
        redactor: {
          name,
          kind: "builtin",
          version: expect.stringMatching(/^[0-9]+\.[0-9]+\.[0-9]+$/),
        },
      });
    },
  );

  it("records timeout for the documents the hanging double hangs on, and the run still finishes", () => {
    // Act
    const out = join(work, "hangs");
    const result = node(
      cli,
      [
        "run",
        ...handmade,
        "--out",
        out,
        "--timeout",
        "1",
        "--",
        "node",
        join(doubles, "hangs.mjs"),
        "intake-000003",
      ],
      root,
    );

    // Assert
    expect(result.status).toBe(0);
    expect(predictionLines(out).map((line) => line.error ?? "spans")).toEqual([
      "spans",
      "spans",
      "timeout",
      "timeout",
      "spans",
    ]);
  });

  it("exits 2 when the hanging double needs a fourth restart", () => {
    // Act
    const result = node(
      cli,
      [
        "run",
        ...handmade,
        "--out",
        join(work, "hangs-all"),
        "--timeout",
        "0.5",
        "--",
        "node",
        join(doubles, "hangs.mjs"),
      ],
      root,
    );

    // Assert
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/^The redactor "hangs" needed a fourth restart in one run/);
  });

  it("stops an adapter whose synchronous redact never returns, and the run still finishes", () => {
    // Act: the adapter hangs on the three documents that name the facility.
    const out = join(work, "sync-hang");
    const result = node(
      cli,
      [
        "run",
        ...handmade,
        "--out",
        out,
        "--timeout",
        "1",
        "--adapter",
        join(doubles, "sync-hang-adapter.mjs"),
        "--opt",
        "contains=Lakeshore",
      ],
      root,
    );

    // Assert
    expect(result.status).toBe(0);
    expect(predictionLines(out).map((line) => line.error ?? "spans")).toEqual([
      "spans",
      "spans",
      "timeout",
      "timeout",
      "timeout",
    ]);
    expect(readJson(join(out, "run.json")).redactor).toMatchObject({
      name: "sync-hang-adapter",
      kind: "adapter",
      options: { contains: "Lakeshore" },
    });
  });

  it("exits 2 when that adapter needs a fourth restart", () => {
    // Act
    const result = node(
      cli,
      [
        "run",
        ...handmade,
        "--out",
        join(work, "sync-hang-all"),
        "--timeout",
        "0.5",
        "--adapter",
        join(doubles, "sync-hang-adapter.mjs"),
      ],
      root,
    );

    // Assert
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(
      /^The redactor "sync-hang-adapter" needed a fourth restart in one run/,
    );
  });

  it("exits 2 for an option the redactor does not list, raised in the worker thread", () => {
    // Act
    const result = node(cli, ["doctor", "--redactor", "redactpii", "--opt", "apiKey=x"], root);

    // Assert
    expect(result.status).toBe(2);
    expect(result.stderr).toBe(
      'The redactor "redactpii" has no option "apiKey"; its options are: aggressive, rules.\n',
    );
  });

  it("keeps what an adapter prints on stdout out of the report", () => {
    // Arrange
    const adapter = join(work, "chatty-adapter.mjs");
    writeFileSync(
      adapter,
      'export default { name: "chatty", redact: (text) => { console.log("loading"); return { spans: [] }; } };\n',
    );

    // Act
    const result = node(
      cli,
      [
        "bench",
        ...handmade,
        "--out",
        join(work, "chatty"),
        "--format",
        "json",
        "--adapter",
        adapter,
      ],
      root,
    );

    // Assert
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).redactor.name).toBe("chatty");
    expect(result.stderr).toContain("loading");
  });
});

describe("the built CLI, generating", () => {
  const cli = join(root, "dist", "cli", "main.js");
  const work = mkdtempSync(join(tmpdir(), "redact-bench-e2e-generate-"));
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  it("gives the same bytes twice, and another digest for another seed", () => {
    // Act
    const first = node(
      cli,
      ["generate", "--seed", "dev", "--docs", "40", "--out", join(work, "a")],
      root,
    );
    const second = node(
      cli,
      ["generate", "--seed", "dev", "--docs", "40", "--out", join(work, "b")],
      root,
    );
    const other = node(
      cli,
      ["generate", "--seed", "dev2", "--docs", "40", "--out", join(work, "c")],
      root,
    );

    // Assert
    expect(first.stderr).toBe("");
    expect(first.status).toBe(0);
    expect(readFileSync(join(work, "b", "documents.jsonl"))).toEqual(
      readFileSync(join(work, "a", "documents.jsonl")),
    );
    expect(second.stdout).toBe(first.stdout.replace(join(work, "a"), join(work, "b")));
    expect(other.stdout.split("\n").at(-2)).not.toBe(first.stdout.split("\n").at(-2));
  });

  it("generates a corpus that validate passes, and that the floor and the ceiling score as they must", () => {
    // Arrange
    const corpus = join(work, "a");

    // Act
    const validated = node(cli, ["validate", "--corpus", corpus], root);
    const floor = node(
      cli,
      [
        "bench",
        "--corpus",
        corpus,
        "--out",
        join(work, "noop"),
        "--format",
        "json",
        "--redactor",
        "noop",
      ],
      root,
    );
    const ceiling = node(
      cli,
      [
        "bench",
        "--corpus",
        corpus,
        "--out",
        join(work, "all"),
        "--format",
        "json",
        "--redactor",
        "redact-all",
      ],
      root,
    );

    // Assert
    expect(validated.status).toBe(0);
    expect(validated.stdout).toMatch(/^verdict: PASS\ncorpus: us-medical-dev\ndocuments: 80\n/);
    expect(JSON.parse(floor.stdout).summary).toMatchObject({ recall: 0, errors: 0 });
    expect(JSON.parse(ceiling.stdout).summary).toMatchObject({
      recall: 1,
      overRedaction: 1,
      errors: 0,
    });
  });

  it("runs the example redactor on a generated corpus", () => {
    // Act
    const result = node(
      cli,
      [
        "bench",
        "--corpus",
        join(work, "a"),
        "--out",
        join(work, "example"),
        "--format",
        "json",
        ...nodeExample,
      ],
      root,
    );

    // Assert
    const report = JSON.parse(result.stdout);
    expect(result.status).toBe(0);
    expect(report.summary.errors).toBe(0);
    expect(report.byType.EMAIL.recall).toBeGreaterThan(0.8);
    expect(report.byVariant.noisy.recall).toBeLessThan(report.byVariant.clean.recall);
  });

  it("refuses an existing --out with exit 2", () => {
    // Act
    const result = node(cli, ["generate", "--seed", "dev", "--out", join(work, "a")], root);

    // Assert
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("already exists; choose another --out, or pass --force");
  });

  it("writes eight sample documents as plain text with the sample script", () => {
    // Arrange
    const cwd = mkdtempSync(join(work, "sample-"));

    // Act
    const result = node(join(root, "scripts", "corpus-sample.mjs"), [], cwd);
    const files = readdirSync(join(cwd, "artifacts", "sample")).sort();

    // Assert
    expect(result.status).toBe(0);
    expect(files).toEqual([
      "card-000004.clean.txt",
      "card-000004.noisy.txt",
      "intake-000002.clean.txt",
      "intake-000002.noisy.txt",
      "letter-000003.clean.txt",
      "letter-000003.noisy.txt",
      "statement-000001.clean.txt",
      "statement-000001.noisy.txt",
    ]);
    expect(
      readFileSync(join(cwd, "artifacts", "sample", "letter-000003.clean.txt"), "utf8"),
    ).toMatch(/\nDear Dr\. /);
  });
});

describe("the built CLI, reading pages", () => {
  const cli = join(root, "dist", "cli", "main.js");
  const dir = mkdtempSync(join(tmpdir(), "redact-bench-e2e-ocr-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  /** Runs `ocr` with nothing on the PATH but what is in `bin`. */
  function ocr(bin: string, out: string) {
    const rest = Object.entries(process.env).filter(([name]) => !/^path$/i.test(name));
    const result = spawnSync(
      process.execPath,
      [cli, "ocr", "--corpus", join(fixtures, "corpus-generic-golden"), "--out", out],
      { cwd: dir, encoding: "utf8", env: { ...Object.fromEntries(rest), PATH: bin } },
    );
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  }

  // Windows starts only an .exe by its bare name, and the stand-ins are scripts.
  it.skipIf(windows)(
    "finds the two programs on the PATH, and writes a corpus that validates",
    () => {
      // Arrange
      const bin = join(dir, "bin");
      const out = join(dir, "read");
      mkdirSync(bin);
      for (const name of ["tesseract", "text2image"]) {
        const script = join(fixtures, "ocr", `${name}.mjs`);
        writeFileSync(join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, {
          mode: 0o755,
        });
      }

      // Act
      const result = ocr(bin, out);
      const checked = node(cli, ["validate", "--corpus", out], root);

      // Assert
      expect(result.stderr).toBe("");
      expect(result.status).toBe(0);
      const written = readJson(join(out, "manifest.json"));
      expect(result.stdout).toContain("engine: tesseract 5.5.2\n");
      expect(result.stdout).toContain(`digest: ${String(written.digest)}\n`);
      expect(checked.status).toBe(0);
      expect(readdirSync(dir).sort()).toEqual(["bin", "read"]);
    },
  );

  it("exits 2 and names the program when Tesseract is not installed", () => {
    // Act
    const result = ocr(join(dir, "nothing-here"), join(dir, "none"));

    // Assert
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("ocr needs the program tesseract, which is not on the PATH");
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

  it("scores a run from the installed package", () => {
    // Arrange
    const installed = join(project, "node_modules", "redact-bench");

    // Act
    const result = node(
      join(installed, "dist", "cli", "main.js"),
      ["score", ...specExample, "--min-recall", "0.5"],
      project,
    );

    // Assert
    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/^verdict: FAIL\n/);
    expect(result.stdout).toContain("gate recall: FAIL; required 50.0%, actual 33.3%\n");
  });

  it("exits 2 and names the install command when an optional peer is missing", () => {
    // Arrange: the temp project has redact-bench and nothing else.
    const installed = join(project, "node_modules", "redact-bench");
    const cli = join(installed, "dist", "cli", "main.js");

    // Act
    const results = [
      ["openredaction", "@openredaction/core@2.0.2"],
      ["redactpii", "@redactpii/node@1.0.19"],
    ].map(([name, install]) => ({
      install,
      name,
      ...node(
        cli,
        ["bench", ...handmade, "--out", join(project, "out"), "--redactor", name ?? ""],
        project,
      ),
    }));

    // Assert
    for (const { name, install, status, stdout, stderr } of results) {
      expect(status).toBe(2);
      expect(stdout).toBe("");
      expect(stderr).toBe(
        `The redactor "${name}" needs the optional package ${install?.replace(/@[0-9.]+$/, "")}, which is not installed; install it with "npm install ${install}".\n`,
      );
    }
  });

  it("runs a built-in redactor in the worker thread of the installed package", () => {
    // Arrange
    const installed = join(project, "node_modules", "redact-bench");

    // Act
    const result = node(
      join(installed, "dist", "cli", "main.js"),
      ["bench", ...handmade, "--redactor", "regex-baseline"],
      project,
    );

    // Assert
    expect(result.status).toBe(0);
    expect(readdirSync(join(project, "redact-bench-out")).sort()).toEqual([
      "predictions.jsonl",
      "report.json",
      "report.md",
      "run.json",
    ]);
  });

  it("emits the declaration file that is the public API, unchanged", async () => {
    // Arrange
    const installed = join(project, "node_modules", "redact-bench");

    // Act
    const declarations = readFileSync(join(installed, "dist", "index.d.ts"), "utf8");

    // Assert: a change here is a change to docs/reference/api.md first.
    await expect(declarations).toMatchFileSnapshot(
      join(fixtures, "goldens", "public-api.d.ts.txt"),
    );
  });

  it("exports the names docs/reference/api.md lists, and nothing else", async () => {
    // Arrange
    const installed = join(project, "node_modules", "redact-bench");
    const entry = pathToFileURL(join(installed, "dist", "index.js")).href;

    // Act
    const api = (await import(entry)) as Record<string, unknown>;

    // Assert
    expect(Object.keys(api).sort()).toEqual([
      "builtinRedactor",
      "compareReports",
      "evaluateGate",
      "generateCorpus",
      "readCorpus",
      "renderMarkdown",
      "runRedactor",
      "scoreRun",
      "validateCorpus",
      "writeCorpus",
    ]);
  });

  it("emits the declaration file that is the browser API, unchanged", async () => {
    // Arrange
    const installed = join(project, "node_modules", "redact-bench");

    // Act
    const declarations = readFileSync(join(installed, "dist", "browser.d.ts"), "utf8");

    // Assert: a change here is a change to docs/reference/api.md first.
    await expect(declarations).toMatchFileSnapshot(
      join(fixtures, "goldens", "browser-api.d.ts.txt"),
    );
  });

  it("loads redact-bench/browser without what only Node has, and generates and scores", () => {
    // Arrange: a script that takes Node's globals away before it loads the entry. What a page
    // served over plain HTTP lacks, crypto.subtle, goes too.
    const script = join(project, "browser.mjs");
    writeFileSync(
      script,
      `const { log } = console;
for (const name of ["process", "Buffer", "crypto", "global"]) delete globalThis[name];
const api = await import("redact-bench/browser");
const corpus = api.generateCorpus({ seed: "pin-a", docs: 8 });
const run = {
  format: 1,
  corpus: { name: corpus.name, digest: corpus.digest },
  redactor: { name: "page", version: null, kind: "adapter", options: {}, offsets: "codepoint", mode: "spans" },
  documents: corpus.documents.length,
  errors: 0,
  timing: { totalMs: 0, p50Ms: 0, p95Ms: 0 },
  environment: { node: "none", platform: "none", arch: "none" },
  startedAt: "2026-01-01T00:00:00.000Z",
  predictions: corpus.documents.map(({ id, entities }) => ({ id, spans: entities.flatMap((e) => e.spans) })),
};
const report = api.scoreRun(corpus, run);
log(JSON.stringify({
  names: Object.keys(api).sort(),
  gone: [typeof process, typeof Buffer, typeof crypto],
  digest: corpus.digest,
  passed: api.evaluateGate(report, { recall: { min: 1 } }).passed,
}));
`,
    );

    // Act
    const result = node(script, [], project);

    // Assert
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toEqual({
      names: [
        "compareReports",
        "evaluateGate",
        "generateCorpus",
        "parseCorpus",
        "parseRun",
        "scoreRun",
        "validateCorpus",
      ],
      gone: ["undefined", "undefined", "undefined"],
      digest: "sha256:9902be24ad1d98ec5cc69f408bbb515004e762d7ba09ddea748f30f7d9050743",
      passed: true,
    });
  });

  it("has types for redact-bench/browser that need neither Node's nor the browser's", () => {
    // Arrange
    const source = join(project, "page.mts");
    writeFileSync(
      source,
      `import { type Corpus, type CorpusFiles, parseCorpus } from "redact-bench/browser";
export const read = (files: CorpusFiles): Corpus => parseCorpus(files);
`,
    );
    const config = join(project, "tsconfig.json");
    writeFileSync(
      config,
      JSON.stringify({
        compilerOptions: {
          target: "es2023",
          lib: ["es2023"],
          module: "nodenext",
          types: [],
          strict: true,
          skipLibCheck: false,
          noEmit: true,
        },
        files: ["page.mts"],
      }),
    );

    // Act
    const result = node(
      join(root, "node_modules", "typescript", "bin", "tsc"),
      ["--project", config],
      project,
    );

    // Assert
    expect(result.stdout + result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  it("scores, gates, compares and renders through the public API", async () => {
    // Arrange
    const installed = join(project, "node_modules", "redact-bench");
    const api = (await import(pathToFileURL(join(installed, "dist", "index.js")).href)) as {
      generateCorpus(options: object): { documents: unknown[] };
      builtinRedactor(name: string): Promise<object>;
      runRedactor(corpus: object, redactor: object): Promise<object>;
      scoreRun(corpus: object, run: object, options?: object): Record<string, never>;
      evaluateGate(report: object, gate: object, baseline?: object): { passed: boolean };
      compareReports(reports: object[]): { rows: { redactor: { name: string } }[] };
      renderMarkdown(value: object): string;
    };
    const corpus = api.generateCorpus({ seed: "api", docs: 4 });

    // Act
    const reports = [];
    for (const name of ["noop", "redact-all", "regex-baseline"]) {
      const run = await api.runRedactor(corpus, await api.builtinRedactor(name));
      reports.push(api.scoreRun(corpus, run));
    }
    const comparison = api.compareReports(reports);
    const [, ceiling] = reports;

    // Assert
    expect(comparison.rows.map((row) => row.redactor.name)).toEqual([
      "redact-all",
      "regex-baseline",
      "noop",
    ]);
    expect(api.renderMarkdown(comparison)).toMatch(/^## redact-bench: comparison\n/);
    expect(api.renderMarkdown(ceiling as object)).toMatch(/^## redact-bench: PASS\n/);
    expect(api.evaluateGate(ceiling as object, { overRedaction: { max: 0.5 } }).passed).toBe(false);
  });

  it("finds the frozen corpus by its name from the installed package", () => {
    // Arrange
    const installed = join(project, "node_modules", "redact-bench");

    // Act
    const result = node(
      join(installed, "dist", "cli", "main.js"),
      ["validate", "--corpus", "us-medical-v1"],
      project,
    );

    // Assert
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^verdict: PASS\ncorpus: us-medical-v1\ndocuments: 1000\n/);
    expect(result.stdout).toContain(
      "digest: sha256:48fc85cd361bf0047e9faafeabdf24d396e0ff97a573745db839ff9a9238c40a\n",
    );
  });

  it("reproduces a scoreboard row with the command the scoreboard prints", () => {
    // Arrange: the command for the regex-baseline row, as the page gives it.
    const installed = join(project, "node_modules", "redact-bench");
    const page = readFileSync(join(root, "docs", "scoreboard", "us-medical-v1.md"), "utf8");
    const row = join(root, "docs", "scoreboard", "us-medical-v1", "regex-baseline.report.json");
    const command =
      /regex-baseline\.report\.json\) \| `redact-bench ([^`]+)` \|/.exec(page)?.[1] ?? "";
    const cwd = mkdtempSync(join(project, "row-"));

    // Act
    const result = node(join(installed, "dist", "cli", "main.js"), command.split(" "), cwd);

    // Assert
    expect(command).toBe("bench --corpus us-medical-v1 --redactor regex-baseline");
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(readFileSync(join(cwd, "redact-bench-out", "report.json"), "utf8")).toBe(
      readFileSync(row, "utf8"),
    );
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
    expect(files).toContain("dist/adapters/worker-entry.js");
    expect(files).toContain("schemas/report.schema.json");
    expect(files).toContain("schemas/run.schema.json");
    expect(files).toContain("schemas/doctor.schema.json");
    expect(files).toContain("schemas/config.schema.json");
    expect(files).toContain("schemas/baseline.schema.json");
    expect(files).toContain("corpora/us-medical-v1/manifest.json");
    expect(files).toContain("corpora/us-medical-v1/documents.jsonl");
    expect(files).toContain("schemas/protocol-ready.schema.json");
    expect(files).toContain("LICENSE");
    expect(files).toContain("README.md");
    expect(files.filter((name) => name.includes(".test."))).toEqual([]);
    expect(files.filter((name) => name.startsWith("src/") || name.startsWith("tests/"))).toEqual(
      [],
    );
  });
});

describe("the scoreboard script", () => {
  // A copy of what the script reads and writes, with the build linked in, so that a test
  // can make the copy stale without touching the repository.
  const copy = mkdtempSync(join(tmpdir(), "redact-bench-e2e-scoreboard-"));
  afterAll(() => rmSync(copy, { recursive: true, force: true }));
  const script = join("scripts", "scoreboard.mjs");
  const noop = join(copy, "docs", "scoreboard", "us-medical-v1", "noop.report.json");

  it("passes its check on the committed scoreboard", () => {
    // Arrange
    for (const path of [script, "README.md", join(".github", "workflows", "adapters.yml")]) {
      mkdirSync(join(copy, path, ".."), { recursive: true });
      cpSync(join(root, path), join(copy, path));
    }
    cpSync(join(root, "docs", "scoreboard"), join(copy, "docs", "scoreboard"), { recursive: true });
    symlinkSync(join(root, "dist"), join(copy, "dist"), "junction");

    // Act
    const result = node(script, ["--check"], copy);

    // Assert
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^scoreboard:check: PASS \(\d+ file\(s\) are current\)\.\n$/);
  });

  it("fails its check and names each stale file, and rewrites them when asked", () => {
    // Arrange: one report and the README block no longer say what the rows give.
    const readme = join(copy, "README.md");
    writeFileSync(noop, readFileSync(noop, "utf8").replace('"missed": 8394', '"missed": 8393'));
    writeFileSync(readme, readFileSync(readme, "utf8").replace("| `noop` |", "| `nothing` |"));

    // Act
    const stale = node(script, ["--check"], copy);
    const written = node(script, [], copy);
    const current = node(script, ["--check"], copy);

    // Assert
    expect(stale.status).toBe(1);
    expect(stale.stdout).toBe("");
    expect(stale.stderr.replaceAll("\\", "/")).toBe(
      [
        "scoreboard:check: docs/scoreboard/us-medical-v1/noop.report.json is stale.",
        "scoreboard:check: README.md is stale.",
        'scoreboard: 2 file(s) differ from what the rows give now; run "task scoreboard" and commit the result.',
        "",
      ].join("\n"),
    );
    expect(written.status).toBe(0);
    expect(readFileSync(noop, "utf8")).toBe(
      readFileSync(join(root, "docs", "scoreboard", "us-medical-v1", "noop.report.json"), "utf8"),
    );
    expect(readFileSync(readme, "utf8")).toBe(readFileSync(join(root, "README.md"), "utf8"));
    expect(current.status).toBe(0);
  });

  it("refuses a mode it does not know", () => {
    // Act
    const result = node(script, ["--publish"], copy);

    // Assert
    expect(result.status).toBe(1);
    expect(result.stderr).toBe(
      'scoreboard: "--publish" is not a mode; use no argument, --check or --presidio.\n',
    );
  });
});
