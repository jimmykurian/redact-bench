# 0005. Raise the supported Node floor from 22.0 to 22.13

- Status: Proposed
- Date: 2026-12-02

## Context

`AGENTS.md` fixes "Node 22 or later", and `package.json` says `"node": ">=22"`. SPEC 17
asks CI to run the tests on Ubuntu with the oldest supported Node. The pinned tools do not
run that low: pnpm 11.21.0 requires Node 22.13 or later, vitest 5.1.2 requires `^22.12.0`,
and vite 8.3.8 requires `>=22.12.0`. So the oldest Node CI can install and test on is
22.13.0, and Node 22.0 to 22.12 is claimed but never exercised.

For now the `platforms` job tests on 22.13.0 and `engines` is unchanged.

## Decision

Proposed: say what is tested. Set `engines.node` to `>=22.13.0`, and read "Node 22 or
later" in `AGENTS.md` and SPEC 2 as "Node 22.13 or later".

## Consequences

- The claim and the CI job agree.
- Someone on Node 22.0 to 22.12 gets an engines warning on install. Node 22.13 came out in
  January 2025, and every 22.x release since is newer.

## Alternatives

Keep `>=22` and accept the untested range: the package has no dependencies and uses only
APIs that exist in 22.0, so it probably works, but nothing checks it. Or add a job that
runs the built CLI on Node 22.0.0 without pnpm or vitest, which tests the claim but needs
a second test harness for one job.
