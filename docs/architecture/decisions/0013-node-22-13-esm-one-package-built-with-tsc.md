# 0013. Node 22.13 or later, ESM only, one package, built with `tsc`

- Status: Accepted
- Date: 2026-12-07

## Context

Decided before the first commit and listed in `AGENTS.md` until the docs were split up
([0020](0020-the-docs-replace-the-specification-and-the-plan.md)). Recorded here so that
it has a number.

## Decision

redact-bench runs on Node 22.13 or later ([0005](0005-the-node-floor-the-tests-run-on.md))
and is ESM only. It is one package, `redact-bench`, with one bin, `redact-bench`.
TypeScript is the current stable release with `strict`, `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes`, `verbatimModuleSyntax` and `erasableSyntaxOnly`. It is built
with `tsc`; there is no bundler.

## Consequences

- What ships is what `tsc` emits, file for file, so a stack trace points at a file a
  reader can open.
- `erasableSyntaxOnly` keeps the sources runnable by Node's own type stripping, which is
  how the tests run them.
- A CommonJS consumer has to use `import()`.
