# Noise models

The models that turn a clean document into its noisy twin: four that are on by default, and
five that are off until `--noise` turns them on.

They imitate OCR in text. The [OCR pass](ocr.md) draws a page and reads it back, and records
`ocr` on what was misread; `--noise` does not take that name.

The clean variant has none. In the noisy variant each model is applied independently with
its probability, and every entity it touches records it in `noise`.

The five models under [Models that are off by default](#models-that-are-off-by-default) are
decided in
[0026](../architecture/decisions/0026-five-more-noise-models-off-by-default.md).

## Models that are on by default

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

## Models that are off by default

Their probability is 0 unless `--noise` sets it, so a corpus generated without naming them
is the same, byte for byte, as before they existed. The rate below is a suggestion.

| Model | Kind | Applies to | Suggested |
|---|---|---|---|
| `space-drop` | character | entities with a space in the value, except those `regroup` applies to | 0.10 per entity |
| `space-insert` | character | entities with at least four letters or digits in a row, except those `regroup` applies to | 0.10 per entity |
| `case` | character | entities with a letter that changes case and is in no match of the `confusable` table | 0.10 per entity |
| `diacritics` | character | entities with a letter that carries a diacritic | 0.50 per entity |
| `columns` | layout | every entity of a stretch of the document set in two columns | 0.20 per document |

`space-drop` removes one space of the value (`JaneDoe`, `418 AlderwickLane`). The span
gets one shorter.

`space-insert` puts one space between two letters or digits that stand next to each other
(`Jane D oe`, `jane.d oe@…`). The span gets one longer. An IPv4 address has no four digits
in a row, so it is never eligible.

Both leave alone the entities `regroup` applies to, because `regroup` already removes and
inserts the spaces of those. `space-drop` never removes the space `space-insert` put in, so
the two together never give back the value they started from.

`case` changes the case of the value in one of three forms: every letter upper case
(`JANE DOE`); every letter lower case (`jane doe`); or one letter in its other case
(`JanE Doe`). A form that would leave the value unchanged is not chosen. A letter whose
other case is more than one character, such as a ligature, stays as it is, so the span
keeps its length. A letter in a match of the `confusable` table does not count toward
eligibility, because `confusable` may have replaced it first.

`diacritics` writes every letter of the value that carries a diacritic as its base letter
(`Zoë Núñez` as `Zoe Nunez`): the value in Normalization Form D without its combining
marks, and `ø` and `Ø` as `o` and `O`, which have no decomposition. The span keeps its
length. Few entities are eligible, about one in twenty, which is why its suggested rate is
higher.

`columns` sets the document in two columns and reads it straight across, as a bad PDF
extraction does:

1. A table keeps the full width. Every stretch of blocks between tables that has at least
   three lines with text in the clean document is set in columns, and its empty lines are
   dropped.
2. Its lines are wrapped at spaces to at most 44 characters, without the spaces at either
   end of a line. A longer word keeps a line of its own.
3. The first half of the lines is the left column, and the rest is the right one. With an
   odd count the left has one more. The columns never part inside an entity, a decoy or a
   neutral span, because the end of the value would then be read before its start: the
   break moves to the nearest line end that cuts none and leaves at least two lines on the
   left and one on the right, the later one when two are as near.
4. The columns are read row by row, in one of two forms for the whole document: the left
   line, three spaces and the right line, on one line; or the left line, then the right
   line below it. A line with none beside it stands alone.

An entity that wraps from one line of its column to the next has a line of the other
column in the middle of it. It then has one span for each piece, in the order of the value,
and none of them covers the other column's text. Pieces with only white space between them
are one span. A decoy or a neutral span is cut the same way. Nothing but white space is
added or removed, so the pieces hold the significant characters of the value, in order.
For example, with a narrower column:

```
Dear Ms. Doe, we    your new card. It
wrote to Jane       should arrive by
Doe about           Friday.
```

Read across, `Jane` and `Doe` in the letter's second mention are two spans of one entity,
with `should arrive by` between them. A redactor has to cover both to redact it
([scoring](scoring.md)). `columns` is recorded on every entity of a stretch set in columns,
cut or not, because the text around each one has changed.

## Order and independence

Whether a model applies to an entity is read from its clean value, so no model's choice
depends on what another did. `label-split` is applied as the document is laid out. The
character models follow, in the order regroup, confusable, diacritics, case, space-insert,
space-drop, linebreak. `columns` is last, because it is the only one that can cut an entity
in pieces. `noise` lists the models in that same order: label-split, regroup, confusable,
diacritics, case, space-insert, space-drop, linebreak, columns.

Every edit carries the spans of every entity, decoy and neutral span with it. A property
test asserts that after any sequence of models, each entity's spans still cover exactly its
value, and no spans overlap.

## Setting the probabilities

`--noise label-split=0.5,linebreak=0` overrides probabilities, and
`--noise columns=0.2,case=0.1` turns on two of the models that are off. The manifest records
all nine; one written before the last five existed records four. `--no-noise` writes clean
documents only, and the manifest records `"noise": {}`.
Without `--name`, the corpus is named after the profile and the seed, as in
`us-medical-dev`.
