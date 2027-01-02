# Write an adapter

There are two ways to plug a redactor in: a command that speaks a small protocol, in any
language, or a JavaScript module loaded in process. Either way the redactor answers one
question per document: which parts of this text would you remove?

## Three ways to answer

A redactor answers in whichever of three modes is natural for it
([result modes](../reference/redactors.md#result-modes)):

| Mode | The answer | For |
| --- | --- | --- |
| `spans` | `{ "spans": [{ "start": 9, "end": 17, "label": "NAME" }] }` | A redactor that knows positions |
| `redacted` | `{ "redacted": "Patient: ", "sentinel": "" }` | A library that returns the text with each removed stretch replaced. Every stretch must be replaced by exactly the sentinel, a string that cannot occur in the text |
| `masked` | `{ "masked": "Patient: ########" }` | A library that overwrites characters and keeps the length |

A library that deletes values, or replaces them with text it will not let you choose, can answer
`{ "redacted": "Patient: [NAME]", "sentinel": null }`. redact-bench then compares the words of
the two texts. Use it last: where the comparison is unsure it counts the value as not removed, so
it usually scores a redactor too low. If you can recognize the replacements (`[NAME]`,
`<SSN_1>`), turn them into a sentinel in the adapter instead
([diff alignment](../reference/diff-alignment.md)).

`label` never changes recall. It is scored as label agreement, beside recall: give the
corpus's own type names (`PERSON`, `US_SSN`) and no map is needed; for any other names,
map them under `labels` in the config ([labels](../reference/labels.md)).

## Offsets

With `spans`, say which unit the offsets are in
([text and offsets](../reference/corpus-format.md#text-and-offsets)):

| Unit | Counts | Typical of |
| --- | --- | --- |
| `utf16` | UTF-16 code units | JavaScript, Java, C# |
| `codepoint` | Unicode code points | Python |
| `utf8` | bytes | Go, Rust |

A wrong unit scores fine on ASCII and wrongly on everything else. `doctor` catches it: its
probes hold an astral character and a combining mark.

## In process

A module whose default export is a redactor, or a function that takes the options and
returns one:

```js
// redactor.mjs
export default function build(options) {
  const pattern = /[0-9]{3}-[0-9]{2}-[0-9]{4}/g;
  return {
    name: "my-redactor",
    version: "1.0.0",
    redact(text) {
      return {
        spans: [...text.matchAll(pattern)].map((match) => ({
          start: match.index,
          end: match.index + match[0].length,
          label: "US_SSN",
        })),
      };
    },
  };
}
```

```
npx redact-bench doctor --adapter ./redactor.mjs
npx redact-bench bench --corpus us-medical-v1 --adapter ./redactor.mjs --opt strict=true
```

Offsets are `utf16` unless the redactor sets `offsets`. `--opt key=value` pairs arrive as
the options object. `init()` and `close()` are optional and may be async. The module runs
in a worker thread, so a `redact` that never returns is stopped and recorded as a
`timeout` ([in-process](../reference/redactors.md#in-process)).

## Process protocol

A redactor in any language reads one JSON object per line on stdin and writes one per
line on stdout ([protocol](../reference/protocol.md)):

```
> {"type":"hello","protocol":1}
< {"type":"ready","protocol":1,"name":"my-redactor","version":"0.3.1","offsets":"codepoint"}
> {"type":"redact","id":"intake-000003.noisy","text":"Patient: Jane Doe\nSSN: 536-48-\n1297"}
< {"type":"result","id":"intake-000003.noisy","spans":[{"start":9,"end":17,"label":"NAME"}]}
> {"type":"bye"}
```

Things that trip people up:

- **stdout is for protocol messages only.** Send logs to stderr. A log line on stdout is
  a `protocol` error.
- **`ready` must declare `offsets`.** There is no default here, so the author has to
  choose.
- **Flush after every line.** A buffered answer looks like a timeout.
- **Echo the `id`.** A result with another id is a `protocol` error.
- **Load models before `ready`.** `--startup-timeout` (120 seconds) bounds the wait for
  `ready`; `--timeout` (30 seconds) bounds each document.
- **The command is started without a shell.** Give the interpreter and the script:
  `-- python3 redactor.py`, not a `.cmd` shim.

Two complete redactors, about thirty lines each, are in
[examples/node-regex](../../examples/node-regex/redactor.mjs) and
[examples/python-regex](../../examples/python-regex/redactor.py).

## When a document fails

A document the redactor refuses, times out on, crashes on or answers badly is recorded as
an error with a kind ([errors](../reference/redactors.md#errors)), scored as if nothing
was redacted, and counted. After a timeout or a crash the redactor is started again; a
fourth restart in one run exits 2. The gate allows no errors unless `--max-errors` says
otherwise, so a crash can never produce a passing score.

## Make a slow run faster

`--concurrency 2` on `run` or `bench` starts your command twice and shares the documents
out. You have nothing to implement, but your redactor must be safe to run twice on one
machine: no fixed port, lock or temporary file. Each copy loads its own model, so check the
memory before you go higher, and that the run does get faster
([several copies at once](../reference/protocol.md#several-copies-at-once)).

## Check it

```
npx redact-bench doctor -- python3 redactor.py
```

One line per check, in words ([doctor](../reference/doctor.md)). A redactor that is not
deterministic fails here, before it gives you a baseline you cannot reproduce.

## Ask for it to be built in

If others use the same library, it may belong in redact-bench itself. Check it against
[what a library needs](../reference/redactors.md#what-a-library-needs-to-be-built-in), then open
a feature request.
