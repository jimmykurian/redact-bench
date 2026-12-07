# 0020. The docs replace the specification and the plan

- Status: Accepted
- Date: 2026-12-07

## Context

Two files carried the project while it was built: `docs/SPEC.md` (what to build) and
`docs/PLAN.md` (in what order). The plan's last phase says to graduate them: with every
phase built, the plan is history, and a specification that numbers its sections from 1 to
17 is harder to link to and to change than a page per subject.

## Decision

The two files are gone.

- The specification's content lives, word for word where it was a contract, in
  [docs/reference/](../../reference/README.md): the corpus format (with text and
  offsets), scoring, the process protocol, redactors, the generator, the noise models,
  runs and reports, the gate and the baseline, the CLI, `doctor`, the public API and the
  scoreboard rules. Its vocabulary and quality goals are in
  [docs/architecture/](../README.md), its account of this repository's CI in
  [docs/deployment/](../../deployment/releases-and-ci.md), and its positioning in
  [the "why" guide](../../guides/why.md).
- The plan's build is finished; git history and the changelog record it. Its backlog is
  the issues labelled [`roadmap`](https://github.com/jimmykurian/redact-bench/labels/roadmap).
- The decisions `AGENTS.md` listed as already made are records
  [0013](0013-node-22-13-esm-one-package-built-with-tsc.md) to
  [0019](0019-apache-2-0-with-per-file-headers.md).

Earlier records, comments and test names that said "SPEC" followed by a section number
now name the reference page. Fixture names such as `corpus-spec-example` keep their names.

## Consequences

The reference pages are the contract
([0018](0018-the-reference-is-the-contract.md)); a feature gets its reference page agreed
before code. A decision that turns out wrong gets a Proposed record, and work on it waits
until the maintainer accepts or rejects it.
