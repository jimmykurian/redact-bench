// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { createHash } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { sha256 } from "./sha256.js";

function expected(bytes: Uint8Array): string {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

describe("sha256", () => {
  it("gives the digest the standard gives for abc", () => {
    // Act
    const digest = sha256(new TextEncoder().encode("abc"));

    // Assert
    expect(digest).toBe("sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("agrees with node:crypto at every length up to three blocks", () => {
    for (let length = 0; length <= 192; length += 1) {
      // Arrange
      const bytes = Uint8Array.from({ length }, (_, index) => (index * 7 + length) % 256);

      // Assert
      expect(sha256(bytes)).toBe(expected(bytes));
    }
  });

  it("agrees with node:crypto on any bytes, and on a view into a longer buffer", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 2000 }), fc.nat(50), (bytes, skip) => {
        const view = bytes.subarray(Math.min(skip, bytes.length));
        expect(sha256(view)).toBe(expected(view));
      }),
    );
  });
});
