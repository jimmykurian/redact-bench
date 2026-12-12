// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Lints the GitHub Actions workflows with actionlint and zizmor, and the action itself,
// action.yml, with zizmor (actionlint reads workflows only). Both are pinned in mise.toml;
// a missing tool is a failure, with the way to install it.

import { spawnSync } from "node:child_process";

const tools = [
  { name: "actionlint", args: [] },
  { name: "zizmor", args: ["--offline", ".github", "action.yml"] },
];

let failed = false;
for (const { name, args } of tools) {
  const result = spawnSync(name, args, { stdio: "inherit" });
  if (result.error) {
    console.error(
      `lint:actions: ${name} is not on PATH; run "mise install" to get the version in mise.toml.`,
    );
    failed = true;
  } else if (result.status !== 0) {
    console.error(`lint:actions: ${name} reported problems in .github/ or action.yml; fix them.`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
