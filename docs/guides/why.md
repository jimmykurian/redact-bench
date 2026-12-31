# Why redact-bench

Redaction libraries publish pattern counts, not recall. A library that lists two hundred
patterns tells you what it looks for. It does not tell you how much of what is in your
documents it finds. And the documents that matter most (scans, faxes, photographed
insurance cards) are where patterns written for clean text stop matching: OCR splits a
value from its label, breaks a number across two lines, regroups digits, and reads a `0`
as an `O`.

redact-bench measures both: how much a redactor catches, and how much of that it loses
when the same document has been through OCR. It is three things in one package.

- **A corpus.** Synthetic US documents in pairs: a clean rendering, and a noisy one put
  through OCR noise models. The position of every identifier is recorded. The `us-medical`
  profile writes statements, intake forms, referral letters and insurance cards; the
  `generic` profile writes letters from companies, application forms and support tickets.
- **A contract.** A redactor plugs in through a six-message JSON Lines protocol on stdin
  and stdout, or through a ten-line in-process adapter. Any language, any library.
- **A gate.** Per-type recall thresholds, a baseline that only goes up, exit codes, and a
  markdown summary for pull requests.

## What it adds

Bring your own redactor; OCR noise as a measured dimension, on paired documents; a gate
with a ratchet; and a seed that reproduces the corpus byte for byte, with its digest on
every report.

The closest tools, checked in December 2026:

- **presidio-evaluator (presidio-research):** Python. Generates fake sentences from
  templates and evaluates Presidio, a NER model or one recognizer from inside Python. No
  process contract, no OCR noise, no gate.
- **nvisycom/synthetic:** TypeScript. Synthetic corpora with ground truth, scored per
  label for recall, precision and boundaries. Runs go through the vendor's pipeline API,
  only text formats render, there is no documented contract for another redactor and no
  gate, and we found no npm package for it.
- **kvmadden/pii-redaction-gate:** a clinical-text redactor with its own frozen
  132-document evaluation. It scores itself and Presidio. OCR is out of scope.
- **RedacBench, RedactionBench and PIIBench:** research benchmarks for LLM and NER
  redaction. Datasets and metrics for papers. None is a CI harness, and none mentions OCR
  noise.
- **ai4privacy datasets:** large synthetic PII datasets. Data, not a harness.

## What it cannot tell you

- The noise models imitate OCR artifacts in text, and so does the frozen corpus. To see what
  real OCR does, [`ocr`](../reference/ocr.md) draws the documents and reads them back with
  a Tesseract you install; its result can differ from one machine to another.
- The corpus is synthetic US paperwork: medical documents, and with `--profile generic`
  everyday letters, forms and support tickets. It says little about other kinds of
  document, other countries or other languages.
- A score is evidence about these artifacts on these documents. It is not a
  certification, and it does not show that a redactor is safe on yours. To measure
  yours, [bring your own corpus](bring-your-own-corpus.md).

## Design choices worth knowing

- **A partly redacted identifier is a leak.** One digit left showing makes an entity
  `partial`, not `redacted`, because what is left is often enough.
- **Neutral text counts for nothing.** Policies differ on facility names, provider names
  and plain dates, so v0.1 scores what every policy agrees on.
- **Decoys must survive.** Procedure codes, amounts and plan codes look like identifiers.
  A redactor that removes them is destroying the document.
- **A crash can never pass.** A document a redactor times out on or dies on is scored as
  if nothing was redacted, and the gate allows no errors unless told to.
- **Reports hold no text.** Ids, types, counts and offsets only, so a report is safe to
  paste into a pull request.
