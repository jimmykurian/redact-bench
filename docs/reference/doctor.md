# doctor

What `redact-bench doctor` checks before a redactor's numbers are trusted.

`doctor` checks a redactor before anyone trusts its numbers. It sends eight fixed probe
documents (plain ASCII, an astral character before an easy email and SSN, a combining
mark, CRLF line endings, an empty text, a 200 KB text, and two more with a split value)
and reports, one line per check, in words:

- the handshake, the declared name, version and offset unit, and the mode its results
  come in, as [`run.json`](reports.md) names it;
- every result is well formed, in range, and (in `redacted` or `masked` mode) alignable;
- offsets: when a returned span does not sit on a probe value under the declared unit but
  would under another, it says which unit the offsets look like;
- determinism: every probe is sent twice and must answer the same;
- latency: median and slowest probe.

A problem exits 1. A redactor that cannot start exits 2. doctor never judges recall.

`--format json` prints the same findings as one object: `format` (1), `verdict` (`PASS` or
`FAIL`), `redactor` (`name`, `version`, `offsets`, `mode`) and `checks`, one per line of
the text, each with `name` (`handshake`, `results`, `offsets`, `determinism`, `latency`),
`status` (`PASS`, `FAIL`, or `INFO` for a check that judges nothing) and `detail`, the
sentence the text shows.
