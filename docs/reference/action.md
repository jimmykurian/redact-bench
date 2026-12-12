# GitHub Action

The composite action that runs `bench` in a workflow, writes the markdown report to the job
summary and to one pull request comment, and fails the step when the gate fails.

Decided in [0024](../architecture/decisions/0024-the-github-action-is-a-composite-action-released-with-the-package.md)
for [#19](https://github.com/jimmykurian/redact-bench/issues/19). The action is not in a
release yet.

## Use

```yaml
name: redaction
on: pull_request
permissions:
  contents: read
  pull-requests: write # the comment
# One run per pull request at a time, so that two runs never race to write the comment.
concurrency:
  group: redact-bench-${{ github.event.pull_request.number }}
  cancel-in-progress: true
jobs:
  redact-bench:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@<sha> # v7
      - uses: actions/setup-node@<sha> # v7
        with:
          node-version: 22
      - run: npm ci
      - uses: jimmykurian/redact-bench@<sha> # v0.3.0
```

The action is `action.yml` at the root of this repository. A release tag, such as
`v0.3.0`, is a version of the action and of the package together; pin it by commit, as
any third-party action. The action does not install Node: it needs Node 22.13 or later on
the `PATH`, and stops with a message saying so otherwise. It does not check out the
repository or install the project's dependencies; the steps before it do, as the
redactor needs them anyway. The `concurrency` block is part of the example: without it,
two runs on one pull request can overlap ([the comment](#the-comment)).

Everything about what is scored comes from the config, `redact-bench.config.json` or the
file `config` names ([gate and baseline](gate.md)): the corpus, the redactor, the scope,
the gate, the baseline and the label map. The config has no key for the redactor's time
limits, so those two are inputs, passed as `--timeout` and `--startup-timeout`. Apart from
them, the action passes only `--config` and `--out`. `--max-leaks` keeps its default of
50, which caps the leak list in `report.json` and changes nothing in the markdown.

## Inputs

| Input | Default | What it does |
| --- | --- | --- |
| `working-directory` | `.` | The directory `bench` runs in. Paths in the config are relative to it |
| `config` | none | Passed as `--config`. Without it, `bench` reads `redact-bench.config.json` in the working directory, if there is one |
| `out` | `redact-bench-out` | Passed as `--out`, relative to the working directory. The config's `out` does not apply |
| `version` | the action's own version | The `redact-bench` version to install from npm: an exact version, or any spec `pnpm add` takes |
| `timeout` | `30` | Passed as `--timeout`: the seconds one document may take ([protocol](protocol.md)) |
| `startup-timeout` | `120` | Passed as `--startup-timeout`: the seconds the redactor may take to start |
| `packages` | none | More npm packages to install beside `redact-bench`, separated by spaces: the optional peer of a built-in redactor, such as `@openredaction/core@2.0.2` |
| `comment` | `true` | `false` writes the job summary only |
| `comment-key` | `redact-bench` | Tells this action's comment apart from another run of it on the same pull request, such as a second job with another config |
| `token` | `github.token` | The token that writes the comment. Needs `pull-requests: write` |

The default `version` is written into `action.yml` by each release, so a tag always runs
the package of the same version. The action installs it into a directory of its own
under `$RUNNER_TEMP`, never into the project, so it does not touch `package.json`, the
lockfile or `node_modules`. It installs with pnpm 11.21.0, the version this repository
builds with, which `npx` fetches because hosted runners have no pnpm; the project may use
any package manager. pnpm's defaults apply: the install fails if a package needs a build
script, and a version published less than a day ago is installed only when no older
version matches the spec.

A built-in redactor that needs an optional peer (`openredaction`, `redactpii`,
[redactors](redactors.md)) loads it from beside `redact-bench`, so a peer installed only
in the project is not found there, and `bench` exits 2 with the install command. Name the
peer in `packages`, at the version the adapter was written against. A redactor given as a
command, or as an adapter module by path, runs from the project and uses the project's
own dependencies.

## What it runs

```text
redact-bench bench [--config CONFIG] --out OUT [--timeout S] [--startup-timeout S]
```

in `working-directory`, after removing `report.json` and `report.md` from `OUT`, so that
a report from an earlier run is never taken for this one. The job summary and the comment
are the `report.md` that `bench` writes into `OUT`, which is the same markdown as
`--format markdown` prints. It is there even when `bench` exits 2 after scoring, which
prints nothing. stdout, the text report, and stderr go to the step's log only, never to
the summary or the comment: stderr carries the redactor's own diagnostics, which may hold
document text.

## Outputs

| Output | Value |
| --- | --- |
| `exit-code` | `bench`'s exit code: `0`, `1` or `2` |
| `verdict` | `PASS` or `FAIL`, the report's gate; empty when there is no report |
| `recall` | The report's `summary.recall` as written in `report.json`, such as `0.9412`; empty when there is no report or recall is `null` |
| `report` | The path of `report.json`, relative to the workspace; empty when there is none |
| `comment-url` | The comment's URL; empty when no comment was written |

## The step's result

The step fails when `bench` exits 1 (the gate failed) or 2 (no score was possible), and
passes when it exits 0. It fails only after the summary, the comment and the outputs are
written, so a failed gate still shows its report.

When `bench` exits 2 and wrote a report (a baseline that is not recorded yet,
[gate and baseline](gate.md)), the summary and the comment are that report, and the log
has the command that records the baseline. When it wrote none, both are:

```markdown
## redact-bench: no score

`bench` exited 2 before it scored. The step's log says why.
```

## The comment

One comment per pull request and `comment-key`, made on the first run and edited in place
on every later run. The action finds it by a marker on its first line,
`<!-- redact-bench:KEY -->`, which a reader does not see, among the comments that
`token`'s own account wrote: `github-actions` for the job's token. It never edits a
comment someone else wrote, even one that starts with the marker, and never deletes one.

- Runs must not overlap. With the `concurrency` block of the example, a new push cancels
  the run before it, and only one run per pull request writes at a time.
- Before it writes, the action reads the pull request's head commit from the API and
  compares it with the head commit the run's event names, `pull_request.head.sha`. That
  is the pushed commit, not `GITHUB_SHA`, which on a `pull_request` event is the merge
  commit `actions/checkout` checks out. When the two differ, a newer push has arrived:
  the action leaves the comment alone and says so in the log, so an older report never
  replaces a newer one.
- If overlapping runs did create two comments with the same marker, the action edits the
  oldest one and names the others in a warning in the log, for a person to delete.
- The comment is written only for a `pull_request` event. On any other event the action
  writes the job summary and says in the log that there is no pull request to comment
  on.
- When the token cannot write, as for a pull request from a fork, the action writes a
  warning to the log and goes on. The comment is never the reason a step fails.
- The comment is the markdown report and nothing else. Like every report, it holds ids,
  types, counts and offsets, and no document text or entity value
  ([reports](reports.md)).

The action talks to the GitHub API with `token`, and only to post and edit this comment:
it reads the comments through the GraphQL API at `GITHUB_GRAPHQL_URL`, and reads the head
commit and writes the comment through the REST API at `GITHUB_API_URL`. Each call has 30
seconds to answer in full; one that takes longer is a warning, like any other failed call.
`redact-bench` itself still makes no network call ([redactors](redactors.md) has the one
exception, `presidio`).

## Untrusted code

The action runs the redactor and whatever the steps before it installed, with the job's
token in reach. Run it on `pull_request`, where a pull request from a fork gets a
read-only token. Do not run it on `pull_request_target`, or on any event with a token
that can write, with the pull request's own code checked out: its install scripts and its
redactor would run with the base repository's permissions. This follows the security
guidance of `actions/checkout`.

## Permissions

| Permission | Why |
| --- | --- |
| `contents: read` | `actions/checkout`, in the steps before the action |
| `pull-requests: write` | Creating and editing the comment. Not needed with `comment: false` |

## Out of scope

- Publishing to the GitHub Marketplace, and a moving `v0` tag.
- Installing Node, checking out, or installing the project's dependencies.
- Inputs for `bench`'s other flags. The config holds what they set, except `--max-leaks`,
  which does not reach the markdown.
- Uploading the run directory as an artifact. A step after the action can, from `out`.
