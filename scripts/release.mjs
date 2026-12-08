// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The steps of a release that the release workflow runs:
//
//   node scripts/release.mjs publish              publish the tarball in ./artifacts/ to npm, with provenance
//   node scripts/release.mjs attach <tag>         attach it to the GitHub Release of that tag
//   node scripts/release.mjs scoreboard <branch>  commit the regenerated scoreboard to the release PR's branch
//
// Publishing uses npm trusted publishing: the workflow's OIDC token, no stored secret.
// Attaching and the scoreboard commit need GH_TOKEN and GITHUB_REPOSITORY. None of these is
// meant to run on a developer machine. The scoreboard step only commits what `task
// scoreboard` already wrote: that runs third-party redactors, so it runs in another job,
// without the token.

import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

function fail(message) {
  console.error(`release: ${message}`);
  process.exit(1);
}

const [step, arg] = process.argv.slice(2);

function run(program, args) {
  const result = spawnSync(program, args, { stdio: "inherit" });
  if (result.status !== 0) fail(`${program} ${args[0]} failed with exit ${result.status}.`);
}

function output(program, args, input) {
  const result = spawnSync(program, args, { encoding: "utf8", input });
  if (result.status !== 0) {
    fail(
      `${program} ${args[0]} failed with exit ${result.status}: ${(result.stderr ?? "").trim()}`,
    );
  }
  return result.stdout;
}

function findTarball() {
  const tarballs = readdirSync("artifacts").filter((name) => /^redact-bench-.*\.tgz$/.test(name));
  if (tarballs.length !== 1) {
    fail(`expected one tarball in ./artifacts/ and found ${tarballs.length}; run "task pack".`);
  }
  // The leading ./ matters: npm reads "artifacts/name.tgz" as a GitHub repository.
  return `./${join("artifacts", tarballs[0])}`;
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

// What `task scoreboard` writes. A version bump changes the version the reference rows
// name, so the release PR fails `task scoreboard:check` until these are regenerated.
const SCOREBOARD_PATHS = ["README.md", "docs/scoreboard"];

const COMMIT_ON_BRANCH = `mutation ($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) { commit { oid } }
}`;

// Commits through the GraphQL API rather than git push, so the runner needs no git
// credentials and GitHub signs the commit. expectedHeadOid makes it fail, not overwrite,
// if Release Please moved the branch in the meantime.
function commitScoreboard(branch) {
  if (!branch) fail("give the branch, as in: node scripts/release.mjs scoreboard <branch>");
  const repository = process.env.GITHUB_REPOSITORY;
  if (!repository) fail("GITHUB_REPOSITORY is not set; the release workflow sets it.");

  const changed = output("git", ["status", "--porcelain", "--", ...SCOREBOARD_PATHS])
    .split("\n")
    .filter((line) => line.length > 0);
  if (changed.length === 0) {
    console.log(`release: the scoreboard on ${branch} is already current.`);
    return;
  }
  const additions = [];
  const deletions = [];
  for (const line of changed) {
    const path = line.slice(3);
    if (line.startsWith(" D")) deletions.push({ path });
    else additions.push({ path, contents: readFileSync(path).toString("base64") });
  }

  const version = JSON.parse(readFileSync("package.json", "utf8")).version;
  const body = JSON.stringify({
    query: COMMIT_ON_BRANCH,
    variables: {
      input: {
        branch: { repositoryNameWithOwner: repository, branchName: branch },
        message: { headline: `docs(scoreboard): name version ${version} in the reference rows` },
        expectedHeadOid: output("git", ["rev-parse", "HEAD"]).trim(),
        fileChanges: { additions, deletions },
      },
    },
  });
  const result = JSON.parse(output("gh", ["api", "graphql", "--input", "-"], body));
  const oid = result.data?.createCommitOnBranch?.commit?.oid;
  if (!oid) fail(`GitHub did not create the commit: ${JSON.stringify(result.errors ?? result)}`);
  console.log(`release: committed the scoreboard for ${version} to ${branch} as ${oid}.`);
}

if (step === "publish") {
  const tarball = findTarball();
  checkNpm();
  run("npm", ["publish", tarball, "--provenance", "--access", "public"]);
  console.log(`release: publish done for ${tarball}.`);
} else if (step === "attach") {
  if (!arg) fail("give the tag, as in: node scripts/release.mjs attach v0.1.0");
  const tarball = findTarball();
  run("gh", ["release", "upload", arg, tarball, "--clobber"]);
  console.log(`release: attach done for ${tarball}.`);
} else if (step === "scoreboard") {
  commitScoreboard(arg);
} else {
  fail(`"${step ?? ""}" is not a step; use publish, attach or scoreboard.`);
}
