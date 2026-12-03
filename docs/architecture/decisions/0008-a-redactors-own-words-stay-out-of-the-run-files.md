# 0008. A redactor's own error message stays out of the run files

- Status: Accepted
- Date: 2026-12-03

## Context

SPEC 10.1 gives an errored document a line in `predictions.jsonl` with `error` and
`message`. For a `redactor-error`, the obvious message is what the redactor sent in its
`error` message, or what the adapter threw. But that text is written by someone else's
code, and exception messages often quote their input: a parser that fails on a document
tends to say which characters it failed on. SPEC 16 and `AGENTS.md` say reports, errors
and logs never contain text or values, and a run directory is exactly what a CI job
uploads as an artifact.

## Decision

- The `message` of every prediction line is a sentence redact-bench wrote. It carries
  kinds, counts, units and limits, never anything a redactor sent. For `redactor-error`
  it is always `The redactor answered this document with an error.`
- `run`, `bench` and `doctor` print what the redactor said on stderr, once per document,
  after the document id. The terminal is where a process redactor's own stderr already
  goes (SPEC 7.2), so nothing new can reach it.
- `runRedactor` in the public API has no terminal; the redactor's words are dropped there.

## Consequences

- A run directory and a report can be uploaded or pasted without reading them first.
- Someone debugging a failing redactor reads the terminal or the CI log, not
  `predictions.jsonl`.
- A caller of `runRedactor` who wants the cause has to catch it inside their own
  `redact`.

## Alternatives

Writing the redactor's message as it is would be the most helpful line to read, and would
put a value in a file the first time a library quoted its input. Truncating or filtering
the message cannot tell a value from a word.
