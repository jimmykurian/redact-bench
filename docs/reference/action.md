# GitHub Action

The composite action that runs `bench` in a workflow, writes the markdown report to the job
summary and to one pull request comment, and fails the step when the gate fails.

Proposed in [0024](../architecture/decisions/0024-the-github-action-is-a-composite-action-released-with-the-package.md)
for [#19](https://github.com/jimmykurian/redact-bench/issues/19). Nothing on this page is
built yet.

## Use

```yaml
name: redaction
on: pull_request
permissions:
  contents: read
  pull-requests: write # the comment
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
redactor needs them anyway.

Everything about what is scored comes from the config, `redact-bench.config.json` or the
file `config` names ([gate and baseline](gate.md)): the corpus, the redactor, the scope,
the gate, the baseline and the label map. The action takes no flag of `bench` other than
`--config`, `--out` and `--format`.

## Inputs

| Input | Default | What it does |
| --- | --- | --- |
| `working-directory` | `.` | The directory `bench` runs in. Paths in the config are relative to it |
| `config` | none | Passed as `--config`. Without it, `bench` reads `redact-bench.config.json` in the working directory, if there is one |
| `out` | `redact-bench-out` | Passed as `--out`, relative to the working directory. The config's `out` does not apply |
| `version` | the action's own version | The `redact-bench` version to install from npm: an exact version, or any spec `npm install` takes |
| `comment` | `true` | `false` writes the job summary only |
| `comment-key` | `redact-bench` | Tells this action's comment apart from another run of it on the same pull request, such as a second job with another config |
| `token` | `github.token` | The token that writes the comment. Needs `pull-requests: write` |

The default `version` is written into `action.yml` by each release, so a tag always runs
the package of the same version. The action installs it into a directory of its own
under `$RUNNER_TEMP`, never into the project, so it does not touch `package.json`, the
lockfile or `node_modules`.

## What it runs

```
redact-bench bench [--config CONFIG] --out OUT --format markdown
```

in `working-directory`. stdout, the markdown report, goes to the job summary and to the
comment. stderr goes to the step's log only, never to the summary or the comment: it
carries the redactor's own diagnostics, which may hold document text.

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
[gate and baseline](gate.md)), the summary and the comment are that report. When it wrote
none, both are:

```
## redact-bench: no score

`bench` exited 2 before it scored. The step's log says why.
```

## The comment

One comment per pull request and `comment-key`, made on the first run and edited in place
on every later run. The action finds it by a marker on its first line,
`<!-- redact-bench:KEY -->`, which a reader does not see. It never deletes a comment and
never writes more than one per key.

- The comment is written only for a `pull_request` or `pull_request_target` event. On any
  other event the action writes the job summary and says in the log that there is no pull
  request to comment on.
- When the token cannot write, as for a pull request from a fork, the action writes a
  warning to the log and goes on. The comment is never the reason a step fails.
- The comment is the markdown report and nothing else. Like every report, it holds ids,
  types, counts and offsets, and no document text or entity value
  ([reports](reports.md)).

The action talks to the GitHub API at `GITHUB_API_URL` with `token`, and only to post
and edit this comment. `redact-bench` itself still makes no network call
([redactors](redactors.md) has the one exception, `presidio`).

## Permissions

| Permission | Why |
| --- | --- |
| `contents: read` | `actions/checkout`, in the steps before the action |
| `pull-requests: write` | Creating and editing the comment. Not needed with `comment: false` |

## Out of scope

- Publishing to the GitHub Marketplace, and a moving `v0` tag.
- Installing Node, checking out, or installing the project's dependencies.
- Inputs for `bench`'s other flags. The config holds them.
- Uploading the run directory as an artifact. A step after the action can, from `out`.
