# 0018. The reference is the contract

- Status: Accepted
- Date: 2026-12-07

## Context

Decided before the first commit, when the contract was `docs/SPEC.md`, and listed in
`AGENTS.md` until the docs were split up
([0020](0020-the-docs-replace-the-specification-and-the-plan.md)). A benchmark is only
useful while a number means the same thing from one version to the next.

## Decision

The scoring definitions, the file formats, the protocol messages, the option names, the
messages and the exit codes are fixed by [docs/reference/](../../reference/README.md).
Changing one is a change to the reference first, with a decision record. Nothing is added
that the reference does not list: no command, flag, option, metric, noise model, entity
type or output field.

## Consequences

- A pull request that changes behavior changes a reference page in the same diff.
- Goldens freeze every output format, and a test snapshots the public API, so a change to
  the contract shows up in review.
- A scoring rule is never weakened to make a redactor, or a test, look better.
