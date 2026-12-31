# Getting started

You need Node 22.13 or later.

## A first score

```
npm install --save-dev redact-bench
npx redact-bench bench --corpus us-medical-v1 --redactor regex-baseline
```

`us-medical-v1` is the frozen corpus that ships in the package: 1000 synthetic documents,
500 clean and the same 500 after OCR noise. `regex-baseline` is six textbook patterns. It
is the line a real redactor has to beat; do not use it as one.

The command prints a report and writes four files to `redact-bench-out/`:

| File | What it holds |
| --- | --- |
| `run.json` | The redactor, the corpus digest, counts and timing |
| `predictions.jsonl` | What the redactor would remove, one line per document |
| `report.json` | Every number of the report |
| `report.md` | The same as a pull request summary |

[Reading a report](reading-a-report.md) goes through the numbers.

## Your own redactor

```
npx redact-bench doctor -- python3 my_redactor.py
npx redact-bench bench --corpus us-medical-v1 -- python3 my_redactor.py
```

`doctor` first: it sends eight probe documents and says whether the answers are well
formed, whether the offsets are in the unit the redactor declared, and whether it answers
the same twice. [Write an adapter](write-an-adapter.md) shows the two ways to plug in.

## A library that is already wired

```
npm install @openredaction/core
npx redact-bench bench --corpus us-medical-v1 --redactor openredaction --opt preset=hipaa
```

`openredaction`, `redactpii` and `presidio` are built in
([redactors](../reference/redactors.md#built-in-redactors)). The first two need their
library installed; `presidio` needs a running analyzer.

## Side by side

```
npx redact-bench run --corpus us-medical-v1 --redactor regex-baseline --out runs/regex
npx redact-bench run --corpus us-medical-v1 --out runs/mine -- python3 my_redactor.py
npx redact-bench compare --corpus us-medical-v1 --run runs/regex --run runs/mine
```

## One document

When a number looks wrong, pick a document from the `leaks` list of `report.json`:

```
npx redact-bench explain --corpus us-medical-v1 --run runs/mine --doc intake-000002.noisy
```

It prints the document with a marker around every identifier, decoy and predicted span.
It is the only command that prints document text.

## A fresh corpus

The frozen corpus never changes, so a redactor can be tuned to it. A corpus from a seed
nobody has seen says whether a score holds:

```
npx redact-bench generate --seed any-string --docs 500 --out fresh
npx redact-bench bench --corpus fresh -- python3 my_redactor.py
```

The frozen corpus is medical paperwork. For everyday documents (letters from a bank or a
landlord, application forms, support tickets with usernames and IP addresses), generate
with `--profile generic`:

```
npx redact-bench generate --profile generic --seed any-string --docs 500 --out everyday
npx redact-bench bench --corpus everyday -- python3 my_redactor.py
```

Some [noise models](../reference/noise-models.md#models-that-are-off-by-default) are off
until you name them. This adds dropped and inserted spaces to the default noise:

```
npx redact-bench generate --seed any-string --noise space-drop=0.1,space-insert=0.1 --out spaced
```

`columns=0.2` sets a fifth of the noisy documents in two columns and reads them straight
across, as a bad PDF extraction does.

With Tesseract 5 installed, `ocr` draws a corpus as pages and reads them back, so the noise is
real ([OCR pass](../reference/ocr.md)). On macOS, add `--font "Courier New"`:

```
npx redact-bench ocr --corpus everyday --out scanned
```

Next: [gate in CI](gate-in-ci.md).
