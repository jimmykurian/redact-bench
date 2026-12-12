# Scoreboard rules

The rules the published scoreboard follows.

The scoreboard is `docs/scoreboard/us-medical-v1.md`, with each row's `report.json` beside
it, produced by `task scoreboard` and never edited by hand.

- Rows: `noop`, `redact-all`, `regex-baseline`, `openredaction` with defaults and with
  `preset=hipaa`, `redactpii` with defaults and with `aggressive=true`, and `presidio`
  with defaults.
- Every row states the library version, the options, the corpus name and digest, and the
  exact command that reproduces it.
- A library runs with its documented defaults unless the row says otherwise. Its
  maintainers are invited, in the page itself, to send a better configuration as a pull
  request.
- `task scoreboard:check` regenerates every row except `presidio` and fails when the
  committed files differ. A dependency bump that changes a library's score therefore has
  to regenerate the scoreboard in the same pull request. The `presidio` row comes from
  the on-demand adapters workflow and carries its image tag and date.
- The table has a `Label agreement` column after `Precision`
  ([labels](labels.md)); the README's short table does not.
- The page repeats the limits from [the README](../../README.md#limits), and says how to run the same comparison on a
  fresh seed.

Each row's report is `docs/scoreboard/us-medical-v1/<row>.report.json`: the file its
command writes, unchanged. `task scoreboard` also rewrites the block of `README.md`
between the two scoreboard markers, which holds the opening example and a short table,
and `task scoreboard:check` covers the reports, the page and that block. The `presidio`
row is `presidio.report.json` with `presidio.row.json` beside it, which holds the image,
its digest and the date. `task scoreboard:presidio` writes both in the adapters workflow
and uploads them; committing them is a step a person takes, after which `task scoreboard`
puts the row on the page.
