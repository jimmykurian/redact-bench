# 0026. Five more noise models, off by default, and `columns` may cut an entity into several spans

- Status: Accepted
- Date: 2026-12-31

## Context

Story [#15](https://github.com/jimmykurian/redact-bench/issues/15) asks for more noise
models: dropped and inserted spaces, case changes, lost diacritics, two-column
interleaving, and a real OCR pass. Four things about them are not settled by the pages as
they stand.

- **The output of `generate`.** Any model with a probability above 0 by default changes
  every noisy document, bumps `GENERATOR_VERSION`, and makes a corpus generated today
  incomparable with one generated yesterday from the same command.
- **Independence.** [0010](0010-noise-models-decide-on-the-clean-value.md) says a model
  decides on the clean value, and that no model may take away what a later one needs. The
  new models overlap with the old ones: `regroup` already moves the spaces of an
  identifier, and `confusable` can replace a letter whose case would change.
- **Discontinuous entities.** Two columns read straight across put a line of one column in
  the middle of a name that wraps in the other. The [corpus
  format](../../reference/corpus-format.md) and the scorer allow an entity several spans,
  and the generator has only ever written one.
- **The report.** `byNoise` always has the same five rows. Five more on every report would
  change every published `report.json` on the scoreboard to add rows of zeros.

## Decision

- Five models: `space-drop`, `space-insert`, `case`, `diacritics` and `columns`. The [noise
  models page](../../reference/noise-models.md) says what each changes, which entities it
  applies to, and how the spans move.
- They are off by default: their probability is 0 unless `--noise` sets it. The page
  suggests a rate for each. Each has its own stream, so turning one on moves no draw of
  another. `documents.jsonl` is the same as before for every command that worked before,
  and `GENERATOR_VERSION` stays as it is. The manifest records all nine probabilities.
- Eligibility follows 0010:
  - `space-drop` and `space-insert` leave alone the entities `regroup` applies to.
  - `space-insert` needs four letters or digits in a row, so two of them are still
    neighbors after `confusable` has merged two pairs.
  - A letter that `confusable` could replace does not count toward `case`.
  - `space-drop` never removes the space `space-insert` put in.
- `columns` is decided once per document, applied last, and may cut an entity, a decoy or
  a neutral span into several spans. None of them covers the other column's text. The
  break between the columns never falls inside a value, so the pieces are always read in
  the order of the value. It is
  recorded on every entity in the columns, cut or not, as `label-split` is recorded on
  every labeled entity of its block.
- `byNoise` in a report and in `compare` always has `none` and the four models that are on
  by default. A row for one of the five appears only when an entity of the corpus names
  it. `report.json` stays `format` 2.
- The OCR pass is not decided here. It needs a tool to render and to read, which is a
  decision of its own, and #53 brings its record.

## Consequences

- `us-medical-v1`, its published numbers and the existing pinned digests do not change, and
  the test that regenerates the frozen corpus still applies.
- Nobody meets the new models by accident, and a corpus that uses them has to say so. The
  guides have to show how to turn them on.
- A corpus with a new model in `noise` is refused by an older redact-bench, which does not
  know the name. The message says which names it knows.
- In TypeScript, the five rows of `Report["byNoise"]` and of the comparison are optional.
  Code that reads the existing rows does not change. The report schema gains the five keys,
  none of them required.
- With `columns`, a redactor that returns spans has to return two for a cut name, or one
  that also covers the text between, which costs it precision. That is the cost of the
  artifact, and `scoring.md` does not change.
- A third pinned corpus per profile, with every model on, holds the new output still.
- The work follows the story's subtasks: spacing (#50), case and diacritics (#51), columns
  (#52), then the OCR pass (#53).

## Alternatives

- **On by default, with a version bump.** Every new corpus would be harder in more ways,
  and closer to a bad scan. But the default command would stop reproducing the frozen
  corpus, and `us-medical-v1` and a freshly generated corpus would no longer measure the
  same thing. The defaults can change with `us-medical-v2`, once there are numbers to
  choose them by.
- **A switch that turns all of them on, such as `--noise all`.** Convenient, and one more
  thing to keep stable: its meaning would change with every model added.
- **All ten rows on every report.** Simpler to describe, but it changes every published
  report to say nothing, and makes `format` 3 of a report whose meaning did not change.
- **Drop the space between a label and its value too** (`SSN536-48-1297`). A real artifact,
  and it defeats a pattern that needs a word boundary. But it changes the text around an
  entity and not the value, and whether there is such a space depends on the layout and on
  `label-split`, not on the clean value. It could be a layout model of its own.
- **`columns` never cuts an entity.** Keeping each value whole would leave one span per
  entity, and lose the case that makes the artifact hard.
- **One span over the whole stretch of a cut entity.** It would make the other column's
  text part of the value: a redactor would have to cover it to score, and be right to.
- **Pick two blocks and interleave those.** A short block beside a long one leaves most
  lines untouched, so `noise` would name a model that changed nothing near the entity.
