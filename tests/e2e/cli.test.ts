// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

  it("exits 2 on a command that is not implemented, with the reason on stderr", () => {
    // Act
    const result = node(cli, ["compare", "--corpus", "somewhere", "--run", "elsewhere"], root);

    // Assert
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      'The command "compare" is not implemented in this pre-release. So far these work: generate, validate, run, score, bench, doctor, version.\n',
    );
  });

  it("scores corpus-spec-example as SPEC 6.3 says, the same bytes as the golden", () => {
    // Arrange
    const golden = readFileSync(join(fixtures, "goldens", "spec-example-6-3.report.json"), "utf8");

    // Act
    const result = node(cli, ["score", ...specExample, "--format", "json"], root);

    // Assert
    expect(result).toEqual({ status: 0, stdout: golden, stderr: "" });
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
    expect(result).toEqual({ status: 1, stdout: golden, stderr: "" });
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
    // Arrange: the acceptance line of Phase 2, run from a copy of the example's folder.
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
      "run.json",
    ]);
    expect(readFileSync(join(cwd, "redact-bench-out", "predictions.jsonl"), "utf8")).toBe(
      readFileSync(join(fixtures, "goldens", "node-regex.predictions.jsonl"), "utf8"),
    );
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
        spans: [{ start: 6, end: 17, label: "SSN" }],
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

    // Assert
    expect(result.stderr).toBe("");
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
      "run.json",
    ]);
  });

  it("exports the public API that exists so far", async () => {
    // Arrange
    const installed = join(project, "node_modules", "redact-bench");
    const entry = pathToFileURL(join(installed, "dist", "index.js")).href;

    // Act
    const api = (await import(entry)) as Record<string, unknown>;

    // Assert
    expect(Object.keys(api).sort()).toEqual([
      "builtinRedactor",
      "evaluateGate",
      "generateCorpus",
      "readCorpus",
      "runRedactor",
      "scoreRun",
      "validateCorpus",
      "writeCorpus",
    ]);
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
    expect(files).toContain("schemas/protocol-ready.schema.json");
    expect(files).toContain("LICENSE");
    expect(files).toContain("README.md");
    expect(files.filter((name) => name.includes(".test."))).toEqual([]);
    expect(files.filter((name) => name.startsWith("src/") || name.startsWith("tests/"))).toEqual(
      [],
    );
  });
});
