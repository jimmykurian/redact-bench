# 0002. The CLI runs in-process redactors in a worker thread

- Status: Accepted
- Date: 2026-12-02

## Context

SPEC 7.2 gives the process protocol a timeout per document and a restart budget. The
in-process interface (SPEC 7.1) had neither in practice: a synchronous `redact` that never
returns blocks the event loop, and no timer can interrupt it. A regular expression that
backtracks badly on a noisy document, or on the 200 KB doctor probe, would stall a whole
run, including a scoreboard run on someone else's library.

## Decision

The CLI runs a built-in redactor or an `--adapter` module in a worker thread
(`node:worker_threads`), under the same timeouts and restart budget as a process. After a
`timeout` or `crashed` error the worker is terminated and started again before the next
document. Options reach the worker as JSON.

`runRedactor` in the public API is handed a live object, which cannot move to another
thread. It calls the object in the caller's thread, bounds a result that arrives as a
promise, and says in its TSDoc that a synchronous hang cannot be interrupted.

## Consequences

- A hang is recorded as a `timeout` on one document, and the run finishes.
- One supervisor serves both the process protocol and the worker.
- `node:worker_threads` is a built-in, so there is still no runtime dependency.
- Phase 2 gains a worker host, a double whose `redact` never returns, and an acceptance
  line for it.

## Alternatives

Documenting the limit and relying on the CI job timeout is safe, since a hang never
produces a passing score, but it loses the whole run. Starting the CLI again as a child
process would reuse the protocol unchanged, but a library that logs to stdout would
corrupt the message stream; a worker's message channel cannot be corrupted that way.
