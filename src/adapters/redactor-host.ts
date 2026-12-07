// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Loads a built-in redactor or an --adapter module and answers requests with it. The
// worker thread runs this; it holds no thread code itself, so a test can run it inline.

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { RedactBenchError } from "../domain/errors.js";
import type { RedactorReady } from "../domain/protocol.js";
import { describeRedactor, type Redactor } from "../domain/redactor.js";
import { builtinRedactor } from "./redactors/index.js";

/** Which in-process redactor to load. It crosses to the worker as JSON. */
export type RedactorSpec =
  | { readonly kind: "builtin"; readonly name: string; readonly options: Record<string, unknown> }
  | { readonly kind: "adapter"; readonly file: string; readonly options: Record<string, unknown> };

/** What the host answers to one request. */
export type HostReply =
  | { readonly type: "result"; readonly id: string; readonly result: unknown }
  | { readonly type: "error"; readonly id: string; readonly message: string };

/** A loaded and initialized redactor. */
export interface RedactorHost {
  readonly ready: RedactorReady;
  answer(id: string, text: string): Promise<HostReply>;
  close(): Promise<void>;
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Loads the module `--adapter` names: its default export is a redactor, or a function
 * that takes the options and returns one, or a promise of one (docs/reference/redactors.md).
 */
export async function loadAdapter(
  file: string,
  options: Record<string, unknown>,
): Promise<Redactor> {
  let loaded: { default?: unknown };
  try {
    loaded = (await import(pathToFileURL(resolve(file)).href)) as { default?: unknown };
  } catch (error) {
    throw new RedactBenchError(
      "usage",
      `The adapter ${file} could not be loaded: ${reason(error)}`,
    );
  }
  const exported = loaded.default;
  const built: unknown =
    typeof exported === "function"
      ? await (exported as (options: object) => unknown)(options)
      : exported;
  const described = describeRedactor(built);
  if (!described.ok) {
    throw new RedactBenchError(
      "usage",
      `The adapter ${file} cannot be used: its default export, or what that function returns, ${described.message}`,
    );
  }
  return built as Redactor;
}

/** Loads the redactor, runs its `init` and gets ready to answer. */
export async function openHost(spec: RedactorSpec): Promise<RedactorHost> {
  const redactor =
    spec.kind === "builtin"
      ? await builtinRedactor(spec.name, spec.options)
      : await loadAdapter(spec.file, spec.options);
  const described = describeRedactor(redactor);
  if (!described.ok) throw new RedactBenchError("usage", `The redactor ${described.message}`);
  try {
    await redactor.init?.();
  } catch (error) {
    if (error instanceof RedactBenchError) throw error;
    throw new RedactBenchError(
      "redactor-failed",
      `The redactor "${described.ready.name}" failed in init: ${reason(error)}`,
    );
  }
  return {
    ready: described.ready,
    async answer(id, text) {
      try {
        return { type: "result", id, result: await redactor.redact(text) };
      } catch (error) {
        return { type: "error", id, message: reason(error) };
      }
    },
    async close() {
      await redactor.close?.();
    },
  };
}
