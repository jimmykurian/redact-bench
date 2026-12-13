# 0025. The generic profile shares the type names and adds five, and a built-in label map keeps a label known on a generated corpus

- Status: Accepted
- Date: 2026-12-12

## Context

Story [#14](https://github.com/jimmykurian/redact-bench/issues/14) asks for a `generic`
profile beside `us-medical`: letters, forms and support tickets with everyday PII, so
that a redactor can be scored outside healthcare. Three things about it are not settled
by the pages as they stand.

- **The types.** A redactor outside healthcare meets identifiers that `us-medical` never
  plants: IP addresses, driver's licenses, passports, bank accounts and usernames. Both
  libraries behind the built-in redactors detect the first four, and OpenRedaction
  detects usernames too.
- **The built-in label maps.** They are written for `us-medical`, and the
  [labels page](../../reference/labels.md) leaves out an entry whose types the corpus
  lacks, so its label is unknown there. Today `IP_ADDRESS`, `US_DRIVER_LICENSE`,
  `US_PASSPORT` and `US_BANK_NUMBER` from `presidio` map to `[]`: on `us-medical` an
  entity they land on is `wrong`. If those entries named the new types, `us-medical`
  would lack the types, the entries would be left out, and the same spans would become
  unknown, which is never counted against an entity. Adding a profile would raise label
  agreement on `us-medical` with nothing about the redactor changed. That is a scoring
  rule weakened by accident.
- **The generator version.** `GENERATOR_VERSION` is bumped by any change to generator
  output, and the frozen corpus test reads it.

## Decision

- `generic` is a second profile, set in the United States like `us-medical`, with three
  templates (`letter`, `form`, `ticket`) and fifteen entity types. Ten are `us-medical`
  types, with the same names and value rules. Five are new: `IP_ADDRESS`,
  `US_DRIVERS_LICENSE`, `US_PASSPORT`, `BANK_ACCOUNT` and `USERNAME`. The
  [generator page](../../reference/generator.md#profile-generic) gives the templates,
  the value rules, the neutral spans and the decoys.
- A type that names a country (`US_SSN`, `US_PASSPORT`, `US_DRIVERS_LICENSE`,
  `MEDICARE_MBI`) takes only its own country's labels. A type that names none (`PHONE`,
  `ZIP_CODE`, `BANK_ACCOUNT`, `IP_ADDRESS`) takes a label for any country.
- The built-in maps gain entries for the new types. Each entry loses the types that no
  entity of the corpus has, as now. What an entry left with no type means now depends on
  the corpus:
  - On a generated corpus, one whose manifest has `generator`, it maps to `[]`: the
    label is known, and means none of this corpus's types. The generator's profiles use
    the maps' names for their types, so a label that names a type the corpus lacks is
    still a claim about what the span is, and the claim is wrong.
  - On any other corpus, it is left out, as now. A hand-made corpus may call a type
    something else, and the map's word for it is no evidence either way.

  On `us-medical-v1`, every type of the profile has entities, so a label for a new type
  still maps to `[]` there.
- `ACCOUNT_NUMBER` is the account a customer holds with a business, whatever the business,
  in both profiles. The account labels OpenRedaction gives for other trades (a phone
  company, a utility, a lender, a broker, a homeowners' association) map to it, where
  today they map to `[]`. In the published `us-medical-v1` runs, none of them lands on an
  `ACCOUNT_NUMBER`, so every published number stays the same, and the scoreboard check
  holds it there.
- Adding `generic` changes no `us-medical` output and does not bump
  `GENERATOR_VERSION`. A later change to either profile's output bumps it. The stream key
  carries the profile's name, so the two profiles never share a stream. Two small
  `generic` corpora get pinned digests, as `us-medical`'s do.
- `--profile` takes `us-medical`, still the default, or `generic`.

## Consequences

- The [generator](../../reference/generator.md), [labels](../../reference/labels.md),
  [noise models](../../reference/noise-models.md) and [CLI](../../reference/cli.md)
  pages say this now, marked as proposed.
- A generated `us-medical` corpus small enough to lack a type, such as one with no
  `MEDICARE_MBI`, sees that type's labels as `wrong` where they were unknown. That is
  stricter, never kinder, and the frozen corpus has every type.
- The two built-in maps were checked against the pinned libraries' sources, all 575 and
  63 labels, for every label that means one of the new types or a customer's account:
  each row is the library's own meaning of the label, as the existing rows are. A test
  already checks that the map lists every label of the library.
- The work follows the story's subtasks: the value generators and vocabulary (#45), the
  templates (#46), the profile in `generate` with its pinned digests (#47), and the
  guides and a hand-checked golden corpus (#48). A frozen `generic` corpus and a
  scoreboard for it are out of scope, as the story says.
- `scoring.md` and the report formats do not change: a type is a string, and every
  breakdown already lists the types a corpus has.

## Alternatives

- **New names for the shared types, such as `CUSTOMER_ACCOUNT`.** Each profile would be
  self-contained, but a redactor's `PHONE` recall would be two numbers that mean the same
  thing, and every built-in map would need the names twice.
- **A built-in map per profile.** It would keep the rule as it is, but each library's
  575 or 63 labels would be listed once per profile, and a label's meaning, which comes
  from its library, would be written down twice and could drift.
- **Leave the rule as it is and accept the change on `us-medical`.** It turns spans that
  are `wrong` today into unknown spans, which raises label agreement for `presidio` and
  `openredaction` with no change to either. The rules forbid weakening a scoring rule to
  make a redactor look better.
- **IPs from the documentation ranges, as phones use 555.** A documentation range is the
  IP form of `example.com`, which OpenRedaction 2.0.2 skips. The email rule already
  records that lesson. An IP address alone names no person, so a random public one is
  synthetic enough.
- **A fourth template: an order confirmation.** It would plant the same types as a form,
  with a masked card. The story names letters, forms and tickets, and a masked card is a
  policy question (is `ending in 4242` a card number?) that the profile does not need to
  answer.
