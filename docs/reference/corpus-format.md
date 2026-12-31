# Corpus format

A corpus is a directory with a manifest and one document per line. This page is the
contract for both files, and for how text and offsets are counted everywhere.

## Text and offsets

Text is a sequence of Unicode code points. A span is half-open, `[start, end)`, with
`0 <= start < end <= length`.

Every file redact-bench writes uses code point offsets. A corpus manifest may declare
another unit for its documents, and a redactor declares the unit of its spans
([redactors](redactors.md), [protocol](protocol.md)).
Everything is converted to code points at the boundary. Three units exist:

| Unit | Counts | Natural for |
|---|---|---|
| `codepoint` | Unicode code points | Python `str`, files |
| `utf16` | UTF-16 code units | JavaScript strings |
| `utf8` | UTF-8 bytes | Rust `str`, Go strings |

For the text `U+1F600`, space, `SSN 536-48-1297`, the SSN is `[6, 17)` in `codepoint`,
`[7, 18)` in `utf16` and `[9, 20)` in `utf8`. An offset that falls inside a character
(`utf16` offset 1 here), lies outside the text, or has `start > end` makes that document's
result an error (`malformed-span`, see [redactors](redactors.md#errors)). A zero-length span is dropped.

A character is significant when it matches `\p{L}` or `\p{N}`. Whitespace, punctuation and
symbols never count, for recall or for precision. That keeps a leading parenthesis or a
trailing period from deciding an outcome, and it keeps a digit that OCR turned into a
letter countable.

redact-bench never normalizes text. A corpus document and a redactor's output are used as
given, because normalizing either would move offsets. Two texts that are canonically
equivalent but encoded differently are different texts.

## The two files

A corpus is a directory:

```
<corpus>/
  manifest.json
  documents.jsonl      UTF-8, LF, one document per line, final newline
```

`manifest.json`:

```json
{
  "format": 1,
  "name": "us-medical-v1",
  "synthetic": true,
  "offsets": "codepoint",
  "generator": {
    "version": "0.1.0",
    "generatorVersion": 2,
    "profile": "us-medical",
    "seed": "1",
    "docs": 500,
    "templates": ["statement", "intake", "letter", "card"],
    "noise": { "label-split": 0.3, "linebreak": 0.12, "regroup": 0.25, "confusable": 0.1 }
  },
  "counts": { "documents": 1000, "entities": 16840, "decoys": 5210, "byType": { "PERSON": 3120 } },
  "digest": "sha256:<64 hex>"
}
```

A corpus from the [OCR pass](ocr.md) also has `ocr`, between `generator` and `counts`:

```json
"ocr": { "engine": "tesseract", "version": "5.5.2", "font": "DejaVu Sans Mono", "dpi": 150,
  "misread": 23, "unreadable": 0 }
```

`format`, `name` and `offsets` are required. `digest` is the SHA-256 of the bytes of
`documents.jsonl`; `counts` has one `byType` entry per type (the numbers above are made
up). The generator always writes both. A hand-made corpus may leave out `synthetic`,
`generator`, `ocr`, `counts` and `digest`: when `counts` or `digest` is present it must match,
and when absent the loader computes it.

A document (shown wrapped; it is one line in the file). The text is:

```
Lakeshore Family Clinic
Patient: Jane Doe
SSN: 536-48-
1297
Card: 45391488 0343 6467
CPT 99213  $184.00
```

```json
{
  "id": "intake-000003.noisy",
  "base": "intake-000003",
  "variant": "noisy",
  "template": "intake",
  "text": "Lakeshore Family Clinic\nPatient: Jane Doe\nSSN: 536-48-\n1297\nCard: 45391488 0343 6467\nCPT 99213  $184.00",
  "entities": [
    { "id": "e1", "type": "PERSON", "spans": [{ "start": 33, "end": 41 }],
      "ref": "patient.name", "mention": "labeled", "canonical": "Jane Doe", "noise": [] },
    { "id": "e2", "type": "US_SSN", "spans": [{ "start": 47, "end": 59 }],
      "ref": "patient.ssn", "mention": "labeled", "canonical": "536-48-1297",
      "noise": ["linebreak"] },
    { "id": "e3", "type": "CREDIT_CARD", "spans": [{ "start": 66, "end": 84 }],
      "ref": "payment.card", "mention": "labeled", "canonical": "4539 1488 0343 6467",
      "noise": ["regroup"] }
  ],
  "decoys": [
    { "id": "d1", "kind": "procedure-code", "spans": [{ "start": 89, "end": 94 }] },
    { "id": "d2", "kind": "amount", "spans": [{ "start": 97, "end": 103 }] }
  ],
  "neutral": [
    { "id": "n1", "kind": "facility-name", "spans": [{ "start": 0, "end": 23 }] }
  ]
}
```

Required in any corpus: `id`, `text`, and for each entity `id`, `type` and `spans`.
Everything else is optional. `base` and `variant` turn on the paired analysis, `noise` the
breakdown by noise model, `mention` the breakdown by mention. `spans` is an array because
an entity can be discontinuous. The generator writes one span per entity, decoy and neutral
span, except where the [`columns`](noise-models.md#models-that-are-off-by-default) noise
model or the [OCR pass](ocr.md) cuts one in pieces. Keys are
written in the order shown.

When `base` and `variant` are present, the same entity `id` in the clean and the noisy
variant of one base is the same logical entity. That pair is what the
[breakdowns](scoring.md#breakdowns) compare.

Validation, on every load. A failure exits 2 and names the document id and the reason:

- `format` is 1; `offsets` is a known unit; `digest` and `counts`, when present, match.
- Document ids are unique. Entity, decoy and neutral ids are unique within a document.
- The text has no lone surrogate.
- Every span is in range with `start < end`. Spans of entities, decoys and neutral spans
  do not overlap one another.
- Every entity has at least one significant character.
- `variant` is `clean` or `noisy`; `mention` is `labeled` or `bare`; `noise` names known
  models. A base has at most one document per variant.

`readCorpus` checks the digest against the bytes of `documents.jsonl` as they are on disk,
and every corpus in memory carries its digest. `validateCorpus` ([API](api.md)) checks every other
rule.
