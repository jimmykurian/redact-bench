# Releases and CI

Every `run:` step in every workflow calls `task`, and
[ci-parity](https://github.com/jimmykurian/ci-parity) checks that in CI. Third-party
actions are pinned to a full commit SHA with a version comment.

## Workflows

| Workflow | When | What it does |
| --- | --- | --- |
| `ci.yml` | Every pull request, every push to `main`, and on demand (the release workflow starts it on the release branch) | A job that finds what changed; one job on Ubuntu with one step per task (format, types, headers, workflow lint, schemas, build, each test group, pack, package checks, scoreboard check, scrub) and a gitleaks scan of the history; `task test` on Windows, on macOS, and on Ubuntu with the oldest supported Node; ci-parity; and a job that posts a table of every check on the pull request |
| `lock.yml` | A push that changes `package.json`, or on demand | Resolves `pnpm-lock.yaml` against the public npm registry and uploads it as an artifact |
| `adapters.yml` | On demand and nightly; never required to merge | Starts the Presidio analyzer image as a service, runs the `presidio` adapter tests against it, benches it on the frozen corpus and uploads that scoreboard row. A second job installs Tesseract and runs the `ocr` test with it |
| `redaction.yml` | Every pull request; never required to merge | The example from [the CI guide](../guides/gate-in-ci.md): the action at this commit, with this commit's build, gates `examples/node-regex` with the config in `examples/gate/`, writes the job summary and posts one comment |
| `labeler.yml` | Every pull request | Labels it by the paths it changes (`.github/labeler.yml`) |
| `pr-assign-author.yml` | A pull request is opened or reopened | Assigns it to whoever opened it, or to the repository owner when a bot opened it, unless someone is already assigned |
| `release.yml` | Every push to `main` | Release Please; then the scoreboard on the release pull request, or the publish, described below |

`ci.yml` runs only the checks a change can affect
([0021](../architecture/decisions/0021-ci-skips-the-checks-that-read-only-code-when-no-code-changed.md)).
Its `changes` job matches the changed files against a list of code paths (`src/`,
`tests/`, `scripts/`, `schemas/`, `corpora/`, `examples/`, the package, lockfile, build,
test and tool configs, and `ci.yml` itself). When none matches, the types, unit and
architecture steps of `Checks` are skipped, and so are the steps of the three platform
jobs, which then run on Ubuntu, whatever their names say, and pass in seconds; the check
table says "Skipped (no code changed)".
Everything that reads the docs, the README or the tarball still runs: build, integration
and end-to-end tests, pack, package checks, the scoreboard check, the lints, the scrub,
gitleaks and ci-parity. A push to `main` runs everything, and so does a run whose
`changes` job fails. When adding a file a build or a test reads, outside those paths, add
its path to the list.

`labeler.yml` and `pr-assign-author.yml` run on `pull_request`, never `pull_request_target`,
so their token never acts on code from a fork. The cost: a pull request from a fork, or
one Dependabot opens, gets a read-only token, so both jobs skip it, and it has to be
labelled and assigned by hand.

## Repository settings

These live in GitHub, not in this tree, so they are written down here.

- **The ruleset "Protect main"** applies to the default branch: no direct pushes, no
  force pushes, no deletion, linear history, signed commits, squash merge only, review
  threads resolved, and the branch up to date with `main` before it merges. The
  repository Admin role, which only the maintainer holds, may bypass it for pull requests
  only: GitHub then offers to merge a pull request whose checks have not passed, but a
  direct push to `main` is still refused. The required checks are `Checks`,
  `Tests (Linux, oldest Node)`, `Tests (Windows)` and `ci-parity`, each from GitHub
  Actions. `Tests (macOS)` still runs on every pull request but does not block a merge,
  because hosted macOS runners are sometimes unavailable for long spells; read its result
  before merging.
  No approval is required: the only maintainer cannot approve their own pull request.
- **The ruleset "Copilot reviews every pull request"** requests a Copilot review when a
  pull request is opened and again on each push, except on drafts. It does not block a
  merge.
- **Merge settings:** squash merge only, with the pull request's title as the commit
  title and an empty body; head branches are deleted after a merge; the "Update branch"
  button is on. Auto-merge is allowed: "Enable auto-merge" on a pull request squash
  merges it once the required checks pass and review threads are resolved.
- **Actions** may create pull requests, which Release Please needs. The default workflow
  token is read-only.
- **Security:** Dependabot alerts are on for the npm dependencies, from the dependency
  graph of `pnpm-lock.yaml`. Dependabot security updates are on: for an alert with a fix,
  it opens a pull request titled `build(deps): ...` and labelled `dependencies` and
  `security` (`.github/dependabot.yml`); version updates are off. Its `pnpm-lock.yaml` is
  resolved on GitHub against the public registry, as
  [0004](../architecture/decisions/0004-the-lockfile-comes-from-a-public-runner.md) asks,
  and the architecture test checks it; `minimumReleaseAge` may keep it from taking a fix
  released less than a week ago. Its token is read-only, so the labeller, the assign
  workflow and the check table skip its pull requests. The actions in the workflows are
  pinned to commit SHAs, and Dependabot alerts cover only actions referenced by version,
  so they get no alerts and no security pull requests: zizmor and CodeQL's Actions
  analysis check the workflows, and a pin is moved by hand. Code scanning uses CodeQL's default setup
  for JavaScript and TypeScript and for Actions, on every pull request, every push to
  `main` and weekly. Secret scanning and push protection are on, beside the gitleaks scan
  in CI. Private vulnerability reporting is on, as [SECURITY.md](../../SECURITY.md)
  asks reporters to use.

## The lockfile

`pnpm-lock.yaml` is never resolved on a developer machine
([0004](../architecture/decisions/0004-the-lockfile-comes-from-a-public-runner.md)). When
`package.json` changes: push, let the `lock` workflow run, download its artifact
(`gh run download <id> --name pnpm-lock`) and commit that file.

## The presidio row

`task scoreboard` cannot produce the `presidio` row, because it needs the analyzer
running. Run the adapters workflow on the branch, download its `scoreboard-presidio`
artifact into `docs/scoreboard/us-medical-v1/`, and run `task scoreboard` to put the row
on the page.

## A release

1. On every push to `main`, Release Please opens or updates one pull request,
   `chore: release X.Y.Z`. It bumps the version in `package.json`, in
   `src/adapters/package-version.ts` for the browser entry, and in `action.yml`,
   where it is the default of the action's `version` input ([action](../reference/action.md)),
   and writes `CHANGELOG.md` from the Conventional Commits since the last release. A pull request is
   squash merged, so its title is the commit that the changelog shows. A commit whose type
   has a visible section in `.github/release-please-config.json` (`feat`, `fix`, `perf`,
   `revert`, `docs` and `refactor`) is enough to open one. `chore`, `style`, `test`,
   `build` and `ci` are not, unless the commit is a breaking change (`build!:`, or a
   `BREAKING CHANGE` footer): a breaking commit of any type opens one.
2. The release pull request is opened and updated with `GITHUB_TOKEN`. If its checks
   have not started, close and reopen it.
3. A version bump changes the version the three reference rows of the scoreboard name,
   so `task scoreboard:check` fails on the release branch until the scoreboard is
   regenerated. Two jobs of `release.yml` do that whenever Release Please opens or
   updates the pull request, so nothing is left to do by hand. `scoreboard` runs
   `task scoreboard` on the release branch with a read-only token, because it runs the
   third-party redactors it measures, and uploads the result. `scoreboard-commit`
   installs nothing, downloads those files outside its checkout and runs
   `task release:scoreboard`. That copies in only regular files at paths the checkout
   already tracks as scoreboard output (`README.md` and `docs/scoreboard/`), stops on
   anything else, and commits any change through the GitHub API, signed by GitHub. A
   commit made with the workflow token gets the pull request's runs held for approval,
   and until they run the required checks count as missing, so the job then waits for
   the `ci` run and approves every held run it sees ([0022](../architecture/decisions/0022-the-release-workflow-approves-the-held-runs-on-its-scoreboard-commit.md)).
   If GitHub refuses, the job fails and says so: approve the waiting runs on the pull
   request by hand. If `ci` doesn't appear, it fails too: close and reopen the pull
   request.
   Read that commit's diff with the rest of the
   release pull request.
4. Merging the pull request creates the `vX.Y.Z` tag and the GitHub Release. The publish
   job then checks out the tag, runs `task pack`, publishes the tarball to npm through
   trusted publishing with provenance (a short-lived token from GitHub's OIDC token, no
   stored secret), and attaches the tarball to the release. Trusted publishing needs npm
   11.5.1 or later and Node 22 ships npm 10, so the publish job alone runs on Node 24;
   `scripts/release.mjs` stops with a message if the npm is older.
5. Afterwards, check that `npx redact-bench@X.Y.Z version` works from an empty directory
   and that the package page on npm shows provenance.

Release Please needs one repository setting: under Settings, Actions, General, "Allow
GitHub Actions to create and approve pull requests" must be on, or the job fails when it
tries to open the release pull request. The first release is 0.1.0 because
`.github/release-please-config.json` sets `initial-version`; without it Release Please
starts a project at 1.0.0.

Publishing goes through a trusted publisher set on npmjs.com for the package: GitHub
Actions, this repository, the workflow `release.yml`, no environment, with `npm publish`
allowed as well as staged publishing. The package's publishing access is "Require
two-factor authentication and disallow bypass 2fa tokens", so no token can publish it.
`release.yml` is the only automated way to publish; a maintainer can still run
`npm publish` by hand and confirm it with 2FA, which a release never needs. No npm token
is stored in the repository. 0.1.0 was published once with a short-lived granular token,
because a trusted publisher can only be set on a package that exists; every release since
0.1.1 has gone through `release.yml`.

## Package checks

`task lint:package` packs the tarball and runs publint and are-the-types-wrong on it, so a
wrong `exports` map or a declaration file that does not resolve fails before a release.
