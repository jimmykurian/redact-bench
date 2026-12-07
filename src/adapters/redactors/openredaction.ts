// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The adapter for @openredaction/core, written against 2.0.2 (docs/reference/redactors.md).

import type { Redactor } from "../../domain/redactor.js";
import { checkOptions, type RedactorOptions } from "./options.js";
import { importPeer, peerClass } from "./peer.js";

const PACKAGE = "@openredaction/core";
const PINNED = "2.0.2";
const ALLOWED = [
  "preset",
  "includeNames",
  "includeAddresses",
  "includePhones",
  "includeEmails",
  "categories",
  "patterns",
  "confidenceThreshold",
  "enableContextAnalysis",
  "enableFalsePositiveFilter",
  "enableMultiPass",
];

interface Detection {
  readonly type?: unknown;
  readonly position?: unknown;
}

/** `openredaction`: every detection of the library becomes a span labelled with its type. */
export async function openredaction(options: RedactorOptions): Promise<Redactor> {
  checkOptions("openredaction", options, ALLOWED);
  const peer = await importPeer("openredaction", PACKAGE, PINNED);
  const OpenRedaction = peerClass(peer, PACKAGE, "OpenRedaction");
  // Nothing that keeps state between runs: no cache, learning store, audit log or metrics.
  const engine = new OpenRedaction({ ...options, deterministic: true, enableCache: false });
  return {
    name: "openredaction",
    ...(peer.version === undefined ? {} : { version: peer.version }),
    offsets: "utf16",
    async redact(text) {
      const detect = engine.detect as (text: string) => Promise<{ detections?: Detection[] }>;
      const { detections = [] } = await detect.call(engine, text);
      return {
        spans: detections.map(({ type, position }) => {
          const [start, end] = Array.isArray(position) ? (position as unknown[]) : [];
          return {
            start: typeof start === "number" ? start : Number.NaN,
            end: typeof end === "number" ? end : Number.NaN,
            ...(typeof type === "string" ? { label: type } : {}),
          };
        }),
      };
    },
  };
}
