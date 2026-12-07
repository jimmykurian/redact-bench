# redact-bench v0.1 specification

## 1. Purpose and positioning

redact-bench scores any PII or PHI redactor against synthetic documents with known ground
truth, measures what OCR noise does to that score, and fails CI when recall drops. It is
three things in one package:

- A corpus. Synthetic US medical documents (statements, intake forms, referral letters,
  insurance cards) in pairs: a clean rendering, and a noisy one put through OCR noise
  models. The position of every identifier is recorded.
- A contract. A redactor plugs in through a six-message JSON Lines protocol on stdin and
  stdout, or through a ten-line in-process adapter. Any language, any library.
- A gate. Per-type recall thresholds, a baseline that only goes up, exit codes, and a
  markdown summary for pull requests.

The README opens with this, then the reason: redaction libraries publish pattern counts,
not recall, and the documents that matter most (scans, faxes, photographed cards) are
where patterns written for clean text stop matching. Its opening example comes from the
Phase 5 scoreboard, with versions and the command that reproduces it.

Closest tools, for the README's comparison table (checked December 2026):

- presidio-evaluator (presidio-research): Python. Generates fake sentences from templates
  and evaluates Presidio, a NER model or one recognizer from inside Python. No process
  contract, no OCR noise, no gate.
- nvisycom/synthetic: TypeScript. Synthetic corpora with ground truth, scored per label
  for recall, precision and boundaries. Runs go through the vendor's pipeline API, only
  text formats render, there is no documented contract for another redactor and no gate,
  and we found no npm package for it.
- kvmadden/pii-redaction-gate: a clinical-text redactor with its own frozen 132-document
  evaluation. It scores itself and Presidio. OCR is out of scope.
- RedacBench, RedactionBench and PIIBench: research benchmarks for LLM and NER redaction.
  Datasets and metrics for papers. None is a CI harness, and none mentions OCR noise.
- ai4privacy datasets: large synthetic PII datasets. Data, not a harness.

What redact-bench adds: bring your own redactor; OCR noise as a measured dimension, on
paired documents; a gate with a ratchet; and a seed that reproduces the corpus byte for
byte, with its digest on every report.

The README also states the limits in plain words: the noise models imitate OCR artifacts
in text, nothing is rendered to an image and read back, the corpus is synthetic US medical
paperwork, and a score is evidence about those artifacts, not a certification.

## 2. Scope

In v0.1:

- Profile `us-medical`: four templates, thirteen entity types, four noise models, paired
  clean and noisy documents.
- The corpus format, so a team can score against its own labeled documents.
- Redactor interfaces: in-process and process protocol. Result modes: `spans`, `redacted`,
  `masked`.
- Built-in redactors: `noop`, `redact-all`, `regex-baseline`, `openredaction`, `redactpii`,
  `presidio`.
- Scoring: entity recall, character recall, precision, over-redaction, decoys, documents
  with a leak, Wilson intervals. Breakdowns by type, variant, noise model and mention, and
  what was lost to noise on paired entities.
- Gate: thresholds, baseline ratchet, exit codes.
- Reports: JSON, markdown, text. `compare` and `explain`.
- Commands: `generate`, `validate`, `run`, `score`, `bench`, `compare`, `baseline`,
  `doctor`, `explain`, `version`.
- The frozen corpus `us-medical-v1`, shipped in the package, and a published scoreboard.
- Node 22.13 or later on Linux, macOS and Windows.

Out of scope: everything in Phase 7 of `docs/PLAN.md`.

## 3. Vocabulary

- Redactor: the system under test. Given text, it says which parts it would remove.
- Entity: a span that must be redacted. It has a type.
- Decoy: a span that looks like an identifier and must be kept (a procedure code shaped
  like a ZIP code). Decoys keep precision honest.
