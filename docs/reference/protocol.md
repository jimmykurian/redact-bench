# Process protocol

How a redactor in any language talks to redact-bench: JSON Lines on stdin and stdout.

For a redactor in any language. redact-bench starts the command once and talks JSON Lines
over its stdin and stdout: UTF-8, no BOM, one JSON object per line. stdout carries
protocol messages only; stderr is passed through. One request is in flight at a time.

```
> {"type":"hello","protocol":1}
< {"type":"ready","protocol":1,"name":"my-redactor","version":"0.3.1","offsets":"codepoint"}
> {"type":"redact","id":"intake-000003.noisy","text":"Patient: Jane Doe\nSSN: 536-48-\n1297"}
< {"type":"result","id":"intake-000003.noisy","spans":[{"start":9,"end":17,"label":"NAME"}]}
> {"type":"bye"}
```

- `ready` must carry `protocol`, `name` and `offsets`. `offsets` has no default here, so
  an author has to choose. A different `protocol` exits 2.
- A `result` echoes the request `id` and carries exactly one of `spans`, `redacted` with
  `sentinel`, or `masked`. `sentinel` is a string, or `null` when the redactor cannot set one
  ([diff alignment](diff-alignment.md)). Instead of a result, the redactor may send
  `{"type":"error","id":"...","message":"..."}`.
- After `bye`, redact-bench closes stdin and the redactor exits 0.
- Both sides ignore fields they do not know.
- The command is given as an argument vector after `--` (or as an array in the config)
  and is started without a shell. On Windows a `.cmd` or `.bat` shim cannot be started
  that way; the error says to call the interpreter directly (`node script.mjs`,
  `python script.py`).
- `--startup-timeout` (default 120 s) bounds the wait for `ready`; failing it exits 2.
  `--timeout` (default 30 s) bounds each document. After a `timeout`, `crashed` or
  `protocol` error ([redactors](redactors.md#errors)) the process is stopped and started again before the next
  document, so a late answer cannot be taken for the next one. A fourth restart in one run
  exits 2. After any other error the same process carries on.

## Several copies at once

`--concurrency N` on `run` and `bench` starts the command N times and shares the documents
out between the copies. Everything above holds for each copy: it gets its own `hello` and
`bye`, and has one request in flight. A redactor needs no change, but it must be safe to run
twice on one machine: no fixed port, lock or temporary file.

- N is a whole number, 1 or more, and 1 by default. Anything else exits 2, and so does a
  value above 1 with `--redactor` or `--adapter`. No more copies are started than there are
  documents.
- All copies start before the first document is sent, each within `--startup-timeout`. If
  one does not start, or their `ready` messages differ in `name`, `version` or `offsets`,
  the run exits 2 and the other copies are stopped. The same holds for a copy that is started
  again while there are documents left.
- Each copy that is free takes the next document in corpus order.
- `predictions.jsonl` is in corpus order. It is the same at any N when the redactor's answer
  depends only on the text and the same documents end in the same errors. Copies compete for
  the processor and the memory, so a document close to `--timeout` can pass with one copy and
  time out with four: raise `--timeout` or lower N. What a redactor says in an `error` message
  is printed in corpus order too. Its stderr is passed through as it comes, so lines of
  different copies can mix.
- `--timeout` bounds each document from the moment it is sent to a copy. After a `timeout`,
  `crashed` or `protocol` error only that copy is stopped, and it is started again before it
  takes another document. The other copies carry on, and when they have taken every document
  that is left, the run does not wait for it.
- The restart budget is for the run, not for each copy. The run exits 2 when four documents,
  not counting the last of the corpus, end in one of those errors. That is the limit with one
  copy too.
- `run.json` has `concurrency`, the number of copies that ran, when it is above 1. `totalMs` is the time the whole run took,
  so it shows whether more copies helped. `p50Ms` and `p95Ms` are still per document. Copies
  that compete for the processor make each document slower, so compare those two only between
  runs with the same N.

Every copy uses as much memory as the first, so N is not for large numbers. Start with 2, and
check that the run gets faster. Why copies, and not several requests to one process, is in
[0029](../architecture/decisions/0029-concurrency-runs-copies-of-the-redactor.md).
