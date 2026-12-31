// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

/** The use cases this layer holds, one per command that does work (docs/reference/cli.md). */
export const USE_CASES = [
  "generate",
  "ocr",
  "validate",
  "run",
  "score",
  "compare",
  "baseline",
  "doctor",
  "explain",
] as const;

/** One of the names in {@link USE_CASES}. */
export type UseCase = (typeof USE_CASES)[number];