- Neutral span: a span where policies differ (a provider's name, a service date).
  Redacting it is neither required nor penalized.
- Significant character: a letter or a digit. Only significant characters are counted.
- Variant: `clean` or `noisy`. A base document is rendered once as each.
- Noise model: one kind of OCR artifact: `label-split`, `linebreak`, `regroup`,
  `confusable`.
- Mention: `labeled` when the value sits next to a label that names it, `bare` otherwise.
- Outcome: what happened to one entity: `redacted`, `partial` or `missed`.
- Run: one redactor's predictions for one corpus. Report: the scores for one run.
- Gate: the pass or fail rule. Baseline: recorded recall that later runs must not fall
  below. Corpus digest: SHA-256 of `documents.jsonl`.

## 4. Text and offsets

Text is a sequence of Unicode code points. A span is half-open, `[start, end)`, with
`0 <= start < end <= length`.

Every file redact-bench writes uses code point offsets. A corpus manifest may declare
another unit for its documents, and a redactor declares the unit of its spans (7.1, 7.2).
Everything is converted to code points at the boundary. Three units exist:

| Unit | Counts | Natural for |
|---|---|---|
| `codepoint` | Unicode code points | Python `str`, files |
| `utf16` | UTF-16 code units | JavaScript strings |
| `utf8` | UTF-8 bytes | Rust `str`, Go strings |

For the text `U+1F600`, space, `SSN 536-48-1297`, the SSN is `[6, 17)` in `codepoint`,
`[7, 18)` in `utf16` and `[9, 20)` in `utf8`. An offset that falls inside a character
(`utf16` offset 1 here), lies outside the text, or has `start > end` makes that document's
result an error (`malformed-span`, 7.4). A zero-length span is dropped.

A character is significant when it matches `\p{L}` or `\p{N}`. Whitespace, punctuation and
symbols never count, for recall or for precision. That keeps a leading parenthesis or a
trailing period from deciding an outcome, and it keeps a digit that OCR turned into a
letter countable.

redact-bench never normalizes text. A corpus document and a redactor's output are used as
given, because normalizing either would move offsets. Two texts that are canonically
equivalent but encoded differently are different texts.

## 5. Corpus format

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

`format`, `name` and `offsets` are required. `digest` is the SHA-256 of the bytes of
`documents.jsonl`; `counts` has one `byType` entry per type (the numbers above are made
up). The generator always writes both. A hand-made corpus may leave out `synthetic`,
`generator`, `counts` and `digest`: when `counts` or `digest` is present it must match,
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
an entity can be discontinuous; the generator writes one span per entity in v0.1. Keys are
written in the order shown.

When `base` and `variant` are present, the same entity `id` in the clean and the noisy
variant of one base is the same logical entity. That pair is what 6.4 compares.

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
and every corpus in memory carries its digest. `validateCorpus` (14) checks every other
rule.

## 6. Scoring

### 6.1 Per document

Convert the predicted spans to code points. Let M be the set of positions any predicted
span covers. A document whose result is an error has an empty M and counts as an error.

For each entity in scope, let S be its significant positions and c the number of those in
M. Its outcome is `redacted` when c equals the size of S, `missed` when c is 0, and
`partial` otherwise. Its coverage is c divided by the size of S.

A decoy is hit when M covers any of its significant positions.

Let K be the significant positions of the text that belong to no entity (of any type, in
scope or not) and to no neutral span: the text that should survive.

- `tp` is the number of covered significant positions inside in-scope entities.
- `fp` is the number of positions of K that M covers.
- A predicted span is spurious when it covers at least one position of K and no
  significant position of an in-scope entity.

Scope is the set of entity types being scored: every type in the corpus unless
`scope.types` or `--types` names a subset. An entity outside the scope is treated like a
neutral span.

### 6.2 Aggregates

Counts are pooled over all documents, then turned into ratios:

| Field | Definition |
|---|---|
| `recall` | entities with outcome `redacted` / entities. The headline, and what the gate reads |
| `charRecall` | sum of c / sum of the sizes of S |
| `precision` | tp / (tp + fp) |
| `overRedaction` | fp / total size of K: the share of other text that was destroyed |
| `decoyHitRate` | decoys hit / decoys |
| `docLeakRate` | documents with at least one in-scope entity not `redacted` / documents |
| `recallInterval` | Wilson 95% interval for `recall` |

A ratio with a zero denominator is `null`. Ratios are rounded to four decimals with
`Math.round(x * 1e4) / 1e4`; the counts beside them are exact.

The Wilson interval for k of n, with z = 1.959964: center = (k/n + z^2/2n) / (1 + z^2/n),
half = z * sqrt((k/n)(1 - k/n)/n + z^2/4n^2) / (1 + z^2/n), interval = [center - half,
center + half] clamped to [0, 1]. 188 of 200 gives [0.8981, 0.9653]; 200 of 200 gives
[0.9812, 1]. The docs say that entities in one document are not independent, so the real
uncertainty is wider than the interval.

### 6.3 Worked example

For the document in section 5, suppose a redactor returns these spans (code points):

| Span | Text | Effect |
|---|---|---|
| `[0, 23)` | `Lakeshore Family Clinic` | neutral: ignored |
| `[33, 45)` | `Jane Doe`, newline, `SSN` | e1 `redacted`; `SSN` is 3 positions of K |
| `[47, 54)` | `536-48-` | e2 `partial`: 5 of 9 digits |
| `[89, 94)` | `99213` | decoy d1 hit; 5 positions of K; a spurious span |

Nothing covers the card, so e3 is `missed`. The significant sizes are 7 (e1), 9 (e2) and
16 (e3). K is `Patient`, `SSN`, `Card`, `CPT`, `99213` and `18400`: 27 positions.

- `recall` = 1 / 3 = 0.3333; `charRecall` = (7 + 5 + 0) / 32 = 0.375
- `tp` = 12, `fp` = 8, `precision` = 12 / 20 = 0.6, `overRedaction` = 8 / 27 = 0.2963
- `decoyHitRate` = 1 / 2 = 0.5; `spuriousSpans` = 1; the document leaks

### 6.4 Breakdowns

- `byType`: the entity counts, `recall`, `recallInterval` and `charRecall` per type.
- `byVariant`: the same for `clean` and for `noisy`.
- `byNoise`: over entities of noisy documents. One row per noise model, counting every
  entity that carries it (an entity with two models counts in both), and a row `none` for
  entities with an empty `noise`.
- `byMention`: `labeled` and `bare`, pooled; and the same two rows inside every `byType`
  entry.
- Pairs: for every entity present in both variants of a base, compare the two outcomes.
  `cleanRedacted` counts pairs redacted on the clean variant; `lost` counts those not
  redacted on the noisy one; `lostRate` is their ratio. Reported overall and per noise
  model on the noisy entity. This is the number the project exists for: of the identifiers
  a redactor catches on clean text, the share it loses to each artifact.

### 6.5 Invariants

These hold for any document and any predictions, and are property tests. `spuriousSpans`
counts spans as the redactor gave them, so it is outside all of them:

1. Redacting the whole text makes every entity `redacted`.
2. Redacting nothing makes every entity `missed`, with `tp` 0, `fp` 0 and no decoy hit.
3. Adding a span never lowers an entity's coverage and never lowers `fp`.
4. Every number depends only on M: splitting, merging, reordering or repeating spans
   changes nothing.
5. Covering or uncovering insignificant characters changes nothing.
6. Covering or uncovering positions of a neutral span changes nothing.
7. The same positions declared in another offset unit give the same report.

## 7. Redactor interfaces

### 7.1 In-process

```ts
export interface Redactor {
  readonly name: string;
  readonly version?: string;
  readonly offsets?: "utf16" | "codepoint" | "utf8"; // default "utf16"
  init?(): void | Promise<void>;
  redact(text: string): RedactorResult | Promise<RedactorResult>;
  close?(): void | Promise<void>;
}

export type RedactorResult =
  | { spans: { start: number; end: number; label?: string }[] }
  | { redacted: string; sentinel: string }
  | { masked: string };
```

`--adapter ./file.mjs` loads a module whose default export is a `Redactor`, or a function
that takes the options object and returns one (or a promise of one).

The CLI runs a built-in redactor or an `--adapter` module in a worker thread
(`node:worker_threads`), under the same timeouts and restart budget as a process (7.2).
`--startup-timeout` bounds loading the module and `init`. After a `timeout` or `crashed`
error the worker is terminated and started again before the next document, so a
synchronous `redact` that never returns is recorded as a `timeout`. Options reach the
worker as JSON.

`runRedactor` (14) is handed a live object and calls it in the caller's thread. There the
timeout bounds a result that arrives as a promise, and a synchronous `redact` that never
returns cannot be interrupted. Its TSDoc says so.

### 7.2 Process protocol

For a redactor in any language. redact-bench starts the command once and talks JSON Lines
over its stdin and stdout: UTF-8, no BOM, one JSON object per line. stdout carries
protocol messages only; stderr is passed through. One request is in flight at a time.

```
> {"type":"hello","protocol":1}
< {"type":"ready","protocol":1,"name":"my-redactor","version":"0.3.1","offsets":"codepoint"}
> {"type":"redact","id":"intake-000003.noisy","text":"Patient: Jane Doe\nSSN: 536-48-\n1297"}
< {"type":"result","id":"intake-000003.noisy","spans":[{"start":9,"end":17,"label":"NAME"}]}
> {"type":"bye"}
```

- `ready` must carry `protocol`, `name` and `offsets`. `offsets` has no default here, so
  an author has to choose. A different `protocol` exits 2.
- A `result` echoes the request `id` and carries exactly one of `spans`, `redacted` with
  `sentinel`, or `masked`. Instead of a result, the redactor may send
  `{"type":"error","id":"...","message":"..."}`.
- After `bye`, redact-bench closes stdin and the redactor exits 0.
- Both sides ignore fields they do not know.
- The command is given as an argument vector after `--` (or as an array in the config)
  and is started without a shell. On Windows a `.cmd` or `.bat` shim cannot be started
  that way; the error says to call the interpreter directly (`node script.mjs`,
  `python script.py`).
- `--startup-timeout` (default 120 s) bounds the wait for `ready`; failing it exits 2.
  `--timeout` (default 30 s) bounds each document. After a `timeout`, `crashed` or
  `protocol` error (7.4) the process is stopped and started again before the next
  document, so a late answer cannot be taken for the next one. A fourth restart in one run
  exits 2. After any other error the same process carries on.

### 7.3 Result modes

- `spans`: the redactor names what it would remove. `label` is recorded, not scored.
- `redacted`: the redactor returns the text with every removed stretch replaced by exactly
  `sentinel`, a string that does not occur in the document (the built-in adapters use
  U+E000). redact-bench recovers the removed stretches by alignment: split the output on
  the sentinel into kept pieces; the first piece must be a prefix of the text and the last
  a suffix; each piece between is matched at its leftmost position that leaves a non-empty
  gap before it; the gaps are the spans. `Email jane.doe@harborlink.net or call
  (312) 555-0142.` returned as `Email`, space, sentinel, ` or call `, sentinel, `.` gives
  `[6, 29)` and `[38, 52)`. Output with no sentinel must equal the text, and every gap
  must be at least one character; otherwise the result is `unalignable`. When a kept
  piece also occurs inside a removed stretch, more than one alignment can fit; the
  leftmost is used, and the docs say so.
- `masked`: the redactor returns text of the same length in code points. A position is
  redacted when its character changed. Mask characters should not be letters or digits.

Generated corpora never contain a character from U+E000 to U+F8FF, so any of them is a
safe sentinel.

### 7.4 Errors

A document's result is an error, with one of these kinds, instead of spans:

| Kind | When |
|---|---|
| `redactor-error` | the redactor sent `error`, or the in-process adapter threw |
| `timeout` | no result within `--timeout` |
| `crashed` | the process or worker exited before answering |
| `protocol` | a line that is not JSON, a wrong `id`, or a result with none or several modes |
| `malformed-span` | a span out of range, reversed, or inside a character |
| `unalignable` | `redacted` output that cannot be aligned with the text |
| `length-mismatch` | `masked` output of a different length |
| `sentinel-in-text` | the declared sentinel occurs in the document |

An errored document scores as if nothing was redacted, and is counted. A crash can never
produce a passing score: the gate's `maxErrors` defaults to 0.

## 8. Built-in redactors

Selected with `--redactor <name>` and configured with `--opt key=value` (repeatable; a
value that parses as JSON is JSON, otherwise a string). An unknown option exits 2.

| Name | What it is |
|---|---|
| `noop` | Redacts nothing. The floor: recall 0 |
| `redact-all` | One span over the whole text. The ceiling: recall 1, over-redaction 1 |
| `regex-baseline` | Six textbook patterns, in this repo: email, US phone, SSN in 3-2-4 groups, card number with a Luhn check, numeric date, ZIP code. No names, no labels, no context. It is the line a real redactor has to beat, and the docs say not to use it as one |
| `openredaction` | `@openredaction/core` (optional peer) |
| `redactpii` | `@redactpii/node` (optional peer) |
| `presidio` | A running Presidio analyzer, over HTTP |

A missing optional peer exits 2 and names the install command. Each adapter reports the
library version it loaded.

`openredaction` (written against 2.0.2):

- Import `OpenRedaction` from `@openredaction/core`, not from the `openredaction`
  umbrella package, which pulls in its Express and React packages.
- Construct with the user's options plus `deterministic: true` and `enableCache: false`,
  and with nothing that keeps state between runs: no `learningStorePath`, audit logger or
  metrics collector. Allowed user options: `preset`, `includeNames`, `includeAddresses`,
  `includePhones`, `includeEmails`, `categories`, `patterns`, `confidenceThreshold`,
  `enableContextAnalysis`, `enableFalsePositiveFilter`, `enableMultiPass`.
- `await detect(text)` returns `detections`, each with `type` and `position: [start,
  end]` in UTF-16 units. Each becomes a span with `label` set to `type`.

`redactpii` (written against 1.0.19):

- Import `Redactor` from `@redactpii/node` and construct it with `globalReplaceWith` set
  to U+E000. Allowed user options: `aggressive`, `rules`.
- `redact(text)` returns a string, so the adapter answers in `redacted` mode.
- Never pass `apiKey` or `apiUrl` (with a key the library posts events to its dashboard),
  and never `anonymize` (numbered tokens are not the sentinel).

`presidio`:

- Options: `url` (default `http://localhost:5002`), `language` (default `en`),
  `score_threshold`, `entities`, and `version`, a free string recorded in the run because
  the service does not report one.
- `init` posts `{"text":"ping","language":"en"}` (with the configured language) to
  `{url}/analyze` and expects a JSON array; anything else exits 2 with the URL and the
  status.
- `redact` posts `{"text": ..., "language": ...}` to `{url}/analyze`. The response is an
  array of `{"entity_type", "start", "end", "score"}` with code point offsets. Each
  becomes a span with `label` set to `entity_type`.

## 9. Generator

### 9.1 Profile and templates

One profile in v0.1, `us-medical`, with four templates. Base document `i` uses template
`i mod 4` in the order below. Each template has at least three layout variants and at
least four label variants per field (`DOB`, `Date of Birth`, `D.O.B.`, `Birth Date`),
chosen by the PRNG, because many redactors key on labels.

| Template | What it is | Must contain |
|---|---|---|
| `statement` | a patient billing statement | facility block; patient block; account and insurance fields; a table of service lines with codes and amounts; totals; a payment stub that repeats the name, address and account number, with a card number field in about a third |
| `intake` | a registration form | name, date of birth, SSN, address, two phones, email, emergency contact, insurance member, Medicare number in about a quarter |
| `letter` | a referral letter, in prose | letterhead; a reference line with name, date of birth and record number; at least three later mentions of the patient by title and family name, given name, or family name alone; a phone number; diagnosis codes |
| `card` | the text of an insurance card | payer; member name, often as `LAST, FIRST`; member id; group; pharmacy plan codes; copay amounts; a Medicare variant with the Medicare number |

An appearance of a value next to a label that names it is a `labeled` mention; every other
appearance (prose, a payment stub, a second mention) is `bare`. Mentions of one value
share a `ref`. Recall on `bare` person mentions is the measure of name propagation.

Service descriptions and letter prose are written fresh and kept generic. Codes are random
strings in the right shape, not entries copied from a code set.

The values of one document agree with each other. A statement's services are dated 7 to 90
days before the statement, the earliest first, and payment is due a month after it. A
card's copays rise from primary care to a specialist to the emergency room. A facility's
address has a suite where a home's has an apartment or a unit.

`--docs N` is the number of base documents. Each is written as a clean and a noisy
document, so the corpus has 2N documents, or N with `--no-noise`.

### 9.2 Entity types and values

Values are random, valid under the strictest common validator for their type, and never a
well-known sample value.

| Type | Value rule |
|---|---|
| `PERSON` | Given and family names from lists in this repo (at least 150 each, mixed origins, some with hyphens, apostrophes, particles and diacritics). Forms: `First Last`, `First M. Last`, `LAST, FIRST M`, `Last, First`. Titles are outside the span |
| `DATE_OF_BIRTH` | 1930 to 2020, as `MM/DD/YYYY`, `M/D/YY`, `YYYY-MM-DD`, `Month D, YYYY` or `DD-MON-YYYY` |
| `STREET_ADDRESS` | number, invented street name, suffix, optional unit; or a PO box |
| `CITY` | from a list of real city and state pairs; the state stays plain text |
| `ZIP_CODE` | five digits in the state's range, sometimes with four more |
| `PHONE` | a real area code, exchange 555, line 0100 to 0199 (the range reserved for fiction), in five common formats |
| `EMAIL` | local part from the person's name; domain from a list of invented names in this repo on common TLDs. Never a reserved example domain: OpenRedaction 2.0.2 skips `example.com` addresses, which would score a corpus habit instead of a redactor. Never a real mailbox provider |
| `US_SSN` | area 001 to 899 except 666, group 01 to 99, serial 0001 to 9999; dashed, spaced or plain. Never 078-05-1120, 219-09-9999, 123-45-6789, or one repeated digit |
| `CREDIT_CARD` | Luhn-valid, with a Visa, Mastercard, Discover or American Express prefix and that brand's length and grouping |
| `MRN` | one of several facility schemes: 7 to 10 digits, or letters then digits |
| `ACCOUNT_NUMBER` | 8 to 12 digits, sometimes in hyphenated groups |
| `MEMBER_ID` | one of several payer schemes: three letters and nine digits, 9 to 12 digits, or a letter and eight digits, sometimes with a two-digit suffix |
| `MEDICARE_MBI` | eleven characters in the CMS format: positions 1, 4, 7, 10 and 11 are digits (position 1 is not 0), positions 2, 5, 8 and 9 are letters, positions 3 and 6 are either; the letters S, L, O, I, B and Z never appear. Shown plain or as 4-3-4 with hyphens. Never CMS's sample, 1EG4-TE5-MK73 |

Every value generator has a validator beside it, and a property test that the generator's
output always passes it. If a pinned redactor turns out to reject a whole class of values
for looking reserved or test-like, record a decision and change the rule, as the email
rule already does.

### 9.3 Neutral spans and decoys

Neutral, because policies differ: `facility-name`, `facility-address`, `facility-phone`,
`provider-name`, `provider-npi` (ten digits starting with 1 or 2, Luhn-valid behind the
prefix 80840), `payer-name`, `tax-id`, `group-number`, `claim-number`, and `date`
(service, statement, due and coverage dates). v0.1 scores what every policy agrees on.

Decoys, which must survive: `procedure-code` (five digits, or a letter and four digits),
`diagnosis-code` (the ICD-10 shape, such as `E11.9`), `amount`, and `plan-code` (pharmacy
BIN, PCN and group codes on cards).

### 9.4 Noise models

The clean variant has none. In the noisy variant each model is applied independently with
its probability, and every entity it touches records it in `noise`.

| Model | Kind | Applies to | Default |
|---|---|---|---|
| `label-split` | layout | every labeled entity of a field block | 0.30 per block |
| `linebreak` | character | entities with at least 6 significant characters | 0.12 per entity |
| `regroup` | character | `US_SSN`, `PHONE`, `CREDIT_CARD`, `ACCOUNT_NUMBER`, `MEMBER_ID`, `MEDICARE_MBI`, nine-digit `ZIP_CODE`, numeric `DATE_OF_BIRTH` | 0.25 per entity |
| `confusable` | character | any entity | 0.10 per entity |

`label-split` changes how a block of label and value fields is laid out, as OCR does to
forms and tables. One of three forms: the value on the line after its label; every label
of the block, then every value in the same order; or the value line before its label line.

`linebreak` breaks a value across two lines. At a hyphen the break follows it
(`536-48-`, newline, `1297`). At a space the newline replaces it (`Jane`, newline, `Doe`).
A value with neither gets a hyphen and a newline after at least three characters
(`XKP4829-`, newline, `13077`). The second line may start with up to four spaces.

`regroup` changes how digits are grouped. One of three forms: remove every separator
(`536481297`); remove them and insert one to three single spaces so the grouping differs
from the original (`45391488 0343 6467`); or swap each separator for another of space,
hyphen and period. A form that would leave the value unchanged is not chosen.

`confusable` replaces one or two characters of the value with what OCR commonly reads
instead: `0` and `O`, `1` and `l` or `I`, `5` and `S`, `8` and `B`, `2` and `Z` in either
direction; `rn` and `m`, `cl` and `d`, `vv` and `w` in either direction; `fi` and `fl` as
the ligatures U+FB01 and U+FB02; a hyphen as U+2013. `canonical` keeps the original value.
An entity with no character in that table is not eligible, and the probability applies to
the eligible ones. For an entity `regroup` applies to, a hyphen does not count toward
eligibility, because `regroup` may have removed it first.

Whether a model applies to an entity is read from its clean value, so no model's choice
depends on what another did. Character models are applied in the order regroup,
confusable, linebreak, and `noise` lists the models in the order label-split, regroup,
confusable, linebreak. Every edit
carries the spans of every entity, decoy and neutral span with it. A property test asserts
that after any sequence of models, each entity's span still covers exactly its value, and
no spans overlap.

`--noise label-split=0.5,linebreak=0` overrides probabilities; the manifest records all
four. `--no-noise` writes clean documents only, and the manifest records `"noise": {}`.
Without `--name`, the corpus is named after the profile and the seed, as in
`us-medical-dev`.

### 9.5 Determinism

- `--seed` is a required string. The same seed, profile, document count and noise
  settings give the same bytes on every supported OS and Node version.
- Randomness comes from a small PRNG in `src/corpus/` (for example sfc32 or
  xoshiro128**), seeded from a hash of a stream key. Each base document has one stream for
  content, shared by both variants, so the clean and the noisy rendering agree on every
  value, label and layout choice. Layout noise has its own stream per base document, and
  each character model its own stream per entity.
- The seed hash is a small non-cryptographic hash written in `src/corpus/`, wide enough to
  fill the PRNG state and taken over the UTF-8 bytes of the key. A stream key is a string
  in one documented format, built from the seed, the profile, the base document index and
  the stream's name (and the entity id for a character model): the JSON array
  `["<seed>","us-medical",<index>,"<stream>"]`, with the entity id as a fifth item, where
  the index counts base documents from 0 and the streams are `content`, `layout`,
  `regroup`, `confusable` and `linebreak`. The hash and the key format are part of the
  generator's output: changing either bumps `GENERATOR_VERSION`.
- The digest is SHA-256 from `node:crypto`, computed outside `domain` and `corpus`. The
  generator returns documents and counts, a serializer in `domain` fixes the bytes of
  `documents.jsonl`, and the generate use case stamps the digest through a port.
- `GENERATOR_VERSION` is an integer in the manifest. Any change to generator output bumps
  it. Tests pin the digest of two small corpora (`--seed pin-a --docs 8` and
  `--seed pin-b --docs 8 --no-noise`), and they run on Linux, macOS and Windows.
- The generator writes only characters whose Unicode properties are the same in every
  supported Node version.

### 9.6 Guarantees

Every generated corpus passes section 5's validation, and also: LF line endings only; no
character from U+E000 to U+F8FF; both variants of a base share entity ids and `canonical`
values; every entity of a clean document has an empty `noise`; document ids are
`<template>-<six digits>.<variant>`; all text is in Unicode Normalization Form C. The
vocabulary lists are stored in NFC, and a test asserts it.

### 9.7 Frozen corpora

`us-medical-v1` is `--profile us-medical --seed 1 --docs 500` with default noise, generated
once in Phase 5, committed under `corpora/us-medical-v1/` and shipped in the package.
`--corpus us-medical-v1` resolves to it; any other value is a directory path. A frozen
corpus is an artifact: it never changes. When the generator moves on, the next frozen
corpus is `us-medical-v2`, and v1 stays.

It was written by `redact-bench generate --seed 1 --docs 500 --name us-medical-v1 --out
corpora/us-medical-v1`, at generator version 2: 1000 documents, 8394 entities, digest
`sha256:48fc85cd361bf0047e9faafeabdf24d396e0ff97a573745db839ff9a9238c40a`. A test pins
that digest beside the manifest, so that changing both together still fails. While the
generator is at the version that wrote it, another test checks that the same seed still
gives the same bytes.

## 10. Runs and reports

### 10.1 Run directory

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
`p95Ms`), `environment` (`node`, `platform`, `arch`) and `startedAt`. `kind` is `builtin`,
`adapter` or `command`. `mode` is the mode the results came in: `spans`, `redacted` or
`masked`, `mixed` when they differ, `none` when every document errored. `run.json` is the
only file with wall-clock data.

