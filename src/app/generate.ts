// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The generate use case (docs/reference/generator.md): checks what was asked for, runs the generator, counts
// the result and stamps the digest through a port.

import {
  generateDocuments,
  isProfile,
  PROFILE,
  PROFILE_NAMES,
  templatesOf,
} from "../corpus/generate.js";
import { GENERATOR_VERSION } from "../corpus/generator-version.js";
import {
  DEFAULT_NOISE,
  type GeneratedNoise,
  isNoiseModel,
  type NoiseLevels,
} from "../corpus/noise.js";
import { CORPUS_FORMAT, type Corpus, countCorpus } from "../domain/corpus.js";
import { serializeDocuments, serializeManifest } from "../domain/corpus-serialize.js";
import { RedactBenchError } from "../domain/errors.js";
import type { Digest, Storage } from "./ports.js";

/** What `generateCorpus` is asked for. */
export interface GenerateOptions {
  /** Any string. The same seed and settings give the same bytes everywhere. */
  readonly seed: string;
  /** The profile: `"us-medical"`, the default, or `"generic"`. */
  readonly profile?: string;
  /** The number of base documents: 200 when absent. Each is written clean and noisy. */
  readonly docs?: number;
  /**
   * The probability of a noise model, from 0 to 1, for each one that should differ from
   * its default; or `false` to write clean documents only.
   */
  readonly noise?: Partial<Record<GeneratedNoise, number>> | false;
  /** The name of the corpus: the profile, a hyphen and the seed when absent. */
  readonly name?: string;
}

/** The default of `--docs`. */
export const DEFAULT_DOCS = 200;
// Document ids hold the base number in six digits.
const MAX_DOCS = 999_999;

/** What stamps a generated corpus: the digest, and the version of this package. */
export interface GeneratePorts {
  readonly digest: Digest;
  readonly version: string;
}

function usage(message: string): RedactBenchError {
  return new RedactBenchError("usage", message);
}

function noiseLevels(noise: GenerateOptions["noise"]): NoiseLevels | null {
  if (noise === false) return null;
  const levels: Record<GeneratedNoise, number> = { ...DEFAULT_NOISE };
  for (const [name, probability] of Object.entries(noise ?? {})) {
    if (!isNoiseModel(name)) {
      throw usage(
        `"${name}" is not a noise model. Use one of: ${Object.keys(DEFAULT_NOISE).join(", ")}.`,
      );
    }
    if (typeof probability !== "number" || !(probability >= 0 && probability <= 1)) {
      throw usage(`The probability of the noise model "${name}" must be a number from 0 to 1.`);
    }
    levels[name] = probability;
  }
  return levels;
}

/** Generates a corpus in memory, with its counts and its digest. */
export function generateCorpusWith(options: GenerateOptions, ports: GeneratePorts): Corpus {
  const { seed, profile = PROFILE, docs = DEFAULT_DOCS } = options;
  if (typeof seed !== "string" || seed === "") {
    throw usage("The seed must be a string that is not empty.");
  }
  if (options.name !== undefined && (typeof options.name !== "string" || options.name === "")) {
    throw usage("The name must be a string that is not empty; leave it out for the default.");
  }
  if (typeof profile !== "string" || !isProfile(profile)) {
    const names = PROFILE_NAMES.map((name) => `"${name}"`);
    throw usage(
      `"${profile}" is not a profile. The profiles are ${names.slice(0, -1).join(", ")} and ${names.at(-1)}.`,
    );
  }
  if (!Number.isInteger(docs) || docs < 1 || docs > MAX_DOCS) {
    throw usage(`The number of documents must be a whole number from 1 to ${MAX_DOCS}.`);
  }
  const noise = noiseLevels(options.noise);
  const documents = generateDocuments({ seed, profile, docs, noise });
  return {
    format: CORPUS_FORMAT,
    name: options.name ?? `${profile}-${seed}`,
    synthetic: true,
    offsets: "codepoint",
    generator: {
      version: ports.version,
      generatorVersion: GENERATOR_VERSION,
      profile,
      seed,
      docs,
      templates: templatesOf(profile),
      noise: noise === null ? {} : { ...noise },
    },
    counts: countCorpus(documents),
    digest: ports.digest(new TextEncoder().encode(serializeDocuments(documents))),
    documents,
  };
}

/** Writes `manifest.json` and `documents.jsonl` of a corpus into a directory. */
export async function writeCorpusTo(dir: string, corpus: Corpus, storage: Storage): Promise<void> {
  await storage.writeFiles(dir, {
    "manifest.json": serializeManifest(corpus),
    "documents.jsonl": serializeDocuments(corpus.documents),
  });
}

/** What the generate command is asked to do. */
export interface GenerateRequest {
  readonly options: GenerateOptions;
  readonly out: string;
  /** Whether to write into a directory that already exists. */
  readonly force: boolean;
}

/**
 * Generates a corpus and writes it to a directory. Refuses a path that already exists
 * unless `force` is set, before anything is generated.
 */
export async function generateDirectory(
  request: GenerateRequest,
  ports: GeneratePorts & { readonly storage: Storage },
): Promise<Corpus> {
  if (!request.force && (await ports.storage.exists(request.out))) {
    throw usage(
      `${request.out} already exists; choose another --out, or pass --force to write the corpus into it.`,
    );
  }
  const corpus = generateCorpusWith(request.options, ports);
  await writeCorpusTo(request.out, corpus, ports.storage);
  return corpus;
}
