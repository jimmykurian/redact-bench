// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { RedactBenchError } from "../../domain/errors.js";
import { importPeer, peerClass } from "./peer.js";

describe("importPeer", () => {
  it("rejects with missing-peer and the install command when the package is not installed", async () => {
    // Act
    const error: unknown = await importPeer(
      "my-redactor",
      "@redact-bench/not-installed",
      "0.3.1",
    ).catch((reason: unknown) => reason);

    // Assert
    expect(error).toBeInstanceOf(RedactBenchError);
    expect((error as RedactBenchError).code).toBe("missing-peer");
    expect((error as RedactBenchError).message).toBe(
      'The redactor "my-redactor" needs the optional package @redact-bench/not-installed, which is not installed; install it with "npm install @redact-bench/not-installed@0.3.1".',
    );
  });

  it("loads an installed package and reads the version of the copy it loaded", async () => {
    // Act
    const peer = await importPeer("my-redactor", "fast-check", "0.0.0");

    // Assert
    expect(peer.version).toMatch(/^[0-9]+\.[0-9]+\.[0-9]+$/);
    expect(typeof peer.exports.assert).toBe("function");
  });
});

describe("peerClass", () => {
  it("names the export that is missing, and the version that was loaded", () => {
    // Arrange
    const peer = { exports: {}, version: "9.0.0" };

    // Act
    const act = () => peerClass(peer, "@redactpii/node", "Redactor");

    // Assert
    expect(act).toThrow('The installed @redactpii/node 9.0.0 does not export "Redactor"');
  });
});