`score` refuses a run whose corpus digest differs from the corpus, or that does not have
exactly one line per corpus document (exit 2).

### 10.2 report.json

A row is these seven fields, in this order:

```json
{ "entities": 0, "redacted": 0, "partial": 0, "missed": 0,
  "recall": 0, "recallInterval": [0, 0], "charRecall": 0 }
```

The report, with `ROW` standing for those seven fields:

```
{
  "format": 1,
  "corpus": { "name": "us-medical-v1", "digest": "sha256:...", "documents": 1000 },
  "redactor": { "name": "openredaction", "version": "2.0.2", "options": { "preset": "hipaa" } },
  "scope": { "types": ["ACCOUNT_NUMBER", "..."] },
  "summary": { ROW,
    "precision": 0, "overRedaction": 0, "spuriousSpans": 0,
    "decoys": 0, "decoyHits": 0, "decoyHitRate": 0,
    "documents": 0, "leakingDocuments": 0, "docLeakRate": 0, "errors": 0 },
  "byType": { "US_SSN": { ROW, "byMention": { "labeled": { ROW }, "bare": { ROW } } } },
  "byVariant": { "clean": { ROW }, "noisy": { ROW } },
  "byNoise": { "none": { ROW, "paired": 0, "cleanRedacted": 0, "lost": 0, "lostRate": 0 },
    "confusable": { ROW, "paired": 0, "cleanRedacted": 0, "lost": 0, "lostRate": 0 } },
  "byMention": { "labeled": { ROW }, "bare": { ROW } },
  "pairs": { "paired": 0, "cleanRedacted": 0, "lost": 0, "lostRate": 0 },
  "gate": { "passed": false, "failures": [
    { "check": "recall.byType.US_SSN", "required": 1, "actual": 0.8134 } ] },
  "leaks": [ { "doc": "intake-000003.noisy", "entity": "e2", "type": "US_SSN",
    "outcome": "partial", "coverage": 0.5556, "variant": "noisy", "mention": "labeled",
    "noise": ["linebreak"] } ]
}
```

