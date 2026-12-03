// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Loads an optional peer with a dynamic import, and reads the version that was loaded.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { RedactBenchError } from "../../domain/errors.js";

/** An optional peer, as loaded. */
export interface Peer {
  readonly exports: Readonly<Record<string, unknown>>;
  /** The version in the package.json of the copy that was loaded. */
  readonly version: string | undefined;
}

function versionOf(specifier: string): string | undefined {
  try {
    let dir = dirname(createRequire(import.meta.url).resolve(specifier));
    for (let depth = 0; depth < 8; depth += 1) {
      try {
        const manifest: unknown = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
        if (typeof manifest === "object" && manifest !== null && "name" in manifest) {
          if (manifest.name === specifier && "version" in manifest) {
            return typeof manifest.version === "string" ? manifest.version : undefined;
          }
        }
      } catch {
        // No package.json at this level; look one folder up.
      }
      dir = dirname(dir);
    }
  } catch {
    // The package cannot be resolved for reading; the import below reports a missing one.
  }
  return undefined;
}

/**
 * Imports an optional peer. A package that is not installed rejects with a
 * `missing-peer` error that names the install command, pinned to the version the
 * adapter was written against.
 */
export async function importPeer(
  redactor: string,
  specifier: string,
  pinned: string,
): Promise<Peer> {
  let loaded: unknown;
  try {
    loaded = await import(specifier);
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String(error.code) : "";
    if (code !== "ERR_MODULE_NOT_FOUND" && code !== "MODULE_NOT_FOUND") throw error;
    throw new RedactBenchError(
      "missing-peer",
      `The redactor "${redactor}" needs the optional package ${specifier}, which is not installed; install it with "npm install ${specifier}@${pinned}".`,
    );
  }
  const exports = typeof loaded === "object" && loaded !== null ? loaded : {};
  return { exports: exports as Readonly<Record<string, unknown>>, version: versionOf(specifier) };
}

/** A class the peer exports, or a `redactor-failed` error that names what is missing. */
export function peerClass(
  peer: Peer,
  specifier: string,
  name: string,
): new (
  options: object,
) => Record<string, unknown> {
  const found = peer.exports[name];
  if (typeof found !== "function") {
    throw new RedactBenchError(
      "redactor-failed",
      `The installed ${specifier}${peer.version === undefined ? "" : ` ${peer.version}`} does not export "${name}"; install the version this adapter was written against.`,
    );
  }
  return found as new (
    options: object,
  ) => Record<string, unknown>;
}
