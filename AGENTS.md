# redact-bench

Scores any PII or PHI redactor against synthetic documents with known ground truth, measures
what OCR noise does to that score, and fails CI when recall drops. A TypeScript CLI and
library, published to npm.

`docs/SPEC.md` says what to build. `docs/PLAN.md` says in what order. This file says how to
work in this repo. Read all three before writing code. Do not add a `CLAUDE.md`: Claude Code
(2.1.277 or later) reads `AGENTS.md` directly, but only when no `CLAUDE.md` exists.

## Commands

Everything runs through the Taskfile. CI calls the same tasks, and ci-parity enforces that.
Task bodies call `pnpm` or `node scripts/*.mjs` and nothing else, so every task runs the
same on Windows, macOS and Linux.

- `task install` installs from the lockfile; `task build` compiles to `dist/`
- `task lock` resolves `pnpm-lock.yaml`; commit the one the `lock` workflow uploads
- `task test` runs every group; `task test:unit`, `test:architecture`, `test:integration`
  and `test:e2e` run one. `task test -- -u` rewrites goldens: read the diff, every change
  must be meant
- `task lint` runs `lint:format` (Biome), `lint:types`, `lint:headers`, `lint:actions`
  (actionlint, zizmor), `lint:schemas` and `lint:package`; `task fmt` formats
- `task pack` writes the npm tarball to `./artifacts/`
- `task corpus:sample` writes a few generated documents to `./artifacts/sample/` to read
- `task scoreboard` regenerates `docs/scoreboard/` and the README's scoreboard block;
  `task scoreboard:check` fails when either is stale
- `task scrub` greps the tree for the terms in `$SCRUB_TERMS_FILE` (see Clean room)
- `task hooks:install` points git at `.githooks/`
- `task ci` runs lint, build, test, pack, scoreboard:check, scrub

`task ci` must be green before you call any step done.

## Decisions already made (do not relitigate)

- Node 22.13 or later, ESM only. One package, `redact-bench`, with one bin, `redact-bench`.
  TypeScript current stable with `strict`, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`, `verbatimModuleSyntax` and `erasableSyntaxOnly`. Built with
  `tsc`; no bundler.
- pnpm (pinned in `packageManager`), Vitest, fast-check, Biome. Scripts are plain `.mjs`.
- No runtime dependencies. Arguments use `node:util` `parseArgs`, hashing `node:crypto`,
  HTTP the global `fetch`, processes `node:child_process`. `@openredaction/core` and
  `@redactpii/node` are optional peers, loaded with dynamic `import()` and pinned to an
  exact version in `devDependencies`. Nothing else without a decision record first.
- Config is JSON. No YAML parser.
- Offsets are Unicode code points inside the tool and in every file it writes. A redactor
  or a hand-made corpus declares its own unit, converted at the boundary (SPEC 4).
- The scoring definitions, file formats, protocol messages, option names, messages and
  exit codes are fixed by `docs/SPEC.md`. Changing one is a spec change.
- License Apache-2.0. Every `.ts` and `.mjs` file, YAML file and git hook starts with a
  comment reading `Copyright (c) Jimmy Kurian <year>. Licensed under the Apache License,
  Version 2.0.` JSON, JSONL, Markdown, goldens and lockfiles are exempt.

If a decision turns out to be wrong, write a record in `docs/architecture/decisions/` with
status Proposed, then stop and ask. Do not quietly work around it.

## Layout

- `src/domain/`: text and offsets, spans, scoring, statistics, gate rules
- `src/corpus/`: the generator: PRNG, value generators, templates, noise models
- `src/app/`: the use cases (generate, validate, run, score, compare, baseline, doctor,
  explain) and the ports they need
- `src/adapters/`: files, the process protocol, HTTP, built-in redactors, report formats
- `src/cli/`: arguments, exit codes, wiring. `src/index.ts`: the public API, re-exports only
- `schemas/`, `corpora/`, `examples/`, `scripts/`, `tests/`, `docs/`

Dependencies point inward: `cli` to `adapters` to `app` to `corpus` to `domain`. `domain`
and `corpus` are pure: no `node:` imports, no I/O, no clock. Nothing imports `src/index.ts`.
`tests/architecture/` checks all three rules; run it instead of checking by hand.

## Code conventions

- Errors are typed, carry a code, and read as sentences that name the document id, the
  field and the fix. The CLI maps codes to exit codes in one place.
- Output never relies on color, position or symbols: every status is a word (`PASS`,
  `FAIL`, `redacted`, `missed`), no ANSI escapes, and `--format json` carries everything
  the text shows.
- Document text and entity values appear only in `explain` output on the terminal. Reports,
  logs, errors and markdown carry ids, types, counts and offsets, never values.
- No network access except the `presidio` adapter calling the URL it was given. No
  telemetry. Redactors are never handed credentials.
- The public API is what SPEC 14 lists, with TSDoc on every export. Everything else stays
  unexported.

## Determinism

The same seed must give the same bytes on every OS and Node version, because published
numbers cite a corpus digest.

- In `domain` and `corpus`: no `Math.random`, no `Date`, no locale APIs (`localeCompare`,
  `toLocale*`, `Intl`). Randomness comes from the seeded PRNG streams in SPEC 9.5.
- Sort with explicit comparators. Write LF only. Write JSON keys in the documented order.
  Ratios are `Math.round(x * 1e4) / 1e4`.
- Wall-clock data lives in `run.json` and nowhere else. `.gitattributes` forces LF.
- A change that alters generator output bumps `GENERATOR_VERSION` and the pinned digests in
  the same pull request, and says so in the changelog.

## Testing

- Unit tests sit next to the code as `*.test.ts`, table style, in `// Arrange`, `// Act`
  and `// Assert` sections. Prefer a new fixture to a mock.