Every key above is always present, in this order. `byType` has one entry per type in
scope, sorted by name. `byVariant` and `byMention` always have both rows. `byNoise` always
has `none` first, then the four models by name. A row with nothing to count has zero
counts, and `null` for its ratios and its interval.

An entity is counted in a breakdown only when the corpus carries that field for it.
`byVariant` counts documents that have a `variant`. `byNoise` counts entities of noisy
documents that have a `noise` field: an empty one is `none`, a missing one is in no row.
`byMention` counts entities that have a `mention`. `pairs` counts entities found in both
variants of a base.

`leaks` lists entities that were not redacted, sorted by document id then entity id,
capped by `--max-leaks` (default 50); `variant` and `mention` are `null`, and `noise` is
empty, when the corpus does not carry them. A report never contains document text or
entity values. Given the same corpus and predictions, `report.json` is the same bytes.

### 10.3 Markdown and text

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

### By type

| Type | Entities | Recall | 95% interval | Partial | Missed |
| --- | --- | --- | --- | --- | --- |

### By noise

| Noise | Entities | Recall | Caught when clean | Lost to noise |
| --- | --- | --- | --- | --- |

### Gate

- FAIL `recall.byType.US_SSN`: required 100.0%, actual 81.3%
```

Percentages have one decimal. Numbers have no thousands separators. The digest is shown
as its first eight hex digits. The verdict is the word `PASS` or `FAIL`. A gate that
passed is one line under `### Gate`: `- PASS: every check passed`. A failed `errors` check
shows counts, and every other check percentages. `--format text` says the same as
`key: value` lines, one fact per line, with no table drawing. `--format json` prints
`report.json`.

