# redact-bench

> **Pre-release.** Nothing is published to npm yet. So far `redact-bench validate` checks
> a corpus, `run` runs a redactor over one, `score` scores that run, `bench` does both in
> one step, and `doctor` checks a redactor before anyone trusts its numbers. The generator
> is not built yet, so there is no corpus to download: the commands work on a corpus
> directory you already have. The tool is being built in phases;
> [docs/SPEC.md](docs/SPEC.md) says what it will do and [docs/PLAN.md](docs/PLAN.md) says in
> what order.

redact-bench scores any PII or PHI redactor against synthetic documents with known ground
truth, measures what OCR noise does to that score, and fails CI when recall drops. It is
three things in one package:

- **A corpus.** Synthetic US medical documents (statements, intake forms, referral
  letters, insurance cards) in pairs: a clean rendering, and a noisy one put through OCR
  noise models. The position of every identifier is recorded.
- **A contract.** A redactor plugs in through a six-message JSON Lines protocol on stdin
  and stdout, or through a ten-line in-process adapter. Any language, any library.
- **A gate.** Per-type recall thresholds, a baseline that only goes up, exit codes, and a
  markdown summary for pull requests.

Redaction libraries publish pattern counts, not recall. And the documents that matter most
(scans, faxes, photographed cards) are where patterns written for clean text stop
matching. redact-bench measures both: how much a redactor catches, and how much of that it
loses when the same document has been through OCR.

What it adds to the tools that exist: bring your own redactor; OCR noise as a measured
dimension, on paired documents; a gate with a ratchet; and a seed that reproduces the
corpus byte for byte, with its digest on every report.

## Quick start

## Write an adapter

A redactor in any language reads one JSON message per line on stdin and answers on stdout.
Two complete ones, about thirty lines each, are in
[examples/node-regex](examples/node-regex/redactor.mjs) and
[examples/python-regex](examples/python-regex/redactor.py):

```
redact-bench doctor -- node examples/node-regex/redactor.mjs
redact-bench bench --corpus CORPUS -- node examples/node-regex/redactor.mjs
```

`doctor` sends eight probe documents and says, in words, whether the answers are well
formed, whether the offsets are in the unit the redactor declared, and whether it answers
the same twice; `--format json` gives the same findings to a script. `bench` writes the run and the report to `redact-bench-out/`.

The built-in `regex-baseline` is six textbook patterns. It is the line a real redactor has
to beat; do not use it as one.

## Gate in CI

## What the numbers mean

## Limits

## Scoreboard

## FAQ

## License

Apache-2.0. See [LICENSE](LICENSE).
