# 0016. Config is JSON

- Status: Accepted
- Date: 2026-12-07

## Context

Decided before the first commit and listed in `AGENTS.md` until the docs were split up
([0020](0020-the-docs-replace-the-specification-and-the-plan.md)). A YAML config would
need a YAML parser, which would be a runtime dependency
([0015](0015-no-runtime-dependencies.md)) or a parser written here.

## Decision

`redact-bench.config.json` is JSON, and so is every file redact-bench reads or writes.
There is no YAML parser.

## Consequences

- A config has no comments. `schemas/config.schema.json` describes every key for an
  editor, and an unknown key is an error that names it.
- One parser, the platform's, reads every file.
