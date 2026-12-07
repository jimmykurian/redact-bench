// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// Ratios and the Wilson interval (docs/reference/scoring.md).

/** Rounds to four decimals, the precision of every ratio in a report. */
export function round4(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}

/** A ratio as whole ten-thousandths, the unit the gate compares in. */
export function tenThousandths(value: number): number {
  return Math.round(value * 1e4);
}

/** `numerator / denominator`, rounded; `null` when the denominator is zero. */
export function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : round4(numerator / denominator);
}

const Z = 1.959964;

/**
 * The Wilson 95% interval for `k` of `n`, rounded and clamped to [0, 1]; `null` when `n`
 * is zero.
 */
export function wilsonInterval(k: number, n: number): readonly [number, number] | null {
  if (n === 0) return null;
  const p = k / n;
  const scale = 1 + (Z * Z) / n;
  const center = (p + (Z * Z) / (2 * n)) / scale;
  const half = (Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n))) / scale;
  return [round4(Math.max(0, center - half)), round4(Math.min(1, center + half))];
}
