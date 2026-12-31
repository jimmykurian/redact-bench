// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The character noise models (docs/reference/noise-models.md), as functions from a value to the value
// OCR might have read, and the rules that say which entities each one can change.

import type { NoiseModel } from "../domain/corpus.js";
import type { Random } from "./prng.js";

/** The noise models of the generator: every one but `ocr`, which only a real OCR pass records. */
export type GeneratedNoise = Exclude<NoiseModel, "ocr">;

/** The probability of each noise model. */
export type NoiseLevels = Readonly<Record<GeneratedNoise, number>>;

/** The defaults of docs/reference/noise-models.md. A model at 0 is off until it is asked for. */
export const DEFAULT_NOISE: NoiseLevels = {
  "label-split": 0.3,
  linebreak: 0.12,
  regroup: 0.25,
  confusable: 0.1,
  "space-drop": 0,
  "space-insert": 0,
  case: 0,
  diacritics: 0,
  columns: 0,
};

/** No noise at all. */
export const NO_NOISE: NoiseLevels = {
  "label-split": 0,
  linebreak: 0,
  regroup: 0,
  confusable: 0,
  "space-drop": 0,
  "space-insert": 0,
  case: 0,
  diacritics: 0,
  columns: 0,
};

/** The order the models are applied in, which is the order an entity records them in. */
export const NOISE_ORDER: readonly GeneratedNoise[] = [
  "label-split",
  "regroup",
  "confusable",
  "diacritics",
  "case",
  "space-insert",
  "space-drop",
  "linebreak",
  "columns",
];

/** Whether a name is a noise model of the generator. */
export function isNoiseModel(name: string): name is GeneratedNoise {
  return (NOISE_ORDER as readonly string[]).includes(name);
}

const REGROUPED = new Set([
  "US_SSN",
  "PHONE",
  "CREDIT_CARD",
  "ACCOUNT_NUMBER",
  "MEMBER_ID",
  "MEDICARE_MBI",
  "US_DRIVERS_LICENSE",
  "US_PASSPORT",
  "BANK_ACCOUNT",
]);

function separatorsOut(value: string): string {
  return value.replace(/[^\p{L}\p{N}]/gu, "");
}

/** Whether `regroup` applies to an entity: a type on its list, in a numeric form. */
export function canRegroup(type: string, canonical: string): boolean {
  if (REGROUPED.has(type)) return true;
  if (type === "ZIP_CODE") return separatorsOut(canonical).length === 9;
  return type === "DATE_OF_BIRTH" && !/\p{L}/u.test(canonical);
}

/**
 * Changes how a value is grouped, in one of three forms: every separator removed; the
 * separators removed and one to three single spaces put in; or every separator swapped
 * for one of space, hyphen and period. A form that would leave the value as it is is
 * not chosen.
 */
export function regroup(value: string, random: Random): string {
  const core = separatorsOut(value);
  const spaced = () => {
    const cuts = random.sample(
      Array.from({ length: core.length - 1 }, (_, index) => index + 1),
      random.between(1, Math.min(3, core.length - 1)),
    );
    return [...core]
      .map((character, index) => (cuts.includes(index) ? ` ${character}` : character))
      .join("");
  };
  const swapped = (separator: string) => value.replace(/[ ./-]/g, separator);
  const forms: (() => string)[] = [];
  if (core !== value) forms.push(() => core);
  if (core.length > 1) {
    forms.push(() => {
      // Seven draws settle it for any value with more than one place to cut.
      for (let attempt = 0; attempt < 7; attempt += 1) {
        const made = spaced();
        if (made !== value) return made;
      }
      return core === value ? [...core].join(" ") : core;
    });
  }
  const others = [" ", "-", "."].filter((separator) => swapped(separator) !== value);
  if (/[ ./-]/.test(value) && others.length > 0) forms.push(() => swapped(random.pick(others)));
  const form = forms.length === 0 ? undefined : random.pick(forms);
  return form === undefined ? value : form();
}

// What OCR commonly reads instead (docs/reference/noise-models.md), in both directions where that page says so.
const CONFUSABLE: Readonly<Record<string, readonly string[]>> = {
  "0": ["O"],
  O: ["0"],
  "1": ["l", "I"],
  l: ["1"],
  I: ["1"],
  "5": ["S"],
  S: ["5"],
  "8": ["B"],
  B: ["8"],
  "2": ["Z"],
  Z: ["2"],
  rn: ["m"],
  m: ["rn"],
  cl: ["d"],
  d: ["cl"],
  vv: ["w"],
  w: ["vv"],
  fi: ["\uFB01"],
  fl: ["\uFB02"],
  "-": ["\u2013"],
};

interface Site {
  readonly at: number;
  readonly source: string;
}

function sites(value: string): Site[] {
  const found: Site[] = [];
  for (let at = 0; at < value.length; at += 1) {
    const pair = value.slice(at, at + 2);
    if (pair.length === 2 && CONFUSABLE[pair] !== undefined) found.push({ at, source: pair });
    const single = value[at] ?? "";
    if (CONFUSABLE[single] !== undefined) found.push({ at, source: single });
  }
  return found;
}

/**
 * Whether `confusable` applies to an entity: its value has a character from the table.
 * A hyphen counts only where `regroup` cannot take it away first, so that the two models
 * stay independent of each other.
 */
export function canConfuse(type: string, canonical: string): boolean {
  const found = sites(canonical);
  return canRegroup(type, canonical) ? found.some((site) => site.source !== "-") : found.length > 0;
}