`--format` chooses what goes to stdout. `score --out DIR` and `bench --out DIR` also write
`report.json` and `report.md` into that directory, whatever the format. To post the
summary on a pull request, redirect the markdown to `$GITHUB_STEP_SUMMARY`; the docs show
the workflow.

### 10.4 compare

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

### 10.5 explain

`explain --corpus C --run R --doc ID` prints one document for debugging: a table of its
entities and decoys with outcome and coverage in words, the predicted spans with their
labels, and the text with markers around gold and predicted stretches. It is the only
command that prints text. Its format is frozen by goldens. For the document of section 5
under the spans of 6.3, three of them with a label:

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

## 11. Gate and baseline

Config, in `redact-bench.config.json` (optional; `--config` names another path):

```json
{
  "corpus": "us-medical-v1",
  "redactor": { "command": ["node", "scripts/redactor.mjs"] },
  "out": "redact-bench-out",
  "scope": { "types": ["PERSON", "US_SSN"] },
  "gate": {
    "recall": { "min": 0.95, "byType": { "US_SSN": 1 } },
    "precision": { "min": 0.5 },
    "overRedaction": { "max": 0.05 },
    "decoyHitRate": { "max": 0.1 },
    "maxErrors": 0,
    "baseline": ".redact-bench-baseline.json",
    "tolerance": 0
  }
}
```

