// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The adapter for a running Presidio analyzer (docs/reference/redactors.md). It is the only code in this
// package that opens a network connection, and only to the URL it was given.

import { RedactBenchError } from "../../domain/errors.js";
import type { Redactor } from "../../domain/redactor.js";
import { checkOptions, type RedactorOptions, wrongOption } from "./options.js";

const ALLOWED = ["url", "language", "score_threshold", "entities", "version"];
/** Where the analyzer listens when no `url` is given. */
export const DEFAULT_PRESIDIO_URL = "http://localhost:5002";

function text(options: RedactorOptions, key: string, fallback?: string): string | undefined {
  const value = options[key];
  if (value === undefined) return fallback;
  if (typeof value !== "string" || value === "") throw wrongOption("presidio", key, "a string");
  return value;
}

/** `presidio`: every result of the analyzer becomes a span labelled with its entity type. */
export function presidio(options: RedactorOptions): Redactor {
  checkOptions("presidio", options, ALLOWED);
  const url = `${(text(options, "url", DEFAULT_PRESIDIO_URL) ?? "").replace(/\/+$/, "")}/analyze`;
  const language = text(options, "language", "en") ?? "en";
  const version = text(options, "version");
  const { score_threshold: threshold, entities } = options;
  if (threshold !== undefined && typeof threshold !== "number") {
    throw wrongOption("presidio", "score_threshold", "a number");
  }
  if (
    entities !== undefined &&
    !(Array.isArray(entities) && entities.every((entity) => typeof entity === "string"))
  ) {
    throw wrongOption("presidio", "entities", 'a JSON array of strings, as in ["PERSON"]');
  }
  const extras = {
    ...(threshold === undefined ? {} : { score_threshold: threshold }),
    ...(entities === undefined ? {} : { entities }),
  };

  async function analyze(body: object): Promise<{ status: number; results: unknown }> {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const results: unknown = await response.json().catch(() => undefined);
    return { status: response.status, results: response.ok ? results : undefined };
  }

  return {
    name: "presidio",
    ...(version === undefined ? {} : { version }),
    offsets: "codepoint",
    async init() {
      let answer: { status: number; results: unknown };
      try {
        answer = await analyze({ text: "ping", language });
      } catch {
        throw new RedactBenchError(
          "redactor-failed",
          `The Presidio analyzer at ${url} could not be reached; start it, or pass its address with --opt url=...`,
        );
      }
      if (!Array.isArray(answer.results)) {
        throw new RedactBenchError(
          "redactor-failed",
          `The Presidio analyzer at ${url} answered with status ${answer.status} and no JSON array; check the URL and the language "${language}".`,
        );
      }
    },
    async redact(document) {
      const { status, results } = await analyze({ text: document, language, ...extras });
      if (!Array.isArray(results)) {
        throw new Error(`The analyzer answered with status ${status} and no JSON array.`);
      }
      return {
        spans: (results as unknown[]).map((item) => {
          const found = typeof item === "object" && item !== null ? item : {};
          const { start, end, entity_type: type } = found as Record<string, unknown>;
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
