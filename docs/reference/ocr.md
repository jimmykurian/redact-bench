# OCR pass

`redact-bench ocr` draws each document of a corpus as a page, reads the page back with
Tesseract, and writes a corpus of the clean documents and what was read. The
[noise models](noise-models.md) imitate OCR in text; this is OCR.

Decided in
[0027](../architecture/decisions/0027-the-ocr-pass-is-a-command-that-runs-tesseract.md).

```
redact-bench ocr --corpus C --out DIR [--font NAME] [--dpi 150] [--name NAME] [--force]
```

## What it needs

Two programs on the `PATH`, both from Tesseract 5: `tesseract`, with its `eng` data, and
`text2image`, which draws the pages. The packages of Debian and Homebrew have both.
Nothing else in redact-bench needs them. When one is missing, the command exits 2 and names
it.

| Flag | What it sets |
| --- | --- |
| `--font` | The font of the page, as `fc-list` names its family. `DejaVu Sans Mono` when absent. A font the machine does not have exits 2; on macOS, `Courier New` is one it has |
| `--dpi` | The resolution of the page, a whole number from 100 to 600; 150 when absent. Lower is harder to read |
| `--name` | The name of the new corpus: the name of `C`, a hyphen and `ocr` when absent. An empty one exits 2 |
| `--out`, `--force` | As for `generate` |

In a trial, about one value in six was misread at 150 dpi and fewer at 200, and near 110 most
of the page was lost. The font and the machine move those numbers.

## What it does

A page takes about a second or two, more on a machine with many fonts. Up to four are done at a
time.

1. It takes every document of the corpus that is not `noisy`. A noisy one is left out: its
   artifacts are imitations, and the page makes its own.
2. `text2image` draws the text in 11-point type on a page sized to it. A line of more
   than 120 characters wraps, and a long text takes several pages. A character the font does
   not have is left out. It adds its own speckle, blur and slight rotation, and writes where
   each character landed. It is given the same settings every time, and draws the same page
   every time.
3. `tesseract` reads the page as one column (`--psm 4`), on one thread, and writes the text
   and where it saw each character.
4. Each character that was read belongs to the drawn character it lies on: the one whose box
   its center is in, or else the nearest within half the height of a line. The boxes of
   an engine run into each other, so two can lie on one drawn character. When one of them is
   that character, the other goes to the same character as itself if that was drawn within
   the same distance and not read: a comma would otherwise be taken for the end of the name
   before it. One with nothing that near is text the page did not have, and belongs to no
   value.

Each document is written as it was, with `variant` `clean`, and again with `variant` `noisy`
and the text Tesseract gave. A document with no `base` gets its own id as the `base`. The
noisy id is the `base` and `.noisy`. When another document that is not noisy already has that
id, or two of them have the same `base`, the command exits 2 and names it, before it draws a
page.

## Entities, decoys and neutral spans

An entity of the noisy document covers the characters that belong to its value, with the
white space between them. When the reading order puts other text in the middle, it has one
span for each piece, as with `columns`. `canonical` keeps the value. Decoys and neutral
spans are carried over the same way.

`noise` is `["ocr"]` on an entity whose characters, white space aside, are not those of its
value, and `[]` on one that was read right. `ocr` is a noise model in a corpus and in a
report, where it has a row when an entity names it. It is not one of `generate`: there,
`--noise ocr=0.5` exits 2.

An entity with no letter or digit read is not in the noisy document: there is nothing left
to redact. It is not in a pair either, so it counts neither for nor against a redactor. The
command prints how many there were.

## Output

The counts and the digest, as `generate` prints them, and before the digest:

```
engine: tesseract 5.5.2
misread: 23 of 212
unreadable: 0 of 212
```

The manifest has the `generator` of `C`, if it had one, and `ocr`: `engine`, `version`,
`font`, `dpi`, `misread` and `unreadable`.

## The same input does not give the same bytes everywhere

On one machine, the same corpus and flags give the same corpus. Another version of
Tesseract, another build of it, other `eng` data or another version of the font can read a
page differently. So an OCR corpus is an artifact: keep it, and compare redactors on that
copy. Its digest says whether two runs used the same one, and `compare` and the baseline
already refuse to mix two.

The pages are written to a temporary directory and removed when the command ends, whether or
not it succeeded. Nothing is sent over a network. Text and values never appear in an error:
it names the document id and what the program's exit code was.
