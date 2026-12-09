# 0023. Label agreement is reported beside recall, through label maps, and never gated

- Status: Accepted
- Date: 2026-12-08

## Context

[Redactors](../../reference/redactors.md) says a span's `label` "is recorded, not scored".
Two redactors with the same recall can differ in whether they know what they found. One
that calls every SSN a phone number will redact it today, but will apply the wrong policy
the day a team keeps phone numbers. Story [#16](https://github.com/jimmykurian/redact-bench/issues/16)
asks for label maps per adapter and a label-agreement number beside recall, with recall
and the gate unchanged.

Labels are each library's own words (`US_SSN`, `PHONE_NUMBER`, `LOCATION`), some coarser
than the corpus's types and some outside them. Scoring them takes three choices: how a
label becomes a type, what counts as agreeing, and where the number goes. The
[label page](../../reference/labels.md) has the full text.

## Decision

- A label map takes a label to a list of corpus types, empty for a label that names none.
  A label that is exactly a corpus type needs no entry. The map is applied when a run is
  scored, never when it is made, so `predictions.jsonl` keeps the redactor's labels as
  given and a run can be scored again under a better map.
- Built-in redactors that give labels have a built-in map. The config's `labels` is laid
  over it entry by entry. The report says which map applied.
- Only found entities (`redacted` or `partial`) are judged. An entity is `right` when
  every covering span with a known label includes its type, `wrong` when one does not,
  and `unlabeled` when none of its covering spans has a known label. `agreement` is right
  over right plus wrong. A redactor that gives no labels gets `null`, not 0.
- Unknown labels are counted in the report and named only on stderr, because a label is
  the redactor's own word ([0008](0008-a-redactors-own-words-stay-out-of-the-run-files.md)).
- `report.json` becomes `format` 2, with a summary `labels` object and a `labels` object
  per type. Text and markdown show it beside recall. The gate does not read it.
- `regex-baseline` labels its spans with its pattern names, so the baseline has an
  agreement to beat.

## Consequences

- A report can say whether a redactor called an SSN an SSN, per type, and a team can see
  this without changing what passes CI.
- `report.json` format 2 breaks a reader that checks `format` or validates against the
  0.1 schema. `baseline --report` accepts both. The changelog says so, and the release is
  a minor bump.
- The schema, every report golden, the scoreboard reports and the scoreboard page change
  ([#57](https://github.com/jimmykurian/redact-bench/issues/57)).
- The built-in maps have to follow their libraries. A library upgrade that adds a label
  shows up as `unknownSpans` and a stderr note, not as a silent loss.
- Label agreement depends on the spans as given, not only on the positions they cover. It
  sits outside scoring invariants 3 and 4, as `spuriousSpans` does, and gets invariants of
  its own.
- [Scoring](../../reference/scoring.md), [reports](../../reference/reports.md),
  [gate](../../reference/gate.md), [redactors](../../reference/redactors.md) and the
  [API](../../reference/api.md) take the label page's text when the code lands.

## Alternatives

- Map labels when the run is made, in each adapter. That is simpler to score, but it
  loses the redactor's labels, and fixing a map means running the redactor again.
- Credit an entity when any covering span has the right label. That is kinder to
  redactors that return overlapping detections, but a redactor could give every type to
  every stretch and score 1.
- Count unlabeled entities as disagreeing (right over found). That makes a redactor that
  gives no labels, such as one in `redacted` mode, score 0 for something it never
  claimed. Reporting `unlabeled` beside `agreement` keeps that share visible without
  folding it in.
- Write unknown labels into the report. They are the redactor's words, and a label is
  free text that could carry a value.
- Gate on agreement now. The story leaves it out until there are numbers to set a
  threshold from.
- Keep `format` 1 and add the keys. The 0.1 schema forbids extra keys, so a reader
  validating against it would fail without being told why.
