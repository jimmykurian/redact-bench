# 0019. Apache-2.0, with a copyright line in every source file

- Status: Accepted
- Date: 2026-12-07

## Context

Decided before the first commit and listed in `AGENTS.md` until the docs were split up
([0020](0020-the-docs-replace-the-specification-and-the-plan.md)).

## Decision

The license is Apache-2.0. Every `.ts` and `.mjs` file, YAML file and git hook starts with
a comment reading `Copyright (c) Jimmy Kurian <year>. Licensed under the Apache License,
Version 2.0.` JSON, JSONL, Markdown, goldens and lockfiles are exempt. `task lint:headers`
checks it.

## Consequences

- A file copied out of the repository still says where it came from and under what terms.
- The frozen corpus and the scoreboard reports are data and carry no header; the
  `LICENSE` file covers them.
