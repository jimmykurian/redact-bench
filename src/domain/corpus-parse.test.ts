// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { DIGEST, SPEC_DOCUMENT } from "../../tests/support/builders.js";
import { parseCorpus } from "./corpus-parse.js";
import { serializeDocument, serializeDocuments } from "./corpus-serialize.js";

const MANIFEST = { format: 1, name: "corpus-test", offsets: "codepoint" };
const TEXT = "Patient: Jane Doe\nSSN: 536-48-1297";
const line = (value: unknown) => `${JSON.stringify(value)}\n`;

function parse(manifest: unknown, documents: string) {
  return parseCorpus({ manifest: JSON.stringify(manifest), documents, digest: DIGEST });
}

function issuesOf(manifest: unknown, documents: string) {
  const parsed = parse(manifest, documents);
  return parsed.ok ? [] : parsed.issues;
}

describe("parseCorpus", () => {
  it("reads the document of docs/reference/corpus-format.md and fills in the counts and the digest", () => {
    // Arrange
    const documents = serializeDocuments([SPEC_DOCUMENT]);

    // Act
    const parsed = parse(MANIFEST, documents);

    // Assert
    expect(parsed).toEqual({
      ok: true,
      corpus: {
        format: 1,
        name: "corpus-test",
        offsets: "codepoint",
        counts: {
          documents: 1,
          entities: 3,
          decoys: 2,
          byType: { CREDIT_CARD: 1, PERSON: 1, US_SSN: 1 },
        },
        digest: DIGEST,
        documents: [SPEC_DOCUMENT],
      },
    });
  });

  it("writes a document back as the same line, keys in the order of docs/reference/corpus-format.md", () => {
    // Act
    const written = serializeDocument(SPEC_DOCUMENT);

    // Assert
    expect(Object.keys(JSON.parse(written) as object)).toEqual([
      "id",
      "base",
      "variant",
      "template",
      "text",
      "entities",
      "decoys",
      "neutral",
    ]);
    expect(written).toContain(
      '{"id":"e2","type":"US_SSN","spans":[{"start":47,"end":59}],"ref":"patient.ssn","mention":"labeled","canonical":"536-48-1297","noise":["linebreak"]}',
    );
  });

  it("leaves out optional fields that are absent, and reads them back as absent", () => {
    // Arrange
    const minimal = { id: "intake-000003", text: TEXT, entities: [], decoys: [], neutral: [] };

    // Act
    const written = serializeDocuments([minimal]);
    const parsed = parse(MANIFEST, line({ id: "intake-000003", text: TEXT }));

    // Assert
    expect(written).toBe(
      `{"id":"intake-000003","text":${JSON.stringify(TEXT)},"entities":[],"decoys":[],"neutral":[]}\n`,
    );
    expect(parsed.ok && parsed.corpus.documents).toEqual([minimal]);
  });

  it.each([
    { unit: "utf16", start: 7, end: 18 },
    { unit: "utf8", start: 9, end: 20 },
    { unit: "codepoint", start: 6, end: 17 },
  ])("converts spans declared in $unit to code points", ({ unit, start, end }) => {
    // Arrange: the text of docs/reference/corpus-format.md.
    const text = "\u{1F600} SSN 536-48-1297";
    const documents = line({
      id: "letter-000001",
      text,
      entities: [{ id: "e1", type: "US_SSN", spans: [{ start, end }] }],
    });

    // Act
    const parsed = parse({ ...MANIFEST, offsets: unit }, documents);

    // Assert
    expect(parsed.ok && parsed.corpus.offsets).toBe("codepoint");
    expect(parsed.ok && parsed.corpus.documents[0]?.entities[0]?.spans).toEqual([
      { start: 6, end: 17 },
    ]);
  });

  it("reports a span inside a character under the declared unit", () => {
    // Arrange
    const documents = line({
      id: "letter-000001",
      text: "\u{1F600} SSN 536-48-1297",
      entities: [{ id: "e1", type: "US_SSN", spans: [{ start: 1, end: 18 }] }],
    });

    // Act
    const issues = issuesOf({ ...MANIFEST, offsets: "utf16" }, documents);

    // Assert
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ rule: "span-range", document: "letter-000001" });
    expect(issues[0]?.message).toContain("[1, 18) in utf16 offsets");
  });

  it.each([
    { name: "a manifest that is not JSON", manifest: "{", rule: "json", names: ["manifest.json"] },
    { name: "a manifest that is an array", manifest: "[]", rule: "json", names: ["manifest.json"] },
    {
      name: "a manifest without a name",
      manifest: JSON.stringify({ format: 1, offsets: "utf8" }),
      rule: "shape",
      names: ['"name"'],
    },
    {
      name: "a manifest without offsets",
      manifest: JSON.stringify({ format: 1, name: "corpus-test" }),
      rule: "shape",
      names: ['"offsets"', '"utf16"'],
    },
    {
      name: "an unknown offset unit",
      manifest: JSON.stringify({ ...MANIFEST, offsets: "utf32" }),
      rule: "offsets",
      names: ['"codepoint", "utf16", "utf8"'],
    },
    {
      name: "a digest in the wrong form",
      manifest: JSON.stringify({ ...MANIFEST, digest: "md5:abc" }),
      rule: "shape",
      names: ['"digest"'],
    },
    {
      name: "counts with a field missing",
      manifest: JSON.stringify({ ...MANIFEST, counts: { documents: 1 } }),
      rule: "shape",
      names: ['"counts"'],
    },
    {
      name: "a generator block in the wrong form",
      manifest: JSON.stringify({ ...MANIFEST, generator: { seed: 1 } }),
      rule: "shape",
      names: ['"generator"'],
    },
  ])("stops at $name", ({ manifest, rule, names }) => {
    // Act
    const parsed = parseCorpus({ manifest, documents: "", digest: DIGEST });

    // Assert
    expect(parsed.ok).toBe(false);
    const issues = parsed.ok ? [] : parsed.issues;
    expect(issues.map((issue) => issue.rule)).toEqual([rule]);
    for (const name of names) expect(issues[0]?.message).toContain(name);
  });

  it("reports a digest that does not match the file", () => {
    // Arrange
    const manifest = { ...MANIFEST, digest: `sha256:${"0".repeat(64)}` };

    // Act
    const issues = issuesOf(manifest, line({ id: "intake-000003", text: TEXT }));

    // Assert
    expect(issues.map((issue) => issue.rule)).toEqual(["digest"]);
    expect(issues[0]?.message).toContain("sha256:00000000");
    expect(issues[0]?.message).toContain("sha256:abababab");
  });

  it("reports counts that do not match the documents", () => {
    // Arrange
    const counts = { documents: 2, entities: 0, decoys: 0, byType: {} };

    // Act
    const issues = issuesOf({ ...MANIFEST, counts }, line({ id: "intake-000003", text: TEXT }));

    // Assert
    expect(issues.map((issue) => issue.rule)).toEqual(["counts"]);
    expect(issues[0]?.message).toContain("documents is 2 but the documents have 1");
  });

  it.each([
    { name: "a line that is not JSON", value: "{nope", rule: "json", names: ["Line 2"] },
    { name: "a blank line", value: "", rule: "json", names: ["Line 2"] },
    {
      name: "a document without an id",
      value: { text: TEXT },
      rule: "shape",
      names: ["Line 2", '"id"'],
    },
    {
      name: "a document without text",
      value: { id: "intake-000004" },
      rule: "shape",
      names: ['"intake-000004"', '"text"'],
    },
    {
      name: "entities that are not an array",
      value: { id: "intake-000004", text: TEXT, entities: {} },
      rule: "shape",
      names: ['"intake-000004"', '"entities"'],
    },
    {
      name: "an entity without a type",
      value: { id: "intake-000004", text: TEXT, entities: [{ id: "e1", spans: [] }] },
      rule: "shape",
      names: ['entity "e1"', '"type"'],
    },
    {
      name: "an entity without spans",
      value: { id: "intake-000004", text: TEXT, entities: [{ id: "e1", type: "PERSON" }] },
      rule: "shape",
      names: ['entity "e1"', '"spans"'],
    },
    {
      name: "a span that is not numbers",
      value: {
        id: "intake-000004",
        text: TEXT,
        decoys: [{ id: "d1", spans: [{ start: "9", end: 17 }] }],
      },
      rule: "shape",
      names: ['decoy "d1"', "{start, end}"],
    },
    {
      name: "a variant that is not a string",
      value: { id: "intake-000004", text: TEXT, variant: 2 },
      rule: "shape",
      names: ['"variant"'],
    },
    {
      name: "noise that is not a list of strings",
      value: {
        id: "intake-000004",
        text: TEXT,
        entities: [{ id: "e1", type: "PERSON", spans: [{ start: 9, end: 17 }], noise: "regroup" }],
      },
      rule: "shape",
      names: ['entity "e1"', '"noise"'],
    },
  ])("reports $name and goes on to the next line", ({ value, rule, names }) => {
    // Arrange
    const bad = typeof value === "string" ? `${value}\n` : line(value);
    const documents = `${line({ id: "intake-000003", text: TEXT })}${bad}${line({ id: "intake-000005", text: TEXT })}`;

    // Act
    const issues = issuesOf(MANIFEST, documents);

    // Assert
    expect(issues.map((issue) => issue.rule)).toEqual([rule]);
    for (const name of names) expect(issues[0]?.message).toContain(name);
  });

  it("reports every problem, not only the first", () => {
    // Arrange
    const documents = `${line({ id: "intake-000003", text: TEXT })}${line({ id: "intake-000003", text: TEXT, variant: "blurry" })}{`;

    // Act
    const issues = issuesOf({ ...MANIFEST, format: 3 }, documents);

    // Assert
    expect(issues.map((issue) => issue.rule).sort()).toEqual([
      "duplicate-document",
      "format",
      "json",
      "variant",
    ]);
  });
});
