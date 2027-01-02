# Architecture

redact-bench is one package in five layers. This page is the map: what each layer holds,
which way the dependencies point, the words the project uses, and the goals every change
is held to. The [decision records](decisions/README.md) say why.

## Layers

```
cli  ->  adapters  ->  app  ->  corpus  ->  domain
```

| Layer | What it holds |
| --- | --- |
| `src/domain/` | Text and offsets, spans, the corpus format, scoring, statistics, the gate, the baseline, the config, comparison, `explain`, `doctor`, the protocol messages |
| `src/corpus/` | The generator: the PRNG, the value generators, the document model, the templates and the noise models |
| `src/app/` | The use cases (generate, validate, run, score, compare, baseline, doctor, explain), the redactor session that supervises timeouts and restarts, and the ports they need |
| `src/adapters/` | Files, the process protocol, the worker thread, HTTP, the built-in redactors and the report formats |
| `src/cli/` | Arguments, the config fallback, exit codes and wiring |
| `src/index.ts` | The public API. It only re-exports |
| `src/browser.ts` | The [public API for a browser](../reference/api.md#in-a-browser). It only re-exports |

Four rules hold, and `tests/architecture/` checks them:

- **Dependencies point inward.** A layer imports from the layers to its right and never
  from one to its left.
- **`domain` and `corpus` are pure.** No `node:` imports, no I/O, no clock, no
  `Math.random`, no locale APIs. Randomness comes from seeded streams, and the digest
  comes through a port ([0001](decisions/0001-seed-hash-in-corpus-digest-through-a-port.md)).
- **Nothing imports `src/index.ts` or `src/browser.ts`.**
- **Nothing `src/browser.ts` reaches needs Node.** No file in its chain of imports imports a
  `node:` module or a package, or uses a global that only Node has
  ([0030](decisions/0030-a-browser-entry-that-scores-and-generates.md)).

A redactor never runs in the main thread of the CLI: a command is a child process, and a
built-in or an adapter module is a worker thread, so that one that hangs can be stopped
([0002](decisions/0002-in-process-redactors-run-in-a-worker-thread.md)).

## Vocabulary

- **Redactor:** the system under test. Given text, it says which parts it would remove.
- **Entity:** a span that must be redacted. It has a type.
- **Decoy:** a span that looks like an identifier and must be kept (a procedure code
  shaped like a ZIP code). Decoys keep precision honest.
- **Neutral span:** a span where policies differ (a provider's name, a service date).
  Redacting it is neither required nor penalized.
- **Significant character:** a letter or a digit. Only significant characters are
  counted.
- **Variant:** `clean` or `noisy`. A base document is rendered once as each.
- **Noise model:** one kind of OCR artifact: `label-split`, `linebreak`, `regroup` and
  `confusable`, on by default; `space-drop`, `space-insert`, `case`, `diacritics` and
  `columns`, off by default. The OCR pass records one of its own, `ocr`.
- **Mention:** `labeled` when the value sits next to a label that names it, `bare`
  otherwise.
- **Outcome:** what happened to one entity: `redacted`, `partial` or `missed`.
- **Run:** one redactor's predictions for one corpus. **Report:** the scores for one run.
- **Gate:** the pass or fail rule. **Baseline:** recorded recall that later runs must not
  fall below. **Corpus digest:** SHA-256 of `documents.jsonl`.

## Quality goals

- **Determinism.** The same seed gives the same bytes on every supported OS and Node
  version, because published numbers cite a corpus digest. Sorting uses explicit
  comparators, files are written with LF only, JSON keys are written in the documented
  order, and ratios are `Math.round(x * 1e4) / 1e4`. Wall-clock data lives in `run.json`
  and nowhere else. The rules are in the
  [generator reference](../reference/generator.md#determinism).
- **Speed.** Generating `us-medical-v1` takes under 5 seconds and scoring a run on it
  under 2 seconds on a laptop.
- **Privacy.** No telemetry, and no network access outside the `presidio` adapter. The
  GitHub Action, outside the package, posts the markdown report through the GitHub API.
  Reports, errors and logs never contain text or values; `explain` is the one command
  that prints text, to the terminal only.
- **Accessibility.** Status in words, no color, no symbols that carry meaning, tables with
  header rows, and JSON for everything ([ACCESSIBILITY.md](../../ACCESSIBILITY.md)).
- **Errors** name what failed, where, and what to do, in one sentence each. Each carries
  a code, and the CLI maps codes to exit codes in one place.
