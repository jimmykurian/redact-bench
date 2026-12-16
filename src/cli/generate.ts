// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { DEFAULT_DOCS, type GenerateOptions, generateDirectory } from "../app/generate.js";
import type { CorpusPorts } from "../app/load-corpus.js";
import { loadConfig } from "../app/settings.js";
import type { NoiseModel } from "../domain/corpus.js";
import { countFlag, type FlagSpec, readArguments, usageError } from "./args.js";
import { EXIT_OK } from "./exit-codes.js";
import type { CliIo } from "./run.js";

const SPEC: FlagSpec = {
  usage:
    "redact-bench generate --seed S [--profile us-medical|generic] [--docs 200] [--noise k=v,...] [--no-noise] [--name NAME] --out DIR [--force] [--config FILE]",
  flags: ["seed", "profile", "docs", "noise", "name", "out", "config"],
  switches: ["no-noise", "force"],
  required: ["seed", "out"],
};

/** Reads `--noise label-split=0.5,linebreak=0` into probabilities by model. */
export function readNoise(text: string): Partial<Record<NoiseModel, number>> {
  const noise: Record<string, number> = {};
  for (const pair of text.split(",")) {
    const [name = "", value = ""] = pair.split("=").map((part) => part.trim());
    if (name === "" || value === "" || Number.isNaN(Number(value))) {
      throw usageError(
        SPEC,
        `--noise takes model=probability pairs separated by commas, and "${pair}" is not one.`,
      );
    }
    noise[name] = Number(value);
  }
  return noise;
}

/** `generate`: writes a synthetic corpus to a directory. */
export async function generateCommand(
  argv: readonly string[],
  io: CliIo,
  context: { readonly ports: CorpusPorts; readonly version: () => string },
): Promise<number> {
  const { flags, switches } = readArguments(argv, SPEC);
  // generate takes nothing from the config, but a config that is given must still be valid.
  await loadConfig(flags.config, context.ports.storage);
  const noNoise = switches.includes("no-noise");
  if (noNoise && flags.noise !== undefined) {
    throw usageError(SPEC, "--noise and --no-noise cannot be given together.");
  }
  const options: GenerateOptions = {
    seed: flags.seed ?? "",
    docs: countFlag(flags, "docs", SPEC) ?? DEFAULT_DOCS,
    ...(flags.profile === undefined ? {} : { profile: flags.profile }),
    ...(flags.name === undefined ? {} : { name: flags.name }),
    ...(noNoise ? { noise: false as const } : {}),
    ...(flags.noise === undefined ? {} : { noise: readNoise(flags.noise) }),
  };
  const out = flags.out ?? "";
  const corpus = await generateDirectory(
    { options, out, force: switches.includes("force") },
    { ...context.ports, version: context.version() },
  );
  io.stdout(`corpus: ${corpus.name}`);
  io.stdout(`out: ${out}`);
  io.stdout(`documents: ${corpus.counts.documents}`);
  io.stdout(`entities: ${corpus.counts.entities}`);
  io.stdout(`decoys: ${corpus.counts.decoys}`);
  for (const [type, count] of Object.entries(corpus.counts.byType)) {
    io.stdout(`type ${type}: ${count}`);
  }
  io.stdout(`digest: ${corpus.digest}`);
  return EXIT_OK;
}
