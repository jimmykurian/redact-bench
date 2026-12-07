// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { renderExplanation } from "../adapters/explain-text.js";
import { explainDirectories } from "../app/explain.js";
import type { CorpusPorts } from "../app/load-corpus.js";
import { loadConfig } from "../app/settings.js";
import { type FlagSpec, flagOrConfig, readFlags } from "./args.js";
import { EXIT_OK } from "./exit-codes.js";
import type { CliIo } from "./run.js";

const SPEC: FlagSpec = {
  usage: "redact-bench explain --corpus C --run DIR --doc ID [--config FILE]",
  flags: ["corpus", "run", "doc", "config"],
  required: ["run", "doc"],
};

/**
 * `explain`: prints one document with what the redactor did to it. This is the only
 * command that prints document text, and it prints it to the terminal only.
 */
export async function explainCommand(
  argv: readonly string[],
  io: CliIo,
  ports: CorpusPorts,
): Promise<number> {
  const flags = readFlags(argv, SPEC);
  const config = await loadConfig(flags.config, ports.storage);
  const corpus = flagOrConfig(flags, "corpus", config.corpus, "corpus", SPEC);
  const types = config.scope?.types;
  const explained = await explainDirectories(
    {
      corpus,
      run: flags.run ?? "",
      doc: flags.doc ?? "",
      ...(types === undefined ? {} : { types }),
    },
    ports,
  );
  const shown = renderExplanation(explained.explanation, explained);
  for (const line of shown.replace(/\n$/, "").split("\n")) io.stdout(line);
  return EXIT_OK;
}