/** Replaces one or two characters of a value with what OCR commonly reads instead. */
export function confuse(value: string, random: Random): string {
  const chosen: Site[] = [];
  let open = sites(value);
  const wanted = random.between(1, 2);
  while (chosen.length < wanted && open.length > 0) {
    const site = random.pick(open);
    chosen.push(site);
    open = open.filter(
      (other) =>
        other.at + other.source.length <= site.at || other.at >= site.at + site.source.length,
    );
  }
  let made = value;
  for (const site of chosen.sort((a, b) => b.at - a.at)) {
    const replacement = random.pick(CONFUSABLE[site.source] ?? [site.source]);
    made = made.slice(0, site.at) + replacement + made.slice(site.at + site.source.length);
  }
  return made;
}

/**
 * Writes every letter that carries a diacritic as its base letter: Normalization Form D
 * without the combining marks, and the two letters of the word lists that do not decompose.
 */
export function stripDiacritics(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("\u00F8", "o")
    .replaceAll("\u00D8", "O");
}

/** Whether `diacritics` applies to an entity: a letter of its value carries one. */
export function hasDiacritic(canonical: string): boolean {
  return stripDiacritics(canonical) !== canonical;
}

/** A letter in its other case, or the character itself when it has none of one character. */
function otherCase(character: string): string {
  const lower = character.toLowerCase();
  const other = lower === character ? character.toUpperCase() : lower;
  const back = lower === character ? other.toLowerCase() : other.toUpperCase();
  return [...other].length === 1 && back === character ? other : character;
}

/**
 * Whether `case` applies to an entity: a letter that changes case and that `confusable`
 * could not have replaced first.
 */
export function canChangeCase(canonical: string): boolean {
  const taken = new Set(
    sites(canonical).flatMap(({ at, source }) => [...source].map((_, index) => at + index)),
  );
  return [...canonical].some(
    (character, at) => !taken.has(at) && otherCase(character) !== character,
  );
}

/**
 * Changes the case of a value in one of three forms: every letter upper case, every letter
 * lower case, or one letter in its other case. A form that would leave the value as it is
 * is not chosen.
 */
export function changeCase(value: string, random: Random): string {
  const characters = [...value];
  const every = (change: (character: string) => string) =>
    characters
      .map((character) => (change(character) === character ? character : otherCase(character)))
      .join("");
  const places = characters.flatMap((character, at) =>
    otherCase(character) === character ? [] : [at],
  );
  const whole = [
    every((character) => character.toUpperCase()),
    every((character) => character.toLowerCase()),
  ].filter((made) => made !== value);
  if (places.length === 0) return value;
  const form = random.pick([...whole, undefined]);
  if (form !== undefined) return form;
  const place = random.pick(places);
  return characters
    .map((character, at) => (at === place ? otherCase(character) : character))
    .join("");
}

/**
 * Whether `space-insert` applies to an entity: four letters or digits in a row, so that two
 * are still neighbors after `confusable` has merged two pairs, and no `regroup`.
 */
export function canInsertSpace(type: string, canonical: string): boolean {
  return !canRegroup(type, canonical) && /[\p{L}\p{N}]{4}/u.test(canonical);
}

/** Puts one space between two letters or digits that stand next to each other. */
export function insertSpace(value: string, random: Random): string {
  const places: number[] = [];
  for (let at = 1; at < value.length; at += 1) {
    if (/^[\p{L}\p{N}]{2}$/u.test(value.slice(at - 1, at + 1))) places.push(at);
  }
  if (places.length === 0) return value;
  const at = random.pick(places);
  return `${value.slice(0, at)} ${value.slice(at)}`;
}

/** Whether `space-drop` applies to an entity: a space in its value, and no `regroup`. */
export function canDropSpace(type: string, canonical: string): boolean {
  return !canRegroup(type, canonical) && canonical.includes(" ");
}

/**
 * Removes one space of a value. `inserted` is where `space-insert` put one, if it did: that
 * space stays, so that the two models together never give back the value they started from.
 */
export function dropSpace(value: string, random: Random, inserted?: number): string {
  const places = [...value.matchAll(/ /g)].map((space) => space.index);
  const own = places.filter((at) => at !== inserted);
  if (own.length === 0) return value;
  const at = random.pick(own);
  return value.slice(0, at) + value.slice(at + 1);
}

/** Whether `linebreak` applies to an entity: at least six significant characters. */
export function canBreak(canonical: string): boolean {
  return separatorsOut(canonical).length >= 6;
}

/**
 * Breaks a value across two lines. At a hyphen the break follows it; at a space the
 * newline replaces it; a value with neither gets a hyphen and a newline after at least
 * three characters. The second line may start with up to four spaces.
 */
export function breakLine(value: string, random: Random): string {
  const places: number[] = [];
  for (let at = 1; at < value.length - 1; at += 1) {
    if (value[at] === "-" || value[at] === " ") places.push(at);
  }
  const indent = random.chance(0.5) ? " ".repeat(random.between(1, 4)) : "";
  if (places.length === 0) {
    const at = random.between(3, Math.max(3, value.length - 2));
    return `${value.slice(0, at)}-\n${indent}${value.slice(at)}`;
  }
  const at = random.pick(places);
  const head = value[at] === "-" ? value.slice(0, at + 1) : value.slice(0, at);
  return `${head}\n${indent}${value.slice(at + 1)}`;
}
