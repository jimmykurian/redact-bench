# 0021. CI skips the checks that read only code when no code changed

- Status: Accepted
- Date: 2026-12-08

## Context

`ci.yml` ran every check on every pull request: the `Checks` job on Ubuntu, and `task
test` on Windows, macOS and Ubuntu with the oldest Node. A pull request that changes only
docs, markdown or another workflow waited minutes for the platform jobs, and for hosted
macOS runners that were sometimes unavailable for long spells. Each of those checks reads
nothing but code, so none of them can fail on such a change.

The release workflow also commits the regenerated scoreboard to the release pull request
with the workflow token, and a commit made that way starts no workflow, so the required
checks never arrived on it.

## Decision

A `changes` job runs `dorny/paths-filter` against a list of code paths: `src/`, `tests/`,
`scripts/`, `schemas/`, `corpora/`, `examples/`, `package.json`, the lockfile and pnpm
workspace file, the TypeScript, Vitest and Biome configs, `Taskfile.yml`, `mise.toml`,
`.node-version`, `.gitattributes` and `ci.yml`. When no changed file matches, the
`Checks` job skips its type check and its unit and architecture tests, and the platform
jobs skip every step. Every other check runs as before, since build, the integration and
end-to-end tests, pack, the package checks and the scoreboard check read the docs, the
README or the tarball.

A check is skipped only when `changes` says `false`. A push to `main` runs everything, and
so does a run whose `changes` job fails or says nothing. The platform jobs skip their
steps, not the job: a skipped matrix job reports under its unexpanded name, so a required
check such as `Tests (Windows)` would never arrive. With no code changed they run on
Ubuntu, because a step's condition is read only once a runner is assigned, and a job that
waits for a macOS runner would hold up the run.

`ci.yml` also runs on `workflow_dispatch`, and the release workflow starts it on the
release branch after its scoreboard commit. The filter then compares the branch with
`main` in git.

## Consequences

- A docs-only pull request is checked in about the time of the `Checks` job alone.
- CI no longer always runs the same set as `task ci`, though every step is still one of
  its tasks. `task ci` on a developer machine still runs everything.
- The list of code paths has to grow with the repository: a file that a build or a test
  reads, outside the list, would let a change to it skip checks that should run. The CI
  docs say so.
- A release pull request changes `package.json`, so it runs everything.
- The check table marks a skipped check "Skipped (no code changed)".

## Alternatives

- `paths` on the workflow trigger: a workflow that doesn't run leaves its required checks
  pending forever, so a docs-only pull request could never merge.
- Skipping the platform jobs with a job-level `if`: the skipped matrix job reports under
  its unexpanded name, which leaves the required checks pending, as above.
- Finer filters, per test group: integration and end-to-end tests read the docs, the
  README and the tarball, so almost nothing else could be skipped safely.
