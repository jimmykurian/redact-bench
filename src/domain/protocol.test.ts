// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { byeLine, helloLine, parseReady, parseReply, redactLine } from "./protocol.js";

describe("the lines redact-bench sends", () => {
  it("writes the hello, redact and bye of docs/reference/protocol.md, one JSON object per line", () => {
    // Act
    const lines = [
      helloLine(),
      redactLine("intake-000003.noisy", "Patient: Jane Doe\nSSN: 536-48-\n1297"),
      byeLine(),
    ];

    // Assert
    expect(lines).toEqual([
      '{"type":"hello","protocol":1}\n',
      '{"type":"redact","id":"intake-000003.noisy","text":"Patient: Jane Doe\\nSSN: 536-48-\\n1297"}\n',
      '{"type":"bye"}\n',
    ]);
  });

  it("keeps a text with line breaks on one line", () => {
    // Act
    const line = redactLine("letter-000001", "a\r\nb\nc d");

    // Assert
    expect(line.slice(0, -1)).not.toMatch(/[\r\n]/);
    expect(JSON.parse(line).text).toBe("a\r\nb\nc d");
  });
});

describe("parseReady", () => {
  it("reads the ready line of docs/reference/protocol.md", () => {
    // Act
    const ready = parseReady(
      '{"type":"ready","protocol":1,"name":"my-redactor","version":"0.3.1","offsets":"codepoint"}',
    );

    // Assert
    expect(ready).toEqual({
      ok: true,
      ready: { name: "my-redactor", version: "0.3.1", offsets: "codepoint" },
    });
  });

  it("allows no version, and ignores fields it does not know", () => {
    // Act
    const ready = parseReady(
      '{"type":"ready","protocol":1,"name":"my-redactor","offsets":"utf8","model":"small"}',
    );

    // Assert
    expect(ready).toEqual({
      ok: true,
      ready: { name: "my-redactor", version: null, offsets: "utf8" },
    });
  });

  it.each([
    { name: "a line that is not JSON", line: "loading model", says: 'not a "ready" message' },
    {
      name: "another message",
      line: '{"type":"result","id":"x","spans":[]}',
      says: 'not a "ready" message',
    },
    {
      name: "another protocol",
      line: '{"type":"ready","protocol":2,"name":"my-redactor","offsets":"utf8"}',
      says: "speaks protocol 1",
    },
    {
      name: "no protocol",
      line: '{"type":"ready","name":"my-redactor","offsets":"utf8"}',
      says: "speaks protocol 1",
    },
    { name: "no name", line: '{"type":"ready","protocol":1,"offsets":"utf8"}', says: '"name"' },
    {
      name: "no offsets",
      line: '{"type":"ready","protocol":1,"name":"my-redactor"}',
      says: "there is no default",
    },
    {
      name: "an unknown unit",
      line: '{"type":"ready","protocol":1,"name":"my-redactor","offsets":"bytes"}',
      says: "there is no default",
    },
  ])("refuses $name", ({ line, says }) => {
    // Act
    const ready = parseReady(line);

    // Assert
    expect(ready.ok).toBe(false);
    expect(ready.ok ? "" : ready.message).toContain(says);
  });
});

describe("parseReply", () => {
  it("reads a result that echoes the id", () => {
    // Act
    const reply = parseReply(
      '{"type":"result","id":"intake-000003.noisy","spans":[{"start":9,"end":17,"label":"NAME"}]}',
      "intake-000003.noisy",
    );

    // Assert
    expect(reply).toMatchObject({
      kind: "result",
      result: { spans: [{ start: 9, end: 17, label: "NAME" }] },
    });
  });

  it("reads an error message", () => {
    // Act
    const reply = parseReply(
      '{"type":"error","id":"letter-000001","message":"out of memory"}',
      "letter-000001",
    );

    // Assert
    expect(reply).toEqual({ kind: "error", message: "out of memory" });
  });

  it.each([
    { name: "a line that is not JSON", line: "loading model", says: "not a JSON object" },
    { name: "a JSON array", line: "[]", says: "not a JSON object" },
    {
      name: "a result for another id",
      line: '{"type":"result","id":"letter-000002","spans":[]}',
      says: "another request",
    },
    {
      name: "an error for another id",
      line: '{"type":"error","id":"letter-000002"}',
      says: "another request",
    },
    {
      name: "a result without an id",
      line: '{"type":"result","spans":[]}',
      says: "another request",
    },
    {
      name: "a second ready",
      line: '{"type":"ready","protocol":1}',
      says: 'neither a "result" nor an "error"',
    },
  ])("answers protocol for $name", ({ line, says }) => {
    // Act
    const reply = parseReply(line, "letter-000001");

    // Assert
    expect(reply.kind).toBe("protocol");
    expect(reply.kind === "protocol" ? reply.message : "").toContain(says);
  });
});
