// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { RedactBenchError } from "../../domain/errors.js";
import type { Redactor } from "../../domain/redactor.js";
import { readPackageInfo } from "../package-info.js";
import { openredaction } from "./openredaction.js";
import { checkOptions, type RedactorOptions } from "./options.js";
import { presidio } from "./presidio.js";
import { redactpii } from "./redactpii.js";
import { noop, redactAll, regexBaseline } from "./simple.js";

function plain(name: string, build: (version: string) => Redactor) {
  return (options: RedactorOptions): Redactor => {
    checkOptions(name, options, []);
    return build(readPackageInfo().version);
  };
}

const BUILTINS: Readonly<
  Record<string, (options: RedactorOptions) => Redactor | Promise<Redactor>>
> = {
  noop: plain("noop", noop),
  "redact-all": plain("redact-all", redactAll),
  "regex-baseline": plain("regex-baseline", regexBaseline),
  openredaction,
  redactpii,
  presidio,
};

/** The names `--redactor` takes, in the order of docs/reference/redactors.md. */
export const BUILTIN_REDACTORS: readonly string[] = Object.keys(BUILTINS);

/**
 * Builds one of the built-in redactors of docs/reference/redactors.md by name. Rejects with an error whose
 * message names the fix when the name or an option is unknown, or when the optional
 * package an adapter needs is not installed.
 */
export async function builtinRedactor(name: string, options: object = {}): Promise<Redactor> {
  const build = Object.hasOwn(BUILTINS, name) ? BUILTINS[name] : undefined;
  if (build === undefined) {
    throw new RedactBenchError(
      "usage",
      `"${name}" is not a built-in redactor. Use one of: ${BUILTIN_REDACTORS.join(", ")}.`,
    );
  }
  return build(options as RedactorOptions);
}
