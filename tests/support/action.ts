// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Reads action.yml, the composite action at the root, and runs its steps the way a runner
// does: each `run:` script in bash, with its `env:` and `working-directory:`, the inputs
// and earlier steps' outputs in place of their expressions, and the files a runner gives a
// step (GITHUB_OUTPUT, GITHUB_STEP_SUMMARY). It reads only the shape action.yml has.

const root = fileURLToPath(new URL("../../", import.meta.url));

export interface ActionInput {
  readonly name: string;
  /** The default as the step sees it: a string, "" when there is none. */
  readonly default: string;
}

export interface ActionStep {
  readonly id: string;
  readonly workingDirectory: string | undefined;
  readonly env: Readonly<Record<string, string>>;
  readonly run: string;
}

export interface ActionDefinition {
  readonly inputs: readonly ActionInput[];
  readonly outputs: Readonly<Record<string, string>>;
  readonly steps: readonly ActionStep[];
  /** The line that holds the `version` input's default. */
  readonly versionLine: string;
}

function scalar(text: string): string {
  const value = text.replace(/\s+#.*$/, "").trim();
  return /^".*"$/.test(value) ? value.slice(1, -1) : value;
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

/** The inputs, outputs and steps of action.yml. */
export function readAction(): ActionDefinition {
  const lines = readFileSync(join(root, "action.yml"), "utf8").split("\n");
  const inputs: ActionInput[] = [];
  const outputs: Record<string, string> = {};
  const steps: {
    id: string;
    workingDirectory?: string;
    env: Record<string, string>;
    run: string;
  }[] = [];
  let section = "";
  let versionLine = "";
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] as string;
    index += 1;
    if (line.trim() === "" || line.trim().startsWith("#")) continue;
    if (indentOf(line) === 0) {
      section = line.replace(/:.*$/, "");
      continue;
    }
    if (section === "inputs" && indentOf(line) === 2) {
      inputs.push({ name: line.trim().replace(/:$/, ""), default: "" });
    } else if (section === "inputs" && line.trim().startsWith("default:")) {
      const input = inputs.pop() as ActionInput;
      inputs.push({ ...input, default: scalar(line.trim().slice("default:".length)) });
      if (input.name === "version") versionLine = line;
    } else if (section === "outputs" && indentOf(line) === 2) {
      const name = line.trim().replace(/:$/, "");
      while (!(lines[index] as string).trim().startsWith("value:")) index += 1;
      outputs[name] = scalar((lines[index] as string).trim().slice("value:".length));
    } else if (section === "runs" && line.trim().startsWith("- id:")) {
      steps.push({ id: scalar(line.trim().slice("- id:".length)), env: {}, run: "" });
    } else if (section === "runs" && steps.length > 0) {
      const step = steps[steps.length - 1] as (typeof steps)[number];
      const [key, ...rest] = line.trim().split(":");
      const value = rest.join(":");
      if (key === "working-directory") step.workingDirectory = scalar(value);
      if (key === "env") {
        while (indentOf(lines[index] as string) > indentOf(line)) {
          const [name, ...expression] = (lines[index] as string).trim().split(":");
          step.env[name as string] = scalar(expression.join(":"));
          index += 1;
        }
      }
      if (key === "run" && scalar(value) !== "|") step.run = scalar(value);
      if (key === "run" && scalar(value) === "|") {
        const body: string[] = [];
        while (
          index < lines.length &&
          ((lines[index] as string).trim() === "" ||
            indentOf(lines[index] as string) > indentOf(line))
        ) {
          body.push((lines[index] as string).slice(indentOf(line) + 2));
          index += 1;
        }
        step.run = `${body.join("\n").trimEnd()}\n`;
      }
    }
  }
  return {
    inputs,
    outputs,
    steps: steps.map((step) => ({ ...step, workingDirectory: step.workingDirectory })),
    versionLine,
  };
}

/** Each `name=value` line of a GITHUB_OUTPUT file. */
function outputsIn(path: string): Record<string, string> {
  const outputs: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const at = line.indexOf("=");
    if (at > 0) outputs[line.slice(0, at)] = line.slice(at + 1);
  }
  return outputs;
}

export interface StepResult {
  readonly id: string;
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

export interface ActionRun {
  /** The steps that ran, in order; a failed step is the last. */
  readonly steps: readonly StepResult[];
  readonly outputs: Readonly<Record<string, string>>;
  readonly summary: string;
}

/**
 * Runs the action's steps in `workspace` with `inputs` over the defaults, stopping at the
 * first step that fails, as a runner does. `env` is added to every step's environment.
 */
export function runAction(
  workspace: string,
  inputs: Readonly<Record<string, string>>,
  env: Readonly<Record<string, string>> = {},
): ActionRun {
  const action = readAction();
  const temp = mkdtempSync(join(workspace, "..", "runner-temp-"));
  const summary = join(temp, "summary.md");
  writeFileSync(summary, "");
  const values: Record<string, string> = {};
  for (const input of action.inputs) values[`inputs.${input.name}`] = input.default;
  for (const [name, value] of Object.entries(inputs)) values[`inputs.${name}`] = value;
  const evaluate = (text: string) =>
    text.replace(/\$\{\{\s*([\w.-]+)\s*\}\}/g, (_, name: string) => values[name] ?? "");

  const results: StepResult[] = [];
  for (const step of action.steps) {
    const output = join(temp, `${step.id}.output`);
    const script = join(temp, `${step.id}.sh`);
    writeFileSync(output, "");
    writeFileSync(script, step.run);
    const stepEnv: Record<string, string> = {};
    for (const [name, value] of Object.entries(step.env)) stepEnv[name] = evaluate(value);
    const result = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", script], {
      cwd: join(workspace, evaluate(step.workingDirectory ?? ".")),
      encoding: "utf8",
      env: {
        ...process.env,
        ...env,
        ...stepEnv,
        GITHUB_ACTION_PATH: root,
        GITHUB_OUTPUT: output,
        GITHUB_STEP_SUMMARY: summary,
        GITHUB_WORKSPACE: workspace,
        RUNNER_TEMP: temp,
      },
    });
    results.push({
      id: step.id,
      status: result.status,
      stdout: result.stdout,
      stderr: result.stderr,
    });
    for (const [name, value] of Object.entries(outputsIn(output))) {
      values[`steps.${step.id}.outputs.${name}`] = value;
    }
    if (result.status !== 0) break;
  }
  const outputs: Record<string, string> = {};
  for (const [name, expression] of Object.entries(action.outputs)) {
    outputs[name] = evaluate(expression);
  }
  return { steps: results, outputs, summary: readFileSync(summary, "utf8") };
}
