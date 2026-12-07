// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The adapter for @redactpii/node, written against 1.0.19 (docs/reference/redactors.md).

import type { Redactor } from "../../domain/redactor.js";
import { checkOptions, type RedactorOptions } from "./options.js";
import { importPeer, peerClass } from "./peer.js";

const PACKAGE = "@redactpii/node";
const PINNED = "1.0.19";
// Never apiKey or apiUrl (with a key the library posts events to its dashboard), and
// never anonymize (numbered tokens are not the sentinel).
const ALLOWED = ["aggressive", "rules"];
/** U+E000, which no generated corpus contains. */
const SENTINEL = "";

/** `redactpii`: the library returns a string, so this answers in `redacted` mode. */
export async function redactpii(options: RedactorOptions): Promise<Redactor> {
  checkOptions("redactpii", options, ALLOWED);
  const peer = await importPeer("redactpii", PACKAGE, PINNED);
  const Library = peerClass(peer, PACKAGE, "Redactor");
  const engine = new Library({ ...options, globalReplaceWith: SENTINEL });
  return {
    name: "redactpii",
    ...(peer.version === undefined ? {} : { version: peer.version }),
    redact(text) {
      const redact = engine.redact as (text: string) => unknown;
      const redacted = redact.call(engine, text);
      if (typeof redacted !== "string") {
        throw new Error("The library did not return a string.");
      }
      return { redacted, sentinel: SENTINEL };
    },
  };
}
