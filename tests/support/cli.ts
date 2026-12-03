// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { fileURLToPath } from "node:url";
import { readPackageInfo } from "../../src/adapters/package-info.js";
import { corpusPorts } from "../../src/adapters/storage.js";
import { runCli } from "../../src/cli/run.js";

/** The absolute path of a file or directory under `tests/fixtures/`. */
export function fixture(path: string): string {
  return fileURLToPath(new URL(`../fixtures/${path}`, import.meta.url));
}

/** Runs the CLI in this process against the real file system, and captures what it prints. */
export async function cli(argv: readonly string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(
    argv,
    { stdout: (line) => out.push(line), stderr: (line) => err.push(line) },
    { packageInfo: readPackageInfo, ports: corpusPorts },
  );
  return {
    code,
    stdout: out.map((line) => `${line}\n`).join(""),
    stderr: err.map((line) => `${line}\n`).join(""),
  };
}
