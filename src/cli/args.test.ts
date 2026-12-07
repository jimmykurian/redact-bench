// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { RedactBenchError } from "../domain/errors.js";
import {
  choiceFlag,
  countFlag,
  type FlagSpec,
  flagOrConfig,
  ratioFlag,
  readArguments,
  readFlags,
} from "./args.js";

const SPEC: FlagSpec = {
  usage: "redact-bench score --corpus C --run DIR [--format F]",
  flags: ["corpus", "run", "format", "min-recall", "max-errors"],
  required: ["corpus"],
};

function failure(act: () => unknown): RedactBenchError {
  try {
    act();
  } catch (error) {
    if (error instanceof RedactBenchError) return error;
  }
  throw new Error("Expected a redact-bench error.");
}

describe("readFlags", () => {
  it.each([
    { name: "separate values", argv: ["--corpus", "a", "--run", "b"] },
    { name: "values after an equals sign", argv: ["--corpus=a", "--run=b"] },
  ])("reads $name", ({ argv }) => {
    // Act
    const flags = readFlags(argv, SPEC);

    // Assert
    expect(flags).toEqual({ corpus: "a", run: "b" });
  });

  it.each([
    {
      name: "an unknown flag",
      argv: ["--corpus", "a", "--colour", "red"],
      says: '"--colour" is not a flag',
    },
    { name: "a short flag", argv: ["-c", "a"], says: '"-c" is not a flag' },
    { name: "a missing required flag", argv: ["--run", "b"], says: "--corpus is required" },
    { name: "a flag without its value", argv: ["--corpus"], says: "could not be read" },
    { name: "a stray word", argv: ["--corpus", "a", "extra"], says: "could not be read" },
  ])("refuses $name with the usage line", ({ argv, says }) => {
    // Act
    const error = failure(() => readFlags(argv, SPEC));

    // Assert
    expect(error.code).toBe("usage");
    expect(error.message).toContain(says);
    expect(error.message).toContain(`Usage: ${SPEC.usage}`);
  });
});

describe("flagOrConfig", () => {
  it.each([
    { name: "the flag when both are there", flags: { corpus: "a" }, configured: "b", value: "a" },
    { name: "the config when the flag is not given", flags: {}, configured: "b", value: "b" },
  ])("takes $name", ({ flags, configured, value }) => {
    // Act
    const result = flagOrConfig(flags, "corpus", configured, "corpus", SPEC);

    // Assert
    expect(result).toBe(value);
  });

  it.each([
    { name: "neither is there", flags: {}, configured: undefined },
    { name: "the flag is empty", flags: { corpus: "" }, configured: undefined },
  ])("names the flag and the config key when $name", ({ flags, configured }) => {
    // Act
    const error = failure(() => flagOrConfig(flags, "corpus", configured, "corpus", SPEC));

    // Assert
    expect(error.code).toBe("usage");
    expect(error.message).toContain(
      'No corpus was given; pass --corpus, or set "corpus" in the config.',
    );
    expect(error.message).toContain(`Usage: ${SPEC.usage}`);
  });
});

describe("typed flags", () => {
  it.each([
    { text: "0", value: 0 },
    { text: "0.95", value: 0.95 },
    { text: "1", value: 1 },
  ])("reads the ratio $text", ({ text, value }) => {
    // Act
    const result = ratioFlag({ "min-recall": text }, "min-recall", SPEC);

    // Assert
    expect(result).toBe(value);
  });

  it.each(["1.5", "-0.1", "half", "", " ", "95%"])("refuses the ratio %j", (text) => {
    // Act
    const error = failure(() => ratioFlag({ "min-recall": text }, "min-recall", SPEC));

    // Assert
    expect(error.code).toBe("usage");
    expect(error.message).toContain("--min-recall must be a number from 0 to 1");
  });

  it.each(["-1", "1.5", "two", ""])("refuses the count %j", (text) => {
    // Act
    const error = failure(() => countFlag({ "max-errors": text }, "max-errors", SPEC));

    // Assert
    expect(error.message).toContain("--max-errors must be a whole number");
  });

  it("reads a count, a choice and their absence", () => {
    // Assert
    expect(countFlag({ "max-errors": "3" }, "max-errors", SPEC)).toBe(3);
    expect(countFlag({}, "max-errors", SPEC)).toBeUndefined();
    expect(ratioFlag({}, "min-recall", SPEC)).toBeUndefined();
    expect(choiceFlag({ format: "json" }, "format", ["text", "json"], "text", SPEC)).toBe("json");
    expect(choiceFlag({}, "format", ["text", "json"], "text", SPEC)).toBe("text");
  });

  it("refuses a choice that is not listed", () => {
    // Act
    const error = failure(() =>
      choiceFlag({ format: "xml" }, "format", ["text", "json"], "text", SPEC),
    );

    // Assert
    expect(error.message).toContain("--format must be one of: text, json.");
  });
});

describe("readArguments", () => {
  const WITH_COMMAND: FlagSpec = {
    usage: "redact-bench run --corpus C <redactor> --out DIR",
    flags: ["corpus", "out"],
    repeated: ["opt"],
    command: true,
  };

  it("collects a repeated flag in the order given", () => {
    // Act
    const parsed = readArguments(["--opt", "a=1", "--corpus", "c", "--opt=b=2"], WITH_COMMAND);

    // Assert
    expect(parsed).toEqual({
      flags: { corpus: "c" },
      repeated: { opt: ["a=1", "b=2"] },
      switches: [],
    });
  });

  it("splits off the command after the first --", () => {
    // Act
    const parsed = readArguments(
      ["--corpus", "c", "--", "node", "r.mjs", "--out", "x"],
      WITH_COMMAND,
    );

    // Assert
    expect(parsed).toEqual({
      flags: { corpus: "c" },
      repeated: {},
      switches: [],
      command: ["node", "r.mjs", "--out", "x"],
    });
  });

  it("refuses -- on a command that takes no redactor", () => {
    // Arrange
    const plain: FlagSpec = { usage: "redact-bench validate --corpus C", flags: ["corpus"] };

    // Act
    const act = () => readArguments(["--corpus", "c", "--", "node"], plain);

    // Assert
    expect(act).toThrow(/Usage: redact-bench validate/);
  });
});
