// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The messages of the process protocol (docs/reference/protocol.md): one JSON object per line. Both sides
// ignore fields they do not know.

import { isObject, parseJson } from "./json.js";
import { isOffsetUnit, type OffsetUnit } from "./text.js";

/** The protocol version this build speaks. */
export const PROTOCOL_VERSION = 1;

/** What a redactor says about itself when it is ready. */
export interface RedactorReady {
  readonly name: string;
  readonly version: string | null;
  readonly offsets: OffsetUnit;
}

/** The first line redact-bench sends. */
export function helloLine(): string {
  return `${JSON.stringify({ type: "hello", protocol: PROTOCOL_VERSION })}\n`;
}

/** The line that asks for one document to be redacted. */
export function redactLine(id: string, text: string): string {
  return `${JSON.stringify({ type: "redact", id, text })}\n`;
}

/** The last line redact-bench sends. */
export function byeLine(): string {
  return `${JSON.stringify({ type: "bye" })}\n`;
}

/** A `ready` line, or the sentence that says what is wrong with it. */
export type ReadyLine =
  | { readonly ok: true; readonly ready: RedactorReady }
  | { readonly ok: false; readonly message: string };

/** Reads the redactor's answer to `hello`. */
export function parseReady(line: string): ReadyLine {
  const parsed = parseJson(line);
  if (parsed === undefined || !isObject(parsed.value) || parsed.value.type !== "ready") {
    return {
      ok: false,
      message:
        'its first line on stdout was not a "ready" message; stdout carries protocol messages only, so send logs to stderr.',
    };
  }
  const { protocol, name, version, offsets } = parsed.value;
  if (protocol !== PROTOCOL_VERSION) {
    return {
      ok: false,
      message: `its "ready" message has "protocol" ${JSON.stringify(protocol)}; this version of redact-bench speaks protocol ${PROTOCOL_VERSION}.`,
    };
  }
  if (typeof name !== "string" || name === "") {
    return { ok: false, message: 'its "ready" message has no "name"; add one.' };
  }
  if (!isOffsetUnit(offsets)) {
    return {
      ok: false,
      message:
        'its "ready" message must declare "offsets" as "codepoint", "utf16" or "utf8"; there is no default.',
    };
  }
  return {
    ok: true,
    ready: {
      name,
      version: typeof version === "string" && version !== "" ? version : null,
      offsets,
    },
  };
}

/** A redactor's answer to one `redact` request. */
export type ReplyLine =
  | { readonly kind: "result"; readonly result: unknown }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "protocol"; readonly message: string };

/** Reads the line that answers the request with this `id`. */
export function parseReply(line: string, id: string): ReplyLine {
  const parsed = parseJson(line);
  if (parsed === undefined || !isObject(parsed.value)) {
    return { kind: "protocol", message: "The redactor sent a line that is not a JSON object." };
  }
  const message = parsed.value;
  if (message.type !== "result" && message.type !== "error") {
    return {
      kind: "protocol",
      message: 'The redactor sent a message that is neither a "result" nor an "error".',
    };
  }
  if (message.id !== id) {
    return { kind: "protocol", message: "The redactor answered with the id of another request." };
  }
  if (message.type === "error") {
    return { kind: "error", message: typeof message.message === "string" ? message.message : "" };
  }
  return { kind: "result", result: message };
}
