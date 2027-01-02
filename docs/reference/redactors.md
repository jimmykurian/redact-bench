# Redactors

The in-process interface, the three result modes, the errors a document can end in, and
the built-in redactors. The process protocol has [its own page](protocol.md).

## In-process

```ts
export interface Redactor {
  readonly name: string;
  readonly version?: string;
  readonly offsets?: "utf16" | "codepoint" | "utf8"; // default "utf16"
  init?(): void | Promise<void>;
  redact(text: string): RedactorResult | Promise<RedactorResult>;
  close?(): void | Promise<void>;
}

export type RedactorResult =
  | { spans: { start: number; end: number; label?: string }[] }
  | { redacted: string; sentinel: string | null }
  | { masked: string };
```

`--adapter ./file.mjs` loads a module whose default export is a `Redactor`, or a function
that takes the options object and returns one (or a promise of one).

The CLI runs a built-in redactor or an `--adapter` module in a worker thread
(`node:worker_threads`), under the same timeouts and restart budget as a process
([protocol](protocol.md)).
`--startup-timeout` bounds loading the module and `init`. After a `timeout` or `crashed`
error the worker is terminated and started again before the next document, so a
synchronous `redact` that never returns is recorded as a `timeout`. Options reach the
worker as JSON.

`runRedactor` ([API](api.md)) is handed a live object and calls it in the caller's thread. There the
timeout bounds a result that arrives as a promise, and a synchronous `redact` that never
returns cannot be interrupted. Its TSDoc says so.

## Result modes

- `spans`: the redactor names what it would remove. `label` never changes what a span
  covers or recall; it is scored as label agreement, beside recall
  ([labels](labels.md)). A label that is exactly a corpus type, such as `US_SSN`, needs no
  map.
- `redacted`: the redactor returns the text with every removed stretch replaced by exactly
  `sentinel`, a string that does not occur in the document (the built-in adapters use
  U+E000). redact-bench recovers the removed stretches by alignment: split the output on
  the sentinel into kept pieces; the first piece must be a prefix of the text and the last
  a suffix; each piece between is matched at its leftmost position that leaves a non-empty
  gap before it; the gaps are the spans. `Email jane.doe@harborlink.net or call
  (312) 555-0142.` returned as `Email`, space, sentinel, ` or call `, sentinel, `.` gives
  `[6, 29)` and `[38, 52)`. Output with no sentinel must equal the text, and every gap
  must be at least one character; otherwise the result is `unalignable`. When a kept
  piece also occurs inside a removed stretch, more than one alignment can fit; the
  leftmost is used. A redactor that cannot set a sentinel answers with `sentinel: null`, and
  the output is compared with the text word by word instead
  ([diff alignment](diff-alignment.md)).
- `masked`: the redactor returns text of the same length in code points. A position is
  redacted when its character changed. Mask characters should not be letters or digits.

Generated corpora never contain a character from U+E000 to U+F8FF, so any of them is a
safe sentinel.

## Errors

A document's result is an error, with one of these kinds, instead of spans:

| Kind | When |
|---|---|
| `redactor-error` | the redactor sent `error`, or the in-process adapter threw |
| `timeout` | no result within `--timeout` |
| `crashed` | the process or worker exited before answering |
| `protocol` | a line that is not JSON, a wrong `id`, or a result with none or several modes |
| `malformed-span` | a span out of range, reversed, or inside a character |
| `unalignable` | `redacted` output that cannot be aligned with the text, by the sentinel or by the [diff](diff-alignment.md#the-rules) |
| `length-mismatch` | `masked` output of a different length |
| `sentinel-in-text` | the declared sentinel occurs in the document |

An errored document scores as if nothing was redacted, and is counted. A crash can never
produce a passing score: the gate's `maxErrors` defaults to 0.

## Built-in redactors

Selected with `--redactor <name>` and configured with `--opt key=value` (repeatable; a
value that parses as JSON is JSON, otherwise a string). An unknown option exits 2.

| Name | What it is |
|---|---|
| `noop` | Redacts nothing. The floor: recall 0 |
| `redact-all` | One span over the whole text. The ceiling: recall 1, over-redaction 1 |
| `regex-baseline` | Six textbook patterns, in this repo: email, US phone, SSN in 3-2-4 groups, card number with a Luhn check, numeric date, ZIP code. No names, no field labels, no context. Each span is labeled with its pattern's name: `EMAIL`, `PHONE`, `SSN`, `CARD`, `DATE` or `ZIP`. It is the line a real redactor has to beat. Do not use it as one |
| `openredaction` | `@openredaction/core` (optional peer) |
| `redactpii` | `@redactpii/node` (optional peer) |
| `presidio` | A running Presidio analyzer, over HTTP |

A missing optional peer exits 2 and names the install command. Each adapter reports the
library version it loaded.

`openredaction` (written against 2.0.2):

- Import `OpenRedaction` from `@openredaction/core`, not from the `openredaction`
  umbrella package, which pulls in its Express and React packages.
- Construct with the user's options plus `deterministic: true` and `enableCache: false`,
  and with nothing that keeps state between runs: no `learningStorePath`, audit logger or
  metrics collector. Allowed user options: `preset`, `includeNames`, `includeAddresses`,
  `includePhones`, `includeEmails`, `categories`, `patterns`, `confidenceThreshold`,
  `enableContextAnalysis`, `enableFalsePositiveFilter`, `enableMultiPass`.
- `await detect(text)` returns `detections`, each with `type` and `position: [start,
  end]` in UTF-16 units. Each becomes a span with `label` set to `type`, which its
  built-in map reads ([labels](labels.md#the-built-in-maps)).

`redactpii` (written against 1.0.19):

- Import `Redactor` from `@redactpii/node` and construct it with `globalReplaceWith` set
  to U+E000. Allowed user options: `aggressive`, `rules`.
- `redact(text)` returns a string, so the adapter answers in `redacted` mode.
- Never pass `apiKey` or `apiUrl` (with a key the library posts events to its dashboard),
  and never `anonymize` (numbered tokens are not the sentinel).

`presidio`:

- Options: `url` (default `http://localhost:5002`), `language` (default `en`),
  `score_threshold`, `entities`, and `version`, a free string recorded in the run because
  the service does not report one.
- `init` posts `{"text":"ping","language":"en"}` (with the configured language) to
  `{url}/analyze` and expects a JSON array; anything else exits 2 with the URL and the
  status.
- `redact` posts `{"text": ..., "language": ...}` to `{url}/analyze`. The response is an
  array of `{"entity_type", "start", "end", "score"}` with code point offsets. Each
  becomes a span with `label` set to `entity_type`, which its built-in map reads
  ([labels](labels.md#the-built-in-maps)).
