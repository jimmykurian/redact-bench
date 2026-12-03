# Description

Summarize the change and why it's needed. Name the phase of `docs/PLAN.md` it belongs to,
and link the related issue if there is one.

Fixes # (issue)

## Type of change

Delete the options that don't apply.

- [ ] Bug fix: a wrong score, a wrong offset, a wrong exit code, or a crash
- [ ] New behavior within `docs/SPEC.md` (a phase of `docs/PLAN.md`, or part of one)
- [ ] Spec change: a scoring definition, file format, protocol message, option name,
      message or exit code (`docs/SPEC.md` updated, with a decision record in
      `docs/architecture/decisions/`)
- [ ] Generator change that alters output (`GENERATOR_VERSION` and the pinned digests
      bumped, and the changelog says so)
- [ ] Scoreboard or example change
- [ ] Packaging or release change
- [ ] Build, CI or tooling change
- [ ] Documentation only

## How Has This Been Tested?

- [ ] `task ci` passes (lint, build, test, pack, scoreboard:check, scrub)
- [ ] New behavior has unit tests beside the code, in Arrange, Act and Assert sections
- [ ] A worked example from `docs/SPEC.md` is a test that asserts the SPEC's numbers
- [ ] A changed output format has its goldens regenerated, and every line of that diff
      is meant
- [ ] A change to the CLI or the package passes the end-to-end tests in `tests/e2e/`

## Checklist

- [ ] The PR title follows Conventional Commits, with a scope from `.gitmessage` where
      one fits, and no commit carries a co-author, generated-by or session trailer
- [ ] Every identifier in fixtures, tests and docs is synthetic: from the generator, or
      from the list in `tests/fixtures/README.md`. No client names, ticket IDs or internal
      URLs
- [ ] No new runtime dependency, command, flag, option, metric, noise model, entity type
      or output field unless `docs/SPEC.md` lists it
- [ ] `domain` and `corpus` stay pure, and dependencies point inward
      (`task test:architecture`)
- [ ] Error messages name the document id, the field and the fix, and reports, logs and
      errors carry no document text or entity values
- [ ] `pnpm-lock.yaml`, if it changed, is the one the `lock` workflow uploaded
- [ ] Every `run:` step in this repo's workflows calls `task`
- [ ] New third-party actions are pinned to a full commit SHA with a version comment
- [ ] `README.md`, `docs/` and `AGENTS.md` are updated if a command, option or decision
      changed

## Output

Paste the report, the command output or the error message before and after the change, or
mark as N/A.
