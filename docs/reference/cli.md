# CLI

Every command, its flags and the exit codes.

```
redact-bench generate --seed S [--profile us-medical|generic] [--docs 200] [--noise k=v,...]
                      [--no-noise] [--name NAME] --out DIR [--force]
redact-bench ocr      --corpus C --out DIR [--font NAME] [--dpi 150] [--name NAME] [--force]
redact-bench validate --corpus C
redact-bench run      --corpus C <redactor> --out DIR
                      [--timeout S] [--startup-timeout S] [--concurrency N]
redact-bench score    --corpus C --run DIR [--out DIR] [--types A,B] [--format F]
                      [--min-recall X] [--min-precision X] [--baseline FILE]
                      [--max-errors N] [--max-leaks N]
redact-bench bench    run and score in one step; takes the flags of both; --out optional
redact-bench compare  --corpus C --run DIR [--run DIR ...] [--format F] [--out FILE]
redact-bench baseline --report FILE [--out FILE] [--allow-regression]
redact-bench doctor   <redactor> [--timeout S] [--startup-timeout S] [--format F]
redact-bench explain  --corpus C --run DIR --doc ID
redact-bench version
```

`<redactor>` is exactly one of `--redactor NAME [--opt k=v ...]`, `--adapter FILE
[--opt k=v ...]`, or `-- COMMAND [ARG ...]`. `--format` is `text` (default), `json` or
`markdown`; `doctor` takes `text` or `json`. `--config FILE` works on every command.
`generate` and `ocr` refuse an existing `--out` without `--force`. `bench` writes the run and
the report to `--out`, or to the config's
`out`, or to `redact-bench-out/` in the current directory, replacing the files it writes
and leaving any other file alone. `run` and `bench` remove a `report.json` and a
`report.md` already in `--out` before they write the run, so a report never sits beside a
run it was not scored from.

`--concurrency N` runs N copies of a redactor given as a command, and is 1 by default
([several copies at once](protocol.md#several-copies-at-once)).

`--min-recall`, `--min-precision`, `--baseline` and `--max-errors` are the gate's only
flags. Per-type thresholds, `overRedaction`, `decoyHitRate` and `tolerance` are set in the
config ([gate](gate.md)).

Exit codes:

- 0: the command did its job, and the gate, if any, passed.
- 1: scored and the gate failed; `baseline` refused a regression; `doctor` found a problem.
- 2: no score was possible: usage or config error, invalid corpus, digest mismatch, a
  missing optional peer, a program [`ocr`](ocr.md) needs that is missing or fails, or a
  redactor that would not start or kept crashing.
