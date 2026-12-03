// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { renderJson } from "../adapters/report-json.js";
import { renderText } from "../adapters/report-text.js";
import type { CorpusPorts } from "../app/load-corpus.js";
import { scoreDirectories } from "../app/score.js";
import type { GateConfig } from "../domain/gate.js";
import { choiceFlag, countFlag, type FlagSpec, ratioFlag, readFlags } from "./args.js";
import { EXIT_FAILED, EXIT_OK } from "./exit-codes.js";
import type { CliIo } from "./run.js";

const SPEC: FlagSpec = {
  usage:
    "redact-bench score --corpus C --run DIR [--out DIR] [--types A,B] [--format F] [--min-recall X] [--min-precision X] [--max-errors N]",
  flags: ["corpus", "run", "out", "types", "format", "min-recall", "min-precision", "max-errors"],
  later: ["baseline", "max-leaks", "config"],
  required: ["corpus", "run"],
};

// `markdown` is listed so that asking for it says when it arrives, instead of "unknown".
const FORMATS = ["text", "json"] as const;

/** `score`: scores a run directory against its corpus. Exits 1 when the gate fails. */
export async function scoreCommand(
  argv: readonly string[],
  io: CliIo,
  ports: CorpusPorts,
): Promise<number> {
  const flags = readFlags(argv, SPEC);
  const format = choiceFlag(flags, "format", FORMATS, "text", SPEC);
  const minRecall = ratioFlag(flags, "min-recall", SPEC);
  const minPrecision = ratioFlag(flags, "min-precision", SPEC);
  const maxErrors = countFlag(flags, "max-errors", SPEC);
  const gate: GateConfig = {
    ...(minRecall === undefined ? {} : { recall: { min: minRecall } }),
    ...(minPrecision === undefined ? {} : { precision: { min: minPrecision } }),
    ...(maxErrors === undefined ? {} : { maxErrors }),
  };
  const types = flags.types
    ?.split(",")
    .map((type) => type.trim())
    .filter((type) => type !== "");

  const report = await scoreDirectories(
    {
      corpus: flags.corpus ?? "",
      run: flags.run ?? "",
      options: { gate, ...(types === undefined ? {} : { types }) },
    },
    ports,
  );

  const json = renderJson(report);
  if (flags.out !== undefined) await ports.storage.writeFiles(flags.out, { "report.json": json });
  const shown = format === "json" ? json : renderText(report);
  for (const line of shown.replace(/\n$/, "").split("\n")) io.stdout(line);
  return report.gate.passed ? EXIT_OK : EXIT_FAILED;
}
