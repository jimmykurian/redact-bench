// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The steps of a release that the release workflow runs:
//
//   node scripts/release.mjs publish              publish the tarball in ./artifacts/ to npm, with provenance
//   node scripts/release.mjs attach <tag>         attach it to the GitHub Release of that tag
//   node scripts/release.mjs scoreboard <branch> <dir>  commit the scoreboard files downloaded to <dir>
//                                                       to the release PR's branch
//
// Publishing uses npm trusted publishing: the workflow's OIDC token, no stored secret.
// Attaching and the scoreboard commit need GH_TOKEN and GITHUB_REPOSITORY. None of these is
// meant to run on a developer machine. The scoreboard step only commits what `task
// scoreboard` already wrote: that runs third-party redactors, so it runs in another job,
// without the token.

import { spawnSync } from "node:child_process";
import { lstatSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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

// The files the scoreboard job uploaded are untrusted: that job ran third-party redactors,
// which could have changed what it uploads. They are read from a directory outside the
// checkout, and only regular files at paths the checkout already tracks as scoreboard
// output are copied in. Anything else stops the step before a file is copied, so nothing
// the upload carried can replace the code this step or a later one runs.
function acceptScoreboard(directory) {
  const allowed = new Set(
    output("git", ["ls-files", "-z", "--", ...SCOREBOARD_PATHS])
      .split("\0")
      .filter((path) => path.length > 0),
  );
  const accepted = [];
  const visit = (relative) => {
    const absolute = relative === "" ? directory : join(directory, relative);
    const entry = lstatSync(absolute);
    if (entry.isDirectory()) {
      for (const name of readdirSync(absolute).sort()) {
        visit(relative === "" ? name : `${relative}/${name}`);
      }
    } else if (!entry.isFile()) {
      fail(`the uploaded scoreboard has "${relative}", which is not a regular file.`);
    } else if (!allowed.has(relative)) {
      fail(`the uploaded scoreboard has "${relative}", which is not a scoreboard file.`);
    } else {
      accepted.push(relative);
    }
  };
  if (!directory || !lstatSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
    fail(`"${directory ?? ""}" is not the directory the scoreboard was downloaded to.`);
  }
  visit("");
  if (accepted.length === 0) fail("the uploaded scoreboard has no files.");
  for (const path of accepted) writeFileSync(path, readFileSync(join(directory, path)));
  console.log(`release: accepted ${accepted.length} scoreboard file(s).`);
}

const COMMIT_ON_BRANCH = `mutation ($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) { commit { oid } }
}`;

// Commits through the GraphQL API rather than git push, so the runner needs no git
// credentials and GitHub signs the commit. expectedHeadOid makes it fail, not overwrite,
// if Release Please moved the branch in the meantime.
function commitScoreboard(branch, directory) {
  const usage = "node scripts/release.mjs scoreboard <branch> <downloaded directory>";
  if (!branch || !directory) fail(`give the branch and the directory, as in: ${usage}`);
  const repository = process.env.GITHUB_REPOSITORY;
  if (!repository) fail("GITHUB_REPOSITORY is not set; the release workflow sets it.");

  acceptScoreboard(directory);
  const changed = output("git", ["diff", "--name-only", "-z", "--", ...SCOREBOARD_PATHS])
    .split("\0")
    .filter((path) => path.length > 0);
  if (changed.length === 0) {
    console.log(`release: the scoreboard on ${branch} is already current.`);
    return;
  }
  const additions = changed.map((path) => ({
    path,
    contents: readFileSync(path).toString("base64"),
  }));

  const version = JSON.parse(readFileSync("package.json", "utf8")).version;
  const body = JSON.stringify({
    query: COMMIT_ON_BRANCH,
    variables: {
      input: {
        branch: { repositoryNameWithOwner: repository, branchName: branch },
        message: { headline: `docs(scoreboard): name version ${version} in the reference rows` },
        expectedHeadOid: output("git", ["rev-parse", "HEAD"]).trim(),
        fileChanges: { additions },
      },
    },
  });
  const result = JSON.parse(output("gh", ["api", "graphql", "--input", "-"], body));
  const oid = result.data?.createCommitOnBranch?.commit?.oid;
  if (!oid) fail(`GitHub did not create the commit: ${JSON.stringify(result.errors ?? result)}`);
  console.log(`release: committed the scoreboard for ${version} to ${branch} as ${oid}.`);

  approveHeldRuns(repository, oid);
}

// GitHub holds the pull request's runs on a commit the workflow token made until someone
// approves them, and until then the pull request's required checks count as missing. A
// run started some other way doesn't help: the pull request is judged by the held one.
// So keep looking until the ci run, which carries the required checks, has appeared,
// approving every held run seen on the way: the labeller's or the assign workflow's run
// may appear first. If the token may not approve, or ci never appears, fail and say what
// to do, rather than leave the pull request blocked behind a passing job.
const REQUIRED_WORKFLOW = "ci";

function approveHeldRuns(repository, sha) {
  const manually = "approve the waiting workflow runs on the release pull request.";
  const approved = new Set();
  let required = false;
  for (let attempt = 0; attempt < 24 && !required; attempt += 1) {
    if (attempt > 0) spawnSync("sleep", ["5"]);
    const runs = JSON.parse(
      output("gh", [
        "api",
        `repos/${repository}/actions/runs?head_sha=${sha}&event=pull_request`,
        "--jq",
        "[.workflow_runs[] | {id, name, conclusion}]",
      ]),
    );
    for (const { id, name, conclusion } of runs) {
      if (name === REQUIRED_WORKFLOW) required = true;
      if (conclusion !== "action_required" || approved.has(id)) continue;
      const result = spawnSync(
        "gh",
        ["api", "-X", "POST", `repos/${repository}/actions/runs/${id}/approve`],
        { encoding: "utf8" },
      );
      if (result.status !== 0) {
        fail(`GitHub refused to approve "${name}" (${(result.stderr ?? "").trim()}); ${manually}`);
      }
      approved.add(id);
      console.log(`release: approved "${name}" on ${sha}.`);
    }
  }
  if (!required) {
    fail(
      `the ${REQUIRED_WORKFLOW} run never started on ${sha}; close and reopen the release pull request.`,
    );
  }
  if (approved.size === 0) console.log(`release: the pull request's runs on ${sha} were not held.`);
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
  commitScoreboard(arg, process.argv[4]);
} else {
  fail(`"${step ?? ""}" is not a step; use publish, attach or scoreboard.`);
}
