// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Stands in for tesseract: reads the "image" that text2image.mjs wrote, takes every 5 for an
// S, and cannot see an @ sign. A mode, when given, comes before the program's own arguments.

import { readFileSync, writeFileSync } from "node:fs";

const MODES = ["old", "no-eng", "crash", "silent", "blind"];
const [first, ...rest] = process.argv.slice(2);
const mode = MODES.includes(first) ? first : undefined;
const args = mode === undefined ? [first, ...rest] : rest;

if (args.includes("--version")) {
  process.stdout.write(`tesseract ${mode === "old" ? "4.1.1" : "5.5.2"}\n leptonica-1.87.0\n`);
  process.exit(0);
}
const [image, base] = args;
const text = readFileSync(image, "utf8");
if (mode === "no-eng") process.stderr.write("Failed loading language 'eng'\n");
if (mode === "crash") process.stderr.write(text);
if (mode === "no-eng" || mode === "crash") process.exit(1);
if (mode === "silent") process.exit(0);

const see = (character) => {
  if (mode === "blind" && /[\p{L}\p{N}]/u.test(character)) return "";
  if (character === "@") return "";
  return character === "5" ? "S" : character;
};
const lines = text.split("\n");
const boxes = [];
const read = lines.map((line, row) =>
  [...line]
    .map((character, column) => {
      const seen = see(character);
      const bottom = (lines.length - row) * 20;
      if (seen.trim() !== "") {
        boxes.push(
          `${seen} ${column * 10 + 1} ${bottom + 1} ${column * 10 + 8} ${bottom + 14} 0\n`,
        );
      }
      return seen;
    })
    .join(""),
);
writeFileSync(`${base}.box`, boxes.join(""));
writeFileSync(`${base}.txt`, `${read.join("\n")}\f`);
