// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The floor, the ceiling and the line to beat (docs/reference/redactors.md). None of them takes an option.

import type { Redactor } from "../../domain/redactor.js";

/** Redacts nothing: recall 0. */
export function noop(version: string): Redactor {
  return { name: "noop", version, offsets: "utf16", redact: () => ({ spans: [] }) };
}

/** One span over the whole text: recall 1, over-redaction 1. */
export function redactAll(version: string): Redactor {
  return {
    name: "redact-all",
    version,
    offsets: "utf16",
    redact: (text) => ({ spans: text.length === 0 ? [] : [{ start: 0, end: text.length }] }),
  };
}

function luhn(digits: string): boolean {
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

// Six textbook patterns: no names, no field labels, no context. Each span is labelled with
// its pattern's name, which the built-in label map reads (docs/reference/labels.md).
const PATTERNS: readonly {
  readonly label: string;
  readonly pattern: RegExp;
  readonly keep?: (match: string) => boolean;
}[] = [
  // Email address.
  { label: "EMAIL", pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  // US phone number, with or without a country code and an area code in parentheses.
  {
    label: "PHONE",
    pattern:
      /(?<![0-9])(?:\+?1[ .-]?)?(?:\([0-9]{3}\) ?|[0-9]{3}[ .-])[0-9]{3}[ .-][0-9]{4}(?![0-9])/g,
  },
  // Social Security number in 3-2-4 groups.
  { label: "SSN", pattern: /(?<![0-9])[0-9]{3}-[0-9]{2}-[0-9]{4}(?![0-9])/g },
  // Card number: 13 to 19 digits, single spaces or hyphens between them, Luhn-valid.
  {
    label: "CARD",
    pattern: /(?<![0-9])[0-9](?:[ -]?[0-9]){12,18}(?![0-9])/g,
    keep: (match) => luhn(match.replace(/[ -]/g, "")),
  },
  // Numeric date: 03/14/2024, 3-14-24 or 2024-03-14.
  {
    label: "DATE",
    pattern:
      /(?<![0-9])(?:[0-9]{1,2}[/-][0-9]{1,2}[/-](?:[0-9]{4}|[0-9]{2})|[0-9]{4}-[0-9]{2}-[0-9]{2})(?![0-9])/g,
  },
  // ZIP code, with or without the four-digit extension.
  { label: "ZIP", pattern: /(?<![0-9])[0-9]{5}(?:-[0-9]{4})?(?![0-9])/g },
];

/**
 * Six regular expressions: email, US phone, SSN, card number, numeric date and ZIP code.
 * It is the line a real redactor has to beat. Do not use it as one.
 */
export function regexBaseline(version: string): Redactor {
  return {
    name: "regex-baseline",
    version,
    offsets: "utf16",
    redact(text) {
      const spans: { start: number; end: number; label: string }[] = [];
      for (const { label, pattern, keep } of PATTERNS) {
        for (const match of text.matchAll(pattern)) {
          if (keep !== undefined && !keep(match[0])) continue;
          spans.push({ start: match.index, end: match.index + match[0].length, label });
        }
      }
      return { spans };
    },
  };
}
