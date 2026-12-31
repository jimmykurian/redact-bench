# 0027. The OCR pass is its own command, and it runs an installed Tesseract

- Status: Accepted
- Date: 2026-12-31

## Context

Story [#15](https://github.com/jimmykurian/redact-bench/issues/15) asks for a real OCR pass:
draw a document as an image and read it back. The noise models are guesses about what OCR
does, and this is how to check them. It has to add no runtime dependency
([0015](0015-no-runtime-dependencies.md)), and three things about it are open.

- **The tools.** Node can neither draw text nor read it.
- **Determinism.** `generate` gives the same bytes on every system from a seed. OCR does
  not: users of Tesseract report different text from the same version and the same data on
  different machines.
- **The ground truth.** The text that comes back has other characters in other places. Every
  value has to be found in it again, or the corpus has no answers.

A trial on 24 clean documents of both profiles, 212 entities, with Tesseract 5.5.2 on macOS,
in Courier New at 11 points:

| dpi | Read right | Misread, and found by position | Nothing read | Other |
| --- | --- | --- | --- | --- |
| 300 | 197 | 15 | 0 | 0 |
| 200 | 199 | 13 | 0 | 0 |
| 150 | 189 | 23 | 0 | 0 |
| 140 | 162 | 49 | 0 | 1 |
| 110 | 18 | 45 | 66 | 83 |

The trial matched positions more loosely than the page now says, so a few of its misreadings
are a right value with the comma after it. "Other" is a value read too badly to tell whether
the characters found are its own. A page
took about half a second at 150 dpi. In a second trial, 16 documents drawn and read twice
gave the same image and the same text both times. The misreadings are those the noise models
imitate, such as `526` read as `$26` and `10@` as `l0@`, and others they do not.

## Decision

- The pass is a command, `redact-bench ocr`, that turns a corpus into another corpus. It is
  not part of `generate`, whose promise of the same bytes everywhere stays whole. The
  [OCR page](../../reference/ocr.md) says what it does.
- It runs two programs the user installs, `tesseract` and `text2image`, with
  `node:child_process`. Both come with Tesseract 5. No npm package is added, not even an
  optional peer.
- Truth is carried by position. `text2image` writes the box of every character it drew and
  Tesseract the box of every character it read, so a value is found where it was drawn, however
  badly it was read.
- An entity of which nothing was read is left out of the noisy document and counted.
- `ocr` is the name of the artifact in `noise`. The manifest records the engine, its version,
  the font and the resolution.
- The default is 150 dpi: hard enough to show errors, and every value is still found.

## Consequences

- The command works only where Tesseract is installed. Everything else works as before.
- No test pins the digest of an OCR corpus. The alignment and the corpus it writes are pure
  code, tested on recorded boxes. One test runs the real programs, in the nightly
  `adapters.yml` workflow, which is never required to merge, as `presidio` is.
- Numbers from an OCR corpus are comparable only on the same copy of it. The scoreboard gets
  no OCR column until a corpus is frozen for it, which is a decision of its own.
- `noise-models.md`, `corpus-format.md`, `reports.md`, `cli.md` and the schemas gain `ocr` when
  it is built. A corpus with it is refused by an older redact-bench.
- It can say how close the noise models are to the real thing, which is what their rates in
  a `us-medical-v2` should be chosen by.

## Alternatives

- **`tesseract.js` as an optional peer.** WebAssembly, so the same engine on every system, and
  nothing to install by hand. But it brings nine packages of its own, it fetches its language
  data over the network unless told where a copy is, and it only reads: drawing the page
  would need another package, with native code, such as `@napi-rs/canvas`.
- **Draw the page here, with a bitmap font in the package.** The image would be the same
  everywhere, and only the reading would vary. It means a font to license, and a rasterizer,
  blur and speckle to write and keep, to replace a program that comes with Tesseract anyway.
- **A container with a pinned Tesseract.** The closest to reproducible. It asks for Docker,
  which is a larger thing to install than Tesseract. Someone who wants it can run the
  command in one.
- **Find the values by comparing the two texts.** It needs no boxes, and it has to guess when
  a value is badly misread or appears twice, which is where the answer matters most.
- **An option of `generate`.** One command instead of two. Its output would depend on the
  machine, and the manifest's seed would no longer say what the corpus is.
- **Leave it to a guide.** A script that calls Tesseract is short. Carrying the truth across is
  not, and it is the part that has to be right.
