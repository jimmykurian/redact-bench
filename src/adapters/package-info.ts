// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readFileSync } from "node:fs";

/** The name and version of the installed package. */
export interface PackageInfo {
  readonly name: string;
  readonly version: string;
}

/**
 * Reads the name and version from the package.json that ships with this module. It sits
 * two folders up from both `src/adapters/` and `dist/adapters/`.
 */
export function readPackageInfo(): PackageInfo {
  const parsed: unknown = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  );
  if (typeof parsed === "object" && parsed !== null && "name" in parsed && "version" in parsed) {
    const { name, version } = parsed;
    if (typeof name === "string" && typeof version === "string") return { name, version };
  }
  throw new Error(
    "The package.json beside redact-bench has no name or version; reinstall the package.",
  );
}
