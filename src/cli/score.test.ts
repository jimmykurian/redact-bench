// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { unknownLabelNotes } from "./score.js";

describe("unknownLabelNotes", () => {
  it("says nothing when every label is known", () => {
    // Act
    const notes = unknownLabelNotes([]);

    // Assert
    expect(notes).toEqual([]);
  });

  it("writes the note of docs/reference/labels.md for one span", () => {
    // Act
    const notes = unknownLabelNotes([{ label: "ZIP", spans: 1 }]);

    // Assert
    expect(notes).toEqual([
      'note: 1 span has a label the label map does not know: ZIP (1). Map it under "labels" in the config to count it.',
    ]);
  });

  it("counts the spans of every label, and names each in the order given", () => {
    // Act
    const notes = unknownLabelNotes([
      { label: "ZIP", spans: 3 },
      { label: "FAX", spans: 1 },
    ]);

    // Assert
    expect(notes).toEqual([
      'note: 4 spans have labels the label map does not know: ZIP (3), FAX (1). Map them under "labels" in the config to count them.',
    ]);
  });

  it("keeps a label with control characters on the one line of the note", () => {
    // Act
    const notes = unknownLabelNotes([{ label: "\u001b[2J\nnote: forged", spans: 1 }]);

    // Assert
    expect(notes).toEqual([
      'note: 1 span has a label the label map does not know: \\u{1b}[2J\\u{a}note: forged (1). Map it under "labels" in the config to count it.',
    ]);
  });

  it("names ten labels and says how many more there are", () => {
    // Arrange
    const unknown = Array.from({ length: 12 }, (_, index) => ({
      label: `L${String(index).padStart(2, "0")}`,
      spans: 1,
    }));

    // Act
    const [note] = unknownLabelNotes(unknown);

    // Assert
    expect(note).toContain("note: 12 spans have labels");
    expect(note).toContain("L08 (1), L09 (1) and 2 more. Map them");
    expect(note).not.toContain("L10");
  });
});
