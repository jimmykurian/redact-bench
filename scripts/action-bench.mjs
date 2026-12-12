// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The `bench` step of the GitHub Action (action.yml, docs/reference/action.md). Runs
// `redact-bench bench` from the package the install step put in PACKAGE, in the current
// directory, then writes the job summary and the step's outputs from the report it wrote.
// The summary's markdown also goes to a file under RUNNER_TEMP, named by the `markdown`
// output, for the comment step.
// It exits 0 whatever `bench` returned: the action's last step fails the job on the
// `exit-code` output, after every other step has run.
//
// stdout and stderr of `bench` go to the log only. The summary is the `report.md` file,
// which holds no document text or entity value; stderr may (the redactor's own output).

import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

const NO_SCORE = [
  "## redact-bench: no score",
  "",
  "`bench` exited 2 before it scored. The step's log says why.",
  "",
].join("\n");

/** The value of an environment variable, or "" when it is unset. */
function input(name) {
  return process.env[name] ?? "";
}

/** Appends one `name=value` line to the file a runner reads outputs from. */
function output(name, value) {
  if (/[\r\n]/.test(value)) throw new Error(`the ${name} output has a line break: ${value}`);
  appendFileSync(input("GITHUB_OUTPUT"), `${name}=${value}\n`);
}

/** The path of the CLI that the package's `bin` names. */
function cliOf(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  return join(dir, manifest.bin["redact-bench"]);
}

/** The arguments of `bench`: only the flags the action's inputs set. */
function benchArgs(out) {
  const args = ["bench"];
  if (input("CONFIG") !== "") args.push("--config", input("CONFIG"));
  args.push("--out", out);
  if (input("TIMEOUT") !== "") args.push("--timeout", input("TIMEOUT"));
  if (input("STARTUP_TIMEOUT") !== "") args.push("--startup-timeout", input("STARTUP_TIMEOUT"));
  return args;
}

const out = resolve(input("OUT") || "redact-bench-out");
const reportJson = join(out, "report.json");
const reportMd = join(out, "report.md");
// An earlier run's report must never be taken for this one's.
rmSync(reportJson, { force: true });
rmSync(reportMd, { force: true });

const args = benchArgs(out);
console.log(`redact-bench ${args.join(" ")}`);
const result = spawnSync(process.execPath, [cliOf(input("PACKAGE")), ...args], {
  stdio: "inherit",
});
const code = result.status;

const markdown = existsSync(reportMd) ? readFileSync(reportMd, "utf8") : NO_SCORE;
appendFileSync(input("GITHUB_STEP_SUMMARY"), markdown);
const copy = join(
  mkdtempSync(join(input("RUNNER_TEMP") || tmpdir(), "redact-bench-")),
  "summary.md",
);
writeFileSync(copy, markdown);
output("markdown", copy);

if (code !== 0 && code !== 1 && code !== 2) {
  const how = code === null ? `was stopped by ${result.signal ?? result.error}` : `exited ${code}`;
  console.log(`::error title=redact-bench::bench ${how}, not with 0, 1 or 2.`);
  process.exit(1);
}

output("exit-code", String(code));
if (existsSync(reportJson)) {
  const report = JSON.parse(readFileSync(reportJson, "utf8"));
  output("verdict", report.gate.passed ? "PASS" : "FAIL");
  output("recall", report.summary.recall === null ? "" : String(report.summary.recall));
  output("report", relative(input("GITHUB_WORKSPACE") || process.cwd(), reportJson));
} else {
  output("verdict", "");
  output("recall", "");
  output("report", "");
}
