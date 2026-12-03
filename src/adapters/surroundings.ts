// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import type { Surroundings } from "../app/ports.js";

/** The real clock and the machine this process runs on. */
export const systemSurroundings: Surroundings = {
  now: () => performance.now(),
  startedAt: () => new Date().toISOString(),
  environment: () => ({
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
  }),
};
