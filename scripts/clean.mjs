// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Removes the directories named as arguments, relative to the repository root.
// Usage: node scripts/clean.mjs dist artifacts

import { rmSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";

const root = process.cwd();
for (const name of process.argv.slice(2)) {
  const target = resolve(root, name);
  const inside = relative(root, target);
  if (inside === "" || inside.startsWith("..") || isAbsolute(inside)) {
    console.error(
      `clean: "${name}" is not a directory inside the repository; nothing was removed.`,
    );
    process.exit(1);
  }
  rmSync(target, { recursive: true, force: true });
}
