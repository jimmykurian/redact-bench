# Bring your own corpus

The generated corpus is synthetic US paperwork: medical documents, or with
`--profile generic` letters, application forms and support tickets. To measure a
redactor on your
kind of document, label some and score against them. A corpus is a directory with two
files ([corpus format](../reference/corpus-format.md)).

> Never put real personal data in a corpus you commit or share. Label documents you are
> allowed to hold, keep the corpus where those documents are allowed to live, and
> remember that `explain` prints text to the terminal.

## The smallest corpus

`manifest.json`:

```json
{
  "format": 1,
  "name": "my-letters",
  "offsets": "codepoint"
}
```

`documents.jsonl`, one document per line:

```json
{"id":"letter-000001","text":"Dear Jane Doe, your SSN 536-48-1297 is on file.","entities":[{"id":"e1","type":"PERSON","spans":[{"start":5,"end":13}]},{"id":"e2","type":"US_SSN","spans":[{"start":24,"end":35}]}]}
```

That is enough for recall, precision and the gate:

```
npx redact-bench validate --corpus my-corpus
npx redact-bench bench --corpus my-corpus -- python3 redactor.py
```

`validate` checks every rule and names the document and the reason for each problem.

## Offsets

A span is half-open, `[start, end)`. Declare the unit your labeling tool counts in:
`codepoint`, `utf16` or `utf8`. redact-bench converts at the boundary. If the tool is
JavaScript, the unit is almost certainly `utf16`.

Text is never normalized. Label the text exactly as the redactor will receive it.

## Entity types

A type is any string. Use the names of the generated corpus where they fit (`PERSON`,
`US_SSN`, `PHONE`, `IP_ADDRESS`, and the rest of the lists for
[`us-medical`](../reference/generator.md#entity-types-and-values) and
[`generic`](../reference/generator.md#entity-types-and-values-in-generic)) and your own
where they don't. The built-in redactors' label maps use these names, so their labels
are read on a corpus that uses them too.
`--types` and the gate's `recall.byType` work on whatever names you choose.

## Decoys and neutral spans

Both are optional, and both make the numbers more honest.

- **`decoys`** are spans that look like identifiers and must survive: an order number, a
  product code, an amount. Without them, a redactor that removes every digit looks
  precise.
- **`neutral`** spans are text where your policy does not care either way. Redacting one
  is neither required nor penalized.

```json
{"id":"letter-000002","text":"Order 99213 for Jane Doe","entities":[{"id":"e1","type":"PERSON","spans":[{"start":16,"end":24}]}],"decoys":[{"id":"d1","kind":"order-number","spans":[{"start":6,"end":11}]}]}
```

## Pairs, noise and mentions

The breakdowns that make the generated corpus useful are driven by optional fields:

| Field | Turns on |
| --- | --- |
| `base` and `variant` (`clean` or `noisy`) on a document | Recall by variant, and "lost to noise": the same entity `id` in both variants of one base is compared |
| `noise` on an entity | The breakdown by noise model. It must name the models redact-bench knows |
| `mention` (`labeled` or `bare`) on an entity | The breakdown by mention |

If you have a clean text and the OCR of the same page, that is a pair: give both the same
`base`, and each entity the same `id` in both.

## Digest and counts

`digest` and `counts` in the manifest are optional. When present they must match; when
absent the loader computes them. Every report carries the digest, so two numbers can be
compared only when they were measured on the same bytes. A baseline is tied to the digest:
change a document, and the baseline has to be recorded again.
