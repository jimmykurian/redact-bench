// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import type { CorpusPorts } from "../app/load-corpus.js";
import { ocrDirectory } from "../app/ocr.js";
import type { OcrEngine } from "../app/ports.js";
import { loadConfig } from "../app/settings.js";
import { countFlag, type FlagSpec, readArguments } from "./args.js";
import { EXIT_OK } from "./exit-codes.js";
import type { CliIo } from "./run.js";

const SPEC: FlagSpec = {
  usage:
    "redact-bench ocr --corpus C --out DIR [--font NAME] [--dpi 150] [--name NAME] [--force] [--config FILE]",
  flags: ["corpus", "out", "font", "dpi", "name", "config"],
  switches: ["force"],
  required: ["corpus", "out"],
};

/** `ocr`: draws a corpus as pages, reads them back, and writes what was read as a corpus. */
export async function ocrCommand(
  argv: readonly string[],
  io: CliIo,
  ports: CorpusPorts & { readonly ocr: () => OcrEngine },
): Promise<number> {
  const { flags, switches } = readArguments(argv, SPEC);
  // ocr takes nothing from the config, but a config that is given must still be valid.
  await loadConfig(flags.config, ports.storage);
  const dpi = countFlag(flags, "dpi", SPEC);
  const out = flags.out ?? "";
  const corpus = await ocrDirectory(
    {
      corpus: flags.corpus ?? "",
      out,
      force: switches.includes("force"),
      ...(flags.font === undefined ? {} : { font: flags.font }),
      ...(dpi === undefined ? {} : { dpi }),
      ...(flags.name === undefined ? {} : { name: flags.name }),
    },
    ports,
  );
  const { counts, ocr } = corpus;
  // Each value is in a clean document once, and in the noisy one unless nothing was read.
  const values = (counts.entities + ocr.unreadable) / 2;
  io.stdout(`corpus: ${corpus.name}`);
  io.stdout(`out: ${out}`);
  io.stdout(`documents: ${counts.documents}`);
  io.stdout(`entities: ${counts.entities}`);
  io.stdout(`decoys: ${counts.decoys}`);
  for (const [type, count] of Object.entries(counts.byType)) io.stdout(`type ${type}: ${count}`);
  io.stdout(`engine: ${ocr.engine} ${ocr.version}`);
  io.stdout(`misread: ${ocr.misread} of ${values}`);
  io.stdout(`unreadable: ${ocr.unreadable} of ${values}`);
  io.stdout(`digest: ${corpus.digest}`);
  return EXIT_OK;
}
