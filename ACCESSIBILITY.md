# Accessibility

redact-bench is a command line tool, so what people read from it is text: reports in a
terminal, a markdown summary on a pull request, error messages and JSON. Accessibility
here means that text works with a screen reader, a braille display, screen magnification
and other tools, and that the docs read well with them. This file sets the goal, records
where the project stands, and lists the rules that keep it there.

## The goal

Everything redact-bench says can be understood without seeing color, layout or symbols,
and every result is also available as JSON that other tools can present however their
users need.

For criteria, the project follows the W3C's [guidance on applying WCAG to non-web
software][wcag2ict] where it fits a command line tool: meaning that doesn't depend on
color or sensory cues (1.3.3, 1.4.1), text that can be read in order (1.3.2), and errors
that are identified and described in text (3.3.1).

## Where it stands

| Area | Status |
| --- | --- |
| Color | None: redact-bench writes no color and no ANSI escape codes, in any format |
| Status | Carried by words: `PASS` and `FAIL` for a verdict and each check, `redacted`, `partial` and `missed` for an outcome, `hit` and `not hit` for a decoy, `INFO` for a doctor check that judges nothing |
| Symbols | None that carry meaning: no icons, box drawing or progress bars. `explain` marks stretches of text with `<e1>` and `</e1>`, which name what they mark |
| Text output | `--format text` is one fact per line as `key: value`, with no table drawing, so it reads in order line by line |
| Markdown | Tables have header rows, and the verdict is a word in the heading |
| Structured output | `--format json` carries everything the text shows, for `score`, `bench`, `compare` and `doctor`. The baseline is JSON |
| Errors | One sentence each, naming what failed, where (the file, the document id, the key) and what to do |
| Motion and timing | None |
| Docs | Markdown with headings in order, tables with header rows and a language on code blocks |

## Known gaps

1. **`explain` has no JSON form.** It is the one command that prints document text, and it
   prints it for a person at a terminal. Workaround: the report's `leaks` list gives the
   document, the entity, the outcome and the coverage as data.
2. **The markdown tables are wide.** The comparison and the scoreboard have a column per
   redactor, so a screen reader reads long rows. Workaround: `--format text`, which gives
   each number its own labelled line, or `--format json`.
3. **The baseline notes are text only.** They go to stderr as sentences. Everything they
   say can be computed from `report.json` and the baseline file.
4. **No record of manual checks.** The checklist below hasn't been run and recorded for a
   release yet.

## Rules for changes

These apply to every change to messages, output or docs:

- **Never convey meaning by color, position or a symbol alone.** Any new state gets a
  word.
- **Messages are sentences.** Name what failed, where and what to do next. A message reads
  on its own.
- **Never put document text or a value in a message.** Ids, types, counts and offsets
  only. This is a privacy rule first, and it also keeps messages short enough to hear.
- **Keep the data complete.** Anything the text shows is also in the JSON.
- **Docs:** headings in order, tables with a header row, a language on every code block
  where one applies, and link text that says where it goes.

## Manual checklist

Run before each release, and note the date and any findings in the release notes:

- [ ] Read a text report, a failed gate and a `doctor` report with a screen reader
      (VoiceOver, NVDA or Orca) in a terminal, and confirm each verdict and status is
      spoken
- [ ] Read the markdown summary on a pull request with a screen reader
- [ ] Read an `explain` output with a screen reader, and confirm the markers are spoken
      as text
- [ ] Check that every new message reads as a sentence on its own

## Reporting a problem

Open an issue: a bug report for output that's wrong or unreadable, or a feature request
for a change to output or docs. Or email <hello@jimmykurian.me>.

[wcag2ict]: https://www.w3.org/TR/wcag2ict-22/
