# Testing strategy

Four groups, one task each. `task test` runs them all, and `task ci` runs them with the
lints, the pack, the scoreboard check and the scrub.

| Group | Task | Where | What it is for |
| --- | --- | --- | --- |
| Unit | `task test:unit` | `src/**/*.test.ts`, beside the code | One module at a time, with no file system and no process |
| Architecture | `task test:architecture` | `tests/architecture/` | The rules of the tree: dependencies point inward, `domain` and `corpus` are pure, nothing imports an entry point, nothing the browser entry reaches needs Node, the lockfile has no proxy URL |
| Integration | `task test:integration` | `tests/integration/` | The CLI in this process, against the real file system and real child processes |
| End-to-end | `task test:e2e` | `tests/e2e/` | The built CLI as a process, the packed tarball installed into an empty project, and the steps of `action.yml` run in bash with that tarball |

## Conventions

- Tests are tables where the cases are alike (`it.each`), with `// Arrange`, `// Act` and
  `// Assert` sections.
- Prefer a new fixture to a mock. The redactor doubles in `tests/fixtures/redactors/` are
  real programs that misbehave in one way each.
- Every identifier in a test is synthetic: from the generator, or from the short list in
  [tests/fixtures/README.md](../../tests/fixtures/README.md).
- Built-in redactors and adapter modules run inline in the integration tests, because a
  worker thread cannot load a TypeScript file. The end-to-end tests run the real thread.

## What is held still

- **Goldens.** Every output format has goldens in `tests/fixtures/goldens/`: the bytes
  `score`, `compare` and `explain` print, and the baseline file. `task test -- -u` rewrites
  them; read the diff, because every changed line must be meant.
- **Worked examples.** Every example in the reference is a test that asserts the page's
  numbers: the scoring example, the config and baseline examples, the `explain` example.
- **Pinned digests.** Three small corpora of each profile (`--seed pin-a --docs 8`,
  `--seed pin-b --docs 8 --no-noise`, and `--seed pin-c --docs 8` with every noise model
  at 0.5, each with `--profile`) have their digests pinned,
  on Linux, macOS and Windows. A change that alters generator output bumps
  `GENERATOR_VERSION` and the pins in the same pull request, and its title says so,
  because the title becomes the changelog entry.
- **The hand-checked generic corpus.** `tests/fixtures/corpus-generic-golden/` is six
  `generic` documents, one base of each template, clean and noisy, with all fifteen types
  and the four noise models that are on by default. Every span was checked by hand
  against the generator page, and a test holds the generator to it byte for byte. When `GENERATOR_VERSION` is bumped,
  write it again with the command in the fixtures README and check it by hand again.
- **The frozen corpus.** The digest of `us-medical-v1` is pinned in a test as well as in
  its manifest. While the generator is at the version that wrote it, another test checks
  that the same seed still gives the same bytes.
- **The scoreboard.** `task scoreboard:check` regenerates every row but `presidio`, the
  page and the README block, and fails when a committed file differs.
- **The public API.** The end-to-end tests snapshot the exported names and the emitted
  declaration file (`tests/fixtures/goldens/public-api.d.ts.txt`, and `browser-api.d.ts.txt` for
  `redact-bench/browser`), so a change to the
  surface shows up in review.
- **The schemas.** `task lint:schemas` validates every fixture, golden, scoreboard report
  and the frozen corpus against `schemas/`. Tests hold the config and baseline schemas to
  the parsers: both must accept and refuse the same files.

## Property tests

fast-check covers what examples cannot: offset conversion between the three units, the
alignment of `redacted` and `masked` results, the diff alignment against a slow and literal
reading of its rules, span remapping under every sequence of noise
models, the value generators against their validators, and the seven
[scoring invariants](../reference/scoring.md#invariants).

The diff alignment also has to recover random redactions exactly when nothing in them can be
confused, and never to claim more than was deleted when words repeat. Its samples come from a
fixed seed.

## Third-party adapters

`openredaction` and `redactpii` are tested against the exact version pinned in
`devDependencies`. Each has one smoke assertion on easy text, so a mis-wired adapter fails
a test instead of publishing a bad number for someone else's library. `presidio` is tested
against a local stub on every run, and against the real analyzer image in the on-demand
adapters workflow.

## The OCR pass

The alignment is tested on boxes Tesseract recorded once, and the `ocr` command with two small
programs that stand in for `text2image` and `tesseract` (`tests/fixtures/ocr/`). The adapters
workflow runs the real ones, which `REDACT_BENCH_OCR_FONT` turns on. An end-to-end test puts the
stand-ins on the `PATH` of the built CLI, except on Windows, which cannot start a script by its
bare name; there only the error for a missing program is tested end to end. No digest of an OCR corpus
is pinned: another build of Tesseract may read a page differently.

## Privacy

One integration test generates a corpus, runs every scoring command in every format,
including the failure paths, and checks that nothing printed or written holds any entity's
canonical value. `explain` is the one command it does not run, by design.
