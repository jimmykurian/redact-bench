// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { processLink } from "../../src/adapters/process-link.js";

describe("processLink, with a real process", () => {
  it("stops while a helper of the redactor still holds its stdout open", async () => {
    // Arrange: the helper outlives the redactor, and ends by itself after ten seconds.
    const helper = "setTimeout(() => undefined, 10000)";
    const ready = { type: "ready", protocol: 1, name: "helped", offsets: "utf16" };
    const script = [
      'const { spawn } = require("node:child_process");',
      `spawn(process.execPath, ["-e", ${JSON.stringify(helper)}], { stdio: ["ignore", "inherit", "ignore"] });`,
      `console.log(${JSON.stringify(JSON.stringify(ready))});`,
      "setInterval(() => undefined, 1000);",
    ].join("\n");
    const link = processLink([process.execPath, "-e", script]);
    await link.start();
    const pending = link.request("letter-000001", "Jane Doe").catch((error: unknown) => error);

    // Act
    const began = performance.now();
    await link.stop();

    // Assert
    expect(performance.now() - began).toBeLessThan(5000);
    expect(await pending).toMatchObject({ kind: "crashed" });
  });
});
