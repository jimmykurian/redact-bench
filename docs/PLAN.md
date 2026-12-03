# Build plan

Work one phase at a time, on one branch with one pull request. A phase is done when every
checkbox is ticked, the acceptance criteria pass, and `task ci` is green. Then commit,
push, open the pull request, summarize, and stop. Do not start the next phase until asked.
Phase 7 is a backlog, not work.

Repository layout, fixed from Phase 0:

```
package.json  pnpm-lock.yaml  tsconfig.json  tsconfig.build.json  biome.json  vitest.config.ts
Taskfile.yml  .ci-parity.yml  .gitattributes  .gitmessage  .githooks/  .github/
src/domain/  src/corpus/  src/app/  src/adapters/  src/cli/        (unit tests beside the code)
src/index.ts                     the public API: re-exports only
schemas/                         JSON Schemas for every file format and protocol message
corpora/                         frozen corpora (Phase 5)
examples/node-regex/  examples/python-regex/     redactors that speak the protocol
scripts/                         headers, scrub, scoreboard; plain .mjs
tests/architecture/  tests/integration/  tests/e2e/
tests/fixtures/                  hand-made corpora, prediction files, redactor doubles, goldens
docs/                            SPEC.md, PLAN.md, architecture/decisions/, scoreboard/
```

## Phase 0: scaffold

- [x] Name. `redact-bench` was free on npm on 2026-12-01, but two 2026 papers are called
      RedacBench and RedactionBench. Ask the maintainer to confirm the name before the
      first commit. Fallbacks that were free on npm the same day: `leakscore`,
      `scrub-bench`. Re-check npm and GitHub for the chosen name, then use it everywhere
- [x] `package.json` (`type: module`, `bin`, `exports`, `files`, `engines`,
      `packageManager`, `publishConfig.registry` set to `https://registry.npmjs.org/`,
      the two optional peers with `peerDependenciesMeta`), lockfile,
      both tsconfigs, `biome.json`, `vitest.config.ts`, `.node-version`, `.editorconfig`,
      `.gitattributes` (LF everywhere), `.gitignore` (with `artifacts/` and
      `redact-bench-out/`)
- [x] Registry hygiene. No `registry` line in a project `.npmrc`. `pnpm-lock.yaml` is
      resolved against the public npm registry, because a lockfile resolved through a
      proxy feed can carry that feed's tarball URLs and sha1 integrity. A test in
      `tests/architecture/` fails on any `tarball:` line or `sha1-` integrity in it
- [x] The five `src/` folders with a placeholder module each; `src/index.ts`;
      `src/cli/main.ts` with command dispatch and a working `version`; every other command
      exits 2 with "not implemented"
- [x] `tests/architecture/`: the ring rule and the purity rule from `AGENTS.md`, and the
      entry point rule (`src/index.ts` holds only re-exports, and nothing imports it). Show
      in the pull request that each fails on a deliberate violation
- [x] `Taskfile.yml` with every task in `AGENTS.md`; `scripts/lint-headers.mjs` and
      `scripts/scrub.mjs` (warns and passes when `$SCRUB_TERMS_FILE` is unset). A task
      whose subject arrives in a later phase (`lint:schemas`, `lint:package`,
      `corpus:sample`, `scoreboard`, `scoreboard:check`) is a stub that says so and passes
- [x] Plumbing adapted from the sibling repositories: `.githooks/` (pre-commit, commit-msg,
      pre-push), `.gitmessage` with the scopes `domain`, `corpus`, `app`, `adapters`, `cli`,
      `schemas`, `scoreboard`, `examples`, `release`, `deps`, `docs`, `tooling`, and the
      pull request template
- [x] `.github/workflows/ci.yml` per SPEC 17, with the Windows and macOS job and ci-parity;
      `.ci-parity.yml`
- [x] `LICENSE` (Apache-2.0); `README.md` with the positioning from SPEC 1, a pre-release
      notice, and empty headings for Quick start, Write an adapter, Gate in CI, What the
      numbers mean, Limits, Scoreboard, FAQ
- [x] `docs/architecture/decisions/` with an index and a record template, and a record
      each for the seed hash and digest split (SPEC 9.5), the worker thread for in-process
      redactors (SPEC 7.1) and the scope in the baseline (SPEC 11)
- [x] `tests/fixtures/README.md`: the short list of hand-made values fixtures may use
      (start from the ones in SPEC 5 and 7)

Acceptance: `task ci` is green locally and in CI on Linux, macOS and Windows. The packed
tarball, installed into a temp directory, runs `redact-bench version`.

## Phase 1: text, corpus format, scoring

- [ ] `domain`: code points, the three offset units and conversion both ways, significant
      characters (SPEC 4). Property tests: round trips, and every invalid offset rejected
- [ ] `domain`: span sets, union, coverage
- [ ] Corpus types, loader and validator (SPEC 5); the `validate` command. The serializer
      for `documents.jsonl` in `domain`; the digest port, implemented with `node:crypto`;
      the digest check in the loader
