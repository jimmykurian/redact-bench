# Runs and reports

The files a run and a score write, the three report formats, `compare` and `explain`.

## Run directory

`run` and `bench` write:

```
<out>/
  run.json            redactor, corpus digest, counts, timing, environment
  predictions.jsonl   one line per document, in corpus order
```

A prediction line is `{"id": "...", "spans": [{"start": 9, "end": 17, "label": "NAME"}]}`
with code point offsets sorted by start then end, or `{"id": "...", "error": "timeout",
"message": "..."}`. `predictions.jsonl` is deterministic for a deterministic redactor.
`run.json` holds `format`, `corpus` (`name`, `digest`), `redactor` (`name`, `version`,
`kind`, `options`, `offsets`, `mode`), `documents`, `errors`, `timing` (`totalMs`, `p50Ms`,
`p95Ms`), `concurrency` (only when more than one
[copy of the redactor](protocol.md#several-copies-at-once) ran), `environment` (`node`,
`platform`, `arch`) and `startedAt`. `kind` is `builtin`,
`adapter` or `command`. `mode` is the mode the results came in: `spans`, `redacted` or
`masked`, `diff` when any result was aligned by the [diff](diff-alignment.md), otherwise `mixed`
when they differ, `none` when every document errored. `run.json` is the
only file with wall-clock data.

`score` refuses a run whose corpus digest differs from the corpus, or that does not have
exactly one line per corpus document (exit 2).

## report.json

A row is these seven fields, in this order:

```json
{ "entities": 0, "redacted": 0, "partial": 0, "missed": 0,
  "recall": 0, "recallInterval": [0, 0], "charRecall": 0 }
```

The report, with `ROW` standing for those seven fields:

```
{
  "format": 2,
  "corpus": { "name": "us-medical-v1", "digest": "sha256:...", "documents": 1000 },
  "redactor": { "name": "openredaction", "version": "2.0.2", "options": { "preset": "hipaa" } },
  "scope": { "types": ["ACCOUNT_NUMBER", "..."] },
  "summary": { ROW,
    "precision": 0, "overRedaction": 0, "spuriousSpans": 0,
    "decoys": 0, "decoyHits": 0, "decoyHitRate": 0,
    "documents": 0, "leakingDocuments": 0, "docLeakRate": 0, "errors": 0 },
  "byType": { "US_SSN": { ROW, "byMention": { "labeled": { ROW }, "bare": { ROW } },
    "labels": { "found": 0, "right": 0, "wrong": 0, "unlabeled": 0, "agreement": 0 } } },
  "byVariant": { "clean": { ROW }, "noisy": { ROW } },
  "byNoise": { "none": { ROW, "paired": 0, "cleanRedacted": 0, "lost": 0, "lostRate": 0 },
    "confusable": { ROW, "paired": 0, "cleanRedacted": 0, "lost": 0, "lostRate": 0 } },
  "byMention": { "labeled": { ROW }, "bare": { ROW } },
  "pairs": { "paired": 0, "cleanRedacted": 0, "lost": 0, "lostRate": 0 },
  "labels": { "map": "builtin", "found": 0, "right": 0, "wrong": 0, "unlabeled": 0,
    "agreement": 0, "unknownSpans": 0 },
  "gate": { "passed": false, "failures": [
    { "check": "recall.byType.US_SSN", "required": 1, "actual": 0.8134 } ] },
  "leaks": [ { "doc": "intake-000003.noisy", "entity": "e2", "type": "US_SSN",
    "outcome": "partial", "coverage": 0.5556, "variant": "noisy", "mention": "labeled",
    "noise": ["linebreak"] } ]
}
```

Every key above is always present, in this order. `byType` has one entry per type in
scope, sorted by name. `byVariant` and `byMention` always have both rows. `byNoise` always
has `none` first, then the noise models by name: always the four that are on by default,
and each that is [off by default](noise-models.md#models-that-are-off-by-default)
only when an entity of the corpus names it, whatever the scope. So does `ocr`, which the
[OCR pass](ocr.md) records. A row with nothing to count has zero
counts, and `null` for its ratios and its interval.

An entity is counted in a breakdown only when the corpus carries that field for it.
`byVariant` counts documents that have a `variant`. `byNoise` counts entities of noisy
documents that have a `noise` field: an empty one is `none`, a missing one is in no row.
`byMention` counts entities that have a `mention`. `pairs` counts entities found in both
variants of a base.

`labels` is label agreement, and each type's `labels` is the same for that type: whether
the entities a redactor found were called what they are, under the label map in `map`
(`config`, `builtin` or `none`). [Label maps and label agreement](labels.md) defines every
field. It never changes recall, a row or the gate. A label itself never appears in a
report.

`leaks` lists entities that were not redacted, sorted by document id then entity id,
capped by `--max-leaks` (default 50); `variant` and `mention` are `null`, and `noise` is
empty, when the corpus does not carry them. A report never contains document text or
entity values. Given the same corpus and predictions, `report.json` is the same bytes.

## Markdown and text

`--format markdown` is the pull request summary. Its structure is fixed and frozen by
goldens (the numbers here are made up):

```
## redact-bench: FAIL

Redactor `openredaction` 2.0.2 (`preset=hipaa`) on `us-medical-v1`
(1000 documents, `sha256:3f9c21ab`).

| Metric | Value |
| --- | --- |
| Recall (entities fully redacted) | 70.3% (5210 of 7412; 95% interval 69.2% to 71.3%) |
| Partially redacted | 311 |
| Missed | 1891 |
| Documents with a leak | 968 of 1000 |
| Precision (characters) | 93.1% |
| Over-redaction | 1.2% of other text |
| Decoys redacted | 97 of 2210 |
| Errors | 0 |
| Label agreement | 83.8% (3309 of 3950 found entities with a known label; built-in map) |
| Found with no known label | 0 |
| Spans with an unknown label | 0 |

### By type

| Type | Entities | Recall | 95% interval | Partial | Missed | Label agreement |
| --- | --- | --- | --- | --- | --- | --- |

### By noise

| Noise | Entities | Recall | Caught when clean | Lost to noise |
| --- | --- | --- | --- | --- |

### Gate

- FAIL `recall.byType.US_SSN`: required 100.0%, actual 81.3%
```

Percentages have one decimal. Numbers have no thousands separators. The digest is shown
as its first eight hex digits. The verdict is the word `PASS` or `FAIL`. A gate that
passed is one line under `### Gate`: `- PASS: every check passed`. A failed `errors` check
shows counts, and every other check percentages. The map is said as `map from the
config`, `built-in map` or `no map`, and a type's label agreement as `100.0% (1 of 1)` or
`none (0 of 0)`. `--format text` says the same as `key: value` lines, one fact per line,
with no table drawing: `label map: config`, then `label agreement: 50.0% (1 of 2 found
entities with a known label)`, `found with no known label: 0` and `spans with an unknown
label: 1` after `errors:`, and each `type` line ends `; label agreement 100.0% (1 of 1)`. `--format json` prints
`report.json`.

`--format` chooses what goes to stdout. `score --out DIR` and `bench --out DIR` also write
`report.json` and `report.md` into that directory, whatever the format. When a span has a
label the map does not know, `score` and `bench` also print a note on stderr that names
those labels ([labels](labels.md#unknown-labels-on-the-terminal)). To post the
summary on a pull request, redirect the markdown to `$GITHUB_STEP_SUMMARY`;
[the guide](../guides/gate-in-ci.md) shows the workflow.

## compare

`compare --corpus C --run A --run B ...` scores each run and prints one leaderboard,
sorted by recall, then precision, then name. All runs must share the corpus digest (else
exit 2, and the message names the run directory). Columns: redactor with version and
options, recall with its interval, recall clean, recall noisy, lost to noise, documents
with a leak, precision, over-redaction, errors. Then recall by type and recall by noise
model, one column per run. The scope is the config's `scope.types`, or every type.

`--format markdown` is those three tables. `--format text` is one `rank N:` line per run
with every column, then one `type` line and one `noise` line each, with the recall of
every run in rank order. `--format json` is one object: `format` (1), `corpus`, `scope`,
`rows` in rank order, and `byType` and `byNoise`, each mapping a name to one recall per
row in that order. A row holds `redactor`, `recall`, `recallInterval`, `recallClean`,
`recallNoisy`, `lostToNoise` (`paired`, `cleanRedacted`, `lost`, `lostRate`),
`leakingDocuments`, `precision`, `overRedaction` and `errors`. `--out FILE` also writes
what was printed, in the same format.

## explain

`explain --corpus C --run R --doc ID` prints one document for debugging: a table of its
entities and decoys with outcome and coverage in words, the predicted spans with their
labels, and the text with markers around gold and predicted stretches. It is the only
command that prints text. Its format is frozen by goldens. For the document of the
[corpus format](corpus-format.md) under the spans of the
[scoring example](scoring.md#worked-example), three of them with a label:

```
document: intake-000003.noisy
corpus: corpus-spec-example
redactor: my-redactor 0.3.1
prediction: 4 spans
entity e1: type PERSON; mention labeled; outcome redacted; covered 7 of 7 significant characters; noise none
entity e2: type US_SSN; mention labeled; outcome partial; covered 5 of 9 significant characters; noise linebreak
entity e3: type CREDIT_CARD; mention labeled; outcome missed; covered 0 of 16 significant characters; noise regroup
decoy d1: kind procedure-code; outcome hit; covered 5 of 5 significant characters
decoy d2: kind amount; outcome not hit; covered 0 of 5 significant characters
predicted p1: from 0 to 23; label none
predicted p2: from 33 to 45; label NAME
predicted p3: from 47 to 54; label SSN
predicted p4: from 89 to 94; label ZIP
text: below, with <id> before and </id> after each entity (e), decoy (d) and predicted span (p)
<p1>Lakeshore Family Clinic</p1>
Patient: <p2><e1>Jane Doe</e1>
SSN</p2>: <e2><p3>536-48-</p3>
1297</e2>
Card: <e3>45391488 0343 6467</e3>
CPT <d1><p4>99213</p4></d1>  $<d2>184.00</d2>
```

An entity's outcome is `redacted`, `partial`, `missed`, or `not scored, outside the scope`
under the config's `scope.types`. A decoy's is `hit` or `not hit`. Predicted spans are
numbered `p1`, `p2` and so on in the order of the run. Markers may cross, and each names
its own stretch; a discontinuous entity has one pair per span. A document that ended in
an error shows `prediction: error <kind>; <message>` and no predicted spans. A field the
corpus does not carry reads `not recorded`.
