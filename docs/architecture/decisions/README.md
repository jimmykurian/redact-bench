# Decision records

A record explains one decision: what was decided, why, and what follows from it. The
decisions in `AGENTS.md` under "Decisions already made" stand without a record until
Phase 6 writes one for each.

Write a record when:

- a decision in `AGENTS.md` or `docs/SPEC.md` turns out to be wrong. Give it the status
  Proposed, then stop and ask;
- a change adds a dependency, a command, a flag, an option, a metric, a noise model, an
  entity type or an output field;
- a choice is made that a later reader would otherwise have to guess at.

Copy [0000-template.md](0000-template.md), take the next number, and add a row here.

| Record | Status | Decision |
| --- | --- | --- |
| [0001](0001-seed-hash-in-corpus-digest-through-a-port.md) | Accepted | The seed hash is pure code in `corpus`; the digest is SHA-256 from `node:crypto`, behind a port |
| [0002](0002-in-process-redactors-run-in-a-worker-thread.md) | Accepted | The CLI runs built-in and `--adapter` redactors in a worker thread |
| [0003](0003-the-baseline-records-its-scope.md) | Accepted | The baseline file records the scope it was taken with |
| [0004](0004-the-lockfile-comes-from-a-public-runner.md) | Accepted | `pnpm-lock.yaml` is resolved by the `lock` workflow, not on a developer machine |
| [0005](0005-the-node-floor-the-tests-run-on.md) | Accepted | The supported Node floor is 22.13, the oldest the tests run on |
| [0006](0006-a-small-schema-validator-in-scripts.md) | Accepted | `task lint:schemas` uses a small validator in `scripts/`, not a dependency |
| [0007](0007-score-refuses-a-type-the-corpus-does-not-have.md) | Accepted | `--types` naming a type no entity has exits 2 |
| [0008](0008-a-redactors-own-words-stay-out-of-the-run-files.md) | Accepted | A redactor's own error message is printed on stderr and never written to the run files |
| [0009](0009-doctor-prints-json-too.md) | Accepted | `doctor` takes `--format json`, with one check per line of the text |
| [0010](0010-noise-models-decide-on-the-clean-value.md) | Accepted | Each noise model decides on the clean value, and a hyphen does not make a regrouped entity eligible for `confusable` |
