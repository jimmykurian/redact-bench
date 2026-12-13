# Label maps and label agreement

Whether a redactor names what it finds: label maps, the label-agreement metric, the report
fields it adds, and where they appear.

Decided in [0023](../architecture/decisions/0023-label-agreement-is-reported-beside-recall-and-never-gated.md).
The pages it touches point here: [scoring](scoring.md), [reports](reports.md),
[gate](gate.md), [redactors](redactors.md) and the [API](api.md).

## What it measures

A redactor in `spans` mode may give each span a `label`. Label agreement asks one question of every entity the redactor found: did
it call it what it is? It is reported beside recall. It never changes recall, any row,
or the gate.

## Label maps

A label map takes a redactor's label to the corpus types it can mean:

```json
{ "NAME": "PERSON", "LOCATION": ["STREET_ADDRESS", "CITY", "ZIP_CODE"], "IP_ADDRESS": [] }
```

A value is one type or a list of types. An empty list says the label is known and means
no type of the corpus. A span's label resolves like this:

1. A label the map lists resolves to its types.
2. Otherwise, a label that is exactly a type of the corpus resolves to that type. A
   redactor that already labels with the corpus's names needs no map.
3. Otherwise, the label is unknown. A span with no label is unlabeled.

Where the map comes from, in order:

- `labels` in the config ([gate](gate.md)), or `ScoreOptions.labels` in the
  [API](api.md). Its entries are laid over the built-in map entry by entry, and a config
  entry wins.
- The built-in map of the run's redactor, when `run.json` says `kind` is `builtin`. Only
  the built-ins that give labels have one.
- Neither: only rule 2 applies.

The report records which applied: `config` when the config or the API gave a map,
otherwise `builtin` when a built-in map applied, otherwise `none`.

A config map whose value names a type that no entity of the corpus has exits 2. The
message names the label and the type and lists the corpus's types, as `--types` does
([0007](../architecture/decisions/0007-score-refuses-a-type-the-corpus-does-not-have.md)).
A built-in map is written for the generator's profiles, `us-medical` and `generic`, and
names their types. Each entry loses the types that no entity of the corpus has. What an
entry left with none means depends on the corpus
([0025](../architecture/decisions/0025-the-generic-profile-shares-the-type-names-and-adds-five.md),
proposed):

- On a generated corpus, one whose manifest has `generator`, it maps to `[]`. The label is
  known and means none of this corpus's types, so an entity it lands on is `wrong`. A
  `us-medical` corpus has no `IP_ADDRESS`, and `IP_ADDRESS` from `presidio` there is
  `wrong`, as it was before the type existed.
- On any other corpus, the entry is left out, so the label is unknown there and named in
  the note on the terminal. A hand-made corpus may call a type something else, and the
  map's word for it is then no evidence either way.

An entry that maps to `[]` stays known on every corpus.

### The built-in maps

Every built-in map lists every label its library can return, from the library's source at
the version the adapter is written against. An entry maps to more than one type only when
the library's own documentation gives the label that range. Four rules decide the rest:

- A label means what its library says it is. A country in the label does not matter to a
  type that names no country: `PHONE_UK` is a phone number, `POSTCODE_UK` is a ZIP code,
  and `BANK_ACCOUNT_UK` and an IBAN are bank accounts.
- A broader label means every corpus type inside it. A date (`DATE`, `DATE_TIME`) means
  `DATE_OF_BIRTH`, the corpus's only date type.
- A label for the account a customer holds with a business means `ACCOUNT_NUMBER`,
  whatever the business: a hospital, a phone company, a utility, a lender, a broker or a
  homeowners' association. A label for the name a person signs in or posts under on a
  service means `USERNAME`, whatever the service. A numeric user id is not a username.
- Another kind of identifier is not the type, whatever its shape. A bank account, which
  money moves into and out of by its routing number, sort code or IBAN, is not
  `ACCOUNT_NUMBER`, a property tax account belongs to a property, another country's
  Medicare number is not an MBI, another country's passport or driving license is not a
  `US_PASSPORT` or a `US_DRIVERS_LICENSE`, an NPI belongs to a provider, and a routing
  number belongs to a bank. Such a label maps to `[]`, and an entity it lands on is
  `wrong`.

`openredaction`, against `@openredaction/core` 2.0.2: the 575 types of its `allPatterns`,
which are the only labels `detect` gives under the options the adapter allows. A test
checks this list against the pinned library.

