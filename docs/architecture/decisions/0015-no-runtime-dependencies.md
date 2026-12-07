# 0015. No runtime dependencies

- Status: Accepted
- Date: 2026-12-07

## Context

Decided before the first commit and listed in `AGENTS.md` until the docs were split up
([0020](0020-the-docs-replace-the-specification-and-the-plan.md)). A tool that people run
over documents they are careful with should be easy to audit, and a dependency is code
nobody on the project wrote.

## Decision

The package has no runtime dependencies. Arguments are read with `node:util` `parseArgs`,
hashing is `node:crypto`, HTTP is the global `fetch`, and processes are
`node:child_process`. `@openredaction/core` and `@redactpii/node` are optional peers,
loaded with dynamic `import()` and pinned to an exact version in `devDependencies`, so
that their adapters are tested against the version the scoreboard names. Adding a runtime
dependency needs a decision record first.

## Consequences

- `npm install redact-bench` installs one package.
- Small things are written here instead of imported: the argument checks, the JSON Schema
  validator the lint uses
  ([0006](0006-a-small-schema-validator-in-scripts.md)), the PRNG.
- A user who wants the `openredaction` or `redactpii` row installs that library; a missing
  one exits 2 and names the install command.
