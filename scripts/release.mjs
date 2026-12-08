// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The two steps of a release that the release workflow runs after `task pack`:
//
//   node scripts/release.mjs publish        publish the tarball in ./artifacts/ to npm, with provenance
//   node scripts/release.mjs attach <tag>   attach it to the GitHub Release of that tag
//
// Publishing uses npm trusted publishing: the workflow's OIDC token, no stored secret.
// Attaching needs GH_TOKEN. Neither is meant to run on a developer machine.

import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

function fail(message) {
  console.error(`release: ${message}`);
  process.exit(1);
}

const [step, tag] = process.argv.slice(2);
const tarballs = readdirSync("artifacts").filter((name) => /^redact-bench-.*\.tgz$/.test(name));
if (tarballs.length !== 1) {
  fail(`expected one tarball in ./artifacts/ and found ${tarballs.length}; run "task pack".`);
}
// The leading ./ matters: npm reads "artifacts/name.tgz" as a GitHub repository.
const tarball = `./${join("artifacts", tarballs[0])}`;

function run(program, args) {
  const result = spawnSync(program, args, { stdio: "inherit" });
  if (result.status !== 0) fail(`${program} ${args[0]} failed with exit ${result.status}.`);
}

// Trusted publishing needs npm 11.5.1 or later; an older npm publishes without the OIDC
// token, and the registry answers 404.
const TRUSTED_PUBLISHING_NPM = [11, 5, 1];

function checkNpm() {
  const result = spawnSync("npm", ["--version"], { encoding: "utf8" });
  const found = (result.stdout ?? "").trim();
  const parts = found.split(".").map(Number);
  for (const [index, least] of TRUSTED_PUBLISHING_NPM.entries()) {
    const part = parts[index] ?? Number.NaN;
    if (part > least) return;
    if (part !== least) {
      fail(
        `npm ${found || "(not found)"} cannot use trusted publishing; it needs ${TRUSTED_PUBLISHING_NPM.join(".")} or later. Run the publish job on Node 24.`,
      );
    }
  }
}

if (step === "publish") {
  checkNpm();
  run("npm", ["publish", tarball, "--provenance", "--access", "public"]);
} else if (step === "attach") {
  if (!tag) fail("give the tag, as in: node scripts/release.mjs attach v0.1.0");
  run("gh", ["release", "upload", tag, tarball, "--clobber"]);
} else {
  fail(`"${step ?? ""}" is not a step; use publish or attach.`);
}
console.log(`release: ${step} done for ${tarball}.`);