| Label | Types |
|---|---|
| `NAME` | `PERSON` |
| `DATE_OF_BIRTH`, `DATE` | `DATE_OF_BIRTH` |
| `ADDRESS_STREET`, `ADDRESS_PO_BOX` | `STREET_ADDRESS` |
| `ZIP_CODE_US`, `POSTCODE_UK` | `ZIP_CODE` |
| `PHONE_US`, `PHONE_UK`, `PHONE_UK_MOBILE`, `PHONE_INTERNATIONAL`, `PHONE_LINE_NUMBER` | `PHONE` |
| `EMAIL` | `EMAIL` |
| `SSN` | `US_SSN` |
| `CREDIT_CARD` | `CREDIT_CARD` |
| `MEDICAL_RECORD_NUMBER`, `PATIENT_ID` | `MRN` |
| `HOSPITAL_ACCOUNT` | `ACCOUNT_NUMBER` |
| `HEALTH_PLAN_NUMBER` ("health plan beneficiary/member numbers") | `MEMBER_ID`, `MEDICARE_MBI` |
| `POLICY_HOLDER_ID` | `MEMBER_ID` |
| `IPV4`, `IPV6` | `IP_ADDRESS` |
| `DRIVING_LICENSE_US` | `US_DRIVERS_LICENSE` |
| `PASSPORT_US` | `US_PASSPORT` |
| `BANK_ACCOUNT_UK`, `UK_BANK_ACCOUNT_IBAN`, `UK_SORT_CODE_ACCOUNT`, `IBAN`, `CLABE` | `BANK_ACCOUNT` |
| `USERNAME`, `SOCIAL_MEDIA_HANDLE`, `INSTAGRAM_USERNAME`, `TIKTOK_USERNAME`, `REDDIT_USERNAME`, `TWITCH_USERNAME`, `XBOX_GAMERTAG` | `USERNAME` |
| `TELECOMS_ACCOUNT_NUMBER`, `UTILITY_BILL_ACCOUNT`, `LOAN_ACCOUNT`, `MORTGAGE_LOAN_NUMBER`, `INVESTMENT_ACCOUNT`, `TRADING_ACCOUNT`, `RETIREMENT_ACCOUNT`, `HOA_ACCOUNT_NUMBER` | `ACCOUNT_NUMBER` |
| the other 531 | none: `[]` |

No `openredaction` label means `CITY`. The rows from `IPV4` down are for `generic`, as
proposed in 0025. None of them changes a number on `us-medical-v1`: that corpus has no
entity of the five new types they name, and in its published runs no label of the last
row lands on an `ACCOUNT_NUMBER`.

`presidio`, against the analyzer 2.2.362: the 63 entities of its predefined recognizers,
enabled or not, and the ones its spaCy labels become (`supported_entities.md` and
`conf/default.yaml` at that tag).

