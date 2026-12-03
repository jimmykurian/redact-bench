# 0006. `task lint:schemas` uses a small validator in `scripts/`, not a dependency

- Status: Accepted
- Date: 2026-12-02

## Context

SPEC 14 asks `task lint:schemas` to validate every fixture and golden against the JSON
Schemas in `schemas/`. `AGENTS.md` allows no dependency beyond the ones it lists without a
decision record, and task bodies call only `pnpm` or `node scripts/*.mjs`. A general
validator such as Ajv would be a new development dependency, with its own lockfile entries
resolved through the `lock` workflow (record 0004).

The schemas need little of JSON Schema: types, required and extra properties, enums,
constants, numeric and length bounds, a pattern, arrays, `oneOf`, and local `$ref`.

## Decision

`scripts/json-schema.mjs` is a validator for exactly the keywords the schemas use, about
150 lines, and `scripts/lint-schemas.mjs` runs it. A keyword it does not know is an error,
both when linting and in a test, so a schema can never ask for a check that silently does
not run. The schemas declare draft 2020-12 and stay inside that subset.

## Consequences

- No new dependency and no lockfile change.
- A schema that needs a new keyword (`format`, `if`, `patternProperties`) needs the
  keyword added to the validator, with a test, in the same pull request.
- The validator is tested in `tests/integration/schemas.test.ts` against the fixtures and
  against deliberately broken copies of them.
- Users validate with whatever validator they like; the schemas are plain 2020-12.

## Alternatives

Ajv as a development dependency: complete and well known, but a dependency for a job this
small, and its strict mode would have to be configured to reject unknown keywords anyway.
Validating fixtures with the TypeScript parsers in `src/domain/` instead: that tests the
code, not the schemas that ship in the package.
