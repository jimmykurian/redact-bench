// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { ratio, round4, tenThousandths, wilsonInterval } from "./statistics.js";

describe("ratios", () => {
  it.each([
    { numerator: 1, denominator: 3, expected: 0.3333 },
    { numerator: 12, denominator: 32, expected: 0.375 },
    { numerator: 8, denominator: 27, expected: 0.2963 },
    { numerator: 0, denominator: 5, expected: 0 },
    { numerator: 0, denominator: 0, expected: null },
  ])("gives $expected for $numerator of $denominator", ({ numerator, denominator, expected }) => {
    // Act
    const result = ratio(numerator, denominator);

    // Assert
    expect(result).toBe(expected);
  });

  it("rounds to four decimals and compares in ten-thousandths", () => {
    // Assert
    expect(round4(0.81344)).toBe(0.8134);
    expect(round4(0.81345)).toBe(0.8135);
    expect(tenThousandths(0.2963)).toBe(2963);
  });
});

describe("wilsonInterval", () => {
  it.each([
    { name: "188 of 200 (docs/reference/scoring.md)", k: 188, n: 200, expected: [0.8981, 0.9653] },
    { name: "200 of 200 (docs/reference/scoring.md)", k: 200, n: 200, expected: [0.9812, 1] },
    { name: "0 of 200", k: 0, n: 200, expected: [0, 0.0188] },
    { name: "1 of 3", k: 1, n: 3, expected: [0.0615, 0.7923] },
  ])("gives the interval for $name", ({ k, n, expected }) => {
    // Act
    const interval = wilsonInterval(k, n);

    // Assert
    expect(interval).toEqual(expected);
  });

  it("is null when there is nothing to count", () => {
    // Act
    const interval = wilsonInterval(0, 0);

    // Assert
    expect(interval).toBeNull();
  });
});
