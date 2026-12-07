# Gate in CI

One command runs the redactor, scores it, and exits 1 when a check fails.

## The config

Put the corpus, the redactor and the thresholds in `redact-bench.config.json`, in the
directory CI runs in ([gate and baseline](../reference/gate.md)):

```json
{
  "corpus": "us-medical-v1",
  "redactor": { "command": ["python3", "redactor.py"] },
  "gate": {
    "recall": { "min": 0.95, "byType": { "US_SSN": 1, "CREDIT_CARD": 1 } },
    "overRedaction": { "max": 0.05 },
    "decoyHitRate": { "max": 0.1 },
    "baseline": ".redact-bench-baseline.json"
  }
}
```

Every key is optional, a flag wins over the key it matches, and a key that is not known
is an error that names it. `schemas/config.schema.json` in the package describes it for an
editor.

## The workflow

```yaml
name: redaction
on: pull_request
permissions:
  contents: read
jobs:
  redact-bench:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: npm ci
      - run: npx redact-bench bench --format markdown >> "$GITHUB_STEP_SUMMARY"
```

The markdown report lands in the job summary, and the step fails when the gate does. In
your own workflow, pin the actions to a commit.

| Exit code | Meaning |
| --- | --- |
| 0 | The gate passed |
| 1 | Scored, and the gate failed |
| 2 | No score was possible: a bad config, an invalid corpus, a redactor that would not start or kept crashing |

## What the gate can check

| Check | Fails when |
| --- | --- |
| `recall.min` | Overall recall is below it |
| `recall.byType` | The recall of that type is below its value |
| `precision.min` | Precision is below it |
| `overRedaction.max` | More of the other text was destroyed than this |
| `decoyHitRate.max` | More decoys were hit than this |
| `maxErrors` | More documents errored than this. 0 unless you set it |
| `baseline` | Recall, overall or for a type, is below what was recorded, less `tolerance` |

Start with per-type thresholds for the identifiers you cannot afford to leak, and a
baseline for the rest.

## The baseline is a ratchet

The first run with a `baseline` in the config has nothing to compare with. It writes the
report, exits 2, and prints the command that records it:

```
npx redact-bench baseline --report redact-bench-out/report.json
```

Commit `.redact-bench-baseline.json`. From then on:

- **A number falls:** the gate fails and lists it.
- **A number rises:** `bench` passes, and says on stderr how to lock the gain in. Run the
  command it prints and commit the file.
- **A fall is intended:** `npx redact-bench baseline --report ... --allow-regression`.
  The flag is deliberate friction.
- **The corpus or the scope changes:** the old baseline cannot be compared, the gate exits
  2, and the message says to record it again.

`tolerance` allows a small fall, for a redactor that is not quite deterministic. Fix the
redactor if you can; `doctor` tells you when it answers differently twice.

## A corpus that is not the frozen one

The frozen corpus never changes, which makes a baseline on it stable and also lets a
redactor be tuned to it. Two ways to guard against that:

- Gate on your own labeled documents ([bring your own corpus](bring-your-own-corpus.md)).
- Add a second job that generates a corpus from a seed that changes, such as the run
  number, and gates on thresholds only. A baseline needs a fixed digest, so that job has
  none.
