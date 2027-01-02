// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import type { RedactorLink } from "../app/ports.js";
import { RedactBenchError } from "../domain/errors.js";
import { type FlagSpec, readArguments } from "./args.js";
import { chooseRedactor, type RedactorLinks, readOptions } from "./redactor-args.js";

const SPEC: FlagSpec = {
  usage: "redact-bench doctor <redactor>",
  flags: ["redactor", "adapter", "timeout", "startup-timeout", "concurrency"],
  repeated: ["opt"],
  command: true,
};

const LINK = {} as RedactorLink;

function links() {
  const asked: unknown[] = [];
  const made: RedactorLinks = {
    inProcess: (spec) => {
      asked.push(spec);
      return LINK;
    },
    command: (argv) => {
      asked.push(argv);
      return LINK;
    },
  };
  return { made, asked };
}

function choose(argv: readonly string[]) {
  const { made, asked } = links();
  const chosen = chooseRedactor(readArguments(argv, SPEC), SPEC, made);
  return { chosen, asked };
}

function usage(act: () => unknown): string {
  try {
    act();
  } catch (error) {
    if (error instanceof RedactBenchError && error.code === "usage") return error.message;
    throw error;
  }
  throw new Error("The call did not throw.");
}

describe("readOptions", () => {
  it.each([
    { pair: "preset=hipaa", expected: { preset: "hipaa" } },
    { pair: "aggressive=true", expected: { aggressive: true } },
    { pair: "score_threshold=0.4", expected: { score_threshold: 0.4 } },
    { pair: 'entities=["PERSON","US_SSN"]', expected: { entities: ["PERSON", "US_SSN"] } },
    { pair: "version=2.2.360", expected: { version: "2.2.360" } },
    { pair: 'version="2"', expected: { version: "2" } },
    { pair: "url=http://localhost:5002", expected: { url: "http://localhost:5002" } },
    { pair: "note=a=b", expected: { note: "a=b" } },
    { pair: "empty=", expected: { empty: "" } },
    { pair: "nothing=null", expected: { nothing: null } },
  ])("reads $pair", ({ pair, expected }) => {
    // Act
    const options = readOptions([pair], SPEC);

    // Assert
    expect(options).toEqual(expected);
  });

  it("lets the last of two values for one key win", () => {
    // Act
    const options = readOptions(["preset=gdpr", "preset=hipaa"], SPEC);

    // Assert
    expect(options).toEqual({ preset: "hipaa" });
  });

  it.each(["preset", "=hipaa", ""])('refuses "%s", which has no key or no "="', (pair) => {
    // Act
    const message = usage(() => readOptions([pair], SPEC));

    // Assert
    expect(message).toContain("--opt takes key=value");
    expect(message).toContain("Usage: redact-bench doctor");
  });
});