| Label | Types |
|---|---|
| `PERSON` | `PERSON` |
| `LOCATION` (cities, and through spaCy's `FAC`, buildings and roads) | `CITY`, `STREET_ADDRESS` |
| `DATE_TIME` | `DATE_OF_BIRTH` |
| `UK_POSTCODE` | `ZIP_CODE` |
| `PHONE_NUMBER` | `PHONE` |
| `EMAIL_ADDRESS` | `EMAIL` |
| `US_SSN` | `US_SSN` |
| `CREDIT_CARD` | `CREDIT_CARD` |
| `US_MBI` | `MEDICARE_MBI` |
| `IP_ADDRESS` | `IP_ADDRESS` |
| `US_DRIVER_LICENSE` | `US_DRIVERS_LICENSE` |
| `US_PASSPORT` | `US_PASSPORT` |
| `US_BANK_NUMBER`, `IBAN_CODE` | `BANK_ACCOUNT` |
| the other 49 | none: `[]` |

No `presidio` label means `MRN`, `ACCOUNT_NUMBER`, `MEMBER_ID` or `USERNAME`. The rows
from `IP_ADDRESS` down are for `generic`, as proposed in 0025.

`regex-baseline` labels each span with its pattern's name. Its spans and recall are the
same as before.

| Label | Types |
|---|---|
| `EMAIL` | `EMAIL` |
| `PHONE` | `PHONE` |
| `SSN` | `US_SSN` |
| `CARD` | `CREDIT_CARD` |
| `DATE` | `DATE_OF_BIRTH` |
| `ZIP` | `ZIP_CODE` |

`noop`, `redact-all` and `redactpii` give no labels and have no map. `redactpii` answers
in `redacted` mode, so every entity it finds is unlabeled.

## Per entity

Label agreement reads the predicted spans as the redactor gave them, after conversion to
code points. An in-scope entity is found when its outcome is `redacted` or `partial`.
For a found entity, its covering spans are the spans that cover at least one of its
significant positions. Among them, the known spans are those whose label resolves to a
list of types (an empty list included). Its label outcome is:

- `right`: it has at least one known span, and every known span's types include the
  entity's type.
- `wrong`: it has at least one known span, and some known span's types do not include the
  entity's type.
- `unlabeled`: it has no known span. Its covering spans have no label, or an unknown one.

A redactor that gives one stretch two different labels is `wrong` on it, so labelling
everything with every type can't score well. An unknown label is never counted against
an entity. It is counted on its own, below, so the map can be fixed.

## Aggregates

Counted over every document, in the same pass as recall:

| Field | Definition |
|---|---|
| `found` | in-scope entities with outcome `redacted` or `partial` |
| `right`, `wrong`, `unlabeled` | found entities with that label outcome; they add up to `found` |
| `agreement` | right / (right + wrong); `null` when both are 0 |
| `unknownSpans` | predicted spans whose label is unknown, in every document, counted as the redactor gave them |

`agreement` leaves out unlabeled entities, so a redactor that gives no labels gets
`null`, not 0. `unlabeled` sits beside it so that the share is never hidden. Rounding and
`null` follow [scoring](scoring.md#aggregates).

## Worked example

The document of the [corpus format](corpus-format.md) and the spans of the
[scoring example](scoring.md#worked-example): `[0, 23)` with no label, `[33, 45)` labeled
`NAME`, `[47, 54)` labeled `SSN` and `[89, 94)` labeled `ZIP`. e1 and e2 are found and
e3 is missed, so `found` is 2. Under three maps from the config:

| Map | e1 (PERSON) | e2 (US_SSN) | right, wrong, unlabeled | `agreement` | `unknownSpans` |
|---|---|---|---|---|---|
| none | unlabeled: `NAME` is unknown | unlabeled: `SSN` is unknown | 0, 0, 2 | `null` | 3 |
| `{"NAME": "PERSON", "SSN": "US_SSN", "ZIP": []}` | right | right | 2, 0, 0 | 1 | 0 |
| `{"NAME": "PERSON", "SSN": ["CREDIT_CARD"]}` | right | wrong | 1, 1, 0 | 0.5 | 1 |

The decoy under `[89, 94)` is not an entity, so its label counts only in `unknownSpans`,
and only while the map does not list `ZIP`. The map names only types this corpus has:
`ZIP_CODE` or `PHONE` would exit 2 here.
Recall is 0.3333 under all three. This example becomes a test.

## Invariants

Property tests, beside the [scoring invariants](scoring.md#invariants), which say nothing
about labels:

1. Recall, every row of every breakdown, `leaks` and the gate are the same with any
   labels and any map.
2. Splitting a span into pieces with the same label, merging touching spans with the same
   label, or repeating a span changes neither the label outcome of any entity nor
   `agreement`. `unknownSpans` counts spans as given, so it can change.
3. Renaming labels consistently, in the spans and in the map, changes nothing.
4. Without labels, every found entity is `unlabeled`, and `agreement` is `null`.

## In the report

`report.json` becomes `format` 2. Two keys are added, and everything else stays where it
is:

```
  "byType": { "US_SSN": { ROW, "byMention": { ... },
    "labels": { "found": 0, "right": 0, "wrong": 0, "unlabeled": 0, "agreement": 0 } } },
  ...
  "pairs": { ... },
  "labels": { "map": "builtin", "found": 0, "right": 0, "wrong": 0, "unlabeled": 0,
    "agreement": 0, "unknownSpans": 0 },
  "gate": { ... },
```

`labels` is always present, between `pairs` and `gate`, and so is each type's `labels`,
after its `byMention`. `map` is `config`, `builtin` or `none`. `baseline --report` reads
recall only, and accepts a report of `format` 1 or 2.

Text, after `errors:`:

```
label map: config
label agreement: 50.0% (1 of 2 found entities with a known label)
found with no known label: 0
spans with an unknown label: 1
```

and each `type` line ends `; label agreement 100.0% (1 of 1)`, or
`; label agreement none (0 of 0)`.

Markdown gets the same three rows at the end of the metric table, after `Errors`, and the
map in words:

```
| Label agreement | 50.0% (1 of 2 found entities with a known label; map from the config) |
| Found with no known label | 0 |
| Spans with an unknown label | 1 |
```

and a last column in `### By type`, `Label agreement`, with `100.0% (1 of 1)` or
`none (0 of 0)`. The map is said as `map from the config`, `built-in map` or `no map`.

`compare` is unchanged. The [scoreboard](scoreboard.md) page gets a `Label agreement`
column after `Precision`. The README's short table does not.

## Unknown labels on the terminal

A label is the redactor's own word, so it stays out of the report, as a redactor's error
message does ([0008](../architecture/decisions/0008-a-redactors-own-words-stay-out-of-the-run-files.md)).
When `unknownSpans` is more than 0, `score` and `bench` print one note on stderr after the
report. It names up to ten unknown labels, most spans first and then by name, each with
its count, and says how many more there are:

```
note: 1 span has a label the label map does not know: ZIP (1). Map it under "labels" in the config to count it.
note: 14 spans have labels the label map does not know: FAX (9), PAGER (5). Map them under "labels" in the config to count them.
```

Past ten labels, the list ends `and 3 more`, with the number of labels left out. A control
or format character in a label, such as a line break or an escape sequence, is shown as
its code point, `\u{1b}`, so the note stays one printable line.

`explain` already prints every span's label, and still does.

## Out of scope

- Gating on `agreement`. Recall alone gates, until a separate decision says otherwise.
- A label column in `compare`.
- Which wrong type a redactor gave: a confusion table by type.
- Agreement by variant, noise model or mention.
- A command-line flag for the map. The config and the API take it.
