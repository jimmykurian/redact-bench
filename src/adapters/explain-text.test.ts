// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { document, SPEC_DOCUMENT, SPEC_SPANS } from "../../tests/support/builders.js";
import { explainDocument } from "../domain/explain.js";
import { renderExplanation } from "./explain-text.js";

const ABOUT = {
  corpus: "corpus-spec-example",
  redactor: { name: "my-redactor", version: "0.3.1", options: {} },
};
const SCOPE = new Set(["PERSON", "US_SSN", "CREDIT_CARD"]);

describe("renderExplanation", () => {
  it("writes the facts as lines of words, then the text with its markers", () => {
    // Arrange
    const spans = SPEC_SPANS.map((span, index) =>
      index === 1 ? { ...span, label: "NAME" } : span,
    );
    const explanation = explainDocument(SPEC_DOCUMENT, { id: SPEC_DOCUMENT.id, spans }, SCOPE);

    // Act
    const text = renderExplanation(explanation, ABOUT);

    // Assert
    expect(text).toBe(
      [
        "document: intake-000003.noisy",
        "corpus: corpus-spec-example",
        "redactor: my-redactor 0.3.1",
        "prediction: 4 spans",
        "entity e1: type PERSON; mention labeled; outcome redacted; covered 7 of 7 significant characters; noise none",
        "entity e2: type US_SSN; mention labeled; outcome partial; covered 5 of 9 significant characters; noise linebreak",
        "entity e3: type CREDIT_CARD; mention labeled; outcome missed; covered 0 of 16 significant characters; noise regroup",
        "decoy d1: kind procedure-code; outcome hit; covered 5 of 5 significant characters",
        "decoy d2: kind amount; outcome not hit; covered 0 of 5 significant characters",
        "predicted p1: from 0 to 23; label none",
        "predicted p2: from 33 to 45; label NAME",
        "predicted p3: from 47 to 54; label none",
        "predicted p4: from 89 to 94; label none",
        "text: below, with <id> before and </id> after each entity (e), decoy (d) and predicted span (p)",
        "<p1>Lakeshore Family Clinic</p1>",
        "Patient: <p2><e1>Jane Doe</e1>",
        "SSN</p2>: <e2><p3>536-48-</p3>",
        "1297</e2>",
        "Card: <e3>45391488 0343 6467</e3>",
        "CPT <d1><p4>99213</p4></d1>  $<d2>184.00</d2>",
        "",
      ].join("\n"),
    );
    expect(text).not.toContain(String.fromCharCode(27));
  });

  it("says why a document has no spans, and what the corpus does not record", () => {
    // Arrange
    const text = "Jane Doe paid.";
    const bare = document("letter-000001", text, {
      entities: [{ id: "e1", type: "PERSON", spans: [{ start: 0, end: 8 }] }],
      decoys: [{ id: "d1", spans: [{ start: 9, end: 13 }] }],
    });
    const explanation = explainDocument(
      bare,
      { id: bare.id, error: "timeout", message: "The redactor did not answer in 30 seconds." },
      new Set(["US_SSN"]),
    );

    // Act
    const lines = renderExplanation(explanation, ABOUT).split("\n");

    // Assert
    expect(lines).toContain(
      "prediction: error timeout; The redactor did not answer in 30 seconds.",
    );
    expect(lines).toContain(
      "entity e1: type PERSON; mention not recorded; outcome not scored, outside the scope; covered 0 of 7 significant characters; noise not recorded",
    );
    expect(lines).toContain(
      "decoy d1: kind not recorded; outcome not hit; covered 0 of 4 significant characters",
    );
    expect(lines).toContain("<e1>Jane Doe</e1> <d1>paid</d1>.");
  });

  it("says span, not spans, for one", () => {
    // Arrange
    const explanation = explainDocument(
      SPEC_DOCUMENT,
      { id: SPEC_DOCUMENT.id, spans: [{ start: 0, end: 23 }] },
      SCOPE,
    );

    // Act
    const text = renderExplanation(explanation, ABOUT);

    // Assert
    expect(text).toContain("prediction: 1 span\n");
  });
});
