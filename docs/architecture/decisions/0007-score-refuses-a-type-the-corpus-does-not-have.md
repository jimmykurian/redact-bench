# 0007. `--types` naming a type no entity has exits 2

- Status: Accepted
- Date: 2026-12-02

## Context

SPEC 6.1 says the scope is every type in the corpus unless `scope.types` or `--types`
names a subset. It does not say what happens when the list names a type that no entity in
the corpus has, or is empty. SPEC 11 already exits 2 for a `byType` threshold on a type
with no entities in scope, because nothing can be measured.

## Decision

`scoreRun` and `score` treat a type that no entity in the corpus has, or an empty list, as
a usage error: exit 2, with a message that names the type and lists the types the corpus
does have. A type that is given twice is counted once.

## Consequences

- A misspelled type (`SSN` for `US_SSN`) fails loudly instead of scoring zero entities and
  passing a gate with nothing in it.
- A config shared between two corpora must name only types both have. If that turns out to
  be a real need, this record is the one to revisit.

## Alternatives

Score the type as an empty row with `null` ratios. That is quiet, and a `recall` threshold
on a `null` metric would then fail the gate (exit 1) for what is really a typing mistake.