`redactor` is one of `{"builtin": "name", "options": {}}`, `{"adapter": "./file.mjs",
"options": {}}` or `{"command": ["argv"]}`. Flags override the config. An unknown key
exits 2 and names it.

Every command reads `redact-bench.config.json` in the directory it runs in, when the file
is there. `--config FILE` names another, and a path that names no file exits 2. Paths in
the config are relative to the directory the command runs in, as the arguments of a
command redactor are. Every key is optional. What a command takes from the config when
its flag is not given:

- `corpus`: every command that has `--corpus`.
- `redactor`: `run`, `bench` and `doctor`. A redactor flag replaces it whole. `--opt`
  pairs with no redactor flag are laid over the `options` of a configured built-in or
  adapter.
- `out`: `run` and `bench`.
- `scope.types`: `score`, `bench`, `compare` and `explain`.
- `gate`: `score` and `bench`. `--min-recall` replaces `gate.recall.min` and leaves
  `gate.recall.byType` in place.
- `gate.baseline`: also the file `baseline` writes.

The gate fails when any check below fails. Each failure goes into the report's
`gate.failures` under its check name, with the required and the actual value:

- `recall`, `precision`: below `min`. `recall.byType.<TYPE>`: below that type's value.
  `overRedaction`, `decoyHitRate`: above `max`. A threshold on a metric that is `null`
  fails. All of them read every document in scope.
