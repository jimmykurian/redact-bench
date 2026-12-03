// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { builtinRedactor } from "../../src/adapters/redactors/index.js";
import { RedactBenchError } from "../../src/domain/errors.js";
import { spanOf } from "../support/builders.js";
import { cli, fixture } from "../support/cli.js";

// The presidio adapter against a local stub that replays the shape of the analyzer's
// response. With REDACT_BENCH_PRESIDIO_URL set (the adapters workflow sets it), the
// tests that hold for a real analyzer run against that one instead.

const REAL = process.env.REDACT_BENCH_PRESIDIO_URL;
const EASY = "\u{1F600} Email jane.doe@harborlink.net today.";
const EMAIL = spanOf(EASY, "jane.doe@harborlink.net");

const bodies: Record<string, unknown>[] = [];
let stub: Server;
let stubUrl = "";

// Answers like the analyzer: an array of results with code point offsets.
function analyze(text: string): object[] {
  const points = [...text];
  const joined = points.join("");
  const found = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(joined);
  if (found === null) return [];
  const start = [...joined.slice(0, found.index)].length;
  return [{ entity_type: "EMAIL_ADDRESS", start, end: start + [...found[0]].length, score: 1.0 }];
}

beforeAll(async () => {
  stub = createServer((request, response) => {
    let raw = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      raw += chunk;
    });
    request.on("end", () => {
      if (request.method !== "POST" || request.url !== "/analyze") {
        response.writeHead(404, { "content-type": "text/html" }).end("<h1>Not Found</h1>");
        return;
      }
      const body = JSON.parse(raw) as Record<string, unknown>;
      bodies.push(body);
      if (body.language !== "en") {
        response.writeHead(500, { "content-type": "application/json" });
        response.end(
          JSON.stringify({ error: "No matching recognizers were found to serve the request." }),
        );
        return;
      }
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(analyze(String(body.text))));
    });
  });
  await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
  stubUrl = `http://127.0.0.1:${(stub.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => stub.close(resolve));
});

async function failure(act: () => Promise<unknown>): Promise<RedactBenchError> {
  const error: unknown = await act().then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (error instanceof RedactBenchError) return error;
  throw new Error("The call did not reject with a redact-bench error.");
}

describe("presidio, against the analyzer", () => {
  const url = () => REAL ?? stubUrl;

  it("starts, and declares code point offsets", async () => {
    // Arrange
    const redactor = await builtinRedactor("presidio", { url: url(), version: "2.2.360" });

    // Act
    await redactor.init?.();

    // Assert
    expect(redactor).toMatchObject({ name: "presidio", version: "2.2.360", offsets: "codepoint" });
  });

  it("turns each result into a span labelled with its entity type, in code points", async () => {
    // Arrange
    const redactor = await builtinRedactor("presidio", { url: `${url()}/` });
    await redactor.init?.();

    // Act
    const result = await redactor.redact(EASY);

    // Assert
    expect("spans" in result ? result.spans : []).toContainEqual({
      ...EMAIL,
      label: "EMAIL_ADDRESS",
    });
  });

  it("runs over a corpus through the command line, and records the options", async () => {
    // Arrange
    const out = mkdtempSync(join(tmpdir(), "redact-bench-presidio-"));

    // Act
    const result = await cli([
      "run",
      "--corpus",
      fixture("corpus-handmade"),
      "--out",
      out,
      "--redactor",
      "presidio",
      "--opt",
      `url=${url()}`,
      "--opt",
      "version=2.2.360",
    ]);
    const run = JSON.parse(readFileSync(join(out, "run.json"), "utf8")) as {
      redactor: object;
      errors: number;
    };
    rmSync(out, { recursive: true, force: true });

    // Assert
    expect(result.stderr).toBe("");
    expect(result.code).toBe(0);
    expect(run.errors).toBe(0);
    expect(run.redactor).toEqual({
      name: "presidio",
      version: "2.2.360",
      kind: "builtin",
      options: { url: url(), version: "2.2.360" },
      offsets: "codepoint",
      mode: "spans",
    });
  });
});

describe.skipIf(REAL !== undefined)("presidio, against the stub only", () => {
  it("pings with the configured language at init, and sends the options with each document", async () => {
    // Arrange
    bodies.length = 0;
    const redactor = await builtinRedactor("presidio", {
      url: stubUrl,
      score_threshold: 0.4,
      entities: ["EMAIL_ADDRESS"],
    });

    // Act
    await redactor.init?.();
    await redactor.redact(EASY);

    // Assert
    expect(bodies).toEqual([
      { text: "ping", language: "en" },
      { text: EASY, language: "en", score_threshold: 0.4, entities: ["EMAIL_ADDRESS"] },
    ]);
  });

  it("sends only text and language when no option is set, and reports no version", async () => {
    // Arrange
    bodies.length = 0;
    const redactor = await builtinRedactor("presidio", { url: stubUrl });

    // Act
    await redactor.redact("Jane Doe");

    // Assert
    expect(bodies).toEqual([{ text: "Jane Doe", language: "en" }]);
    expect(redactor.version).toBeUndefined();
  });

  it("fails init with the URL and the status when the answer is not a JSON array", async () => {
    // Arrange
    const wrongPath = await builtinRedactor("presidio", { url: `${stubUrl}/v2` });
    const wrongLanguage = await builtinRedactor("presidio", { url: stubUrl, language: "xx" });

    // Act
    const notFound = await failure(async () => wrongPath.init?.());
    const refused = await failure(async () => wrongLanguage.init?.());

    // Assert
    expect(notFound.code).toBe("redactor-failed");
    expect(notFound.message).toBe(
      `The Presidio analyzer at ${stubUrl}/v2/analyze answered with status 404 and no JSON array; check the URL and the language "en".`,
    );
    expect(refused.message).toContain(
      `${stubUrl}/analyze answered with status 500 and no JSON array`,
    );
    expect(refused.message).toContain('the language "xx"');
  });

  it("fails init with the URL when nothing listens there", async () => {
    // Arrange
    const redactor = await builtinRedactor("presidio", { url: "http://127.0.0.1:9" });

    // Act
    const error = await failure(async () => redactor.init?.());

    // Assert
    expect(error.code).toBe("redactor-failed");
    expect(error.message).toBe(
      "The Presidio analyzer at http://127.0.0.1:9/analyze could not be reached; start it, or pass its address with --opt url=...",
    );
  });

  it("exits 2 from the command line when the analyzer cannot be reached", async () => {
    // Act
    const result = await cli([
      "doctor",
      "--redactor",
      "presidio",
      "--opt",
      "url=http://127.0.0.1:9",
    ]);

    // Assert
    expect(result.code).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("could not be reached");
  });

  it("answers a document with an error when the analyzer fails on it", async () => {
    // Arrange: init is skipped, so the first request is the document.
    const redactor = await builtinRedactor("presidio", { url: stubUrl, language: "xx" });

    // Act
    const act = async () => redactor.redact("Jane Doe");

    // Assert
    await expect(act()).rejects.toThrow("The analyzer answered with status 500 and no JSON array.");
  });

  it("passes doctor", async () => {
    // Act
    const result = await cli(["doctor", "--redactor", "presidio", "--opt", `url=${stubUrl}`]);

    // Assert
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(
      "handshake: PASS; name presidio, no version declared, offsets codepoint, mode spans\n",
    );
    expect(result.stdout).toContain(
      "offsets: PASS; 7 span(s) sit on a probe value read as codepoint\n",
    );
  });
});
