# 0010. Each noise model decides on the clean value

- Status: Accepted
- Date: 2026-12-03

## Context

SPEC 9.4 applies the character models in a fixed order (regroup, confusable, linebreak)
and says each is applied independently with its probability. Phase 3 has to prove that:
setting one model's probability to 0 must leave every other model's entries in each
entity's `noise` unchanged.

Read literally, the eligibility rules break that. `confusable` is open to any entity with
a character from its table, and a hyphen is in the table. A value such as an SSN with no
0, 1, 2, 5 or 8 in it has the hyphen as its only such character. When `regroup` runs first
and removes the hyphens, `confusable` has nothing left to change. Whether `confusable`
is recorded on that entity would then depend on what `regroup` did.

## Decision

- Whether a model applies to an entity is read from the entity's clean value and its
  type, never from the text another model left behind.
- For an entity `regroup` applies to, a hyphen does not count toward `confusable`
  eligibility. Its letters and digits do, and `regroup` never changes those.
- Each entity has its own stream per model, so a model's draw for one entity moves
  nothing else.
- `noise` lists the models in the order label-split, regroup, confusable, linebreak.

SPEC 9.4 says so.

## Consequences

- The independence test holds for all four models, and the share of eligible entities
  each model touches sits at its probability.
- A few identifiers whose only confusable character is a hyphen never get `confusable`.
  They can still be regrouped and broken across lines.
- `linebreak` needs no such rule: a value with six significant characters can always be
  broken, whatever the earlier models did.

## Alternatives

Applying `confusable` before `regroup` would also remove the dependence, and changes the
order the spec fixes. Recording `confusable` without changing the value would make the
`noise` list say something that is not true of the text.
