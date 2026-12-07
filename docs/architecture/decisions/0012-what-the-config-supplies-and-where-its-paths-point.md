# 0012. What the config supplies, and where its paths point

- Status: Accepted
- Date: 2026-12-07

## Context

SPEC 11 gives the keys of `redact-bench.config.json` and says flags override it. SPEC 12
says `--config FILE` works on every command. Neither says which command reads which key,
what a relative path in the config is relative to, or how `--opt` meets a configured
redactor. Phase 4 has to choose, and the acceptance line (`bench` with nothing but a
config file) depends on the choice.

## Decision

- Every command reads `redact-bench.config.json` in the directory it runs in when the
  file is there, or the file `--config` names. A `--config` path that names no file exits
  2. A config that is read must be valid, even for a command that takes nothing from it.
- A path in the config is relative to the directory the command runs in. The arguments of
  a `command` redactor are passed to the program as they are, so they can only be
  relative to that directory, and one rule for every path is easier to hold than two.
- A command takes a key only where it has the matching flag or the matching job:
  `corpus` wherever `--corpus` exists; `redactor` in `run`, `bench` and `doctor`; `out`
  in `run` and `bench`; `scope.types` in `score`, `bench`, `compare` and `explain`;
  `gate` in `score` and `bench`; and `gate.baseline` as the file `baseline` writes.
  `score` still needs `--run`: `out` is where a run is written, not a promise that one is
  there.
- A redactor flag replaces the configured redactor whole. `--opt` with no redactor flag
  is laid over the `options` of a configured built-in or adapter, key by key.
  `--min-recall` replaces `gate.recall.min` and keeps `gate.recall.byType`.
- `compare` and `explain` have no `--types` flag, so the config is the only way to give
  them a scope. They use it so that what they show agrees with the report it explains.

## Consequences

- A config works from the repository root, which is where CI runs. Run from another
  directory, its relative paths point elsewhere; an absolute path always works.
- A stray `redact-bench.config.json` with a mistake in it stops every command in that
  directory, including `generate`. The message names the file and the key.
- SPEC 11 lists what each command takes.

## Alternatives

Resolving paths against the config file's own directory is what many tools do, and it
would make `--config ../other/redact-bench.config.json` portable. It cannot apply to the
arguments of a command redactor, so a config would hold two kinds of relative path.
