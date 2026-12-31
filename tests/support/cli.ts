// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { fileURLToPath } from "node:url";
import { readPackageInfo } from "../../src/adapters/package-info.js";
import { processLink } from "../../src/adapters/process-link.js";
import {
  openHost,
  type RedactorHost,
  type RedactorSpec,
} from "../../src/adapters/redactor-host.js";
import { corpusPorts } from "../../src/adapters/storage.js";
import { systemSurroundings } from "../../src/adapters/surroundings.js";
import { tesseractEngine } from "../../src/adapters/tesseract.js";
import type { OcrEngine, RedactorLink } from "../../src/app/ports.js";
import { runCli } from "../../src/cli/run.js";

/** The absolute path of a file or directory under `tests/fixtures/`. */
export function fixture(path: string): string {
  return fileURLToPath(new URL(`../fixtures/${path}`, import.meta.url));
}

/**
 * An in-process redactor without the worker thread: the same host code, run inline. The
 * tests here run from source, where a worker cannot load a TypeScript file; `tests/e2e/`
 * covers the real thread.
 */
export function inlineLink(spec: RedactorSpec): RedactorLink {
  let host: RedactorHost | undefined;
  return {
    async start() {
      host = await openHost(spec);
      return host.ready;
    },
    async request(id, text) {
      const reply = await (host as RedactorHost).answer(id, text);
      return reply.type === "result"
        ? { kind: "result", result: reply.result }
        : { kind: "error", message: reply.message };
    },
    async close() {
      await host?.close();
    },
    async stop() {
      host = undefined;
    },
  };
}

/** Runs the CLI in this process against the real file system, and captures what it prints. */
export async function cli(argv: readonly string[], ocr: () => OcrEngine = tesseractEngine) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(
    argv,
    { stdout: (line) => out.push(line), stderr: (line) => err.push(line) },
    {
      packageInfo: readPackageInfo,
      ports: { ...corpusPorts, surroundings: systemSurroundings },
      links: { inProcess: inlineLink, command: processLink },
      ocr,
    },
  );
  return {
    code,
    stdout: out.map((line) => `${line}\n`).join(""),
    stderr: err.map((line) => `${line}\n`).join(""),
  };
}

/** The `-- COMMAND` arguments that start one of the doubles in `tests/fixtures/redactors/`. */
export function double(name: string, ...args: readonly string[]): string[] {
  return ["--", process.execPath, fixture(`redactors/${name}.mjs`), ...args];
}

/** The `-- COMMAND` arguments that start a one-line Node script as a redactor. */
export function inlineScript(script: string): string[] {
  return ["--", process.execPath, "-e", script];
}

/** The `-- COMMAND` arguments that start `examples/node-regex/redactor.mjs`. */
export const NODE_EXAMPLE: readonly string[] = [
  "--",
  process.execPath,
  fileURLToPath(new URL("../../examples/node-regex/redactor.mjs", import.meta.url)),
];
