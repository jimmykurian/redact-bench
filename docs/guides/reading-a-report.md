# Reading a report

A report comes as text, markdown or JSON, and every format says the same thing
([runs and reports](../reference/reports.md)). This page goes through one from the top
(`openredaction` 2.0.2 with its defaults, on `us-medical-v1`),
with what each number means and what to do when it is bad
([scoring](../reference/scoring.md) has the definitions).

## The headline

```
recall: 43.8% (3680 of 8394; 95% interval 42.8% to 44.9%)
partially redacted: 784
missed: 3930
documents with a leak: 992 of 1000
```

- **Recall** is identifiers fully redacted, over identifiers. It is what the gate reads.
- **Partially redacted** identifiers had some of their letters and digits covered and
  some left showing. They count as leaks.
- **Documents with a leak** is usually the sobering one: a document with twelve
  identifiers leaks when one of them does.
- The **interval** is a Wilson 95% interval. Identifiers in one document are not
  independent, so the real uncertainty is wider. Do not read a one-point difference as
  real.

## What it cost

```
precision: 27.1%
over-redaction: 47.4% of other text
decoys redacted: 831 of 3960
```

- **Precision** is the share of redacted characters that were inside an identifier.
- **Over-redaction** is the share of the other text that was destroyed. A redactor that
  blacks out the page has recall 1 and over-redaction 1.
- **Decoys** are codes and amounts that look like identifiers. Each one hit is a piece of
  the document that should have survived.

High recall with high over-redaction is not a good redactor; it is a destructive one.
Read the two together.

## By type

```
type PERSON: entities 2250; recall 42.6%; 95% interval 40.6% to 44.7%; partial 269; missed 1022; label agreement 98.6% (1211 of 1228)
type US_SSN: entities 250; recall 26.0%; 95% interval 21.0% to 31.8%; partial 9; missed 176; label agreement 56.8% (42 of 74)
```

This is where to look first. A redactor rarely fails evenly: it has no pattern for one
type, or a pattern that matches one written form and not another. A type with many
**partial** outcomes usually means a boundary problem: the pattern stops at a hyphen or a
space inside the value.

## Whether it named what it found

```
label map: builtin
label agreement: 78.0% (3481 of 4464 found entities with a known label)
found with no known label: 0
spans with an unknown label: 0
```

- **Label agreement** is, of the identifiers the redactor found, the share whose label
  names what they are. It never changes recall or the gate. A redactor can redact an SSN
  while calling it a phone number, and that matters when the labels drive what happens
  next: a replacement token, a policy, an audit log.
- The **label map** says how a label was read: `builtin` for a built-in redactor's own
  map, `config` for `labels` in the config, `none` when only labels that are already
  corpus type names count ([labels](../reference/labels.md)).
- **Found with no known label** is the identifiers that agreement leaves out. A redactor
  that gives no labels has every one of them here, and agreement `none`.
- **Spans with an unknown label** should be 0. If not, the note on stderr names the
  labels; map them under `labels` in the config.

## By noise

```
noise none: entities 2358; recall 48.6%; caught when clean 1140 of 2358; lost to noise 0 (0.0%)
noise linebreak: entities 446; recall 24.9%; caught when clean 183 of 446; lost to noise 96 (52.5%)
```

Each row is the identifiers of noisy documents that carry that noise model.

- **Caught when clean** is how many of them were redacted in the clean twin.
- **Lost to noise** is how many of those were not redacted in the noisy document. This is
  the number the project exists for.

A redactor can only lose what it caught, so read the two together. What each model tells
you:

| Model | A high loss means |
| --- | --- |
| `label-split` | The redactor leans on a label being on the same line as its value |
| `linebreak` | Patterns do not match across a line break |
| `regroup` | Patterns expect one grouping of digits |
| `confusable` | Patterns expect a digit where OCR wrote a letter |
| `space-drop` | The redactor finds a name or an address by the spaces between its words |
| `space-insert` | The redactor needs a word or a number to be in one piece |
| `case` | The redactor finds names by their capital letters |
| `diacritics` | The redactor looks names up in a list that has only the accented spelling |
| `columns` | The redactor needs a value in one piece, or leans on the text around it |
| `ocr` | A real OCR program misread the value, and the redactor needs it as it was written |

## Labeled and bare

In the JSON, `byMention` splits recall by whether a value sits next to a label that names
it. A name that is caught beside `Patient Name:` and missed three lines later in a letter
shows up as high `labeled` recall and low `bare` recall.

## The gate

```
gate: FAIL
gate recall.byType.US_SSN: FAIL; required 100.0%, actual 26.0%
```

One line per failed check, with what was required and what was measured. An `errors`
failure shows counts. A check named `baseline.` is a number that fell below what was
recorded.

## Errors

`errors` counts documents the redactor gave no result for. Each is scored as if nothing
was redacted. `predictions.jsonl` has the kind for each one (`timeout`, `crashed`,
`protocol` and so on).

## From a number to a document

`report.json` lists the first fifty leaks (`--max-leaks` changes the cap), each with the
document, the entity, its type, its outcome and its coverage. Pick one and look:

```
npx redact-bench explain --corpus us-medical-v1 --run redact-bench-out --doc intake-000002.noisy
```

Every identifier is wrapped in `<e1>...</e1>`, every decoy in `<d1>`, and every span the
redactor returned in `<p1>`. Where an `<e>` has no `<p>` around it, that is the leak.

## Comparing two numbers

Two reports can be compared only when they name the same corpus digest and the same
types in scope. `redact-bench compare` checks that for you.
