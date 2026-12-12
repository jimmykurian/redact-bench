# 0024. The GitHub Action is a composite action, released with the package, that posts its own comment

- Status: Accepted
- Date: 2026-12-12

## Context

Story [#19](https://github.com/jimmykurian/redact-bench/issues/19) asks for an action that
runs `bench`, fails the step when the gate fails, and posts the markdown summary as one
pull request comment that each push updates. Today
[the CI guide](../../guides/gate-in-ci.md) gets the summary into the job summary with a
`run:` step, and no comment.

An action has to choose where it lives, how it gets the CLI, what it needs on the runner,
and how it writes the comment. Two settled points bear on it: the package has no runtime
dependencies ([0015](0015-no-runtime-dependencies.md)), and `redact-bench` makes no
network call except the `presidio` adapter's, which keeps document text off the network.
The [action page](../../reference/action.md) has the full text.

## Decision

- The action is a composite action, `action.yml` at the root of this repository. A
  release tag is a version of the action and of the package together. Release Please
  writes the version into `action.yml` on each release, as the default of the `version`
  input, so a tag installs the package of the same version from npm. The package itself
  does not change: `action.yml` and the script it runs are not in the tarball.
- The action installs `redact-bench` into a directory of its own under `$RUNNER_TEMP`, with
  any packages the `packages` input names beside it, and runs `bench` with the project's
  config. A built-in redactor loads its optional peer from beside `redact-bench`, so the
  peer is named in `packages`; the project's own `node_modules` is never touched. All
  that is scored comes from the config; the action's inputs are only where to run, the
  config path, the output directory, the redactor's two time limits (which the config has
  no key for), the version, the extra packages and the comment.
- The action does not install Node, check out, or install the project's dependencies. It
  needs Node 22.13 or later on the `PATH` and says so when it is missing.
- A plain `.mjs` script in this repository, run by the action with `node`, posts and edits
  the comment through the GitHub REST API with the job's token. It uses no third-party
  action and no dependency. It finds its comment by a hidden marker, one per pull request
  and `comment-key`, as the check table in `ci.yml` does.
- The comment and the job summary are the `report.md` that `bench` writes into the output
  directory, and nothing else. The action removes any earlier report first. Reading the
  file, not stdout, also covers `bench` exiting 2 after scoring, when a baseline is not
  recorded yet: it writes the report and prints nothing. With no report, both say there
  was no score and point to the log. stdout and stderr stay in the log, because stderr
  carries the redactor's own diagnostics.
- One comment per pull request and `comment-key`. The example workflow puts the job in a
  `concurrency` group per pull request that cancels the run in progress, so runs do not
  overlap. The action also skips the comment when the pull request's head is no longer
  the head commit its event names (`pull_request.head.sha`, not the merge commit in
  `GITHUB_SHA`), and when two comments carry the marker it edits the oldest and
  warns about the rest.
- The comment is written only for `pull_request` events. The page says not to run the
  action on `pull_request_target`, or with any token that can write, on a pull request's
  own code.
- The step fails on exit 1 or 2, after the summary, the comment and the outputs are
  written. A comment that cannot be written is a warning, never a failure.

## Consequences

- A project gates in one step after setting up Node and installing its own dependencies.
  The comment needs `pull-requests: write`; a pull request from a fork gets the summary
  and a warning instead.
- This repository holds code that calls a network service: the comment script. It is
  outside the package and the CLI, and it sends only the markdown report, which holds no
  document text or entity value. The rule that `redact-bench` makes no network call except
  for `presidio` stands as it is.
- `release-please-config.json` gains `action.yml` as an extra file, and `action.yml`
  carries the version marker. A test checks that its default version is the package's.
- `docs/guides/gate-in-ci.md` gets the action as its first way to gate, and the
  [action page](../../reference/action.md) loses its "not built yet" note.
- `ci-parity` checks `run:` steps in `.github/workflows` only. The action's own `run:`
  steps call `node` and the CLI, since a project that uses the action has no Taskfile.
- Tests run the comment script against a local HTTP server that stands in for the API,
  covering the first comment, the edit, a second key, a stale head, two marked comments, a
  token that cannot write and an event with no pull request.

## Alternatives

- **A JavaScript action with its code bundled into `dist/`.** It would commit a build
  output, or a bundler and `@actions/*` packages to make one, into a repository that has
  neither. A composite action with one plain script needs neither.
- **`actions/github-script` for the comment, as the check table does.** It is pinned and
  trusted here, but it would be a third-party action inside an action other projects run,
  and the script it runs would be YAML-embedded JavaScript that no test reaches. A file
  that the tests import is easier to check.
- **`actions/setup-node` inside the action.** It would change the Node every later step of
  the caller's job sees, which may not be the Node the caller's redactor needs. Setting up
  Node is one line the caller already writes.
- **`npx redact-bench@latest`.** A tag would then run whatever version is newest, and a
  baseline recorded under one version could fail under the next for no change of the
  project's. The version follows the tag unless the input says otherwise.
- **The project's own `node_modules/.bin/redact-bench`, when there is one.** Which binary
  ran would depend on the project's lockfile in a way the action's inputs don't show.
  `version` takes any spec, so a project that wants its own version can name it.
- **Installing `redact-bench` into the project with `npm install --no-save`**, so that it
  finds the project's peers. It would change the caller's `node_modules`, which later
  steps may use, for one step's sake.
- **`pull_request_target`, so that pull requests from forks get a comment too.** It hands
  a token that can write to the code of whoever opened the pull request.
- **A separate repository for the action.** Its version would drift from the package's,
  and every release would need two tags in two places.
