// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Checks the packed tarball in ./artifacts/ as a consumer would get it: publint for the
// package.json fields and the files they point at, are-the-types-wrong for whether the
// declarations resolve. The package is ESM only, so attw runs with that profile.
// `task lint:package` packs first.

import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const tarballs = readdirSync("artifacts").filter((name) => /^redact-bench-.*\.tgz$/.test(name));
if (tarballs.length !== 1) {
  console.error(
    `lint:package: expected one tarball in ./artifacts/ and found ${tarballs.length}; run "task pack".`,
  );
  process.exit(1);
}
const tarball = join("artifacts", tarballs[0]);

const checks = [
  ["publint", ["exec", "publint", "run", tarball, "--strict"]],
  ["are-the-types-wrong", ["exec", "attw", tarball, "--profile", "esm-only", "--format", "ascii"]],
];
let failed = 0;
for (const [name, args] of checks) {
  // pnpm is a .cmd shim on Windows, which only starts through a shell.
  const result = spawnSync("pnpm", args, { stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) {
    console.error(`lint:package: ${name} found a problem in ${tarball}.`);
    failed += 1;
  }
}
if (failed > 0) process.exit(1);
console.log(`lint:package: PASS (${tarball}).`);
