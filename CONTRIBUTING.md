# Contributing

Thanks for helping with redact-bench. Bug reports, wrong scores and focused pull requests
are all welcome. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).
Security issues go through [SECURITY.md](SECURITY.md), not public issues.

## Before you start

redact-bench's behavior is a contract, so most changes start in the docs:

- [docs/reference/](docs/reference/README.md) says what redact-bench does, word for word:
  the corpus format, the scoring definitions, the protocol, the option names, the messages
  and the exit codes. A new command, flag, option, metric, noise model, entity type or
  output field, or a change to one, needs agreement in an issue first, and updates the
  reference in the same pull request as the code.
- [docs/architecture/](docs/architecture/README.md) says how it is built, and
  [its decision records](docs/architecture/decisions/README.md) say why. A change to a
  decision starts as a record with status Proposed; work on it waits until it is accepted
  or rejected.
- The issues labelled
  [`roadmap`](https://github.com/jimmykurian/redact-bench/labels/roadmap) say what's
  planned next. Each feature is a `story`, split into `subtask` issues linked as
  sub-issues, all under the milestone
  [Roadmap after 0.1](https://github.com/jimmykurian/redact-bench/milestone/1). The
  [roadmap project](https://github.com/users/jimmykurian/projects/3) shows them by status,
  with a priority (P0 critical to P3 low) and a size (XS, an hour or two, to XL, more than
  a week). Maintainers open them with the Story and Subtask issue templates.
- [AGENTS.md](AGENTS.md) has the working rules for this repo, for people and coding agents
  alike.

For anything bigger than a small fix, open an issue first so we can agree on the approach.

If you maintain a library on the [scoreboard](docs/scoreboard/us-medical-v1.md) and a
different configuration is the fair one, send it as a pull request: the page says how.

## Getting started

**Prerequisites:**

- Node 22.13 or later, and pnpm at the version `package.json` pins (`corepack enable`
  gives you it).
- [Task](https://taskfile.dev).
- For `task lint:actions` and the git hooks: gitleaks, shellcheck, actionlint and zizmor. A hook check
  whose tool isn't installed is skipped with a warning.
- For the Python example's end-to-end test only: `python3`.

**Setup:**

```sh
git clone https://github.com/jimmykurian/redact-bench.git
cd redact-bench
git config commit.template .gitmessage

task install
task hooks:install
task ci
```

Every command runs through the [Taskfile](Taskfile.yml), and CI runs the same tasks. Task
bodies call `pnpm` or `node scripts/*.mjs` and nothing else, so every task runs the same
on Windows, macOS and Linux.

| Task | What it does |
| --- | --- |
| `task install` | Installs from the lockfile |
| `task build` | Compiles `src/` to `dist/` |
| `task test` | Runs every test group; `task test:unit`, `test:architecture`, `test:integration` and `test:e2e` run one |
| `task test -- -u` | Rewrites the goldens. Read the diff: every changed line must be meant |
| `task lint` | Runs `lint:format` (Biome), `lint:types`, `lint:headers`, `lint:actions`, `lint:schemas` and `lint:package` |
| `task fmt` | Formats and applies safe lint fixes |
| `task pack` | Writes the npm tarball to `./artifacts/` |
| `task corpus:sample` | Writes eight generated documents to `./artifacts/sample/` as plain text, to read |
| `task scoreboard` | Regenerates `docs/scoreboard/` and the README's scoreboard block |
| `task scoreboard:check` | Fails when either is stale |
| `task scrub` | Greps the tree for the terms in `$SCRUB_TERMS_FILE` |
| `task ci` | Lint, build, test, pack, scoreboard check and scrub, as CI does |

`task ci` must pass before a change is done.

`task lock` resolves `pnpm-lock.yaml`, but the lockfile that gets committed is the one
the `lock` workflow uploads
([Releases and CI](docs/deployment/releases-and-ci.md#the-lockfile)).

## How the code is organized

| Path | What it holds |
| --- | --- |
| `src/domain/` | Text and offsets, spans, scoring, statistics, the gate, the baseline, the config |
| `src/corpus/` | The generator: PRNG, value generators, templates, noise models |
| `src/app/` | The use cases and the ports they need |
| `src/adapters/` | Files, the process protocol, HTTP, the built-in redactors, the OCR programs, the report formats |
| `src/cli/` | Arguments, exit codes, wiring |
| `src/index.ts`, `src/browser.ts` | The public API, and the one for a browser: re-exports only |
| `schemas/` | JSON Schemas for every file format and protocol message |
| `corpora/` | The frozen corpus. It never changes |
| `examples/` | Two complete redactors that speak the protocol, and `gate/`, the config the `redaction` workflow gates one of them with |
| `scripts/` | Plain `.mjs`: headers, scrub, schema lint, scoreboard, release |
| `tests/` | `architecture/`, `integration/`, `e2e/`, and `fixtures/` |

Dependencies point inward: `cli` to `adapters` to `app` to `corpus` to `domain`. `domain`
and `corpus` are pure. `tests/architecture/` checks it; run it instead of checking by
hand. [docs/architecture/](docs/architecture/README.md) has the rest.

## Code conventions

- Errors are typed, carry a code, and read as sentences that name the document id, the
  field and the fix. The CLI maps codes to exit codes in one place.
- Output never relies on color, position or symbols: every status is a word (`PASS`,
  `FAIL`, `redacted`, `missed`), there are no ANSI escapes, and `--format json` carries
  everything the text shows ([ACCESSIBILITY.md](ACCESSIBILITY.md)).
- Document text and entity values appear only in `explain` output on the terminal.
  Reports, logs, errors and markdown carry ids, types, counts and offsets, never values.
- No network access except the `presidio` adapter calling the URL it was given. No
  telemetry. Redactors are never handed credentials. Outside the package, the action's
  `scripts/action-comment.mjs` calls the GitHub API, and sends it only the markdown report.
- The public API is what [the API reference](docs/reference/api.md) lists, with TSDoc on
  every export. Everything else stays unexported.
- Every `.ts` and `.mjs` file, YAML file and git hook starts with the copyright line.

### Determinism

The same seed must give the same bytes on every OS and Node version, because published
numbers cite a corpus digest.

- In `domain` and `corpus`: no `Math.random`, no `Date`, no locale APIs
  (`localeCompare`, `toLocale*`, `Intl`). Randomness comes from the seeded streams of the
  [generator reference](docs/reference/generator.md#determinism).
- Sort with explicit comparators. Write LF only. Write JSON keys in the documented order.
  Ratios are `Math.round(x * 1e4) / 1e4`.
- Wall-clock data lives in `run.json` and nowhere else.
- A change that alters generator output bumps `GENERATOR_VERSION` and the pinned digests
  in the same pull request, and its title says so. The frozen corpus is never
  regenerated: when the generator moves on, the next one is `us-medical-v2`.

## Tests

[docs/testing/strategy.md](docs/testing/strategy.md) says which test goes where. In
short:

- Unit tests sit next to the code as `*.test.ts`, table style, in `// Arrange`, `// Act`
  and `// Assert` sections. Prefer a new fixture to a mock.
- Every output format has goldens. Every worked example in the reference is a test that
  asserts the page's numbers.
- A change to the CLI or the package has an end-to-end test.

## Synthetic data and clean room

- Every identifier in this tree is synthetic: produced by the generator from a seed, or
  taken from the short list in [tests/fixtures/README.md](tests/fixtures/README.md). No
  real person's data, ever.
- Write every template, label list, vocabulary and fixture fresh. Do not import
  documents, rows, templates or goldens from any existing corpus, private or public.
- This is a from-scratch implementation. Do not copy or adapt code from a private or
  client codebase. No client names, ticket IDs or internal URLs anywhere.
- `$SCRUB_TERMS_FILE` points at a private term list outside the repo. `task scrub` must
  pass before every commit; unset, it warns and passes. Never put the terms in a tracked
  file.
- Fix a gitleaks hit; never allowlist it.

## Commits

[Conventional Commits](https://www.conventionalcommits.org), with the types and scopes in
[.gitmessage](.gitmessage); the `commit-msg` hook checks the first line. Keep commits
small. Commit messages carry no co-author, generated-by or session trailers.

A pull request is squash merged, so its title becomes the commit on `main` and the line in
the changelog. `feat`, `fix`, `perf`, `revert`, `docs` and `refactor` each appear in the
changelog and lead to a release, as does a breaking change of any type; write the title
for someone reading the changelog.

## Git hooks

`task hooks:install` points git at `.githooks/`:

- `pre-commit` refuses a commit on `main`, then runs the scrub, the secret scan, Biome and
  the header check on what is staged.
- `commit-msg` checks the first line.
- `pre-push` refuses a push to `main`, then runs `task lint` and `task test`.

## Pull requests

- Branch from `main`; never commit to it.
- Fill in [the template](.github/PULL_REQUEST_TEMPLATE.md).
- `task ci` passes, and the docs are updated in the same pull request as the code.
- CI runs on Linux, macOS and Windows, and on the oldest supported Node. A change that
  touches no code skips the type check, the unit and architecture tests and the other
  platforms; [the CI docs](docs/deployment/releases-and-ci.md#workflows) list what counts
  as code.

## Releases

Release Please opens the release pull request from the commits on `main`;
[Releases and CI](docs/deployment/releases-and-ci.md#a-release) has the steps.

## License

By contributing you agree that your contribution is licensed under the
[Apache License, Version 2.0](LICENSE).
