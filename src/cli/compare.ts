// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { renderComparisonJson, renderComparisonText } from "../adapters/comparison-render.js";
import { renderMarkdown } from "../adapters/report-markdown.js";
import { compareDirectories } from "../app/compare.js";
import type { CorpusPorts } from "../app/load-corpus.js";
import { loadConfig } from "../app/settings.js";
import { choiceFlag, type FlagSpec, flagOrConfig, readArguments, usageError } from "./args.js";
import { EXIT_OK } from "./exit-codes.js";
import type { CliIo } from "./run.js";
import { REPORT_FORMATS } from "./score.js";

const SPEC: FlagSpec = {
  usage:
    "redact-bench compare --corpus C --run DIR [--run DIR ...] [--format F] [--out FILE] [--config FILE]",
  flags: ["corpus", "format", "out", "config"],
  repeated: ["run"],
};

/**
 * `compare`: scores several runs on one corpus and prints one leaderboard. `--out FILE`
 * also writes what it prints, in the same format.
 */
export async function compareCommand(
  argv: readonly string[],
  io: CliIo,
  ports: CorpusPorts,
): Promise<number> {
  const parsed = readArguments(argv, SPEC);
  const config = await loadConfig(parsed.flags.config, ports.storage);
  const format = choiceFlag(parsed.flags, "format", REPORT_FORMATS, "text", SPEC);
  const runs = parsed.repeated.run ?? [];
  if (runs.length === 0) {
    throw usageError(SPEC, "No run was given; pass --run DIR once for each run to compare.");
  }
  const corpus = flagOrConfig(parsed.flags, "corpus", config.corpus, "corpus", SPEC);
  const types = config.scope?.types;
  const comparison = await compareDirectories(
    { corpus, runs, ...(types === undefined ? {} : { types }) },
    ports,
  );
  const shown =
    format === "json"
      ? renderComparisonJson(comparison)
      : format === "markdown"
        ? renderMarkdown(comparison)
        : renderComparisonText(comparison);
  if (parsed.flags.out !== undefined) await ports.storage.writeFile(parsed.flags.out, shown);
  for (const line of shown.replace(/\n$/, "").split("\n")) io.stdout(line);
  return EXIT_OK;
}
