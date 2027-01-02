# 0030. `redact-bench/browser` scores and generates, and does not run a redactor

- Status: Accepted
- Date: 2027-01-02

## Context

Story [#22](https://github.com/jimmykurian/redact-bench/issues/22) asks for an entry point that
exports only `domain` and `corpus`, for use in a browser. `import ... from "redact-bench"` cannot
be that: it also loads the code that reads files and starts processes.

The code that parses, scores, gates, compares and generates imports no `node:` module. Three
things around it stand in the way:

- **The digest.** Scoring refuses a run made on a corpus with another digest, so every corpus in
  memory has one. It comes from `node:crypto`, outside the pure layers
  ([0001](0001-seed-hash-in-corpus-digest-through-a-port.md)). That record turned down a SHA-256
  written by hand, because it "only pays off if a browser entry point is built".
- **The version.** A generated corpus records the version of this package, which is read from
  `package.json` on disk.
- **The run.** `run.json` must name the Node version, the platform and the processor. A page has
  no true value for them.

A trial in Chrome 159 loaded the built files as they are, with a SHA-256 written by hand. It
generated the `pin-a` corpus with its pinned digest, and read, scored, gated and compared
`us-medical-v1`. It worked over plain HTTP too, where the browser's own hash,
[`crypto.subtle`](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/subtle), is missing. In
Node the same code hashed the 2.7 MB of `us-medical-v1` in about 55 ms, and gave what
`node:crypto` gives for that file and for 2000 random inputs.

## Decision

- `redact-bench/browser` exports `generateCorpus`, `parseCorpus`, `parseRun`, `validateCorpus`,
  `scoreRun`, `evaluateGate`, `compareReports` and their types. The
  [API page](../../reference/api.md#in-a-browser) has the list.
- A function with the same name as one in `redact-bench` has the same signature and gives the same
  result. `parseCorpus` and `parseRun` are new: they take the bytes of the two files, where
  `readCorpus` takes a directory.
- It does not run a redactor. A page scores a run that the CLI or `runRedactor` made.
- The digest in the browser is a SHA-256 written in `domain`, held to `node:crypto` by tests. The
  CLI and `redact-bench` keep `node:crypto`. The digest tells corpora apart; it protects no secret.
- The version is a constant that the release updates, as it does in `action.yml`. A test holds it
  to `package.json`.
- The entry is `src/browser.ts`, which only re-exports. The code that joins the digest and the
  version to the generator is an adapter with no `node:` import, and an architecture test follows
  every import from the entry.

## Consequences

- A page can show a corpus, rescore a run with other thresholds, or compare runs, with no server.
- The architecture test makes a `node:` import anywhere below the entry a failure, so code shared
  with the CLI has to stay free of it.
- There are two SHA-256 implementations, and one more public surface to keep stable. This changes
  one point of 0001: a second digest, for this entry only.
- A page that wants to try a redactor live has to build the `Run` itself, or wait for a later
  decision.

## Alternatives

- **`crypto.subtle` for the digest.** No hash to write. But it is missing on a page served over
  plain HTTP from anywhere but the same machine, and it answers with a promise, so `generateCorpus`
  would have another signature here.
- **No digest in the browser.** Then a corpus made there could not be told from another, and
  scoring would have to skip the check.
- **Running a redactor in the page.** The code nearly allows it, and it would make a live demo
  possible. But it is outside the two layers the story names, and the format of `run.json` would
  have to change first. It can be added later without changing anything decided here.
- **`renderMarkdown` too.** It imports no `node:` module, but it is a report format, not scoring,
  and the HTML report ([#23](https://github.com/jimmykurian/redact-bench/issues/23)) is the better
  fit for a page.
- **A `browser` condition on `redact-bench`** instead of another name. The same import would then
  have different exports in different places.
