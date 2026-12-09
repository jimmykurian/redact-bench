// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import net from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { builtinRedactor } from "../../src/adapters/redactors/index.js";
import { runRedactor } from "../../src/adapters/run-redactor.js";
import { readCorpus } from "../../src/adapters/storage.js";
import { BUILTIN_LABEL_MAPS } from "../../src/domain/label-maps.js";
import { resolveResult } from "../../src/domain/redactor.js";
import { spanOf } from "../support/builders.js";
import { cli, fixture } from "../support/cli.js";

// The two library adapters, against the exact versions pinned in devDependencies. Each
// has one smoke assertion on easy text, so a mis-wired adapter fails here instead of
// publishing a bad number for someone else's library.

const PINNED = { openredaction: "2.0.2", redactpii: "1.0.19" };
const EASY = "Email jane.doe@harborlink.net or call (312) 555-0142.";
const EMAIL = spanOf(EASY, "jane.doe@harborlink.net");

const SYNC_WRITERS = [
  "writeFileSync",
  "appendFileSync",
  "mkdirSync",
  "openSync",
  "renameSync",
  "rmSync",
  "unlinkSync",
] as const;
const WRITERS = [
  "writeFile",
  "appendFile",
  "mkdir",
  "open",
  "rename",
  "rm",
  "unlink",
  "createWriteStream",
] as const;
const PROMISE_WRITERS = [
  "writeFile",
  "appendFile",
  "mkdir",
  "open",
  "rename",
  "rm",
  "unlink",
] as const;

function isRead(name: string, args: readonly unknown[]): boolean {
  return name.startsWith("open") && (args[1] === undefined || args[1] === "r");
}

/** Records every file write and every connection made until the test ends. */
function watch(): string[] {
  const seen: string[] = [];
  const note =
    (name: string) =>
    (...args: unknown[]) => {
      if (!isRead(name, args)) seen.push(`${name} ${String(args[0])}`);
    };
  // biome-ignore lint/suspicious/noExplicitAny: the spies cover functions of many shapes.
  const spy = (target: any, name: string, label: string) => {
    const original = target[name] as (...args: unknown[]) => unknown;
    vi.spyOn(target, name).mockImplementation(function (this: unknown, ...args: unknown[]) {
      note(label)(...args);
      return original.apply(this, args);
    });
  };
  for (const name of [...SYNC_WRITERS, ...WRITERS]) spy(fs, name, `fs.${name}`);
  for (const name of PROMISE_WRITERS) spy(fs.promises, name, `fs.promises.${name}`);
  spy(net.Socket.prototype, "connect", "net.connect");
  spy(globalThis, "fetch", "fetch");
  syncBuiltinESMExports();
  return seen;
}

afterEach(() => {
  vi.restoreAllMocks();
  syncBuiltinESMExports();
});

