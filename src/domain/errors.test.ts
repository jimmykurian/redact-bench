// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { CorpusValidationError, ERROR_CODES, RedactBenchError } from "./errors.js";

describe("RedactBenchError", () => {
  it.each(ERROR_CODES)("carries the code %s and its message", (code) => {
    // Arrange
    const message = "The corpus has no manifest.json; generate it again.";

    // Act
    const error = new RedactBenchError(code, message);

    // Assert
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("RedactBenchError");
    expect(error.code).toBe(code);
    expect(error.message).toBe(message);
  });
});

describe("CorpusValidationError", () => {
  it.each([
    { name: "one issue", count: 1, message: 'Document "intake-000003": first problem.' },
    {
      name: "several issues",
      count: 3,
      message: 'Document "intake-000003": first problem. (and 2 more)',
    },
  ])("carries $name and leads with the first", ({ count, message }) => {
    // Arrange
    const issues = Array.from({ length: count }, (_, index) => ({
      rule: "variant" as const,
      document: "intake-000003",
      message: `Document "intake-000003": ${index === 0 ? "first" : "another"} problem.`,
    }));

    // Act
    const error = new CorpusValidationError(issues);

    // Assert
    expect(error).toBeInstanceOf(RedactBenchError);
    expect(error.code).toBe("invalid-corpus");
    expect(error.message).toBe(message);
    expect(error.issues).toEqual(issues);
  });
});
