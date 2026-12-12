// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { runAction } from "../support/action.js";
import { fakeGitHubApi, PULL, REPO } from "../support/github-api.js";

// Runs the steps of action.yml in bash, as a runner does, with the packed tarball as the
// version to install (docs/reference/action.md). `task test:e2e` packs first. The install
// step fetches pnpm with npx, and the peer test its peer, from the registry. The steps are
// bash scripts, and the guide's example runs the action on Linux, so this runs off Windows.

const root = fileURLToPath(new URL("../../", import.meta.url));
const fixtures = join(root, "tests", "fixtures");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  devDependencies: Record<string, string>;
};
const tarball = join(
  root,
  "artifacts",
  readdirSync(join(root, "artifacts")).find((name) => /^redact-bench-.*\.tgz$/.test(name)) ?? "",
);
const NO_SCORE =
  "## redact-bench: no score\n\n`bench` exited 2 before it scored. The step's log says why.\n";

describe.skipIf(process.platform === "win32")("the GitHub Action", () => {
  // The real path, as the steps see it from their working directory (macOS links /var).
  const work = realpathSync(mkdtempSync(join(tmpdir(), "redact-bench-e2e-action-")));
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  /** A workspace with redact-bench.config.json in `dir`, for the Node example redactor. */
  function workspace(dir: string, config: Record<string, unknown> = {}): string {
    const path = mkdtempSync(join(work, "workspace-"));
    mkdirSync(join(path, dir), { recursive: true });
    writeFileSync(
      join(path, dir, "redact-bench.config.json"),
      JSON.stringify({
        corpus: join(fixtures, "corpus-handmade"),
        redactor: { command: ["node", join(root, "examples", "node-regex", "redactor.mjs")] },
        gate: { recall: { min: 0.25 } },
        ...config,
      }),
    );
    return path;
  }

  it("installs redact-bench outside the project, benches, and writes report.md to the summary", async () => {
    // Arrange
    const path = workspace("app");

    // Act
    const run = await runAction(path, { version: `file:${tarball}`, "working-directory": "app" });

    // Assert
    expect(run.steps.map((step) => [step.id, step.status])).toEqual([
      ["install", 0],
      ["bench", 0],
      ["comment", 0],
      ["result", 0],
    ]);
    const out = join(path, "app", "redact-bench-out");
    const report = JSON.parse(readFileSync(join(out, "report.json"), "utf8")) as {
      summary: { recall: number };
    };
    expect(run.summary).toBe(readFileSync(join(out, "report.md"), "utf8"));
    expect(run.outputs).toEqual({
      "exit-code": "0",
      verdict: "PASS",
      recall: String(report.summary.recall),
      report: join("app", "redact-bench-out", "report.json"),
      "comment-url": "",
    });
    // Off a pull request, the comment step says so and writes nothing.
    expect(run.steps[2]?.stdout).toBe(
      "There is no pull request to comment on: the event is unknown, and the action comments on pull_request only. The job summary has the report.\n",
    );
    // The text report is in the log, not the summary.
    expect(run.steps[1]?.stdout).toContain("verdict: PASS\n");
    expect(run.summary).not.toContain("verdict: PASS");
    // Nothing was installed into the project.
    expect(readdirSync(join(path, "app")).sort()).toEqual([
      "redact-bench-out",
      "redact-bench.config.json",
    ]);
  });

  it("fails the last step when the gate fails, after the summary and the outputs are written", async () => {
    // Arrange
    const path = workspace(".", { gate: { recall: { min: 0.25, byType: { US_SSN: 1 } } } });

    // Act
    const run = await runAction(path, { version: `file:${tarball}`, out: "results" });

    // Assert
    expect(run.steps.map((step) => [step.id, step.status])).toEqual([
      ["install", 0],
      ["bench", 0],
      ["comment", 0],
      ["result", 1],
    ]);
    expect(run.steps[3]?.stdout).toBe(
      "::error title=redact-bench::The gate failed. The job summary has the report.\n",
    );
    expect(run.summary).toBe(readFileSync(join(path, "results", "report.md"), "utf8"));
    expect(run.outputs).toMatchObject({
      "exit-code": "1",
      verdict: "FAIL",
      report: join("results", "report.json"),
    });
  });

  it("writes the report when bench exits 2 after scoring, as with a baseline not recorded yet", async () => {
    // Arrange
    const path = workspace(".", {
      gate: { recall: { min: 0.25 }, baseline: ".redact-bench-baseline.json" },
    });

    // Act
    const run = await runAction(path, { version: `file:${tarball}` });

    // Assert
    expect(run.steps.map((step) => step.status)).toEqual([0, 0, 0, 1]);
    expect(run.steps[1]?.stderr).toContain("redact-bench baseline");
    expect(run.steps[3]?.stdout).toBe(
      "::error title=redact-bench::bench exited 2 after scoring. The job summary has the report, and the log above says why.\n",
    );
    expect(run.summary).toBe(readFileSync(join(path, "redact-bench-out", "report.md"), "utf8"));
    expect(run.outputs).toMatchObject({ "exit-code": "2", verdict: "PASS" });
  });

  it("says there was no score when bench exits 2 before scoring, and never shows an earlier report", async () => {
    // Arrange: a broken config, and the report of an earlier run left in the output directory.
    const path = workspace(".", { gate: { recal: { min: 1 } } });
    mkdirSync(join(path, "redact-bench-out"));
    writeFileSync(join(path, "redact-bench-out", "report.md"), "## an earlier report\n");
    writeFileSync(join(path, "redact-bench-out", "report.json"), "{}");

    // Act
    const run = await runAction(path, { version: `file:${tarball}` });

    // Assert
    expect(run.steps.map((step) => step.status)).toEqual([0, 0, 0, 1]);
    expect(run.steps[3]?.stdout).toBe(
      "::error title=redact-bench::bench exited 2 before it scored. The log above says why.\n",
    );
    expect(run.summary).toBe(NO_SCORE);
    expect(run.outputs).toEqual({
      "exit-code": "2",
      verdict: "",
      recall: "",
      report: "",
      "comment-url": "",
    });
    expect(existsSync(join(path, "redact-bench-out", "report.md"))).toBe(false);
  });

  it("installs the optional peer a built-in redactor needs, named in packages, beside redact-bench", async () => {
    // Arrange: the peer at the version the adapter was written against.
    const path = workspace(".", { redactor: { builtin: "openredaction" } });
    const peer = `@openredaction/core@${manifest.devDependencies["@openredaction/core"]}`;

    // Act
    const run = await runAction(path, { version: `file:${tarball}`, packages: peer });

    // Assert
    expect(run.steps.map((step) => step.status)).toEqual([0, 0, 0, 0]);
    expect(run.steps[1]?.stdout).toContain("\nredactor: openredaction ");
    expect(readdirSync(path).sort()).toEqual(["redact-bench-out", "redact-bench.config.json"]);
  });

  it("writes report.md to one pull request comment on a pull_request event, with the job's token", async () => {
    // Arrange
    const path = workspace(".");
    const head = "3333333333333333333333333333333333333333";
    const api = await fakeGitHubApi(head);
    const event = join(path, "..", "event.json");
    writeFileSync(event, JSON.stringify({ pull_request: { number: PULL, head: { sha: head } } }));
    const github = {
      GITHUB_API_URL: api.url,
      GITHUB_GRAPHQL_URL: api.graphqlUrl,
      GITHUB_EVENT_NAME: "pull_request",
      GITHUB_EVENT_PATH: event,
      GITHUB_REPOSITORY: REPO,
    };

    // Act: two pushes' worth of runs on the same head.
    const first = await runAction(
      path,
      { version: `file:${tarball}` },
      { github, token: "job-token" },
    );
    const second = await runAction(
      path,
      { version: `file:${tarball}` },
      { github, token: "job-token" },
    );
    await api.close();

    // Assert
    expect(second.steps.map((step) => step.status)).toEqual([0, 0, 0, 0]);
    const report = readFileSync(join(path, "redact-bench-out", "report.md"), "utf8");
    expect(api.comments.map((comment) => comment.body)).toEqual([
      `<!-- redact-bench:redact-bench -->\n${report}`,
    ]);
    expect(first.outputs["comment-url"]).toBe(api.comments[0]?.html_url);
    expect(second.outputs["comment-url"]).toBe(api.comments[0]?.html_url);
    expect(api.requests.map((request) => request.authorization)).toContain("Bearer job-token");
  });

  it("passes the config, the time limits and the output directory as flags, and nothing else", async () => {
    // Arrange: the config is not in the default place.
    const path = workspace(".");
    const config = join(path, "redact-bench.config.json");
    const elsewhere = join(path, "gate.json");
    writeFileSync(elsewhere, readFileSync(config));
    rmSync(config);

    // Act
    const run = await runAction(path, {
      version: `file:${tarball}`,
      config: "gate.json",
      timeout: "5",
      "startup-timeout": "6",
    });

    // Assert
    expect(run.steps.map((step) => step.status)).toEqual([0, 0, 0, 0]);
    expect(run.steps[1]?.stdout.split("\n", 1)[0]).toBe(
      `redact-bench bench --config gate.json --out ${join(path, "redact-bench-out")} --timeout 5 --startup-timeout 6`,
    );
  });
});