- `errors`: more errors than `maxErrors`. This check applies even with no `gate`
  configured, with a default of 0.
- `baseline.recall` and `baseline.recall.byType.<TYPE>`: a baseline is set, and overall
  recall, or the recall of a type the baseline lists, is below the recorded value minus
  `tolerance`.

Comparisons use the rounded values as whole ten-thousandths, so a rerun of the same run
always passes its own baseline.

These exit 2 instead of failing the gate: a `byType` threshold for a type with no entities
in scope; a baseline recorded on a different corpus digest or with a different scope (the
message says to record it again); and a configured baseline file that does not exist (the
message says to record one with `redact-bench baseline`).

`.redact-bench-baseline.json`:

```json
{
  "format": 1,
  "corpus": { "name": "us-medical-v1", "digest": "sha256:..." },
  "scope": { "types": ["PERSON", "US_SSN"] },
  "redactor": "my-redactor",
  "recall": { "all": 0.9312, "byType": { "PERSON": 0.9021, "US_SSN": 1 } }
}
```

`scope.types` is the scope of the report it was recorded from, sorted by name. `redactor`
is recorded for the reader and is not checked.

`redact-bench baseline --report report.json` writes it, to `--out`, or to the config's
`gate.baseline`, or to `.redact-bench-baseline.json`. With an existing baseline it
refuses, exits 1 and lists every number that would go down, unless `--allow-regression`.
An existing baseline on another corpus digest or scope cannot be compared, so it refuses
and exits 2, unless `--allow-regression`. A report with no entity in scope has no recall
to record, and exits 2.

`score` and `bench` print a note on stderr for each number that is above its baseline,
and then the `redact-bench baseline` command that locks them in. stdout stays the report,
in every format. There is no note while any number is below its baseline, because that
command would refuse the report. The notes and `baseline` show percentages with two
decimals, which is every digit a baseline holds.

When the configured baseline does not exist yet, `bench` and `score --out` still write
the run and the report before they exit 2, and the message is the command that records
the baseline from that report. A baseline file that is not a baseline stops `bench`
before the redactor starts.

## 12. CLI

```
redact-bench generate --seed S [--profile us-medical] [--docs 200] [--noise k=v,...]
                      [--no-noise] [--name NAME] --out DIR [--force]
redact-bench validate --corpus C
redact-bench run      --corpus C <redactor> --out DIR
                      [--timeout S] [--startup-timeout S]
redact-bench score    --corpus C --run DIR [--out DIR] [--types A,B] [--format F]
                      [--min-recall X] [--min-precision X] [--baseline FILE]
                      [--max-errors N] [--max-leaks N]
redact-bench bench    run and score in one step; takes the flags of both; --out optional
redact-bench compare  --corpus C --run DIR [--run DIR ...] [--format F] [--out FILE]
redact-bench baseline --report FILE [--out FILE] [--allow-regression]
redact-bench doctor   <redactor> [--timeout S] [--startup-timeout S] [--format F]
redact-bench explain  --corpus C --run DIR --doc ID
redact-bench version
```

`<redactor>` is exactly one of `--redactor NAME [--opt k=v ...]`, `--adapter FILE
[--opt k=v ...]`, or `-- COMMAND [ARG ...]`. `--format` is `text` (default), `json` or
`markdown`; `doctor` takes `text` or `json`. `--config FILE` works on every command. `generate` refuses an existing `--out`
without `--force`. `bench` writes the run and the report to `--out`, or to the config's
`out`, or to `redact-bench-out/` in the current directory, replacing the files it writes
and leaving any other file alone. `run` and `bench` remove a `report.json` and a
`report.md` already in `--out` before they write the run, so a report never sits beside a
run it was not scored from.

`--min-recall`, `--min-precision`, `--baseline` and `--max-errors` are the gate's only
flags. Per-type thresholds, `overRedaction`, `decoyHitRate` and `tolerance` are set in the
config (11).

Exit codes:

- 0: the command did its job, and the gate, if any, passed.
- 1: scored and the gate failed; `baseline` refused a regression; `doctor` found a problem.
- 2: no score was possible: usage or config error, invalid corpus, digest mismatch, a
  missing optional peer, or a redactor that would not start or kept crashing.

## 13. doctor

`doctor` checks a redactor before anyone trusts its numbers. It sends eight fixed probe
documents (plain ASCII, an astral character before an easy email and SSN, a combining
mark, CRLF line endings, an empty text, a 200 KB text, and two more with a split value)
and reports, one line per check, in words:

- the handshake, the declared name, version and offset unit, and the mode its results
  come in;