describe.each(["openredaction", "redactpii"] as const)("%s", (name) => {
  it("reports the version of the library it loaded, which is the pinned one", async () => {
    // Act
    const redactor = await builtinRedactor(name);

    // Assert
    expect(redactor.name).toBe(name);
    expect(redactor.version).toBe(PINNED[name]);
  });

  it("redacts an easy email address", async () => {
    // Arrange
    const redactor = await builtinRedactor(name);

    // Act
    const resolved = resolveResult(EASY, await redactor.redact(EASY), redactor.offsets ?? "utf16");

    // Assert
    expect(resolved.ok).toBe(true);
    expect(
      resolved.ok ? resolved.spans.map(({ start, end }) => ({ start, end })) : [],
    ).toContainEqual(EMAIL);
  });

  it("answers an empty text and a text that starts with an astral character", async () => {
    // Arrange
    const redactor = await builtinRedactor(name);
    const astral = `\u{1F600} ${EASY}`;

    // Act
    const empty = resolveResult("", await redactor.redact(""), redactor.offsets ?? "utf16");
    const shifted = resolveResult(
      astral,
      await redactor.redact(astral),
      redactor.offsets ?? "utf16",
    );

    // Assert
    expect(empty).toEqual({ ok: true, spans: [] });
    expect(
      shifted.ok ? shifted.spans.map(({ start, end }) => ({ start, end })) : [],
    ).toContainEqual({
      start: EMAIL.start + 2,
      end: EMAIL.end + 2,
    });
  });

  it("writes no file and opens no socket during a run", async () => {
    // Arrange
    const corpus = await readCorpus(fixture("corpus-handmade"));
    const seen = watch();

    // Act
    const redactor = await builtinRedactor(name);
    const run = await runRedactor(corpus, redactor);
    await redactor.redact(EASY);

    // Assert
    expect(seen).toEqual([]);
    expect(run).toMatchObject({
      documents: 5,
      errors: 0,
      redactor: { name, version: PINNED[name] },
    });
  });

  it("answers the same on a second run", async () => {
    // Arrange
    const corpus = await readCorpus(fixture("corpus-handmade"));

    // Act
    const first = await runRedactor(corpus, await builtinRedactor(name));
    const second = await runRedactor(corpus, await builtinRedactor(name));

    // Assert
    expect(second.predictions).toEqual(first.predictions);
  });

  it("passes doctor", async () => {
    // Act
    const result = await cli(["doctor", "--redactor", name]);

    // Assert
    expect(result.stdout).toContain(
      "results: PASS; 16 of 16 answers are well formed, in range and alignable\n",
    );
    expect(result.stdout).toContain("determinism: PASS; every probe answered the same twice\n");
    expect(result.code).toBe(0);
  });
});

describe("the watch these tests rely on", () => {
  it("sees a file write and a connection", async () => {
    // Arrange
    const seen = watch();

    // Act
    try {
      fs.writeFileSync(fixture("no-such-directory/never-written.txt"), "x");
    } catch {
      // The directory does not exist, so nothing is written; the call is still seen.
    }
    await fetch("http://127.0.0.1:9/").catch(() => undefined);

    // Assert
    expect(seen.some((entry) => entry.startsWith("fs.writeFileSync "))).toBe(true);
    expect(seen.some((entry) => entry.startsWith("fetch "))).toBe(true);
  });
});

describe("the options of the library adapters", () => {
  it("records the mode and the options of an openredaction run", async () => {
    // Arrange
    const corpus = await readCorpus(fixture("corpus-handmade"));
    const options = { preset: "hipaa" };

    // Act
    const run = await runRedactor(corpus, await builtinRedactor("openredaction", options), {
      options,
    });

    // Assert
    expect(run.redactor).toMatchObject({
      kind: "adapter",
      options,
      offsets: "utf16",
      mode: "spans",
    });
  });

  it("answers in redacted mode for redactpii, with and without aggressive", async () => {
    // Arrange
    const corpus = await readCorpus(fixture("corpus-handmade"));

    // Act
    const plain = await runRedactor(corpus, await builtinRedactor("redactpii"));
    const aggressive = await runRedactor(
      corpus,
      await builtinRedactor("redactpii", { aggressive: true }),
    );

    // Assert
    expect(plain.redactor.mode).toBe("redacted");
    expect(aggressive).toMatchObject({ errors: 0, redactor: { mode: "redacted" } });
  });
});

describe("the openredaction label map", () => {
  it("lists every type of the pinned library's patterns, and nothing else", async () => {
    // Arrange
    const { allPatterns } = (await import("@openredaction/core")) as unknown as {
      allPatterns: readonly { type: string }[];
    };

    // Act
    const library = [...new Set(allPatterns.map(({ type }) => type))].sort();
    const mapped = [...(BUILTIN_LABEL_MAPS.get("openredaction")?.keys() ?? [])].sort();

    // Assert
    expect(mapped).toEqual(library);
  });
});
