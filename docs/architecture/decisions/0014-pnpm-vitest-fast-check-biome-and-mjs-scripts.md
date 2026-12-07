# 0014. pnpm, Vitest, fast-check, Biome, and scripts as plain `.mjs`

- Status: Accepted
- Date: 2026-12-07

## Context

Decided before the first commit and listed in `AGENTS.md` until the docs were split up
([0020](0020-the-docs-replace-the-specification-and-the-plan.md)).

## Decision

The package manager is pnpm, pinned in `packageManager`. Tests run on Vitest, property
tests on fast-check, and formatting and lint rules on Biome. Everything in `scripts/` is a
plain `.mjs` file that Node runs as it is. Every task in the Taskfile calls `pnpm` or
`node scripts/*.mjs` and nothing else.

## Consequences

- A task runs the same on Windows, macOS and Linux, because no task body is shell.
- A script needs no build step, so it can run before `dist/` exists.
- The lockfile is resolved on a public runner
  ([0004](0004-the-lockfile-comes-from-a-public-runner.md)).
