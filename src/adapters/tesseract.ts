// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The OCR engine (docs/reference/ocr.md): text2image draws a page and tesseract reads it. Both
// come with Tesseract 5, which the user installs.

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import type { OcrEngine } from "../app/ports.js";
import { RedactBenchError } from "../domain/errors.js";
import { parseBoxes } from "../domain/ocr.js";

/** How to start the two programs: the program, and any arguments before its own. */
export interface TesseractPrograms {
  readonly tesseract: readonly [string, ...string[]];
  readonly text2image: readonly [string, ...string[]];
}

const INSTALLED: TesseractPrograms = { tesseract: ["tesseract"], text2image: ["text2image"] };

const POINTS = 11;
// Lines longer than this wrap, as they do on paper.
const COLUMNS = 120;
// Tesseract refuses an image side of 32768 pixels or more; a longer text takes more pages.
const MAX_SIDE = 20_000;
const MAX_OUTPUT = 64 * 1024 * 1024;

interface Ended {
  /** The exit code, the signal, or why the program did not start. */
  readonly code: number | string;
  readonly output: string;
}

function run(
  program: readonly [string, ...string[]],
  args: readonly string[],
  directory: string,
): Promise<Ended> {
  const [file, ...first] = program;
  return new Promise((resolve) => {
    execFile(
      file,
      [...first, ...args],
      {
        // text2image leaves a fonts.conf in the directory it runs in.
        cwd: directory,
        // One thread for each page: pages are read side by side instead.
        env: { ...process.env, OMP_THREAD_LIMIT: "1" },
        maxBuffer: MAX_OUTPUT,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        const code = error === null ? 0 : (error.code ?? error.signal ?? "unknown");
        resolve({ code, output: `${stdout}\n${stderr}` });
      },
    );
  });
}

function missing(name: string): RedactBenchError {
  return new RedactBenchError(
    "missing-peer",
    `ocr needs the program ${name}, which is not on the PATH; install Tesseract 5 (the package is tesseract-ocr on Debian and tesseract in Homebrew).`,
  );
}

/** The size of the page a text is drawn on, in pixels. */
function pageSize(text: string, dpi: number) {
  const em = (POINTS * dpi) / 72;
  const margin = Math.round(dpi / 2);
  const lengths = text.split("\n").map((line) => [...line].length);
  const columns = Math.min(
    COLUMNS,
    lengths.reduce((most, length) => Math.max(most, length), 20),
  );
  const rows = lengths.reduce((sum, length) => sum + Math.max(1, Math.ceil(length / columns)), 2);
  return {
    margin,
    // A little wider than the columns of a monospaced font, whose characters are 0.6 em.
    width: Math.ceil((columns + 4) * em * 0.62) + 2 * margin,
    // text2image puts 12 pixels between lines.
    height: Math.min(MAX_SIDE, Math.ceil(rows * (em * 1.3 + 12)) + 2 * margin),
  };
}

/** Tesseract, as an OCR engine. */
export function tesseractEngine(programs: TesseractPrograms = INSTALLED): OcrEngine {
  let directory: string | undefined;
  let pages = 0;
  return {
    name: "tesseract",
    parallel: Math.max(1, Math.min(4, availableParallelism() - 1)),
    async open() {
      directory = await mkdtemp(join(tmpdir(), "redact-bench-ocr-"));
      const [tesseract, text2image] = await Promise.all([
        run(programs.tesseract, ["--version"], directory),
        run(programs.text2image, ["--version"], directory),
      ]);
      if (tesseract.code === "ENOENT") throw missing("tesseract");
      if (text2image.code === "ENOENT") throw missing("text2image");
      const version = /tesseract v?(\d+\.\S+)/.exec(tesseract.output)?.[1];
      if (version === undefined || Number.parseInt(version, 10) < 5) {
        throw new RedactBenchError(
          "missing-peer",
          `ocr needs Tesseract 5 or later, and the tesseract on the PATH ${version === undefined ? "did not say its version" : `is ${version}`}; install a newer one.`,
        );
      }
      return version;
    },
    async read({ id, text, font, dpi }) {
      const reach = (POINTS * dpi * 0.6) / 72;
      if (text.trim() === "") return { drawn: [], read: [], text: "", reach };
      pages += 1;
      const place = directory as string;
      const base = join(place, String(pages));
      const { width, height, margin } = pageSize(text, dpi);
      await writeFile(`${base}.in`, text);
      const drawn = await run(
        programs.text2image,
        [
          `--text=${base}.in`,
          `--outputbase=${base}`,
          `--font=${font}`,
          `--ptsize=${POINTS}`,
          `--resolution=${dpi}`,
          `--xsize=${width}`,
          `--ysize=${height}`,
          `--margin=${margin}`,
          // A word with a character the font lacks is drawn without it, not left out.
          "--strip_unrenderable_words=false",
        ],
        place,
      );
      if (drawn.code !== 0) {
        if (drawn.output.includes("Could not find font")) {
          throw new RedactBenchError(
            "usage",
            `text2image cannot find the font "${font}"; pass --font with the name of a font this machine has.`,
          );
        }
        throw failure("text2image", "draw", id, drawn.code);
      }
      const read = await run(
        programs.tesseract,
        [
          `${base}.tif`,
          `${base}.read`,
          "-l",
          "eng",
          "--psm",
          "4",
          "--dpi",
          String(dpi),
          "txt",
          "makebox",
        ],
        place,
      );
      if (read.code !== 0) {
        if (read.output.includes("Failed loading language")) {
          throw new RedactBenchError(
            "missing-peer",
            "tesseract has no eng data; install it (the package is tesseract-ocr-eng on Debian).",
          );
        }
        throw failure("tesseract", "read", id, read.code);
      }
      try {
        const [boxes, readBoxes, readText] = await Promise.all(
          [`${base}.box`, `${base}.read.box`, `${base}.read.txt`].map((path) =>
            readFile(path, "utf8"),
          ),
        );
        return {
          drawn: parseBoxes(boxes as string),
          read: parseBoxes(readBoxes as string),
          // A form feed ends each page but the last.
          text: (readText as string).replace(/\r\n/g, "\n").replaceAll("\f", ""),
          reach,
        };
      } catch {
        throw new RedactBenchError(
          "io",
          `Tesseract left no result for document "${id}"; check that the temporary directory can be written to.`,
        );
      } finally {
        // Images are large: each one goes as soon as it is read.
        await rm(`${base}.tif`, { force: true });
      }
    },
    async close() {
      if (directory === undefined) return;
      await rm(directory, { recursive: true, force: true });
      directory = undefined;
    },
  };
}

function failure(program: string, verb: string, id: string, code: number | string) {
  return new RedactBenchError(
    "io",
    `${program} could not ${verb} document "${id}": it ended with ${code}; run it by hand to see why.`,
  );
}
