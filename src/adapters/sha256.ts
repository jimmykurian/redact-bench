// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { createHash } from "node:crypto";
import type { Digest } from "../app/ports.js";

/** The corpus digest: `sha256:` and the SHA-256 of the bytes in lowercase hex. */
export const sha256: Digest = (bytes) =>
  `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