- Every output format has goldens. Every worked example in the SPEC is a test that asserts
  the SPEC's numbers.
- Property tests (fast-check) cover offset conversion, span remapping under noise, and the
  scoring invariants in SPEC 6.5.
- Third-party adapters run against the exact pinned library version. Each has one smoke
  assertion on easy text, so a mis-wired adapter fails a test instead of publishing a bad
  number for someone else's library.
- `tests/e2e/` runs the built CLI as a process, installs the packed tarball in a temp
  project, and drives the example redactors (Python only where `python3` exists).

## Synthetic data and clean room

- Every identifier in this tree is synthetic: produced by the generator from a seed, or
  taken from the short list in `tests/fixtures/README.md`. No real person's data, ever.
- Write every template, label list, vocabulary and fixture fresh. Do not import documents,
  rows, templates or goldens from any existing corpus, private or public.
- This is a from-scratch implementation. Do not read, copy or adapt code from any private
  or client codebase on this machine. No client names, ticket IDs or internal URLs anywhere.
- One exception, for repo plumbing only: the maintainer's public repositories
  `github.com/jimmykurian/ci-parity` and `github.com/jimmykurian/tenantguard`. Read them for
  git hooks, `.gitmessage`, the pull request and issue templates, the header check, the
  workflow plumbing (secret scan, report job, release-please), the community and policy
  files and the shape of `AGENTS.md`, and adapt those here. No product code from them,
  and nothing from anywhere else.
- `$SCRUB_TERMS_FILE` points at a private term list outside the repo. `task scrub` must pass
  before every commit; unset, it warns and passes. Never put the terms in a tracked file.
- Fix a gitleaks hit; never allowlist it.

## Workflow

- Work one phase of `docs/PLAN.md` at a time, on one branch with one pull request
  (`feat/phase-1-scoring`). Never commit to `main`. Tick the checkboxes as you go.
- When a phase's acceptance criteria pass and `task ci` is green: commit, push, open the
  pull request with the template filled in, summarize in a few lines, and stop. Do not
  start the next phase until asked.
- Conventional Commits with the scopes in `.gitmessage`. Small commits. Commit messages
  carry no co-author, generated-by or session trailers.
- Every `run:` step in this repo's workflows calls `task`. Third-party actions are pinned to
  a full commit SHA with a version comment.
- Keep this file under 150 lines and `README.md` accurate at the end of every phase.

## Do not

- Do not implement anything under Phase 7 (backlog) in `docs/PLAN.md`.
- Do not add a command, flag, option, metric, noise model, entity type or output field the
  SPEC does not list. Propose it in a decision record first.
- Do not add a runtime dependency.
- Do not weaken a scoring rule to make a redactor, or a test, look better.
