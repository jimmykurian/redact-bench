# Diff alignment

How redact-bench finds what a redactor removed when all it has is the text that came back:
no offsets, no sentinel, and not the same length.

Decided in
[0028](../architecture/decisions/0028-diff-alignment-counts-only-what-was-certainly-removed.md),
and not built yet.

## When it applies

Only when the adapter asks for it, by answering with a `sentinel` of `null`:

```
{ "redacted": "Email [EMAIL] or call [PHONE].", "sentinel": null }
```

It works the same in process and over the [process protocol](protocol.md). A result with
`redacted` and no `sentinel` at all is still a `protocol` error, so a forgotten sentinel is
never scored this way by accident. With a string as the sentinel nothing changes
([result modes](redactors.md#result-modes)).

It is the last choice, because it can score a redactor lower than it deserves. Take the
first of these that the redactor allows:

1. `spans`, when it can say where the values are.
2. `redacted` with a sentinel, when its replacement can be set, or when every replacement
   can be recognized. An adapter that turns `[NAME]` or `<SSN_1>` into the sentinel before it
   answers loses nothing.
3. `masked`, when the output is as long as the text.
4. `redacted` with a `null` sentinel: values deleted, masked to another length, or replaced
   by invented ones.

## The rules

1. **Words.** The text and the output are each read as a list of words. A word is a run of
   letters, or a run of numbers (`\p{L}` and `\p{N}`); a combining mark belongs to the word it
   follows. `A12` is two words. Everything else is ignored, as it is in
   [scoring](scoring.md).
2. **Equal words.** Two words are equal when they are the same after NFKD, without combining
   marks, in lower case. A value that comes back in another case, or without its accents,
   was not removed.
3. **Best alignments.** An alignment pairs words of the text with equal words of the output,
   in order. The best ones pair the most words. There can be several.
4. **Removed words.** A word is removed when no best alignment pairs it. If even one does, it
   counts as kept.
5. **Parts.** One best alignment is then followed from the start: pair the next two words
   when they are equal; otherwise skip a word of the text if a best alignment is still
   possible, and a word of the output if not. In each gap (before the first pair, between two
   pairs, and after the last), a word of the output that begins or ends a removed word there
   keeps those characters. One character is enough. Both words are compared, and their
   lengths taken, in the form rule 2 gives them, and the word of the output must be the
   shorter. A character of the text that this form writes as several, such as the ligature
   `ﬃ`, is kept when any of them is.
6. **Spans.** Each unbroken run of removed words is one span, from the first removed character
   to the last. A kept part ends the span. Spans are in code points and have no label.

The result is `unalignable` ([errors](redactors.md#errors)) when:

- the text has words and none of them is kept. An output such as `Internal error` would
  otherwise score as a perfect redaction;
- the best alignment leaves more than 2,000 words unpaired, in the text and the output
  together. The work grows with the length of the text times the words left unpaired, and
  this caps the second.

`run.json` and `doctor` give the mode as `diff` when at least one result was aligned this way,
even if others came in another mode, where they would otherwise say `mixed`. A reader can
always tell these numbers from those of a redactor that said what it removed.

## Worked examples

Code point offsets. The first four are on
`Email jane.doe@harborlink.net or call (312) 555-0142.`

| Output | Spans | Why |
| --- | --- | --- |
| `Email [EMAIL] or call [PHONE].` | `[6, 29)`, `[39, 52)` | Each value is one run of removed words. The `(` before `312` is not part of a word |
| `Email  or call .` | `[6, 29)`, `[39, 52)` | Deleting gives the same as replacing |
| `email <removed> or call (***) ***-0142.` | `[6, 29)`, `[39, 47)` | `email` is kept in another case; `0142` is still there |
| `Email j***@harborlink.net or call [PHONE].` | `[7, 14)`, `[39, 52)` | `j` begins `jane` and is kept; `harborlink.net` is kept |

And on other texts:

| Text | Output | Spans | Why |
| --- | --- | --- | --- |
| `SSN 536-48-1297, again 536-48-1297.` | `SSN [SSN], again 536-48-1297.` | `[4, 15)` | `again` shows which one is left |
| `SSN 536-48-1297, 536-48-1297.` | `SSN 536-48-1297, [SSN].` | none | Either one could be the one left, so neither is certain |
| `Patient: Jane Doe, SSN 536-48-1297` | `Patient: <NAME_1>, SSN <SSN_1>` | `[9, 17)`, `[23, 29)`, `[31, 34)` | The `1` of `SSN_1` begins `1297`. An adapter should turn these into a sentinel |
| `Email ﬃx` | `Email ff***` | `[7, 8)` | `ff` begins `ffix`, and is part of `ﬃ`, so all of `ﬃ` is kept |
| `Patient: Jane Doe` | `Internal error` | `unalignable` | No word is kept |

## What it cannot see

- **A replacement that repeats part of the value counts as a leak.** An invented phone number
  with the same area code keeps the area code. The diff cannot know that it is a coincidence.
- **Letters or digits used as a mask hide a kept part.** `Jxxx` is one word that is not the
  start of `Jane`, so the `J` that survived is not seen. Output like this is usually as long
  as the text: use `masked`.
- **A few letters change more than their case or accent.** `ß` returned as `SS`, or `ø` as `o`, is
  not equal under rule 2, so the word counts as removed although it can still be read.
- **A value moved elsewhere** counts as removed when it no longer fits the order of the text.
- **A redactor that rewrites the text**, as a language model may, is charged for every word
  it changed: `overRedaction` rises, and so can recall. Read the two together.
