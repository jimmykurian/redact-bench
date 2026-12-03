// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { RedactBenchError } from "../domain/errors.js";
import { processLink } from "./process-link.js";

// What needs no child process. tests/integration/run.test.ts starts real ones.

describe("processLink", () => {
  it.each(["redactor.cmd", "C:\\tools\\redactor.BAT"])(
    "refuses %s on Windows and says to call the interpreter",
    async (program) => {
      // Arrange
      const link = processLink([program, "--fast"], "win32");

      // Act
      const error: unknown = await link.start().catch((reason: unknown) => reason);

      // Assert
      expect(error).toBeInstanceOf(RedactBenchError);
      expect((error as RedactBenchError).code).toBe("redactor-failed");
      expect((error as RedactBenchError).message).toBe(
        `The redactor command "${program} --fast" cannot be used: On Windows a .cmd or .bat shim cannot be started without a shell; call the interpreter directly, as in "node script.mjs" or "python script.py".`,
      );
    },
  );

  it("refuses an empty command", async () => {
    // Act
    const error: unknown = await processLink([])
      .start()
      .catch((reason: unknown) => reason);

    // Assert
    expect((error as RedactBenchError).message).toContain("no command was given after --.");
  });

  it("stops and closes quietly when nothing was started", async () => {
    // Arrange
    const link = processLink(["node"]);

    // Act
    const act = async () => {
      await link.stop();
      await link.close();
    };

    // Assert
    await expect(act()).resolves.toBeUndefined();
  });
});
