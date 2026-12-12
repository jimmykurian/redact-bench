# Security Policy

## About this project

redact-bench is a command line tool and a library that scores PII and PHI redactors. It
reads a corpus of synthetic documents, hands each one to a redactor, and compares what the
redactor would remove with what is known to be in the text. It runs on a developer's
machine and in CI. A redactor runs either as a child process you name, or as a module in a
worker thread.

Every identifier in this repository is synthetic: produced by the generator from a seed,
or taken from the short list in [tests/fixtures/README.md](tests/fixtures/README.md).
There is no real person's data here, and a pull request that adds any will be closed.

## Supported versions

Only the latest release gets fixes. Fixes go to `main` and ship in the next release.

## Reporting a vulnerability

**Please don't report security issues through public issues or pull requests.** Use
GitHub's private vulnerability reporting: on the repository's **Security** tab, choose
**Report a vulnerability**. If that isn't available, email <hello@jimmykurian.me>.

Please include:

- The redact-bench version, the Node version and the operating system
- The command, config and smallest corpus or redactor that show it. Use synthetic values
  only; never send real documents
- What an attacker could do with it

### What to expect

This is a one-person project, so these are goals rather than guarantees:

| Action                | Timeframe                         |
| --------------------- | --------------------------------- |
| Acknowledgment        | Within 5 days                     |
| Assessment and update | Within 14 days                    |
| Fix and release       | As soon as practical for severity |

There is no bug bounty. I'm happy to credit you in the release notes once it's fixed,
unless you'd rather stay anonymous.

### In scope

- Document text or an entity value in a report, a run file, a baseline, an error or a log
  line. Only `explain` prints text, and only to the terminal
- A network request other than the `presidio` adapter calling the URL it was given, or
  the GitHub Action posting its comment to the GitHub API
- The GitHub Action's comment holding anything but the markdown report, or the action
  editing a comment its token's account did not write
- A corpus, config, run or baseline file that makes redact-bench run code, write outside
  the directory it was told to write to, or hang or use unbounded memory
- A redactor being handed a credential or an environment secret by redact-bench
- A score that passes the gate when the redactor crashed, timed out or answered nothing
- The release pipeline: a way to publish a package that wasn't built from `main`

### Out of scope

- A redactor that scores well here and leaks on your documents. A score is evidence about
  these artifacts on these documents, not a certification
  ([Limits](README.md#limits))
- What a redactor you run does. redact-bench starts the command or loads the module you
  name, with your permissions; run only redactors you trust
- A wrong score with no security impact; open a "Wrong Score" issue instead
- Vulnerabilities in a redaction library, in Presidio or in Node: report those to their
  maintainers

## How the project is secured

- **No runtime dependencies.** The package installs nothing but itself. The two redaction
  libraries it can drive are optional peers that you install.
- **No network, no telemetry.** The one exception is the `presidio` adapter, which calls
  the analyzer URL you give it. The GitHub Action, which is not part of the package, also
  calls the GitHub API, to post the markdown report as a pull request comment.
- **Synthetic data only.** A scrub check and a secret scan run before every commit and in
  CI.
- **Scanning on GitHub.** CodeQL scans every pull request and `main`, the workflows
  included. Dependabot reports a vulnerable npm development dependency and opens a pull
  request with the fix; the workflows' actions are pinned to commit SHAs, which its alerts
  don't cover, so they are checked by zizmor and CodeQL and updated by hand. Secret
  scanning, with push protection, refuses a push that carries a known kind of secret.
- **Pinned CI.** Third-party actions are pinned to full commit SHAs, and workflows run
  with `contents: read` unless a job needs more.
- **Provenance.** Releases are published to npm from `release.yml` through trusted
  publishing, with provenance and no stored token.
- **Signed commits.** Commits are signed and show as Verified on GitHub.

## Responsible disclosure

Please give me reasonable time to release a fix before disclosing an issue. I won't pursue
action against anyone reporting in good faith.

## Attribution

Structure adapted from the [OpenSSF Vulnerability Disclosure Guide][ossf-guide], licensed
under [CC-BY-4.0][cc-by].

[ossf-guide]: https://github.com/ossf/oss-vulnerability-guide
[cc-by]: https://creativecommons.org/licenses/by/4.0/
