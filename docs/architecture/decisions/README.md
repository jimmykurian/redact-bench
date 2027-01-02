# Architecture decisions

Each record says why something about redact-bench is the way it is: the context, the
decision and its consequences. An accepted record isn't edited later except to mark it
superseded. Records 0013 to 0019 were decided before the first commit and written down
when the specification was split into these docs
([0020](0020-the-docs-replace-the-specification-and-the-plan.md)); earlier records say
"SPEC" and a section number where they mean a page of the
[reference](../../reference/README.md).

| Record | Decision | Status | Date |
| --- | --- | --- | --- |
| [0001](0001-seed-hash-in-corpus-digest-through-a-port.md) | The seed hash is pure code in `corpus`; the digest is SHA-256 from `node:crypto`, behind a port | Accepted | 2026-12-02 |
| [0002](0002-in-process-redactors-run-in-a-worker-thread.md) | The CLI runs built-in and `--adapter` redactors in a worker thread | Accepted | 2026-12-02 |
| [0003](0003-the-baseline-records-its-scope.md) | The baseline file records the scope it was taken with | Accepted | 2026-12-02 |
| [0004](0004-the-lockfile-comes-from-a-public-runner.md) | `pnpm-lock.yaml` is resolved by the `lock` workflow, not on a developer machine | Accepted | 2026-12-02 |
| [0005](0005-the-node-floor-the-tests-run-on.md) | The supported Node floor is 22.13, the oldest the tests run on | Accepted | 2026-12-02 |
| [0006](0006-a-small-schema-validator-in-scripts.md) | `task lint:schemas` uses a small validator in `scripts/`, not a dependency | Accepted | 2026-12-02 |
| [0007](0007-score-refuses-a-type-the-corpus-does-not-have.md) | `--types` naming a type no entity has exits 2 | Accepted | 2026-12-02 |
| [0008](0008-a-redactors-own-words-stay-out-of-the-run-files.md) | A redactor's own error message is printed on stderr and never written to the run files | Accepted | 2026-12-03 |
| [0009](0009-doctor-prints-json-too.md) | `doctor` takes `--format json`, with one check per line of the text | Accepted | 2026-12-03 |
| [0010](0010-noise-models-decide-on-the-clean-value.md) | Each noise model decides on the clean value, and a hyphen does not make a regrouped entity eligible for `confusable` | Accepted | 2026-12-03 |
| [0011](0011-the-baseline-note-goes-to-stderr.md) | The baseline note goes to stderr, so stdout is the report in every format | Accepted | 2026-12-07 |
| [0012](0012-what-the-config-supplies-and-where-its-paths-point.md) | What each command takes from the config; its paths are relative to the working directory | Accepted | 2026-12-07 |
| [0013](0013-node-22-13-esm-one-package-built-with-tsc.md) | Node 22.13 or later, ESM only, one package, built with `tsc` | Accepted | 2026-12-07 |
| [0014](0014-pnpm-vitest-fast-check-biome-and-mjs-scripts.md) | pnpm, Vitest, fast-check, Biome, and scripts as plain `.mjs` | Accepted | 2026-12-07 |
| [0015](0015-no-runtime-dependencies.md) | No runtime dependencies | Accepted | 2026-12-07 |
| [0016](0016-config-is-json.md) | Config is JSON | Accepted | 2026-12-07 |
| [0017](0017-offsets-are-code-points-inside.md) | Offsets are Unicode code points inside the tool | Accepted | 2026-12-07 |
| [0018](0018-the-reference-is-the-contract.md) | The reference is the contract | Accepted | 2026-12-07 |
| [0019](0019-apache-2-0-with-per-file-headers.md) | Apache-2.0, with a copyright line in every source file | Accepted | 2026-12-07 |
| [0020](0020-the-docs-replace-the-specification-and-the-plan.md) | The docs replace the specification and the plan | Accepted | 2026-12-07 |
| [0021](0021-ci-skips-the-checks-that-read-only-code-when-no-code-changed.md) | CI skips the checks that read only code when no code changed | Accepted | 2026-12-08 |
| [0022](0022-the-release-workflow-approves-the-held-runs-on-its-scoreboard-commit.md) | The release workflow approves the held runs on its scoreboard commit | Accepted | 2026-12-08 |
| [0023](0023-label-agreement-is-reported-beside-recall-and-never-gated.md) | Label agreement is reported beside recall, through label maps applied at scoring, and never gated | Accepted | 2026-12-08 |
| [0024](0024-the-github-action-is-a-composite-action-released-with-the-package.md) | The GitHub Action is a composite action, released with the package, that posts its own comment | Accepted | 2026-12-12 |
| [0025](0025-the-generic-profile-shares-the-type-names-and-adds-five.md) | The generic profile shares the type names and adds five, and a built-in label map keeps a label known on a generated corpus | Accepted | 2026-12-12 |
| [0026](0026-five-more-noise-models-off-by-default.md) | Five more noise models, off by default; `columns` may cut an entity into several spans | Accepted | 2026-12-31 |
| [0027](0027-the-ocr-pass-is-a-command-that-runs-tesseract.md) | The OCR pass is its own command, and it runs an installed Tesseract | Accepted | 2026-12-31 |
| [0028](0028-diff-alignment-counts-only-what-was-certainly-removed.md) | Diff alignment is asked for, compares words, and counts only what was certainly removed | Accepted | 2026-12-31 |
| [0029](0029-concurrency-runs-copies-of-the-redactor.md) | `--concurrency` runs copies of the redactor, each with one request at a time | Accepted | 2027-01-02 |
| [0030](0030-a-browser-entry-that-scores-and-generates.md) | `redact-bench/browser` scores and generates, and does not run a redactor | Accepted | 2027-01-02 |

## When to write one

- A decision here or a page of the reference turns out to be wrong. Give the record the
  status **Proposed**, say what it changes and why, and stop: work on it waits until the
  maintainer accepts or rejects it.
- A change adds a dependency, a command, a flag, an option, a metric, a noise model, an
  entity type or an output field.
- A choice is made that a later reader would otherwise have to guess at.

Copy [0000-template.md](0000-template.md), take the next number, and add a row here. A
record that replaces an earlier one says so, and the earlier one's status becomes
"Superseded by NNNN".
