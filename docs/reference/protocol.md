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
