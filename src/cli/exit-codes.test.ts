// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { CorpusValidationError, ERROR_CODES, RedactBenchError } from "../domain/errors.js";
import { EXIT_NO_SCORE, exitCodeFor } from "./exit-codes.js";

describe("exitCodeFor", () => {
  it.each([
    { name: "a usage error", error: new RedactBenchError("usage", "No command was given.") },
    { name: "a not-implemented error", error: new RedactBenchError("not-implemented", "Not yet.") },
    ...ERROR_CODES.map((code) => ({
      name: `the code ${code}`,
      error: new RedactBenchError(code, "Something failed; fix it."),
    })),
    {
      name: "an invalid corpus",
      error: new CorpusValidationError([{ rule: "format", message: "The corpus has format 2." }]),
    },
    { name: "an error that is not ours", error: new TypeError("boom") },
    { name: "a thrown string", error: "boom" },
  ])("maps $name to 2, no score possible", ({ error }) => {
    // Act
    const code = exitCodeFor(error);

    // Assert
    expect(code).toBe(EXIT_NO_SCORE);
    expect(code).toBe(2);
  });
});
