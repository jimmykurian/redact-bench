// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Stands in for text2image: writes the text into the "image" and a box for each character on
// a grid of 10 by 20 pixels, from the bottom left as text2image does. A mode, when given,
// comes before the program's own arguments.

import { readFileSync, writeFileSync } from "node:fs";

// The real one leaves this file wherever it runs.
writeFileSync("fonts.conf", "");

const [mode, ...rest] = process.argv.slice(2);
const args = mode?.startsWith("--") ? [mode, ...rest] : rest;
const flag = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);

if (args.includes("--version")) process.exit(0);
if (flag("font") === "No Such Font") {
  process.stderr.write(`Could not find font named '${flag("font")}'.\n`);
  process.exit(1);
}
// Without this the real one leaves out every word with a character the font lacks.
if (flag("strip_unrenderable_words") !== "false") process.exit(4);
const text = readFileSync(flag("text"), "utf8");
if (mode === "crash") {
  process.stderr.write(text);
  process.exit(3);
}
const lines = text.split("\n");
const boxes = lines.flatMap((line, row) =>
  [...line].map((character, column) => {
    const bottom = (lines.length - row) * 20;
    return `${character} ${column * 10} ${bottom} ${column * 10 + 9} ${bottom + 15} 0\n`;
  }),
);
writeFileSync(`${flag("outputbase")}.box`, boxes.join(""));
writeFileSync(`${flag("outputbase")}.tif`, text);
