// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { type CorpusPorts, checkCorpusDirectory } from "../app/load-corpus.js";
import { loadConfig } from "../app/settings.js";
import { type FlagSpec, flagOrConfig, readFlags } from "./args.js";
import { EXIT_NO_SCORE, EXIT_OK } from "./exit-codes.js";
import type { CliIo } from "./run.js";

const SPEC: FlagSpec = {
  usage: "redact-bench validate --corpus C [--config FILE]",
  flags: ["corpus", "config"],
};

/** How many problems `validate` prints before it only counts the rest. */
export const MAX_PRINTED_ISSUES = 20;

/** `validate`: checks a corpus directory against docs/reference/corpus-format.md. Exits 2 when it is not valid. */
export async function validateCommand(
  argv: readonly string[],
  io: CliIo,
  ports: CorpusPorts,
): Promise<number> {
  const flags = readFlags(argv, SPEC);
  const config = await loadConfig(flags.config, ports.storage);
  const dir = flagOrConfig(flags, "corpus", config.corpus, "corpus", SPEC);
  const checked = await checkCorpusDirectory(dir, ports);
  if (!checked.ok) {
    for (const issue of checked.issues.slice(0, MAX_PRINTED_ISSUES)) {
      io.stderr(`${issue.rule}: ${issue.message}`);
    }
    const hidden = checked.issues.length - MAX_PRINTED_ISSUES;
    if (hidden > 0) io.stderr(`And ${hidden} more problems; fix these and validate again.`);
    io.stderr(`verdict: FAIL; the corpus at ${dir} has ${checked.issues.length} problem(s).`);
    return EXIT_NO_SCORE;
  }
  const { corpus } = checked;
  io.stdout("verdict: PASS");
  io.stdout(`corpus: ${corpus.name}`);
  io.stdout(`documents: ${corpus.counts.documents}`);
  io.stdout(`entities: ${corpus.counts.entities}`);
  io.stdout(`decoys: ${corpus.counts.decoys}`);
  for (const [type, count] of Object.entries(corpus.counts.byType)) {
    io.stdout(`type ${type}: ${count}`);
  }
  io.stdout(`digest: ${corpus.digest}`);
  return EXIT_OK;
}
