# Scoring

How a run is scored against a corpus: per document, then pooled. The definitions here are
fixed; changing one is a change to this page first.

## Per document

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

## Aggregates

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
[0.9812, 1]. Entities in one document are not independent, so the real
uncertainty is wider than the interval.

## Worked example

For the document in the [corpus format](corpus-format.md), suppose a redactor returns these spans (code points):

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

## Breakdowns

- `byType`: the entity counts, `recall`, `recallInterval` and `charRecall` per type.
- `byVariant`: the same for `clean` and for `noisy`.
- `byNoise`: over entities of noisy documents. One row per noise model, counting every
  entity that carries it (an entity with two models counts in both), and a row `none` for
  entities with an empty `noise`. The four models that are on by default always have a row;
  one that is [off by default](noise-models.md#models-that-are-off-by-default)
  has a row when an entity of the corpus carries it, and so has `ocr`, from the
  [OCR pass](ocr.md).
- `byMention`: `labeled` and `bare`, pooled; and the same two rows inside every `byType`
  entry.
- Pairs: for every entity present in both variants of a base, compare the two outcomes.
  `cleanRedacted` counts pairs redacted on the clean variant; `lost` counts those not
  redacted on the noisy one; `lostRate` is their ratio. Reported overall and per noise
  model on the noisy entity. This is the number the project exists for: of the identifiers
  a redactor catches on clean text, the share it loses to each artifact.
- Label agreement: beside every number above, and never part of one. Of the entities a
  redactor found, whether the labels of the spans over them name their type, overall and
  inside every `byType` entry. [Label maps and label agreement](labels.md) defines it,
  with its own worked example and invariants.

## Invariants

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
