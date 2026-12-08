# 0022. The release workflow approves the held runs on its scoreboard commit

- Status: Accepted
- Date: 2026-12-08

## Context

The release workflow commits the regenerated scoreboard to the release pull request with
the workflow token ([0021](0021-ci-skips-the-checks-that-read-only-code-when-no-code-changed.md)
describes the jobs). 0021 had it then start `ci.yml` by `workflow_dispatch`, so the
required checks would arrive on that commit.

On release 0.1.3 the dispatched run passed every check, but the pull request stayed
blocked. Since the repository is public, GitHub creates the pull request's own runs on
that commit and holds them for approval (`action_required`, under the policy "require
approval for first-time contributors"). The pull request is judged by those held runs,
not the dispatched one, so its required checks counted as missing until someone approved
them.

## Decision

After its commit, the scoreboard commit job looks for the pull request's runs on the new
commit until the `ci` run, which carries the required checks, has appeared, and approves
each run held for approval that it sees on the way, with `actions: write`. Other runs,
such as the labeller's, may appear first, so it does not stop at the first one. If
GitHub refuses the workflow token, the job fails with a message saying to approve the
waiting runs on the pull request by hand; if `ci` has not appeared within two minutes,
it fails saying to close and reopen the pull request.

The release workflow no longer starts `ci.yml` itself. `ci.yml` keeps its
`workflow_dispatch` trigger for runs on demand. This replaces the part of 0021 that
says the release workflow starts it.

## Consequences

- A release pull request's checks run without anyone closing, reopening or approving
  anything, if GitHub lets the workflow token approve; the first release after this
  shows whether it does.
- If it does not, the failed job says so, and the step is one click on the pull request.
- The held runs are the repository's own workflows on a commit its own workflow made,
  so approving them runs no outside code.

## Alternatives

- Lower the approval policy to "first-time contributors who are new to GitHub", so the
  bot's runs are never held. It would also stop holding runs from forks by new
  contributors with older accounts, which keep a read-only token and no secrets but can
  spend the repository's Actions minutes.
- Keep starting `ci.yml` by `workflow_dispatch`: its runs land on the commit but don't
  count for the pull request, as release 0.1.3 showed.
