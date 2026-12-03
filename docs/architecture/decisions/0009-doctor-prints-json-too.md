# 0009. `doctor` takes `--format json`

- Status: Accepted
- Date: 2026-12-03

## Context

SPEC 12 gave `doctor` no `--format`, so its findings existed only as sentences.
`AGENTS.md` says `--format json` carries everything the text shows, and `doctor` was the
one command with findings that broke that. It is also the command most likely to run in
someone else's CI, before a redactor's numbers are trusted, where a script wants a field
to read and not a sentence to match.

## Decision

`doctor` takes `--format text` (the default) or `--format json`. The JSON is one object:
`format`, `verdict`, `redactor` (`name`, `version`, `offsets`, `mode`) and `checks`, one
per line of the text, each with `name`, `status` (`PASS`, `FAIL`, or `INFO` for a check
that judges nothing) and `detail`, the same sentence the text shows. SPEC 12 and 13 say
so, and `schemas/doctor.schema.json` describes it. `markdown` is not offered: the report
is for a terminal or a script, not a pull request comment.

## Consequences

- A script reads `verdict` and each check's `status`; the exit code is unchanged.
- The numbers inside a sentence (span counts, milliseconds) are not separate fields. If a
  consumer needs them, they are added to the check as new keys, which the format number
  allows.
- One more schema and one more fixture to keep.

## Alternatives

Leaving `doctor` text-only kept the surface smaller and left its users matching
sentences. A fully structured report, with every count as a field, fixes a shape before
anyone has asked for one.
