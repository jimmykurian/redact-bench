# Gate and baseline

The config file, the checks of the gate, and the baseline that only goes up.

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
  },
  "labels": { "NAME": "PERSON", "LOCATION": ["STREET_ADDRESS", "CITY", "ZIP_CODE"], "IP_ADDRESS": [] }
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
- `labels`: `score` and `bench`. A label map, laid over the built-in map of a built-in
  redactor; a type that no entity of the corpus has exits 2. It decides label agreement
  only, never the gate ([labels](labels.md)).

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

`redact-bench baseline --report report.json` writes it, from a report of `format` 1 or
2, to `--out`, or to the config's `gate.baseline`, or to `.redact-bench-baseline.json`.
With an existing baseline it refuses, exits 1 and lists every number that would go down,
unless `--allow-regression`.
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
