# 0003. The baseline records its scope

- Status: Accepted
- Date: 2026-12-02

## Context

A baseline holds recall overall and by type (SPEC 11). Overall recall depends on the
scope: the types being scored. The baseline file did not record the scope, so a baseline
taken on every type could be compared with a `--types PERSON` run without complaint, and
the comparison would mean nothing.

## Decision

`.redact-bench-baseline.json` carries `"scope": { "types": [...] }`, sorted by name, after
`corpus`. A run whose scope differs from the baseline's exits 2, like a run on another
corpus digest, and the message says to record the baseline again. `redact-bench baseline`
refuses to replace a baseline on another digest or scope, and exits 2, unless
`--allow-regression`. The `redactor` name is still recorded for the reader and is not
checked, so renaming a redactor does not break a gate.

## Consequences

- The baseline format gains a field. Nothing is published, so `format` stays 1.
- Changing `scope.types` in a config means recording the baseline again.
- Phase 4 implements the check with the digest check.