- [ ] Fixtures: `corpus-spec-example` (only the SPEC 5 document) with a hand-written run
      directory holding the SPEC 6.3 spans; `corpus-handmade` (a document with an astral
      character, one with a discontinuous entity, one clean and noisy pair, one with no
      entities) with hand-written run directories; one small invalid corpus per
      validation rule
- [ ] Run directory reader (SPEC 10.1): `run.json` and `predictions.jsonl`, including
      error lines
- [ ] Scoring (SPEC 6.1, 6.2) and the Wilson interval. SPEC 6.3 is a test with the SPEC's
      numbers. The invariants in SPEC 6.5 are property tests
- [ ] Breakdowns (SPEC 6.4): type, variant, noise, mention, pairs
- [ ] `score` with `--format json|text`, `--types`, `--min-recall`, `--min-precision`,
      `--max-errors`, `--out`; exit codes. `report.json` has every key of SPEC 10.2 in
      the documented order from this phase on: `gate` holds the `recall`, `precision` and
      `errors` checks, and `leaks` is capped at the default
- [ ] Schemas for the manifest, a document, a prediction and the report;
      `task lint:schemas`

Acceptance: `redact-bench score` on `corpus-spec-example` with its hand-written run
reproduces SPEC 6.3, and exits 1 under `--min-recall 0.5`. Each invalid corpus exits 2 and
names the document and the rule. The report goldens are byte-identical on all three OSes.

## Phase 2: redactors

- [ ] The `Redactor` interface, the three result modes, conversion to code point spans
- [ ] Alignment for `redacted` and `masked` (SPEC 7.3). Property test: putting the
      sentinel back over the recovered spans reproduces the redactor's output
- [ ] `noop`, `redact-all`, `regex-baseline`
- [ ] The process protocol (SPEC 7.2): start without a shell, handshake, one request at a
      time, both timeouts, the restart budget, `bye`; every error kind in SPEC 7.4
- [ ] `examples/node-regex/` and `examples/python-regex/`: complete redactors in about
      thirty lines each. The Python one declares `codepoint`
- [ ] `run` and `bench`; the run directory (SPEC 10.1); `--adapter` loading; `--opt`
- [ ] The worker thread host for built-in and `--adapter` redactors (SPEC 7.1), under the
      same supervisor as the process protocol; the `runRedactor` limit in its TSDoc
- [ ] `doctor` (SPEC 13) with its eight probes
- [ ] Redactor doubles in `tests/fixtures/redactors/`: one that lies about its offset
      unit, one that hangs, one that crashes on the third document, one that prints
      garbage on stdout, one that answers differently each time, and an adapter module
      whose synchronous `redact` never returns
- [ ] `openredaction` and `redactpii` (SPEC 8) against the pinned versions, each with its
      smoke assertion, and a test that a run writes no file and opens no socket
- [ ] `presidio` (SPEC 8) against a local stub server that replays the response shape;
      `adapters.yml` runs the same tests against the real image
- [ ] Schemas for `run.json` and each protocol message

Acceptance: `redact-bench bench --corpus tests/fixtures/corpus-handmade -- node
examples/node-regex/redactor.mjs` writes a run and a report to `redact-bench-out/` and
exits 0. Where `python3` exists, the Python example gives the same report, including on
the astral document. `doctor` names the real unit of the double that lies about offsets.
The hanging double produces `timeout` errors and the run still finishes; a fourth restart
exits 2. The adapter double that hangs synchronously behaves the same way. A missing
optional peer exits 2 with the install command.

## Phase 3: generator

- [ ] The PRNG, the seed hash and the stream key format (SPEC 9.5); a test that setting
      one model's probability to 0 leaves the clean documents byte-identical and every
      other model's entries in each entity's `noise` unchanged
- [ ] Value generators with validators and deny-lists (SPEC 9.2); property tests that
      every generated value passes its validator; a test that every vocabulary string is
      in NFC (SPEC 9.6)
- [ ] The document model (prose, field blocks, tables) rendered to text with spans, and
      the edit primitive that carries every span through an insertion, deletion or
      replacement
- [ ] The four templates (SPEC 9.1) with layout and label variants, neutral spans and
      decoys (SPEC 9.3), mentions and refs
- [ ] The four noise models and their order (SPEC 9.4)
- [ ] Pairing, ids, manifest, counts and digest; `generate` with `--noise`, `--no-noise`,
      `--name`, `--force`
- [ ] Property test: after any sequence of models, each entity's span covers exactly its
      value and no spans overlap. The guarantees in SPEC 9.6 hold over 200 documents
- [ ] The two pinned digests (SPEC 9.5), in `tests/integration/`, run on all three OSes
- [ ] `task corpus:sample` writes eight documents (two per template, both variants) as
      plain text to `artifacts/sample/` for the maintainer to read
- [ ] Bench every built-in redactor on `--seed dev --docs 40` and put the table in the
      pull request. Where a library scores 0 on a type it documents, find out whether the
      adapter or the value rule is wrong before calling the phase done

