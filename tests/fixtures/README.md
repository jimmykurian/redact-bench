# Fixtures

Every identifier in this repository is synthetic. A fixture gets its values in one of two
ways: from the generator, with the seed recorded beside it, or by hand from the short list
below. Nothing else, and never a real person's data.

## Hand-made values

These come from the worked examples in `docs/SPEC.md` (sections 4, 5, 6.3, 7.2 and 7.3).
A hand-made fixture uses only these, so a reader can check any offset against the spec.

| Kind | Value | Notes |
| --- | --- | --- |
| Person | `Jane Doe` | The usual placeholder name |
| SSN | `536-48-1297` | Never issued as a sample; also written `536-48-`, newline, `1297` |
| Card number | `4539 1488 0343 6467` | Luhn-valid; also regrouped as `45391488 0343 6467` |
| Email | `jane.doe@harborlink.net` | `harborlink.net` is an invented domain |
| Phone | `(312) 555-0142` | Exchange 555, line 0100 to 0199: the range reserved for fiction. Also written `312-555-0142` and `+1 312-555-0142` |
| Date | `03/14/2024` | Nobody's date of birth: a numeric date in the forms of SPEC 9.2, for the `regex-baseline` patterns. Also written `2024-03-14` and `3-14-24` |
| Facility | `Lakeshore Family Clinic` | Invented |
| Procedure code | `99213` | A decoy: a code in the right shape. The ZIP pattern tests reuse it, also as `99213-0142` |
| Amount | `$184.00` | A decoy |
| Document id | `intake-000003`, `intake-000003.noisy` | The id shape of SPEC 9.6. Other fixtures use the same shape with another template or number (`letter-000001`, `intake-000002`, `statement-000004`) |
| Redactor name | `my-redactor`, version `0.3.1` | From the protocol example |
| Astral character | `U+1F600` | For offset tests; written as an escape in code |

An identifier (a name, a number or an address that could belong to someone) comes from
`docs/SPEC.md` or from the generator: to add one, add it to the spec first. A value that
identifies nobody, such as the date above, may be added to this table with the reason it
is needed.

## What is here

| Path | What it is |
| --- | --- |
| `corpus-spec-example/` | Only the document of SPEC 5, in code point offsets, with `counts` and `digest` in its manifest |
| `corpus-handmade/` | Five documents declared in `utf16`, with no `counts` or `digest`: one that starts with an astral character, one with a discontinuous entity and two bare mentions, a clean and noisy pair (the noisy one is the SPEC 5 document), and one with no entities |
| `runs/spec-example-6-3/` | The spans of SPEC 6.3, as a run on `corpus-spec-example` |
| `runs/handmade-mixed/` | A run on `corpus-handmade` with an error line, a partial and a miss |
| `runs/handmade-all/` | A run on `corpus-handmade` that redacts every entity and nothing else |
| `runs/handmade-none/` | A run on `corpus-handmade` that redacts nothing, by a redactor with another name, no version and one option, so that `compare` has rows that differ |
| `invalid/<rule>/` | One small corpus per validation rule of SPEC 5, named after the rule it breaks |
| `goldens/` | The bytes `score`, `compare` and `explain` print for those runs in each format, the baseline `baseline` writes for `handmade-mixed`, and the `predictions.jsonl` the Node example writes on `corpus-handmade`. `task test -- -u` rewrites them; nothing else may. The `*.explain.txt` goldens hold document text, as `explain` prints it |
| `config/` | Two configs: the one of SPEC 11 as it is printed, and one for `corpus-handmade` whose gate fails five ways on `runs/handmade-mixed`. Its corpus path is relative to the repository root, where the tests run |
| `baseline/` | The baseline of SPEC 11, with a digest filled in |
| `doctor/` | What `doctor --format json` prints for the double that lies about its offsets. Its latency line is from one run; the test ignores it |
| `protocol/` | One file per message of the process protocol, from the example in SPEC 7.2, and a `result` in each of the three modes |
| `redactors/` | Redactor doubles, each broken in one way (see below) |

`task lint:schemas` validates everything here against `schemas/`, except `invalid/`.

## Redactor doubles

Each file in `redactors/` is a small redactor that misbehaves in one way. The first seven
speak the process protocol (`-- node tests/fixtures/redactors/<name>.mjs`); the last two
are `--adapter` modules. `protocol.mjs` is the plumbing they share.

| File | What it does |
| --- | --- |
| `lies-about-offsets.mjs` | Declares `codepoint` and answers in UTF-16 units |
| `hangs.mjs [ID-PREFIX]` | Never answers a document whose id starts with the prefix; with no argument, never answers |
| `crashes-on-third.mjs` | Exits with code 3 instead of answering the third document it is sent |
| `garbage.mjs` | Prints a line that is not JSON on stdout instead of answering its second document |
| `nondeterministic.mjs` | Answers every second request with one span fewer |
| `refuses.mjs ID [ID [ID]]` | Sends `error` for the first id, a result with two modes for the second, a reversed span for the third |
| `modes.mjs redacted\|masked\|mixed` | Answers in that mode, with U+E000 as the sentinel and `*` as the mask |
| `sync-hang-adapter.mjs` | An adapter whose synchronous `redact` never returns for a text that holds its `contains` option; with no option, never returns |
| `plain-adapter.mjs` | An adapter that is a plain object and masks every digit |

## Rules

- Write every fixture fresh. Do not import documents, rows, templates or goldens from any
  existing corpus, private or public.
- No client names, ticket IDs or internal URLs.
- A fixture that must contain a character outside ASCII builds it from an escape in code,
  so no editor or formatter can change it.
