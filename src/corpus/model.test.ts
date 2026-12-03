// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { textOf } from "./edit.js";
import {
  type DocumentModel,
  decoy,
  entity,
  fieldBlocks,
  fields,
  lines,
  neutral,
  render,
  SPLIT_FORMS,
} from "./model.js";

// Every value is from tests/fixtures/README.md.
const MODEL: DocumentModel = {
  fieldStyle: "colon",
  layout: "test",
  blocks: [
    lines([neutral("facility-name", "Lakeshore Family Clinic")]),
    fields(
      { label: "Patient", value: [entity("PERSON", "Jane Doe", "patient.name", "labeled")] },
      { label: "SSN", value: [entity("US_SSN", "536-48-1297", "patient.ssn", "labeled")] },
    ),
    {
      kind: "table",
      columns: [{ title: "Code" }, { title: "Description" }, { title: "Amount", right: true }],
      rows: [[[decoy("procedure-code", "99213")], ["Office visit"], [decoy("amount", "$184.00")]]],
    },
    lines([
      "Call ",
      entity("PHONE", "(312) 555-0142", "patient.phone", "bare"),
      " with questions.",
    ]),
  ],
};

function text(model: DocumentModel, splits?: Map<number, (typeof SPLIT_FORMS)[number]>): string {
  return render(model, splits).points.join("");
}

describe("render", () => {
  it("writes blocks one empty line apart, with LF and no final newline", () => {
    // Act
    const rendered = text(MODEL);

    // Assert
    expect(rendered).toBe(
      [
        "Lakeshore Family Clinic",
        "",
        "Patient: Jane Doe",
        "SSN: 536-48-1297",
        "",
        "Code   Description    Amount",
        "99213  Office visit  $184.00",
        "",
        "Call (312) 555-0142 with questions.",
      ].join("\n"),
    );
  });

  it("places every mark on exactly its text, with ids in the order of the model", () => {
    // Act
    const { points, spans } = render(MODEL);

    // Assert
    expect(spans.map((span) => [span.id, textOf(points, span)])).toEqual([
      ["n1", "Lakeshore Family Clinic"],
      ["e1", "Jane Doe"],
      ["e2", "536-48-1297"],
      ["d1", "99213"],
      ["d2", "$184.00"],
      ["e3", "(312) 555-0142"],
    ]);
    expect(spans.every((span) => !span.split)).toBe(true);
  });

  it.each([
    { style: "colon", written: ["Patient: Jane Doe", "SSN: 536-48-1297"] },
    { style: "aligned", written: ["Patient:  Jane Doe", "SSN:      536-48-1297"] },
    { style: "dash", written: ["Patient - Jane Doe", "SSN - 536-48-1297"] },
  ] as const)("writes a field block in the $style style", ({ style, written }) => {
    // Act
    const rendered = text({ ...MODEL, fieldStyle: style });

    // Assert
    expect(rendered.split("\n").slice(2, 4)).toEqual(written);
  });

  it.each([
    { form: "value-after", written: ["Patient:", "Jane Doe", "SSN:", "536-48-1297"] },
    { form: "labels-then-values", written: ["Patient:", "SSN:", "Jane Doe", "536-48-1297"] },
    { form: "value-before", written: ["Jane Doe", "Patient:", "536-48-1297", "SSN:"] },
  ] as const)("splits a field block in the $form form", ({ form, written }) => {
    // Act
    const rendered = text(MODEL, new Map([[1, form]]));

    // Assert
    expect(rendered.split("\n").slice(2, 6)).toEqual(written);
  });

  it("keeps every id and every value when a block is split, and marks only its values", () => {
    // Arrange
    const clean = render(MODEL);

    // Act
    for (const form of SPLIT_FORMS) {
      const split = render(MODEL, new Map([[1, form]]));

      // Assert
      const byId = (rendered: typeof clean) =>
        Object.fromEntries(rendered.spans.map((span) => [span.id, textOf(rendered.points, span)]));
      expect(byId(split)).toEqual(byId(clean));
      expect(split.spans.filter((span) => span.split).map((span) => span.id)).toEqual(["e1", "e2"]);
    }
  });

  it("counts positions in code points", () => {
    // Arrange
    const model: DocumentModel = {
      fieldStyle: "colon",
      layout: "test",
      blocks: [lines(["\u{1F600} SSN ", entity("US_SSN", "536-48-1297", "patient.ssn", "bare")])],
    };

    // Act
    const [span] = render(model).spans;

    // Assert
    expect(span).toMatchObject({ start: 6, end: 17 });
  });

  it("pads a table by its widest cell, and sets a right column to the right", () => {
    // Arrange
    const model: DocumentModel = {
      fieldStyle: "colon",
      layout: "test",
      blocks: [
        {
          kind: "table",
          columns: [{ title: "Code" }, { title: "Amount", right: true }],
          rows: [
            [[decoy("procedure-code", "99213")], [decoy("amount", "$184.00")]],
            [[decoy("procedure-code", "99213")], [decoy("amount", "$1,284.00")]],
          ],
        },
      ],
    };

    // Act
    const rendered = text(model);

    // Assert
    expect(rendered.split("\n")).toEqual([
      "Code      Amount",
      "99213    $184.00",
      "99213  $1,284.00",
    ]);
  });

  it("lists the field blocks of a model", () => {
    // Assert
    expect(fieldBlocks(MODEL)).toEqual([1]);
  });
});