Acceptance: the same seed gives the same bytes twice and on all three OSes; another seed
gives another digest. Generated corpora pass `validate`. On `--seed dev --docs 500`, each
character model's share of the entities it can change is within 0.05 of its probability,
and `label-split` is recorded in every template that has field blocks. `noop` scores
recall 0; `redact-all` scores recall 1 and over-redaction 1. Then stop: the maintainer
reads the sample documents before this phase is accepted.

## Phase 4: reports, gate, compare, explain

- [ ] The markdown and text renderers (SPEC 10.3) with goldens
- [ ] The config file (SPEC 11): schema, unknown-key errors, flags override it
- [ ] The rest of the gate (SPEC 11): per-type thresholds, `overRedaction`,
      `decoyHitRate` and the baseline checks, read from the config and compared on rounded
      values. The Phase 1 report goldens do not change
- [ ] The baseline: write, refuse a regression, `--allow-regression`, `tolerance`, the
      digest and scope checks, the missing-file error, the note when a number is above
      its baseline
- [ ] `compare` (SPEC 10.4) and `explain` (SPEC 10.5), each with goldens
- [ ] The `--max-leaks` flag
- [ ] Schemas for the config and the baseline
- [ ] A test that no report, error or log line produced while scoring a corpus contains
      any `canonical` value from it

Acceptance: `redact-bench bench` with nothing but a config file runs end to end with the
example redactor and exits by its gate. The ratchet works in order: record, improve (the
note prints), regress (exit 1, numbers listed), `--allow-regression`. `compare` on `noop`,
`redact-all` and `regex-baseline` lists them in the right order.

## Phase 5: frozen corpus and scoreboard

- [ ] Generate and commit `corpora/us-medical-v1/` (SPEC 9.7). Tests: its digest matches
      its manifest, and `--corpus us-medical-v1` resolves from an installed tarball
- [ ] `scripts/scoreboard.mjs`, `task scoreboard` and `task scoreboard:check` (SPEC 15)
- [ ] `docs/scoreboard/us-medical-v1.md` and each row's `report.json`, generated
- [ ] The `presidio` row, from the adapters workflow, with its image tag and date
- [ ] README: the opening example taken from the scoreboard, the scoreboard table, Quick
      start, Write an adapter (in-process and protocol), Gate in CI (with
      `$GITHUB_STEP_SUMMARY`), What the numbers mean, Limits, the comparison table, FAQ

Acceptance: `task scoreboard:check` is green. Every row names a version, options, digest
and command, and running that command reproduces the row. Then stop: the maintainer
reviews the numbers and the wording before anything is published.

## Phase 6: docs, packaging, v0.1.0

- [ ] Graduate the spec. Split `docs/SPEC.md` into `docs/reference/` pages (corpus format,
      scoring, protocol, redactors, generator, noise models, reports, gate, CLI, doctor,
      API, scoreboard rules). Record each line of "Decisions already made" as a record in
      `docs/architecture/decisions/`. Add `docs/architecture/README.md`,
      `docs/testing/strategy.md` and `docs/guides/` (getting started, write an adapter,
      gate in CI, bring your own corpus, reading a report, why)
- [ ] Delete `docs/SPEC.md` and `docs/PLAN.md`. Move Phase 7 to GitHub issues labelled
      `roadmap`. Reshape `AGENTS.md` into Map, Verify, Read before you start and Rules, as
      in the sibling repositories, with `docs/reference/` as the contract
- [ ] Community and policy files adapted from the sibling repositories: `CONTRIBUTING.md`,
      `CODE_OF_CONDUCT.md`, `SECURITY.md` (which says every identifier in the repository
      is synthetic), `ACCESSIBILITY.md`, issue templates, dependabot, labeler, CODEOWNERS
- [ ] `task lint:package` (publint and are-the-types-wrong on the tarball); the public API
      snapshot test (SPEC 14)
- [ ] `release.yml` per SPEC 17; `CHANGELOG.md`; the version set to 0.1.0

Acceptance: the packed tarball, installed into an empty directory, runs `redact-bench
bench --corpus us-medical-v1 --redactor regex-baseline` and prints a report that matches
the scoreboard row. `task ci` is green.

After the merge, for the maintainer: merge the release pull request and let `release.yml`
publish. Then check that `npx redact-bench@0.1.0 version` works from an empty directory
and that the package page on npm shows provenance.

## Phase 7: backlog (do not start)

- A Starlight docs site built from `docs/`, as in the sibling repositories, with the
  scoreboard as a page
- A `generic` profile: letters, forms and support tickets with everyday PII
- More noise models: dropped and inserted spaces, case changes, lost diacritics,
  two-column interleaving, and a real OCR pass (render to an image, read it back)
- Typed scoring: label maps per adapter and a label-agreement table
- `--concurrency` for the process protocol
- Diff-based alignment for redactors that cannot set a sentinel
- A composite GitHub Action that posts the summary as a pull request comment
- Importers that turn public datasets into the corpus format
- More adapters, as libraries ask for them
- A browser-safe entry point for `domain` and `corpus`
- An HTML report
