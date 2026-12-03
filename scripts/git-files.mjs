// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The files git would commit: tracked files and new ones it does not ignore. Build output
// and installed packages are never listed.

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

/** @returns {string[]} repository-relative paths with forward slashes, sorted */
export function gitFiles() {
  const out = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  const files = out.split("\0").filter((file) => file !== "" && existsSync(file));
  return files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
