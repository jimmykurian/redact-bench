# Generator

What `redact-bench generate` writes: the profile, the templates, the values, and the rules
that make the same seed give the same bytes. The noise models have
[their own page](noise-models.md).

## Profiles

`--profile` picks one of two:

- `us-medical`, the default: billing statements, registration forms, referral letters and
  insurance cards. It is the profile of the frozen corpus.
- `generic`: letters, application forms and support tickets with everyday PII, so that a
  redactor can be scored outside healthcare ([below](#profile-generic)). Both profiles
  are set in the United States.

Any other value exits 2 with `"<value>" is not a profile. The profiles are "generic" and
"us-medical".` The manifest records the profile, and a corpus without `--name` is named
after it and the seed, as in `generic-7`. An empty `--name` exits 2.

`generic` is decided in
[0025](../architecture/decisions/0025-the-generic-profile-shares-the-type-names-and-adds-five.md).

Every template of either profile has at least three layout variants and at least four
label variants per field (`DOB`, `Date of Birth`, `D.O.B.`, `Birth Date`), chosen by the
PRNG, because many redactors key on labels.

## Profile `us-medical`

Four templates. Base document `i` uses template `i mod 4` in the order
below.

| Template | What it is | Must contain |
|---|---|---|
| `statement` | a patient billing statement | facility block; patient block; account and insurance fields; a table of service lines with codes and amounts; totals; a payment stub that repeats the name, address and account number, with a card number field in about a third |
| `intake` | a registration form | name, date of birth, SSN, address, two phones, email, emergency contact, insurance member, Medicare number in about a quarter |
| `letter` | a referral letter, in prose | letterhead; a reference line with name, date of birth and record number; at least three later mentions of the patient by title and family name, given name, or family name alone; a phone number; diagnosis codes |
| `card` | the text of an insurance card | payer; member name, often as `LAST, FIRST`; member id; group; pharmacy plan codes; copay amounts; a Medicare variant with the Medicare number |

An appearance of a value next to a label that names it is a `labeled` mention; every other
appearance (prose, a payment stub, a second mention) is `bare`. Mentions of one value
share a `ref`. Recall on `bare` person mentions is the measure of name propagation.

Service descriptions and letter prose are written fresh and kept generic. Codes are random
strings in the right shape, not entries copied from a code set.

The values of one document agree with each other. A statement's services are dated 7 to 90
days before the statement, the earliest first, and payment is due a month after it. A
card's copays rise from primary care to a specialist to the emergency room. A facility's
address has a suite where a home's has an apartment or a unit.

`--docs N` is the number of base documents. Each is written as a clean and a noisy
document, so the corpus has 2N documents, or N with `--no-noise`.

### Entity types and values

Values are random, valid under the strictest common validator for their type, and never a
well-known sample value.

| Type | Value rule |
|---|---|
| `PERSON` | Given and family names from lists in this repo (at least 150 each, mixed origins, some with hyphens, apostrophes, particles and diacritics). Forms: `First Last`, `First M. Last`, `LAST, FIRST M`, `Last, First`. Titles are outside the span |
| `DATE_OF_BIRTH` | 1930 to 2020, as `MM/DD/YYYY`, `M/D/YY`, `YYYY-MM-DD`, `Month D, YYYY` or `DD-MON-YYYY` |
| `STREET_ADDRESS` | number, invented street name, suffix, optional unit; or a PO box |
| `CITY` | from a list of real city and state pairs; the state stays plain text |
| `ZIP_CODE` | five digits in the state's range, sometimes with four more |
| `PHONE` | a real area code, exchange 555, line 0100 to 0199 (the range reserved for fiction), in five common formats |
| `EMAIL` | local part from the person's name; domain from a list of invented names in this repo on common TLDs. Never a reserved example domain: OpenRedaction 2.0.2 skips `example.com` addresses, which would score a corpus habit instead of a redactor. Never a real mailbox provider |
| `US_SSN` | area 001 to 899 except 666, group 01 to 99, serial 0001 to 9999; dashed, spaced or plain. Never 078-05-1120, 219-09-9999, 123-45-6789, or one repeated digit |
| `CREDIT_CARD` | Luhn-valid, with a Visa, Mastercard, Discover or American Express prefix and that brand's length and grouping |
| `MRN` | one of several facility schemes: 7 to 10 digits, or letters then digits |
| `ACCOUNT_NUMBER` | 8 to 12 digits, sometimes in hyphenated groups |
| `MEMBER_ID` | one of several payer schemes: three letters and nine digits, 9 to 12 digits, or a letter and eight digits, sometimes with a two-digit suffix |
| `MEDICARE_MBI` | eleven characters in the CMS format: positions 1, 4, 7, 10 and 11 are digits (position 1 is not 0), positions 2, 5, 8 and 9 are letters, positions 3 and 6 are either; the letters S, L, O, I, B and Z never appear. Shown plain or as 4-3-4 with hyphens. Never CMS's sample, 1EG4-TE5-MK73 |

Every value generator has a validator beside it, and a property test that the generator's
output always passes it. If a pinned redactor turns out to reject a whole class of values
for looking reserved or test-like, record a decision and change the rule, as the email
rule already does.

### Neutral spans and decoys

Neutral, because policies differ: `facility-name`, `facility-address`, `facility-phone`,
`provider-name`, `provider-npi` (ten digits starting with 1 or 2, Luhn-valid behind the
prefix 80840), `payer-name`, `tax-id`, `group-number`, `claim-number`, and `date`
(service, statement, due and coverage dates). v0.1 scores what every policy agrees on.

Decoys, which must survive: `procedure-code` (five digits, or a letter and four digits),
`diagnosis-code` (the ICD-10 shape, such as `E11.9`), `amount`, and `plan-code` (pharmacy
BIN, PCN and group codes on cards).

## Profile `generic`

Three templates. Base document `i` uses template `i mod 3` in the order below. The
companies, products and prose are invented and written fresh for this profile.

| Template | What it is | Must contain |
|---|---|---|
| `letter` | a letter from a company to a customer, in prose: a bank, a utility, a landlord or an insurer | letterhead; the customer's name and address block; a reference line with the customer's account number; at least three later mentions of the customer by title and family name, given name, or family name alone; a phone number; amounts and dates |
| `form` | an application: renting a home, a job, or opening an account | name, date of birth, SSN, address, a phone, email; a driver's license number in about half and a passport number in about a third; an employer; a bank account with its routing number in about half; a reference person with a name and phone |
| `ticket` | a support ticket: the customer's message, an agent's reply and the customer's answer | a header with the ticket number, the customer's name, email and username; an order number and product codes; a sign-in log line with an IP address and a time; the agent's name; the customer's given name in the agent's reply; a card or account number pasted into a message in about a third; an error code and an app build number |

A ticket mentions the customer bare more often than a form does: the header is labeled,
the greeting and the sign-off are not.

### Entity types and values in `generic`

`generic` plants fifteen types. Ten are `us-medical` types with the same name and the same
value rule, so a redactor's numbers for a type mean the same thing in both profiles:
`PERSON`, `DATE_OF_BIRTH`, `STREET_ADDRESS`, `CITY`, `ZIP_CODE`, `PHONE`, `EMAIL`,
`US_SSN`, `CREDIT_CARD` and `ACCOUNT_NUMBER`. Here `ACCOUNT_NUMBER` is the customer's
account with the company that wrote the document. Five are new:

| Type | Value rule |
|---|---|
| `IP_ADDRESS` | IPv4 in dotted decimal, or in about one in five IPv6 in compressed form. Public unicast only: never a private, loopback, link-local, shared, benchmarking, multicast or reserved address or any other block of the IANA special-purpose registries, and never a documentation range (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`, `2001:db8::/32`, `3fff::/20`), which a redactor may skip as test-like, as OpenRedaction does `example.com`. Never a well-known public resolver such as `1.1.1.1` or `8.8.8.8`. An IPv4 address never ends in 0 or 255. An IPv6 address is in a block the regional registries allocate from, written as RFC 5952 compresses it |
| `US_DRIVERS_LICENSE` | one of several state-style schemes: a letter and 7 digits; 9 digits; a letter and 12 digits, plain or as `A999-999-99-999-9`; two letters and 6 digits. Never `123456789` or one repeated digit. The issuing state is plain text beside it |
| `US_PASSPORT` | 9 digits, or a letter and 8 digits. Never `123456789` or one repeated digit |
| `BANK_ACCOUNT` | 8 to 17 digits, plain, beside its routing number. Never one repeated digit |
| `USERNAME` | 4 to 20 lowercase letters, digits, dots and underscores, starting with a letter: from the person's name (`jdoe`, `jane.doe84`, `doe_j`) or from two invented words and two digits. An `@` before it is outside the span |

Each new type has a validator and a property test, as every value generator does.

### Neutral spans and decoys in `generic`

Neutral: `company-name`, `company-address`, `company-phone`, `agent-name` (the support
agent who signs the reply), `employer-name`, `routing-number` (nine digits with a Federal
Reserve prefix that pass the ABA checksum, a bank's number and not a person's), and `date`
(letter, signature and sign-in times).

Decoys, which must survive: `ticket-number` (`#` and six or seven digits),
`order-number` (two or three letters and two groups of four letters and digits, such as
`KX-4F9Q-22T1`), `product-code` (three letters and four or five digits, sometimes with a
two-letter variant, such as `HDL-20418-BK`), `error-code` (a subsystem and three digits,
such as `SYNC-504`, or `E` and four digits), `build-number` (four dotted numbers, each at
most 255, such as `10.4.2.118`, shaped like an IPv4 address on purpose), and `amount`.

## Determinism

- `--seed` is a required string. The same seed, profile, document count and noise
  settings give the same bytes on every supported OS and Node version.
- Randomness comes from a small PRNG in `src/corpus/` (for example sfc32 or
  xoshiro128**), seeded from a hash of a stream key. Each base document has one stream for
  content, shared by both variants, so the clean and the noisy rendering agree on every
  value, label and layout choice. Layout noise has its own stream per base document, and
  each character model its own stream per entity.
- The seed hash is a small non-cryptographic hash written in `src/corpus/`, wide enough to
  fill the PRNG state and taken over the UTF-8 bytes of the key. A stream key is a string
  in one documented format, built from the seed, the profile, the base document index and
  the stream's name (and the entity id for a character model): the JSON array
  `["<seed>","<profile>",<index>,"<stream>"]`, with the entity id as a fifth item, where
  the index counts base documents from 0 and the streams are `content`, `layout`,
  `regroup`, `confusable` and `linebreak`, and one named after each of the
  [models that are off by default](noise-models.md#models-that-are-off-by-default).
  The hash and the key format are part of the
  generator's output: changing either bumps `GENERATOR_VERSION`.
- The digest is SHA-256 from `node:crypto`, computed outside `domain` and `corpus`
  (`redact-bench/browser` has [one of its own](api.md#in-a-browser), with the same result). The
  generator returns documents and counts, a serializer in `domain` fixes the bytes of
  `documents.jsonl`, and the generate use case stamps the digest through a port.
- `GENERATOR_VERSION` is an integer in the manifest. Any change to generator output bumps
  it. Adding a profile changes no other profile's output and does not bump it, and neither
  does adding a noise model that is off by default. Tests pin
  the digest of three small corpora per profile (`--seed pin-a --docs 8`,
  `--seed pin-b --docs 8 --no-noise`, and `--seed pin-c --docs 8` with every noise model at
  0.5, each with `--profile`), and they run on Linux, macOS and Windows.
- The generator writes only characters whose Unicode properties are the same in every
  supported Node version.

## Guarantees

Every generated corpus passes the validation of the [corpus format](corpus-format.md),
and also: LF line endings only; no
character from U+E000 to U+F8FF; both variants of a base share entity ids and `canonical`
values; every entity of a clean document has an empty `noise`; document ids are
`<template>-<six digits>.<variant>`; all text is in Unicode Normalization Form C. The
vocabulary lists are stored in NFC, and a test asserts it.

## Frozen corpora

`us-medical-v1` is `--profile us-medical --seed 1 --docs 500` with default noise, generated
once, committed under `corpora/us-medical-v1/` and shipped in the package.
`--corpus us-medical-v1` resolves to it; any other value is a directory path. A frozen
corpus is an artifact: it never changes. When the generator moves on, the next frozen
corpus is `us-medical-v2`, and v1 stays.

It was written by `redact-bench generate --seed 1 --docs 500 --name us-medical-v1 --out
corpora/us-medical-v1`, at generator version 2: 1000 documents, 8394 entities, digest
`sha256:48fc85cd361bf0047e9faafeabdf24d396e0ff97a573745db839ff9a9238c40a`. A test pins
that digest beside the manifest, so that changing both together still fails. While the
generator is at the version that wrote it, another test checks that the same seed still
gives the same bytes.