describe("chooseRedactor", () => {
  it("chooses a built-in redactor with its options", () => {
    // Act
    const { chosen, asked } = choose([
      "--redactor",
      "openredaction",
      "--opt",
      "preset=hipaa",
      "--opt",
      "includeNames=false",
    ]);

    // Assert
    const options = { preset: "hipaa", includeNames: false };
    expect(chosen.link()).toBe(LINK);
    expect(asked).toEqual([{ kind: "builtin", name: "openredaction", options }]);
    expect(chosen.choice).toEqual({ kind: "builtin", options });
  });

  it("chooses an adapter module", () => {
    // Act
    const { chosen, asked } = choose(["--adapter", "./my-adapter.mjs"]);

    // Assert
    chosen.link();
    expect(asked).toEqual([{ kind: "adapter", file: "./my-adapter.mjs", options: {} }]);
    expect(chosen.choice).toEqual({ kind: "adapter", options: {} });
  });

  it("chooses the command after --, with flags of its own left alone", () => {
    // Act
    const { chosen, asked } = choose([
      "--timeout",
      "5",
      "--",
      "python3",
      "redactor.py",
      "--model",
      "small",
      "--",
      "x",
    ]);

    // Assert
    chosen.link();
    expect(asked).toEqual([["python3", "redactor.py", "--model", "small", "--", "x"]]);
    expect(chosen.choice).toEqual({ kind: "command", options: {} });
    expect(chosen.limits.timeoutMs).toBe(5000);
  });

  it("defaults to 30 seconds per document and 120 to start", () => {
    // Act
    const { chosen } = choose(["--redactor", "noop"]);

    // Assert
    expect(chosen.limits).toEqual({ timeoutMs: 30_000, startupTimeoutMs: 120_000 });
  });

  it("reads both timeouts in seconds, fractions allowed", () => {
    // Act
    const { chosen } = choose([
      "--redactor",
      "noop",
      "--timeout",
      "0.5",
      "--startup-timeout",
      "10",
    ]);

    // Assert
    expect(chosen.limits).toEqual({ timeoutMs: 500, startupTimeoutMs: 10_000 });
  });

  it("makes one link for each copy of a command, and one copy is the default", () => {
    // Act
    const one = choose(["--", "node", "r.mjs"]);
    const four = choose(["--concurrency", "4", "--", "node", "r.mjs"]);
    four.chosen.link();
    four.chosen.link();

    // Assert
    expect(one.chosen.concurrency).toBe(1);
    expect(four.chosen.concurrency).toBe(4);
    expect(four.asked).toEqual([
      ["node", "r.mjs"],
      ["node", "r.mjs"],
    ]);
  });

  it("takes --concurrency 1 with a built-in redactor", () => {
    // Act
    const { chosen } = choose(["--redactor", "noop", "--concurrency", "1"]);

    // Assert
    expect(chosen.concurrency).toBe(1);
  });

  it.each(["0", "-1", "1.5", "many", "", "1e3"])('refuses --concurrency "%s"', (value) => {
    // Act
    const message = usage(() => choose([`--concurrency=${value}`, "--", "node", "r.mjs"]));

    // Assert
    expect(message).toContain("--concurrency must be a whole number, one or more.");
  });

  it.each([
    { name: "a built-in", argv: ["--redactor", "noop"] },
    { name: "an adapter", argv: ["--adapter", "a.mjs"] },
  ])("refuses several copies of $name", ({ argv }) => {
    // Act
    const message = usage(() => choose([...argv, "--concurrency", "2"]));

    // Assert
    expect(message).toContain("--concurrency above 1 needs a command after --");
  });

  it.each([
    { name: "no redactor", argv: [], says: "No redactor was given" },
    {
      name: "a built-in and an adapter",
      argv: ["--redactor", "noop", "--adapter", "a.mjs"],
      says: "More than one redactor was given",
    },
    {
      name: "a built-in and a command",
      argv: ["--redactor", "noop", "--", "node", "r.mjs"],
      says: "More than one redactor was given",
    },
    { name: "nothing after --", argv: ["--"], says: "No command follows --." },
    {
      name: "--opt with a command",
      argv: ["--opt", "a=1", "--", "node", "r.mjs"],
      says: "--opt configures --redactor or --adapter",
    },
    {
      name: "a timeout of zero",
      argv: ["--redactor", "noop", "--timeout", "0"],
      says: "--timeout must be a number of seconds above zero",
    },
    {
      name: "a timeout that is not a number",
      argv: ["--redactor", "noop", "--startup-timeout", "soon"],
      says: "--startup-timeout must be a number of seconds above zero",
    },
  ])("refuses $name", ({ argv, says }) => {
    // Act
    const message = usage(() => choose(argv));

    // Assert
    expect(message).toContain(says);
    expect(message).toContain("Usage: redact-bench doctor");
  });

  it("starts nothing when the arguments are wrong", () => {
    // Arrange
    const { made, asked } = links();

    // Act
    usage(() =>
      chooseRedactor(readArguments(["--redactor", "noop", "--timeout", "-1x"], SPEC), SPEC, made),
    );

    // Assert
    expect(asked).toEqual([]);
  });
});
