// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Value generators for the entity types of docs/reference/generator.md, each with the validator its
// property test runs. Values are random, valid under the strictest common validator for
// their type, and never a well-known sample value.

import type { Random } from "./prng.js";
import {
  CITIES,
  type City,
  EMAIL_DOMAINS,
  FAMILY_NAMES,
  GIVEN_NAMES_MR,
  GIVEN_NAMES_MS,
  MONTHS,
  PLAIN_LETTERS,
  STREET_NAMES,
  STREET_SUFFIXES,
  USERNAME_FIRST,
  USERNAME_SECOND,
} from "./vocabulary.js";

const DIGITS = "0123456789";
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Whether a string of digits passes the Luhn check. */
export function luhn(digits: string): boolean {
  if (!/^[0-9]+$/.test(digits)) return false;
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/** The digit that makes `digits` followed by it pass the Luhn check. */
export function luhnDigit(digits: string): string {
  for (const digit of DIGITS) if (luhn(digits + digit)) return digit;
  return "0";
}

function digitsOf(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

// ---------------------------------------------------------------------------- PERSON

/** A person a document is about. */
export interface Person {
  readonly given: string;
  /** One capital letter. */
  readonly middle: string;
  readonly family: string;
  /** Written before the family name in prose, and never inside a span. */
  readonly title: "Mr." | "Ms.";
}

/** The four forms a name is written in (docs/reference/generator.md). */
export const NAME_FORMS = ["first-last", "first-m-last", "LAST-FIRST-M", "last-first"] as const;
/** One of {@link NAME_FORMS}. */
export type NameForm = (typeof NAME_FORMS)[number];

/** A random person. */
export function person(random: Random): Person {
  const title = random.chance(0.5) ? "Ms." : "Mr.";
  return {
    given: random.pick(title === "Ms." ? GIVEN_NAMES_MS : GIVEN_NAMES_MR),
    middle: random.pick([...LETTERS]),
    family: random.pick(FAMILY_NAMES),
    title,
  };
}

/** A person's name in one form. */
export function personName(who: Person, form: NameForm): string {
  if (form === "first-last") return `${who.given} ${who.family}`;
  if (form === "first-m-last") return `${who.given} ${who.middle}. ${who.family}`;
  if (form === "last-first") return `${who.family}, ${who.given}`;
  return `${who.family}, ${who.given} ${who.middle}`.toUpperCase();
}

const GIVEN = new Set([...GIVEN_NAMES_MS, ...GIVEN_NAMES_MR]);
const FAMILY = new Set(FAMILY_NAMES);
const GIVEN_UPPER = new Set([...GIVEN].map((name) => name.toUpperCase()));
const FAMILY_UPPER = new Set(FAMILY_NAMES.map((name) => name.toUpperCase()));

/** Whether a value is a name from the lists in one of the four forms, or a part of one. */
export function isPersonName(value: string): boolean {
  if (GIVEN.has(value) || FAMILY.has(value)) return true;
  const comma = value.indexOf(", ");
  if (comma > 0) {
    const family = value.slice(0, comma);
    const rest = value.slice(comma + 2);
    if (FAMILY.has(family) && GIVEN.has(rest)) return true;
    return FAMILY_UPPER.has(family) && / [A-Z]$/.test(rest) && GIVEN_UPPER.has(rest.slice(0, -2));
  }
  for (const given of GIVEN) {
    if (!value.startsWith(`${given} `)) continue;
    const rest = value.slice(given.length + 1);
    if (FAMILY.has(rest) || (/^[A-Z]\. /.test(rest) && FAMILY.has(rest.slice(3)))) return true;
  }
  return false;
}

// --------------------------------------------------------------------- DATE_OF_BIRTH

/** A calendar date. */
export interface Day {
  readonly year: number;
  /** 1 to 12. */
  readonly month: number;
  readonly day: number;
}

/** The five forms a date of birth is written in (docs/reference/generator.md). */
export const DATE_FORMS = [
  "MM/DD/YYYY",
  "M/D/YY",
  "YYYY-MM-DD",
  "Month D, YYYY",
  "DD-MON-YYYY",
] as const;
/** One of {@link DATE_FORMS}. */
export type DateForm = (typeof DATE_FORMS)[number];

function daysIn(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** A random day between two years, both included. */
export function dayBetween(random: Random, firstYear: number, lastYear: number): Day {
  const year = random.between(firstYear, lastYear);
  const month = random.between(1, 12);
  return { year, month, day: random.between(1, daysIn(year, month)) };
}

/** The day that many days before a date. */
export function daysBefore(date: Day, count: number): Day {
  let { year, month, day } = date;
  for (let left = count; left > 0; left -= 1) {
    day -= 1;
    if (day >= 1) continue;
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
    day = daysIn(year, month);
  }
  return { year, month, day };
}

/** A random date of birth: 1930 to 2020. */
export function dateOfBirth(random: Random): Day {
  return dayBetween(random, 1930, 2020);
}

/** A date in one form. */
export function formatDay(date: Day, form: DateForm): string {
  const { year, month, day } = date;
  const name = MONTHS[month - 1] ?? "";
  if (form === "MM/DD/YYYY") return `${pad(month, 2)}/${pad(day, 2)}/${year}`;
  if (form === "M/D/YY") return `${month}/${day}/${pad(year % 100, 2)}`;
  if (form === "YYYY-MM-DD") return `${year}-${pad(month, 2)}-${pad(day, 2)}`;
  if (form === "Month D, YYYY") return `${name} ${day}, ${year}`;
  return `${pad(day, 2)}-${name.slice(0, 3).toUpperCase()}-${year}`;
}

function realDay(year: number, month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month);
}

/** The date a value holds, in any of the five forms, or `undefined`. */
export function parseDay(value: string): Day | undefined {
  let found: Day | undefined;
  let match = /^([0-9]{2})\/([0-9]{2})\/([0-9]{4})$/.exec(value);
  if (match) found = { year: Number(match[3]), month: Number(match[1]), day: Number(match[2]) };
  match = /^([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{2})$/.exec(value);
  if (match) {
    const short = Number(match[3]);
    found = {
      year: short >= 30 ? 1900 + short : 2000 + short,
      month: Number(match[1]),
      day: Number(match[2]),
    };
  }
  match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(value);
  if (match) found = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  match = /^([A-Z][a-z]+) ([0-9]{1,2}), ([0-9]{4})$/.exec(value);
  if (match)
    found = {
      year: Number(match[3]),
      month: MONTHS.indexOf(match[1] ?? "") + 1,
      day: Number(match[2]),
    };
  match = /^([0-9]{2})-([A-Z]{3})-([0-9]{4})$/.exec(value);
  if (match) {
    const month = MONTHS.findIndex((name) => name.slice(0, 3).toUpperCase() === match?.[2]) + 1;
    found = { year: Number(match[3]), month, day: Number(match[1]) };
  }
  return found !== undefined && realDay(found.year, found.month, found.day) ? found : undefined;
}

/** Whether a value is a real date from 1930 to 2020 in one of the five forms. */
export function isDateOfBirth(value: string): boolean {
  const date = parseDay(value);
  return date !== undefined && date.year >= 1930 && date.year <= 2020;
}

// ---------------------------------------------------------- STREET_ADDRESS, CITY, ZIP

// A number, an invented street and a suffix, with a unit in about a third; or a PO box.
function addressLine(random: Random, unit: (random: Random) => string): string {
  if (random.chance(0.08)) return `PO Box ${random.between(100, 9999)}`;
  const line = `${random.between(1, 9899)} ${random.pick(STREET_NAMES)} ${random.pick(STREET_SUFFIXES)}`;
  return random.chance(0.3) ? `${line}, ${unit(random)}` : line;
}

function homeUnit(random: Random): string {
  const kind = random.pick(["Apt", "Unit", "#"] as const);
  if (kind === "Apt") return `Apt ${random.between(1, 40)}${random.pick(["", "A", "B", "C"])}`;
  return kind === "Unit" ? `Unit ${random.between(1, 220)}` : `#${random.between(1, 60)}`;
}

/**
 * A home's street address: a number, an invented street and a suffix, sometimes an
 * apartment or a unit; or a PO box.
 */
export function streetAddress(random: Random): string {
  return addressLine(random, homeUnit);
}

/** A facility's street address: as a home's, with a suite where a home has an apartment. */
export function facilityAddress(random: Random): string {
  return addressLine(random, (from) => `Suite ${from.between(1, 9) * 100}`);
}

const STREET = `[1-9][0-9]{0,3} (${STREET_NAMES.join("|")}) (${STREET_SUFFIXES.join("|")})`;
const PO_BOX = /^PO Box [1-9][0-9]{2,3}$/;
const HOME_STREET = new RegExp(
  `^${STREET}(, (Apt [0-9]{1,2}[ABC]?|Unit [0-9]{1,3}|#[0-9]{1,2}))?$`,
);
const FACILITY_STREET = new RegExp(`^${STREET}(, Suite [1-9]00)?$`);

/** Whether a value is a street address or a PO box as {@link streetAddress} writes them. */
export function isStreetAddress(value: string): boolean {
  return HOME_STREET.test(value) || PO_BOX.test(value);
}

/** Whether a value is a street address or a PO box as {@link facilityAddress} writes them. */
export function isFacilityAddress(value: string): boolean {
  return FACILITY_STREET.test(value) || PO_BOX.test(value);
}

/** A random city from the list of real city and state pairs. */
export function city(random: Random): City {
  return random.pick(CITIES);
}

/** Whether a value is a city on the list. */
export function isCity(value: string): boolean {
  return CITIES.some((entry) => entry.city === value);
}

/** A ZIP code in the state's range: five digits, sometimes with four more. */
export function zipCode(random: Random, place: City): string {
  const [low, high] = place.zipPrefix;
  const five = `${pad(random.between(low, high), 3)}${random.text(DIGITS, 2)}`;
  return random.chance(0.25) ? `${five}-${random.text(DIGITS, 4)}` : five;
}

/** Whether a value is a ZIP code in the range of the city's state. */
export function isZipCode(value: string, place: City): boolean {
  if (!/^[0-9]{5}(-[0-9]{4})?$/.test(value)) return false;
  const prefix = Number(value.slice(0, 3));
  return prefix >= place.zipPrefix[0] && prefix <= place.zipPrefix[1];
}

// ----------------------------------------------------------------------- PHONE, EMAIL

/** The five forms a phone number is written in. */
export const PHONE_FORMS = [
  "(AAA) EEE-LLLL",
  "AAA-EEE-LLLL",
  "AAA.EEE.LLLL",
  "AAA EEE LLLL",
  "1-AAA-EEE-LLLL",
] as const;

/** A phone number: a real area code, exchange 555, line 0100 to 0199. */
export function phone(random: Random, areaCode: string): string {
  const line = pad(random.between(100, 199), 4);
  return random
    .pick(PHONE_FORMS)
    .replace("AAA", areaCode)
    .replace("EEE", "555")
    .replace("LLLL", line);
}

/** Whether a value is a phone number in the range reserved for fiction, in one of the five forms. */
export function isPhone(value: string): boolean {
  const shape = value.replace(/[0-9]/g, "9");
  const shapes = PHONE_FORMS.map((form) => form.replace(/[AEL]/g, "9").replace("1-", "9-"));
  if (!shapes.includes(shape)) return false;
  const digits = digitsOf(value).slice(-10);
  const line = Number(digits.slice(6));
  return (
    CITIES.some((entry) => entry.areaCode === digits.slice(0, 3)) &&
    digits.slice(3, 6) === "555" &&
    line >= 100 &&
    line <= 199 &&
    (digitsOf(value).length === 10 || value.startsWith("1-"))
  );
}

function plain(name: string): string {
  return [...name.toLowerCase()]
    .map((letter) => PLAIN_LETTERS[letter] ?? letter)
    .join("")
    .replace(/[^a-z]/g, "");
}

/** An email address: the local part from the person's name, on an invented domain. */
export function email(random: Random, who: Person): string {
  const given = plain(who.given);
  const family = plain(who.family);
  const local = random.pick([
    `${given}.${family}`,
    `${given[0] ?? ""}${family}`,
    `${given}_${family}`,
    `${given}${family[0] ?? ""}${random.between(10, 99)}`,
    `${family}.${given}`,
  ]);
  return `${local}@${random.pick(EMAIL_DOMAINS)}`;
}

/** Whether a value is an address on one of the invented domains. */
export function isEmail(value: string): boolean {
  const at = value.indexOf("@");
  return (
    /^[a-z]+([._][a-z]+)?[0-9]{0,2}$/.test(value.slice(0, at)) &&
    EMAIL_DOMAINS.includes(value.slice(at + 1))
  );
}

// ------------------------------------------------------------------------------ US_SSN

const SSN_SAMPLES = ["078051120", "219099999", "123456789"];

/** A Social Security number: dashed, spaced or plain. */
export function ssn(random: Random): string {
  for (;;) {
    let area = random.between(1, 898);
    if (area >= 666) area += 1;
    const digits = `${pad(area, 3)}${pad(random.between(1, 99), 2)}${pad(random.between(1, 9999), 4)}`;
    if (!isSsn(digits)) continue;
    const separator = random.pick(["-", "-", "-", " ", ""]);
    return [digits.slice(0, 3), digits.slice(3, 5), digits.slice(5)].join(separator);
  }
}

/** Whether a value is a number the rules of docs/reference/generator.md allow, in one of the three forms. */
export function isSsn(value: string): boolean {
  const match = /^([0-9]{3})([- ]?)([0-9]{2})\2([0-9]{4})$/.exec(value);
  if (!match) return false;
  const [, area = "", , group = "", serial = ""] = match;
  const digits = area + group + serial;
  return (
    area !== "000" &&
    area !== "666" &&
    area < "900" &&
    group !== "00" &&
    serial !== "0000" &&
    !SSN_SAMPLES.includes(digits) &&
    !/^([0-9])\1{8}$/.test(digits)
  );
}

// ------------------------------------------------------------------------- CREDIT_CARD

interface Brand {
  readonly prefixes: readonly string[];
  readonly groups: readonly number[];
}

const BRANDS: readonly Brand[] = [
  { prefixes: ["4"], groups: [4, 4, 4, 4] },
  { prefixes: ["51", "52", "53", "54", "55", "2221", "2720"], groups: [4, 4, 4, 4] },
  { prefixes: ["6011", "65"], groups: [4, 4, 4, 4] },
  { prefixes: ["34", "37"], groups: [4, 6, 5] },
];

// The numbers payment processors publish for testing.
const CARD_SAMPLES = [
  "4111111111111111",
  "4242424242424242",
  "4012888888881881",
  "4000056655665556",
  "5555555555554444",
  "5105105105105100",
  "5200828282828210",
  "2223003122003222",
  "6011111111111117",
  "6011000990139424",
  "378282246310005",
  "371449635398431",
  "378734493671000",
];

function grouped(digits: string, groups: readonly number[]): string {
  const parts: string[] = [];
  let at = 0;
  for (const size of groups) {
    parts.push(digits.slice(at, at + size));
    at += size;
  }
  return parts.join(" ");
}

/** A card number: Luhn-valid, with a brand's prefix, length and grouping. */
export function creditCard(random: Random): string {
  for (;;) {
    const brand = random.pick(BRANDS);
    const length = brand.groups.reduce((sum, size) => sum + size, 0);
    const prefix = random.pick(brand.prefixes);
    const body = prefix + random.text(DIGITS, length - prefix.length - 1);
    const digits = body + luhnDigit(body);
    if (isCreditCard(grouped(digits, brand.groups))) return grouped(digits, brand.groups);
  }
}

/** Whether a value is a Luhn-valid number in a brand's shape that is not a published sample. */
export function isCreditCard(value: string): boolean {
  const digits = digitsOf(value);
  const brand = BRANDS.find(
    ({ prefixes, groups }) =>
      prefixes.some((prefix) => digits.startsWith(prefix)) && grouped(digits, groups) === value,
  );
  return (
    brand !== undefined &&
    luhn(digits) &&
    !CARD_SAMPLES.includes(digits) &&
    !/^([0-9])\1+$/.test(digits)
  );
}

// --------------------------------------------- MRN, ACCOUNT_NUMBER, MEMBER_ID, MEDICARE

/** A medical record number: 7 to 10 digits, or two or three letters then six or seven digits. */
export function mrn(random: Random): string {
  return random.chance(0.6)
    ? random.text("123456789", 1) + random.text(DIGITS, random.between(6, 9))
    : random.text(LETTERS, random.between(2, 3)) + random.text(DIGITS, random.between(6, 7));
}

/** Whether a value has the shape of one of the record number schemes. */
export function isMrn(value: string): boolean {
  return /^([1-9][0-9]{6,9}|[A-Z]{2,3}[0-9]{6,7})$/.test(value);
}

/** An account number: 8 to 12 digits, sometimes in two or three hyphenated groups. */
export function accountNumber(random: Random): string {
  const digits = random.text("123456789", 1) + random.text(DIGITS, random.between(7, 11));
  let first = random.between(3, 4);
  if (!random.chance(0.3)) return digits;
  // A last group of one digit is never written: move a digit, or write two groups.
  if (digits.length - first - 4 === 1) first = first === 3 ? 4 : 3;
  const groups = [digits.slice(0, first), digits.slice(first, first + 4), digits.slice(first + 4)];
  return groups.filter((group) => group !== "").join("-");
}

/** Whether a value is 8 to 12 digits, plain or in two or three hyphenated groups. */
export function isAccountNumber(value: string): boolean {
  const digits = digitsOf(value);
  return (
    /^[1-9][0-9]{7,11}$/.test(digits) && /^([0-9]+|[0-9]{3,4}-[0-9]{4}(-[0-9]{2,5})?)$/.test(value)
  );
}

/** A member id in one of several payer schemes, sometimes with a two-digit suffix. */
export function memberId(random: Random): string {
  const id = random.pick([
    random.text(LETTERS, 3) + random.text(DIGITS, 9),
    random.text("123456789", 1) + random.text(DIGITS, random.between(8, 11)),
    random.text(LETTERS, 1) + random.text(DIGITS, 8),
  ]);
  return random.chance(0.25) ? `${id}-${pad(random.between(0, 9), 2)}` : id;
}

/** Whether a value has the shape of one of the member id schemes. */
export function isMemberId(value: string): boolean {
  return /^([A-Z]{3}[0-9]{9}|[1-9][0-9]{8,11}|[A-Z][0-9]{8})(-[0-9]{2})?$/.test(value);
}

const MBI_LETTERS = "ACDEFGHJKMNPQRTUVWXY";
const MBI_EITHER = DIGITS + MBI_LETTERS;
const MBI_SAMPLE = "1EG4TE5MK73";

/** A Medicare number in the CMS format, plain or as 4-3-4 with hyphens. */
export function medicareNumber(random: Random): string {
  for (;;) {
    const id =
      random.text("123456789", 1) +
      random.text(MBI_LETTERS, 1) +
      random.text(MBI_EITHER, 1) +
      random.text(DIGITS, 1) +
      random.text(MBI_LETTERS, 1) +
      random.text(MBI_EITHER, 1) +
      random.text(DIGITS, 1) +
      random.text(MBI_LETTERS, 2) +
      random.text(DIGITS, 2);
    if (id === MBI_SAMPLE) continue;
    return random.chance(0.5) ? id : `${id.slice(0, 4)}-${id.slice(4, 7)}-${id.slice(7)}`;
  }
}

/** Whether a value is a Medicare number in the CMS format that is not CMS's sample. */
export function isMedicareNumber(value: string): boolean {
  if (!/^[0-9A-Z]{11}$|^[0-9A-Z]{4}-[0-9A-Z]{3}-[0-9A-Z]{4}$/.test(value)) return false;
  const id = value.replace(/-/g, "");
  const letter = `[${MBI_LETTERS}]`;
  const either = `[0-9${MBI_LETTERS}]`;
  const shape = new RegExp(
    `^[1-9]${letter}${either}[0-9]${letter}${either}[0-9]${letter}{2}[0-9]{2}$`,
  );
  return shape.test(id) && id !== MBI_SAMPLE;
}

// ------------------------------------------------------------------------ IP_ADDRESS

// The IPv4 blocks that are not public unicast (the IANA special-purpose registry), as a
// first address and a prefix length: this network, private, shared, loopback,
// link-local, protocol assignments, documentation, AS112, AMT, the 6to4 relay,
// benchmarking, multicast and reserved. Multicast is not in the registry but is not
// unicast either.
const IPV4_SPECIAL: readonly (readonly [string, number])[] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.31.196.0", 24],
  ["192.52.193.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["192.175.48.0", 24],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

// Public resolvers a reader would know on sight.
const RESOLVERS = [
  "1.1.1.1",
  "1.0.0.1",
  "8.8.8.8",
  "8.8.4.4",
  "9.9.9.9",
  "149.112.112.112",
  "208.67.222.222",
  "208.67.220.220",
  "4.2.2.1",
  "4.2.2.2",
  "2606:4700:4700::1111",
  "2606:4700:4700::1001",
  "2001:4860:4860::8888",
  "2001:4860:4860::8844",
  "2620:fe::fe",
  "2620:fe::9",
];

function ipv4Number(octets: readonly number[]): number {
  return octets.reduce((number, octet) => number * 256 + octet, 0);
}

function inBlock(address: number, [first, length]: readonly [string, number]): boolean {
  const size = 2 ** (32 - length);
  const start = ipv4Number(first.split(".").map(Number));
  return address >= start && address < start + size;
}

function isIpv4(value: string): boolean {
  if (!/^(0|[1-9][0-9]{0,2})(\.(0|[1-9][0-9]{0,2})){3}$/.test(value)) return false;
  const octets = value.split(".").map(Number);
  if (octets.some((octet) => octet > 255)) return false;
  const last = octets[3] ?? 0;
  const address = ipv4Number(octets);
  return last >= 1 && last <= 254 && !IPV4_SPECIAL.some((block) => inBlock(address, block));
}

function ipv4(random: Random): string {
  for (;;) {
    const value = [
      random.between(1, 223),
      random.between(0, 255),
      random.between(0, 255),
      random.between(1, 254),
    ].join(".");
    if (isIpv4(value) && !RESOLVERS.includes(value)) return value;
  }
}

/**
 * An IPv6 address in the compressed form of RFC 5952: lowercase, no leading zeros, and
 * the longest run of two or more zero groups, the first of equal runs, written `::`.
 */
export function compressIpv6(groups: readonly number[]): string {
  let start = -1;
  let length = 0;
  for (let at = 0; at < groups.length; at += 1) {
    let run = 0;
    while (groups[at + run] === 0) run += 1;
    if (run > length) [start, length] = [at, run];
    at += run;
  }
  const hex = groups.map((group) => group.toString(16));
  if (length < 2) return hex.join(":");
  return `${hex.slice(0, start).join(":")}::${hex.slice(start + length).join(":")}`;
}

function ipv6Groups(value: string): number[] | undefined {
  const halves = value.split("::");
  if (halves.length > 2) return undefined;
  const parse = (half: string | undefined) => (half ? half.split(":") : []);
  const head = parse(halves[0]);
  const tail = parse(halves[1]);
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return undefined;
  const parts = [...head, ...Array<string>(halves.length === 1 ? 0 : missing).fill("0"), ...tail];
  if (!parts.every((part) => /^[0-9a-f]{1,4}$/.test(part))) return undefined;
  return parts.map((part) => Number.parseInt(part, 16));
}

// Global unicast is 2000::/3. Inside it, the blocks of the IANA special-purpose registry
// are not an address a person's device signs in from: protocol assignments
// (2001::/23), documentation (2001:db8::/32 and 3fff::/20), 6to4 (2002::/16) and AS112
// direct delegation (2620:4f:8000::/48).
function isPublicIpv6(groups: readonly number[]): boolean {
  const [first = 0, second = 0, third = 0] = groups;
  if (first < 0x2000 || first > 0x3fff) return false;
  if (first === 0x2001 && (second <= 0x01ff || second === 0x0db8)) return false;
  if (first === 0x3fff && second <= 0x0fff) return false;
  if (first === 0x2620 && second === 0x004f && third === 0x8000) return false;
  return first !== 0x2002;
}

function isIpv6(value: string): boolean {
  const groups = ipv6Groups(value);
  return groups !== undefined && compressIpv6(groups) === value && isPublicIpv6(groups);
}

// A /64 in the blocks the regional registries allocate from, then an interface of four
// groups that is often a small number after zeros, so `::` turns up.
function ipv6(random: Random): string {
  for (;;) {
    const registry = random.pick([0x2400, 0x2600, 0x2800, 0x2a00, 0x2c00]);
    const network = [
      registry + random.below(16),
      random.below(0x10000),
      random.below(0x10000),
      random.below(0x10000),
    ];
    const host = random.chance(0.6)
      ? [0, 0, 0, random.between(1, 0xfff)]
      : [
          random.below(0x10000),
          random.below(0x10000),
          random.below(0x10000),
          random.below(0x10000),
        ];
    const value = compressIpv6([...network, ...host]);
    if (isIpv6(value) && !RESOLVERS.includes(value)) return value;
  }
}

/** An IP address: IPv4 in dotted decimal, or in about one in five IPv6, compressed. */
export function ipAddress(random: Random): string {
  return random.chance(0.2) ? ipv6(random) : ipv4(random);
}

/**
 * Whether a value is a public unicast address, written as {@link ipAddress} writes it,
 * that is in no special-purpose or documentation block and is no well-known resolver.
 */
export function isIpAddress(value: string): boolean {
  return (isIpv4(value) || isIpv6(value)) && !RESOLVERS.includes(value);
}

// ------------------------------------------------------- US_DRIVERS_LICENSE, PASSPORT

/** The license number schemes, as shapes: `A` is a letter, `9` a digit. */
export const LICENSE_SCHEMES = [
  "A9999999",
  "999999999",
  "A999999999999",
  "A999-999-99-999-9",
  "AA999999",
] as const;

function fill(shape: string, random: Random): string {
  return [...shape]
    .map((mark) => {
      if (mark === "A") return random.text(LETTERS, 1);
      return mark === "9" ? random.text(DIGITS, 1) : mark;
    })
    .join("");
}

const COUNTING = "123456789";

function isCountingOrRepeated(digits: string): boolean {
  return digits === COUNTING || /^([0-9])\1+$/.test(digits);
}

/** A driver's license number in one of several state-style schemes. */
export function driversLicense(random: Random): string {
  for (;;) {
    const value = fill(random.pick(LICENSE_SCHEMES), random);
    if (isDriversLicense(value)) return value;
  }
}

/** Whether a value has the shape of a license scheme, and its digits do not count or repeat. */
export function isDriversLicense(value: string): boolean {
  const shape = value.replace(/[A-Z]/g, "A").replace(/[0-9]/g, "9");
  return (
    (LICENSE_SCHEMES as readonly string[]).includes(shape) && !isCountingOrRepeated(digitsOf(value))
  );
}

/** A passport number: nine digits, or a letter and eight digits. */
export function passportNumber(random: Random): string {
  for (;;) {
    const value = random.chance(0.5)
      ? random.text("123456789", 1) + random.text(DIGITS, 8)
      : random.text(LETTERS, 1) + random.text(DIGITS, 8);
    if (isPassportNumber(value)) return value;
  }
}

/** Whether a value is nine digits, or a letter and eight, that neither count nor repeat. */
export function isPassportNumber(value: string): boolean {
  return /^([0-9]{9}|[A-Z][0-9]{8})$/.test(value) && !isCountingOrRepeated(digitsOf(value));
}

// ---------------------------------------------------------------------- BANK_ACCOUNT

/** A bank account number: 8 to 17 digits, plain. */
export function bankAccount(random: Random): string {
  for (;;) {
    const value = random.text("123456789", 1) + random.text(DIGITS, random.between(7, 16));
    if (isBankAccount(value)) return value;
  }
}

/** Whether a value is 8 to 17 digits that are not one repeated digit. */
export function isBankAccount(value: string): boolean {
  return /^[0-9]{8,17}$/.test(value) && !/^([0-9])\1+$/.test(value);
}

// The first two digits of a routing number: a Federal Reserve district, its thrift
// range, or the traveler's checks prefix.
const ROUTING_PREFIXES = [
  ...Array.from({ length: 12 }, (_, at) => pad(at + 1, 2)),
  ...Array.from({ length: 12 }, (_, at) => pad(at + 21, 2)),
  ...Array.from({ length: 12 }, (_, at) => pad(at + 61, 2)),
  "80",
];

function abaSum(digits: string): number {
  const weights = [3, 7, 1, 3, 7, 1, 3, 7, 1];
  return [...digits].reduce((sum, digit, at) => sum + Number(digit) * (weights[at] ?? 0), 0);
}

/** A routing number: a real prefix, then digits that pass the ABA checksum. */
export function routingNumber(random: Random): string {
  const body = random.pick(ROUTING_PREFIXES) + random.text(DIGITS, 6);
  return body + String((10 - (abaSum(`${body}0`) % 10)) % 10);
}

/** Whether a value is nine digits with a real prefix that pass the ABA checksum. */
export function isRoutingNumber(value: string): boolean {
  return (
    /^[0-9]{9}$/.test(value) &&
    ROUTING_PREFIXES.includes(value.slice(0, 2)) &&
    abaSum(value) % 10 === 0
  );
}

// -------------------------------------------------------------------------- USERNAME

/** A username: from the person's name, or two invented words and two digits. */
export function username(random: Random, who: Person): string {
  if (random.chance(0.3)) {
    const join = random.pick(["", "_", "."]);
    return `${random.pick(USERNAME_FIRST)}${join}${random.pick(USERNAME_SECOND)}${pad(random.between(0, 99), 2)}`;
  }
  const given = plain(who.given);
  const family = plain(who.family);
  const digits = pad(random.between(0, 99), 2);
  const forms = [
    `${given[0] ?? ""}${family}`,
    `${given}.${family}${digits}`,
    `${family}_${given[0] ?? ""}`,
    `${given}${family[0] ?? ""}${digits}`,
    `${given}_${family}`,
    `${family}${given[0] ?? ""}${digits}`,
  ].filter((form) => form.length >= 4 && form.length <= 20);
  // A name too long for every form still gives one: the given name and two digits.
  return forms.length > 0 ? random.pick(forms) : `${given.slice(0, 18)}${digits}`;
}

/** Whether a value is 4 to 20 lowercase letters, digits, dots and underscores, starting with a letter. */
export function isUsername(value: string): boolean {
  return /^[a-z][a-z0-9]*([._][a-z0-9]+)*$/.test(value) && value.length >= 4 && value.length <= 20;
}

// ------------------------------------------------------------- Neutral spans and decoys

/** A provider NPI: ten digits starting with 1 or 2, Luhn-valid behind the prefix 80840. */
export function npi(random: Random): string {
  const body = random.pick(["1", "2"]) + random.text(DIGITS, 8);
  return body + luhnDigit(`80840${body}`);
}

/** Whether a value is a ten-digit NPI that passes its check. */
export function isNpi(value: string): boolean {
  return /^[12][0-9]{9}$/.test(value) && luhn(`80840${value}`);
}

/** A tax id in the employer shape: two digits, a hyphen, seven digits. */
export function taxId(random: Random): string {
  return `${random.text("123456789", 1)}${random.text(DIGITS, 1)}-${random.text(DIGITS, 7)}`;
}

/** A group number: five to seven digits, or two letters and five digits. */
export function groupNumber(random: Random): string {
  return random.chance(0.5)
    ? random.text("123456789", 1) + random.text(DIGITS, random.between(4, 6))
    : random.text(LETTERS, 2) + random.text(DIGITS, 5);
}

/** A claim number: a short prefix and ten digits. */
export function claimNumber(random: Random): string {
  return `${random.pick(["CLM", "C", "ICN"])}${random.text(DIGITS, 10)}`;
}

/** A procedure code in the right shape: five digits, or a letter and four digits. */
export function procedureCode(random: Random): string {
  return random.chance(0.8)
    ? random.text("123456789", 1) + random.text(DIGITS, 4)
    : random.text("AGJQ", 1) + random.text(DIGITS, 4);
}

/** A diagnosis code in the ICD-10 shape, such as E11.9. */
export function diagnosisCode(random: Random): string {
  const stem = random.text("ABCDEFGHIJKLMNRSTZ", 1) + random.text(DIGITS, 2);
  return random.chance(0.85) ? `${stem}.${random.text(DIGITS, random.between(1, 2))}` : stem;
}

/** An amount of money from a number of cents, such as $1,284.00. */
export function amount(cents: number): string {
  const dollars = String(Math.floor(cents / 100)).replace(/\B(?=([0-9]{3})+$)/g, ",");
  return `$${dollars}.${pad(cents % 100, 2)}`;
}

/** The pharmacy plan codes of an insurance card. */
export function planCodes(random: Random): { bin: string; pcn: string; group: string } {
  return {
    bin: random.text("0", 1) + random.text(DIGITS, 5),
    pcn: random.text(LETTERS, random.between(2, 4)) + random.text(DIGITS, random.between(0, 3)),
    group: `RX${random.text(LETTERS + DIGITS, random.between(3, 5))}`,
  };
}

/** A support ticket number: `#` and six or seven digits. */
export function ticketNumber(random: Random): string {
  return `#${random.text("123456789", 1)}${random.text(DIGITS, random.between(5, 6))}`;
}

/** An order number: two or three letters, then two groups of four letters and digits. */
export function orderNumber(random: Random): string {
  const group = () => random.text(LETTERS + DIGITS, 4);
  return `${random.text(LETTERS, random.between(2, 3))}-${group()}-${group()}`;
}

/** A product code: three letters, four or five digits, and sometimes a variant of two letters. */
export function productCode(random: Random): string {
  const code = `${random.text(LETTERS, 3)}-${random.text(DIGITS, random.between(4, 5))}`;
  return random.chance(0.4) ? `${code}-${random.text(LETTERS, 2)}` : code;
}

/** An error code: a subsystem and three digits, such as `SYNC-504`, or `E` and four digits. */
export function errorCode(random: Random): string {
  return random.chance(0.6)
    ? `${random.pick(["AUTH", "SYNC", "PAY", "NET", "CART", "LOGIN"])}-${random.between(100, 599)}`
    : `E${random.text("123456789", 1)}${random.text(DIGITS, 3)}`;
}

/** An app build number: four dotted numbers, each at most 255, shaped like an IPv4 address. */
export function buildNumber(random: Random): string {
  return [
    random.between(1, 24),
    random.between(0, 20),
    random.between(0, 40),
    random.between(1, 254),
  ].join(".");
}
