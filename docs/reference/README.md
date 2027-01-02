# Reference

What redact-bench does, word for word. These pages are the contract
([0018](../architecture/decisions/0018-the-reference-is-the-contract.md)): the scoring
definitions, the file formats, the protocol messages, the option names, the messages and
the exit codes are fixed here, and changing one is a change to its page first.

| Page | What it fixes |
| --- | --- |
| [Corpus format](corpus-format.md) | How text and offsets are counted; `manifest.json` and `documents.jsonl`; validation |
| [Scoring](scoring.md) | Outcomes, recall, precision, over-redaction, decoys, intervals, breakdowns, and the invariants |
| [Process protocol](protocol.md) | The JSON Lines messages a redactor in any language speaks |
| [Redactors](redactors.md) | The in-process interface, the three result modes, the error kinds, the built-ins, and what a library needs to become one |
| [Diff alignment](diff-alignment.md) | How redacted text without a sentinel is aligned with the input |
| [Generator](generator.md) | The profiles, the templates, the value rules, determinism, and the frozen corpus |
| [Noise models](noise-models.md) | `label-split`, `linebreak`, `regroup` and `confusable`, on by default; `space-drop`, `space-insert`, `case`, `diacritics` and `columns`, off by default |
| [OCR pass](ocr.md) | `ocr`: draws a corpus as pages and reads them back with Tesseract |
| [Runs and reports](reports.md) | `run.json`, `predictions.jsonl`, `report.json`, markdown and text, `compare`, `explain` |
| [Label maps and label agreement](labels.md) | Label maps, the label-agreement metric and the report fields it adds |
| [Gate and baseline](gate.md) | The config file, every check of the gate, and the baseline ratchet |
| [CLI](cli.md) | Every command and flag, and the exit codes |
| [doctor](doctor.md) | The checks a redactor gets before its numbers are trusted |
| [Public API](api.md) | Everything the package exports, and the schemas it ships |
| [Scoreboard rules](scoreboard.md) | What the published scoreboard must say and how it stays current |
| [GitHub Action](action.md) | The action's inputs, outputs, permissions and the comment it posts. Not in a release yet |

## What v0.1 covers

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

Everything else is on the
[roadmap](https://github.com/jimmykurian/redact-bench/labels/roadmap).
