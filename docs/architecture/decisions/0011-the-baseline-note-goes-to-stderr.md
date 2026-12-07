# 0011. The baseline note goes to stderr

- Status: Accepted
- Date: 2026-12-07

## Context

SPEC 11 says `score` and `bench` print a note when a number is above its baseline,
suggesting `redact-bench baseline` to lock it in. It does not say where. SPEC 10.2 fixes
the keys of `report.json`, so the note cannot be a field of the report, and SPEC 10.3 says
`--format json` prints `report.json`: a line of prose on stdout would make that output
something a script cannot parse. `AGENTS.md` says `--format json` carries everything the
text shows.

## Decision

The note goes to stderr, one line per number that is above its baseline and a last line
with the command that locks them in. stdout is the report and nothing else, in every
format. The note is advice about a next step, not a finding: every number it mentions is
already in the report, beside the baseline file the user holds.

There is no note while any number is below its baseline, even inside the tolerance,
because `redact-bench baseline` would refuse that report and the advice would be wrong.

The notes, and the `baseline` command, show percentages with two decimals. A baseline
holds four decimal places, and one decimal can show a recorded and a new value as the
same number.

## Consequences

- `score --format markdown > "$GITHUB_STEP_SUMMARY"` writes only the summary; the note
  shows up in the job log.
- A script that treats any stderr output as a failure sees the note. The exit code is the
  signal, and it is unchanged.
- SPEC 11 says where the note goes and when there is none.

## Alternatives

Printing the note on stdout after the text and markdown reports, and nowhere for JSON,
makes what a run says depend on its format. Adding a `notes` key to `report.json` changes
a fixed format for something a consumer can compute from the report and the baseline.
