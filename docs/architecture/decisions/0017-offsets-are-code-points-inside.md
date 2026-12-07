# 0017. Offsets are Unicode code points inside the tool

- Status: Accepted
- Date: 2026-12-07

## Context

Decided before the first commit and listed in `AGENTS.md` until the docs were split up
([0020](0020-the-docs-replace-the-specification-and-the-plan.md)). Redactors are written
in many languages, and each counts positions in its own unit: UTF-16 units in JavaScript,
code points in Python, bytes in Go and Rust. A harness that picks one and says nothing
scores the others wrongly the moment a document holds a character outside ASCII.

## Decision

Offsets are Unicode code points inside redact-bench and in every file it writes. A
redactor or a hand-made corpus declares its own unit (`codepoint`, `utf16` or `utf8`), and
it is converted at the boundary
([corpus format](../../reference/corpus-format.md#text-and-offsets)). The process protocol
has no default unit, so an author has to choose.

## Consequences

- A run, a report and a corpus can be compared whatever language produced the spans.
- `doctor` can tell a redactor that declared the wrong unit, because its probes hold an
  astral character and a combining mark.
- Text is never normalized: normalizing would move offsets.
