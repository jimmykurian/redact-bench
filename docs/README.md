# redact-bench documentation

redact-bench scores any PII or PHI redactor against synthetic documents with known ground
truth, measures what OCR noise does to that score, and fails CI when recall drops.

- [Guides](guides/README.md): [why redact-bench](guides/why.md),
  [getting started](guides/getting-started.md), how to
  [write an adapter](guides/write-an-adapter.md), [gate in CI](guides/gate-in-ci.md),
  [bring your own corpus](guides/bring-your-own-corpus.md) and
  [read a report](guides/reading-a-report.md).
- [Reference](reference/README.md): the contract. The
  [corpus format](reference/corpus-format.md), [scoring](reference/scoring.md), the
  [process protocol](reference/protocol.md), [redactors](reference/redactors.md), the
  [generator](reference/generator.md) and its [noise models](reference/noise-models.md),
  [runs and reports](reference/reports.md), the [gate and baseline](reference/gate.md),
  the [CLI](reference/cli.md), [`doctor`](reference/doctor.md), the
  [public API](reference/api.md) and the [scoreboard rules](reference/scoreboard.md).
- [Scoreboard](scoreboard/us-medical-v1.md): every built-in redactor on the frozen corpus,
  with the command that reproduces each row.
- [Architecture](architecture/README.md): the layers, the vocabulary, and the
  [decisions](architecture/decisions/README.md) behind them.
- [Testing strategy](testing/strategy.md): which test goes where, and what the goldens and
  the pins hold still.
- [Releases and CI](deployment/releases-and-ci.md): the workflows and how a release ships.

What's planned next is in the issues labelled
[`roadmap`](https://github.com/jimmykurian/redact-bench/labels/roadmap).
