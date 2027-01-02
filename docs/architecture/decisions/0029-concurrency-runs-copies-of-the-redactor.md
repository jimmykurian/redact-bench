# 0029. `--concurrency` runs copies of the redactor, each with one request at a time

- Status: Accepted
- Date: 2027-01-02

## Context

Story [#17](https://github.com/jimmykurian/redact-bench/issues/17) asks for `--concurrency N`, so
that a slow redactor behind the [process protocol](../../reference/protocol.md) takes less time,
with the same results, and with errors, timeouts and restarts still defined. It describes N
requests in flight to one process, matched by `id`. There is another way to do it: N processes,
each with one request in flight.

A trial sent 400 documents of `us-medical-v1` to a small Python redactor that spends 10 ms on
each, on a Mac with 10 cores. The times leave out starting the processes, which took about 0.3 s
in every case. All nine runs gave the same spans.

| The redactor | One process, one request | One process, four requests | Four processes, one request each |
| --- | --- | --- | --- |
| Works on one document at a time | 4.5 s | 4.0 s | 1.0 s |
| Waits on something else, one document at a time | 4.9 s | 4.9 s | 1.2 s |
| Waits on something else, many documents at once | 5.0 s | 1.3 s | 1.2 s |

This is what the languages' own documentation says to expect. With Python's
[global interpreter lock](https://docs.python.org/3/library/threading.html) one thread runs Python
code at a time, so it advises several processes to use several cores, and threads for work that
waits. In Node [each child process](https://nodejs.org/docs/latest-v22.x/api/child_process.html)
has its own memory and reports its own exit, and starting a large number of them is not
recommended.

Requests in flight help only a redactor written to work on several at once. They also make a
failure unclear. When a process with four requests exits, nothing says which document did it,
and the other three have no answer. A document can also time out only because it waited behind
others.

## Decision

- `--concurrency N` starts N copies of the command. Each has one request in flight, so the
  protocol does not change, and neither does a redactor that speaks it.
- It is a flag of `run` and `bench`, 1 by default, and applies to a command redactor only.
- Results are put in corpus order. A timeout or a crash belongs to the one document its copy
  held, and only that copy is started again. The restart budget is one for the whole run, with
  the same limit as with one copy.
- `run.json` gains `concurrency`, only when it is above 1, because the timings of such a run do
  not compare with those of another.
- The [protocol page](../../reference/protocol.md#several-copies-at-once) has the rules.

## Consequences

- A redactor that speaks the protocol today, and is safe to run several times on one machine, can
  be run faster with nothing to implement. One that needs a fixed port or a lock cannot.
- The redactor is loaded N times. A large model may not fit in memory, and one that already uses
  every core gains little. A redactor that works best with many requests at once gets no more
  than one per copy.
- Results are the same only for a redactor whose answer depends on the text alone, and only when
  the same documents end in the same errors. One that keeps state between documents can differ, as it
  does when the corpus is in another order. Copies that compete for the processor or the memory
  can push a slow document past `--timeout`, or crash where one copy would not.
- #59 is described as requests in flight matched by `id`. If this is accepted, its text and the
  text of #60 change to match.
- `protocol.md`, `cli.md`, `reports.md`, the schema for `run.json` and the guides change when it is
  built.

## Alternatives

- **N requests in flight to one process**, as the story says. It loads a model once, and lets a
  redactor form batches. But it does nothing for most redactors, and after a failure every
  document in flight would have to be sent again on its own to find the one at fault. It could
  be added later for redactors that say in `ready` that they support it.
- **Both, with a flag for each.** Two ways to be fast and their combinations, before anyone has
  asked for the second.
- **Leave it to the redactor.** A command can start its own workers today, but with one request
  in flight they have nothing to share out.
- **A default above 1**, such as the number of cores. Faster without asking, and a surprise for a
  redactor that fills the memory or calls a service with a rate limit.
- **Worker threads for built-in and `--adapter` redactors too.** The same idea would work there.
  The story leaves it out, and the built-in libraries take seconds.
