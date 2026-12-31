# 0028. Diff alignment is asked for, compares words, and counts only what was certainly removed

- Status: Proposed
- Date: 2026-12-31

## Context

Story [#18](https://github.com/jimmykurian/redact-bench/issues/18) asks for a way to score a
redactor that returns only redacted text and cannot set a sentinel. Today it needs an adapter
that recovers the positions itself. Comparing the output with the text can recover them, but
not always: a value may appear twice, and a replacement may share characters with what it
replaced. What is open is what to do then, because a wrong guess changes recall, and recall is
what the gate reads.

A trial on 1,200 documents (`us-medical-v1` and 200 generated `generic` ones) removed about 70%
of their 10,230 entities, roughly 7,150 in each style below. Each cell is the number of
entities whose outcome came out better / worse than the truth:

| What replaced the value | Characters, leftmost | Words, leftmost | Words, only the certain ones, with parts |
| --- | --- | --- | --- |
| Nothing | 32 / 586 | 5 / 6 | 0 / 7 |
| `[US_SSN]` | 1 / 1,962 | 0 / 34 | 0 / 42 |
| `REDACTED` | 0 / 1,978 | 0 / 0 | 0 / 4 |
| `<US_SSN_1>` | 2 / 3,927 | 0 / 117 | 0 / 1,567 |
| An invented value | 0 / 6,842 | 0 / 1,002 | 0 / 1,315 |
| `****` and the last four characters | 0 / 0 | 3,402 / 0 | 0 / 4 |
| `****` and the last two characters | not run | not run | 5 / 0 |
| The first character and `***` | not run | not run | 23 / 1 |

The last two rows come from a second run, which removed other entities. "With parts" means that
a piece of a removed word still in the output counts as kept.

## Decision

- An adapter asks for the diff by answering `redacted` with `sentinel: null`. A missing
  sentinel stays a `protocol` error. There is no new flag, option or handshake field.
- The diff compares words, not characters, and ignores what is not a letter or a number.
- A word counts as removed only when every best alignment removes it. A part of a removed
  word that is still in the output counts as kept, however short.
- An output that keeps no word of the text is `unalignable`, and so is one that differs in more
  than 2,000 words.
- The mode is recorded as `diff`, a new value of `mode` in `run.json` and in `doctor`, when any
  result of the run was aligned this way. `mixed` stays for runs without one.
- The [diff alignment page](../../reference/diff-alignment.md) has the rules and the worked
  examples. Alignment on a sentinel does not change.

## Consequences

- When the diff is unsure, it errs against the redactor. The trial's exceptions are 28 entities
  in the two styles that leave one or two characters behind.
- It is harsh on two styles. Numbered placeholders lost about 22% of the removed entities, and an
  adapter avoids that by turning them into a sentinel. Invented values lost about 18%, mostly
  phone numbers that share a group of digits, and nothing in the output can avoid that.
  A redactor that can be told to use a fixed placeholder should be.
- Numbers from the diff are estimates, usually low and now and then high, as those 28 were. They
  are not a guaranteed minimum, and not comparable to the point with those of a redactor that
  returns spans. The scoreboard's redactors do not use it.
- #64 asks that random redactions are recovered exactly. That holds for the letters and
  numbers when the output is alignable, no word of a replacement equals, begins or ends a
  word of the text, no removed value could be confused with a kept one, and every value is
  made of whole words that its removal does not join to their neighbors. Outputs that are
  `unalignable` have tests of their own. The property test says so, and a second one checks that no
  word is counted as removed when some best alignment keeps it.
- `redactors.md`, `protocol.md`, `reports.md`, `doctor.md`, the adapter guide, the TypeScript
  type and the schemas for the run, the doctor report and the protocol result change when it
  is built. An older redact-bench answers `sentinel: null` with a `protocol` error.
- The 2,000 word limit is a guess until #62 measures it. Changing it changes the page.

## Alternatives

- **Compare characters.** The usual diff. Unrelated words share letters, so it finds pieces of
  a removed value in its replacement: it misjudged over a quarter of the entities under
  `[US_SSN]`.
- **Take the leftmost alignment, as sentinel alignment does.** Slightly closer to the truth on
  whole values. But it picks one answer where there are two, and can credit a redactor with
  removing the value it left.
- **Ignore kept parts, or those of one character.** It would cut the loss on invented
  values by about a quarter at best, and nearly end it on numbered placeholders. With a
  minimum of two characters, 6,319 of 7,145 values that kept their first character counted
  as fully redacted.
- **Let the adapter declare a pattern for its placeholders.** It would solve numbered ones. It
  is one more thing in the protocol for what one `replace` in the adapter does today.
- **Use the diff whenever the sentinel is missing.** Nothing to declare, and a mistake in an
  adapter would become a quietly lower score.
- **A diff library.** It would be a runtime dependency
  ([0015](0015-no-runtime-dependencies.md)), and none is needed for a longest common
  subsequence.