- every result is well formed, in range, and (in `redacted` or `masked` mode) alignable;
- offsets: when a returned span does not sit on a probe value under the declared unit but
  would under another, it says which unit the offsets look like;
- determinism: every probe is sent twice and must answer the same;
- latency: median and slowest probe.

A problem exits 1. A redactor that cannot start exits 2. doctor never judges recall.

`--format json` prints the same findings as one object: `format` (1), `verdict` (`PASS` or
`FAIL`), `redactor` (`name`, `version`, `offsets`, `mode`) and `checks`, one per line of
the text, each with `name` (`handshake`, `results`, `offsets`, `determinism`, `latency`),
`status` (`PASS`, `FAIL`, or `INFO` for a check that judges nothing) and `detail`, the
sentence the text shows.

## 14. Public API

The whole surface of `import ... from "redact-bench"`:

```ts
export function generateCorpus(options: GenerateOptions): Corpus;
export function validateCorpus(corpus: Corpus): ValidationIssue[];
export function readCorpus(dirOrName: string): Promise<Corpus>;
export function writeCorpus(dir: string, corpus: Corpus): Promise<void>;
export function builtinRedactor(name: string, options?: object): Promise<Redactor>;
export function runRedactor(corpus: Corpus, redactor: Redactor, options?: RunOptions): Promise<Run>;
export function scoreRun(corpus: Corpus, run: Run, options?: ScoreOptions): Report;
export function evaluateGate(report: Report, gate: GateConfig, baseline?: Baseline): GateResult;
export function compareReports(reports: Report[]): Comparison;
export function renderMarkdown(report: Report | Comparison): string;
export type { Redactor, RedactorResult, Corpus, CorpusDocument, Entity, Span, Run, Report,
  Comparison, GateConfig, GateResult, Baseline, GenerateOptions, RunOptions, ScoreOptions,
  ValidationIssue };
```

`RunOptions` is `{ timeout?: number; startupTimeout?: number; options?: object }`.
`timeout` and `startupTimeout` are in seconds, with the defaults of `--timeout` and
`--startup-timeout` (7.2). `options` is what the redactor was built with; it is recorded
in the run as it is and changes nothing else. `runRedactor` records the redactor's `kind`
as `adapter`.

Anything not listed is not exported. A test snapshots the exported names and the emitted
declaration file, so a change to the surface shows up in review.

The entry point is `src/index.ts`. It only re-exports, it may import from any layer, and
nothing imports it. `generateCorpus` is the generate use case with the `node:crypto` digest
already wired, so the corpus it returns carries its digest. `validateCorpus` checks every
rule of section 5 except the digest, which `readCorpus` checks against the file.

`schemas/` holds JSON Schemas for the manifest, a document, a prediction, `run.json`,
`report.json`, the doctor report, the config, the baseline and each protocol message. They ship in the
package, and `task lint:schemas` validates every fixture and golden against them.

## 15. Scoreboard rules

The scoreboard is `docs/scoreboard/us-medical-v1.md`, with each row's `report.json` beside
it, produced by `task scoreboard` and never edited by hand.

- Rows: `noop`, `redact-all`, `regex-baseline`, `openredaction` with defaults and with
  `preset=hipaa`, `redactpii` with defaults and with `aggressive=true`, and `presidio`
  with defaults.
- Every row states the library version, the options, the corpus name and digest, and the
  exact command that reproduces it.
- A library runs with its documented defaults unless the row says otherwise. Its
  maintainers are invited, in the page itself, to send a better configuration as a pull
  request.
- `task scoreboard:check` regenerates every row except `presidio` and fails when the
  committed files differ. A dependency bump that changes a library's score therefore has
  to regenerate the scoreboard in the same pull request. The `presidio` row comes from
  the on-demand adapters workflow and carries its image tag and date.
- The page repeats the limits from section 1, and says how to run the same comparison on a
  fresh seed.

Each row's report is `docs/scoreboard/us-medical-v1/<row>.report.json`: the file its
command writes, unchanged. `task scoreboard` also rewrites the block of `README.md`
between the two scoreboard markers, which holds the opening example and a short table,
and `task scoreboard:check` covers the reports, the page and that block. The `presidio`
row is `presidio.report.json` with `presidio.row.json` beside it, which holds the image,
its digest and the date. `task scoreboard:presidio` writes both in the adapters workflow
and uploads them; committing them is a step a person takes, after which `task scoreboard`
puts the row on the page.

## 16. Non-functional

- Determinism: see section 9.5 and `AGENTS.md`.
- Speed: generating `us-medical-v1` takes under 5 seconds and scoring a run on it under
  2 seconds on a laptop.
- Privacy: no telemetry and no network access outside the `presidio` adapter. Reports,
  errors and logs never contain text or values.
- Accessibility: status in words, no color, no symbols that carry meaning, tables with
  header rows, and JSON for everything.
- Errors name what failed, where, and what to do, in one sentence each.

## 17. This repo's CI and release

- `ci.yml`: one job on Ubuntu with one step per task (format, types, headers, workflow
  lint, schemas, build, each test group, pack, package checks, scoreboard check, scrub),
  each calling `task`, plus a gitleaks scan of the history; a job that runs `task test` on
  Windows and macOS, and on Ubuntu with the oldest supported Node;
  `jimmykurian/ci-parity`, pinned to a commit of v1, with `runner: taskfile`; and a report
  job that posts a table of every check on the pull request, as the sibling repositories
  do.
- `adapters.yml`, on demand and nightly, never required to merge: starts the Presidio
  analyzer image as a service, runs the `presidio` adapter tests against it, and uploads
  its scoreboard row.
- `release.yml`: release-please, then `task pack` and a publish to npm through trusted
  publishing with provenance, then the tarball on the GitHub release. No stored token.
- `task lint:package` runs publint and are-the-types-wrong on the packed tarball.
