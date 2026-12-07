// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCorpus } from "../app/load-corpus.js";
import type { Storage } from "../app/ports.js";
import type { Corpus } from "../domain/corpus.js";
import { RedactBenchError } from "../domain/errors.js";
import { sha256 } from "./sha256.js";

async function read(dir: string, name: string, fix: string): Promise<Uint8Array> {
  try {
    return await readFile(join(dir, name));
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String(error.code) : "unknown";
    const reason = code === "ENOENT" ? "there is no such file" : `the read failed with ${code}`;
    throw new RedactBenchError("io", `Cannot read ${join(dir, name)}: ${reason}; ${fix}`);
  }
}

/** The frozen corpora that ship in the package, by name (docs/reference/generator.md). They never change. */
export const FROZEN_CORPORA = ["us-medical-v1"] as const;

/**
 * Where a corpus is: the directory shipped in the package when the value is the name of
 * a frozen corpus, and otherwise the value itself, as a directory path.
 */
export function corpusDirectory(nameOrDir: string): string {
  return (FROZEN_CORPORA as readonly string[]).includes(nameOrDir)
    ? fileURLToPath(new URL(`../../corpora/${nameOrDir}`, import.meta.url))
    : nameOrDir;
}

/** The directories redact-bench works on, on the local file system. */
export const fileStorage: Storage = {
  async readCorpus(nameOrDir) {
    const dir = corpusDirectory(nameOrDir);
    const fix = "a corpus is a directory with manifest.json and documents.jsonl.";
    return {
      manifest: await read(dir, "manifest.json", fix),
      documents: await read(dir, "documents.jsonl", fix),
    };
  },
  async readRun(dir) {
    const fix = "a run is a directory with run.json and predictions.jsonl.";
    return {
      run: await read(dir, "run.json", fix),
      predictions: await read(dir, "predictions.jsonl", fix),
    };
  },
  async writeFiles(dir, files) {
    try {
      await mkdir(dir, { recursive: true });
      for (const [name, text] of Object.entries(files)) await writeFile(join(dir, name), text);
    } catch (error) {
      const code = error instanceof Error && "code" in error ? String(error.code) : "unknown";
      throw new RedactBenchError(
        "io",
        `Cannot write to ${dir}: the write failed with ${code}; choose a directory you can write to.`,
      );
    }
  },
  removeFiles: remove,
  async readFile(path) {
    try {
      return await readFile(path);
    } catch (error) {
      const code = error instanceof Error && "code" in error ? String(error.code) : "unknown";
      if (code === "ENOENT") return undefined;
      throw new RedactBenchError(
        "io",
        `Cannot read ${path}: the read failed with ${code}; check that it is a file you can read.`,
      );
    }
  },
  async writeFile(path, text) {
    try {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, text);
    } catch (error) {
      const code = error instanceof Error && "code" in error ? String(error.code) : "unknown";
      throw new RedactBenchError(
        "io",
        `Cannot write ${path}: the write failed with ${code}; choose a path you can write to.`,
      );
    }
  },
  async exists(path) {
    try {
      await access(path);
      return true;
    } catch {
      return false;
    }
  },
};

async function remove(dir: string, names: readonly string[]): Promise<void> {
  try {
    for (const name of names) await rm(join(dir, name), { force: true });
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String(error.code) : "unknown";
    throw new RedactBenchError(
      "io",
      `Cannot remove a file from ${dir}: the removal failed with ${code}; choose a directory you can write to.`,
    );
  }
}

/** The ports of the corpus use cases, on the local file system with `node:crypto`. */
export const corpusPorts = { storage: fileStorage, digest: sha256 };

/**
 * Reads a corpus from a directory, or the frozen corpus of that name (`us-medical-v1`),
 * checks the digest against the bytes of `documents.jsonl` and validates it (docs/reference/corpus-format.md).
 * Spans are converted to code points. Rejects with an error whose message names the
 * document and the broken rule.
 */
export function readCorpus(dirOrName: string): Promise<Corpus> {
  return loadCorpus(dirOrName, corpusPorts);
}
