# Noise models

The four models that turn a clean document into its noisy twin.

The clean variant has none. In the noisy variant each model is applied independently with
its probability, and every entity it touches records it in `noise`.

| Model | Kind | Applies to | Default |
|---|---|---|---|
| `label-split` | layout | every labeled entity of a field block | 0.30 per block |
| `linebreak` | character | entities with at least 6 significant characters | 0.12 per entity |
| `regroup` | character | `US_SSN`, `PHONE`, `CREDIT_CARD`, `ACCOUNT_NUMBER`, `MEMBER_ID`, `MEDICARE_MBI`, nine-digit `ZIP_CODE`, numeric `DATE_OF_BIRTH`; in `generic` also `US_DRIVERS_LICENSE`, `US_PASSPORT` and `BANK_ACCOUNT` | 0.25 per entity |
| `confusable` | character | any entity | 0.10 per entity |

`label-split` changes how a block of label and value fields is laid out, as OCR does to
forms and tables. One of three forms: the value on the line after its label; every label
of the block, then every value in the same order; or the value line before its label line.

`linebreak` breaks a value across two lines. At a hyphen the break follows it
(`536-48-`, newline, `1297`). At a space the newline replaces it (`Jane`, newline, `Doe`).
A value with neither gets a hyphen and a newline after at least three characters
(`XKP4829-`, newline, `13077`). The second line may start with up to four spaces.

`regroup` changes how digits are grouped. One of three forms: remove every separator
(`536481297`); remove them and insert one to three single spaces so the grouping differs
from the original (`45391488 0343 6467`); or swap each separator for another of space,
hyphen and period. A form that would leave the value unchanged is not chosen.

`confusable` replaces one or two characters of the value with what OCR commonly reads
instead: `0` and `O`, `1` and `l` or `I`, `5` and `S`, `8` and `B`, `2` and `Z` in either
direction; `rn` and `m`, `cl` and `d`, `vv` and `w` in either direction; `fi` and `fl` as
the ligatures U+FB01 and U+FB02; a hyphen as U+2013. `canonical` keeps the original value.
An entity with no character in that table is not eligible, and the probability applies to
the eligible ones. For an entity `regroup` applies to, a hyphen does not count toward
eligibility, because `regroup` may have removed it first.

`regroup` leaves `IP_ADDRESS` and `USERNAME` alone: their dots and underscores are part of
the value, not a grouping. Every other model applies to every profile's types alike.

Whether a model applies to an entity is read from its clean value, so no model's choice
depends on what another did. Character models are applied in the order regroup,
confusable, linebreak, and `noise` lists the models in the order label-split, regroup,
confusable, linebreak. Every edit
carries the spans of every entity, decoy and neutral span with it. A property test asserts
that after any sequence of models, each entity's span still covers exactly its value, and
no spans overlap.

`--noise label-split=0.5,linebreak=0` overrides probabilities; the manifest records all
four. `--no-noise` writes clean documents only, and the manifest records `"noise": {}`.
Without `--name`, the corpus is named after the profile and the seed, as in
`us-medical-dev`.
