// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Points git at the hooks in .githooks/ (pre-commit, commit-msg, pre-push).

import { execFileSync } from "node:child_process";

execFileSync("git", ["config", "core.hooksPath", ".githooks"], { stdio: "inherit" });
console.log("hooks:install: git now runs the hooks in .githooks/.");
