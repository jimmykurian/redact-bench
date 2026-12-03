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
| Phone | `(312) 555-0142` | Exchange 555, line 0100 to 0199: the range reserved for fiction |
| Facility | `Lakeshore Family Clinic` | Invented |
| Procedure code | `99213` | A decoy: a code in the right shape |
| Amount | `$184.00` | A decoy |
| Document id | `intake-000003`, `intake-000003.noisy` | The id shape of SPEC 9.6. Other fixtures use the same shape with another template or number (`letter-000001`, `intake-000002`, `statement-000004`) |
| Redactor name | `my-redactor`, version `0.3.1` | From the protocol example |
| Astral character | `U+1F600` | For offset tests; written as an escape in code |

To add a value, add it to `docs/SPEC.md` first, or produce it with the generator.

## What is here

| Path | What it is |
| --- | --- |
| `corpus-spec-example/` | Only the document of SPEC 5, in code point offsets, with `counts` and `digest` in its manifest |
| `corpus-handmade/` | Five documents declared in `utf16`, with no `counts` or `digest`: one that starts with an astral character, one with a discontinuous entity and two bare mentions, a clean and noisy pair (the noisy one is the SPEC 5 document), and one with no entities |
| `runs/spec-example-6-3/` | The spans of SPEC 6.3, as a run on `corpus-spec-example` |
| `runs/handmade-mixed/` | A run on `corpus-handmade` with an error line, a partial and a miss |
| `runs/handmade-all/` | A run on `corpus-handmade` that redacts every entity and nothing else |
| `invalid/<rule>/` | One small corpus per validation rule of SPEC 5, named after the rule it breaks |
| `goldens/` | The bytes `score` prints for those runs. `task test -- -u` rewrites them; nothing else may |

`task lint:schemas` validates everything here against `schemas/`, except `invalid/`.

## Rules

- Write every fixture fresh. Do not import documents, rows, templates or goldens from any
  existing corpus, private or public.
- No client names, ticket IDs or internal URLs.
- A fixture that must contain a character outside ASCII builds it from an escape in code,
  so no editor or formatter can change it.
