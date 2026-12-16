// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The three templates of the generic profile, built straight from their content streams:
// the offset of every mark, the value rules, and what docs/reference/generator.md says
// each template must contain.

import { describe, expect, it } from "vitest";
import { type DocumentModel, type PlacedMark, render } from "../../model.js";
import { streamFor } from "../../prng.js";
import {
  isAccountNumber,
  isBankAccount,
  isCity,
  isCreditCard,
  isDateOfBirth,
  isDriversLicense,
  isEmail,
  isFacilityAddress,
  isIpAddress,
  isPassportNumber,
  isPersonName,
  isPhone,
  isRoutingNumber,
  isSsn,
  isStreetAddress,
  isUsername,
} from "../../values.js";
import { form } from "./form.js";
import { letter } from "./letter.js";
import { LABELS } from "./shared.js";
import { ticket } from "./ticket.js";

const BUILDERS = { letter, form, ticket } as const;
type Template = keyof typeof BUILDERS;
const TEMPLATES = Object.keys(BUILDERS) as Template[];

interface Built {
  readonly model: DocumentModel;
  readonly text: string;
  readonly points: readonly string[];
  readonly spans: readonly PlacedMark[];
}

function build(template: Template, index: number, seed = "generic-templates"): Built {
  const model = BUILDERS[template](
    streamFor({ seed, profile: "generic", index, stream: "content" }),
  );
  const { points, spans } = render(model);
  return { model, text: points.join(""), points, spans };
}

const BUILT = Object.fromEntries(
  TEMPLATES.map((template) => [
    template,
    Array.from({ length: 300 }, (_, index) => build(template, index)),
  ]),
) as Record<Template, Built[]>;

const under = (document: Built, span: PlacedMark) =>
  document.points.slice(span.start, span.end).join("");
const textBefore = (document: Built, span: PlacedMark) =>
  document.points.slice(0, span.start).join("");
const entities = (document: Built) => document.spans.filter((span) => span.mark.role === "entity");
const ofType = (document: Built, type: string) =>
  entities(document).filter((span) => span.mark.type === type);
const kinds = (document: Built) =>
  document.spans.filter((span) => span.mark.role !== "entity").map((span) => span.mark.type);
const share = (template: Template, test: (document: Built) => boolean) =>
  BUILT[template].filter(test).length / BUILT[template].length;

/** The fifteen types of the profile, each with the validator of its value rule. */
const VALID: Readonly<Record<string, (value: string) => boolean>> = {
  PERSON: isPersonName,
  DATE_OF_BIRTH: isDateOfBirth,
  STREET_ADDRESS: isStreetAddress,
  CITY: isCity,
  ZIP_CODE: (value) => /^[0-9]{5}(-[0-9]{4})?$/.test(value),
  PHONE: isPhone,
  EMAIL: isEmail,
  US_SSN: isSsn,
  CREDIT_CARD: isCreditCard,
  ACCOUNT_NUMBER: isAccountNumber,
  IP_ADDRESS: isIpAddress,
  US_DRIVERS_LICENSE: isDriversLicense,
  US_PASSPORT: isPassportNumber,
  BANK_ACCOUNT: isBankAccount,
  USERNAME: isUsername,
};

/** The decoys of the profile, each with its shape. */
const DECOYS: Readonly<Record<string, RegExp>> = {
  "ticket-number": /^#[1-9][0-9]{5,6}$/,
  "order-number": /^[A-Z]{2,3}-[A-Z0-9]{4}-[A-Z0-9]{4}$/,
  "product-code": /^[A-Z]{3}-[0-9]{4,5}(-[A-Z]{2})?$/,
  "error-code": /^((AUTH|SYNC|PAY|NET|CART|LOGIN)-[1-5][0-9]{2}|E[1-9][0-9]{3})$/,
  "build-number": /^[0-9]{1,3}(\.[0-9]{1,3}){3}$/,
  amount: /^\$[1-9][0-9]{0,2}(,[0-9]{3})*\.[0-9]{2}$/,
};

/** The neutral spans of the profile. */
const NEUTRAL = [
  "company-name",
  "company-address",
  "company-phone",
  "agent-name",
  "employer-name",
  "routing-number",
  "date",
];

describe("every generic template", () => {
  it.each(TEMPLATES)(
    "places each mark of a %s exactly on its text, with no overlaps",
    (template) => {
      // Assert
      for (const document of BUILT[template]) {
        const sorted = [...document.spans].sort((a, b) => a.start - b.start);
        for (const [at, span] of sorted.entries()) {
          expect(under(document, span)).toBe(span.mark.text);
          expect(span.end).toBeGreaterThan(span.start);
          expect(span.start).toBeGreaterThanOrEqual(sorted[at - 1]?.end ?? 0);
        }
        expect(new Set(document.spans.map((span) => span.id)).size).toBe(document.spans.length);
        expect(document.text).not.toMatch(/[\t\r]/);
        expect(document.text).toBe(document.text.normalize("NFC"));
      }
    },
  );

  it.each(TEMPLATES)(
    "writes each value of a %s valid for its type, with a ref and a mention",
    (template) => {
      // Assert
      for (const document of BUILT[template]) {
        for (const { mark } of entities(document)) {
          expect(VALID[mark.type]?.(mark.text), `${mark.type} ${mark.text}`).toBe(true);
          expect(mark.ref).toMatch(/^(customer|reference|payment)\.[a-z]+$/);
          expect(["labeled", "bare"]).toContain(mark.mention);
        }
        for (const { mark } of document.spans.filter((span) => span.mark.role === "decoy")) {
          expect(mark.text, mark.type).toMatch(DECOYS[mark.type] ?? /^$/);
        }
        for (const { mark } of document.spans.filter((span) => span.mark.role === "neutral")) {
          expect(NEUTRAL).toContain(mark.type);
          if (mark.type === "routing-number") expect(isRoutingNumber(mark.text)).toBe(true);
        }
      }
    },
  );

  it.each(TEMPLATES)(
    "builds the same %s again from the same stream, and another from the next",
    (template) => {
      // Act
      const again = build(template, 7);

      // Assert
      expect(again.model).toEqual(BUILT[template][7]?.model);
      expect(again.text).not.toBe(build(template, 8).text);
      expect(again.text).not.toBe(build(template, 7, "another seed").text);
    },
  );

  it("uses every label variant of every field, and at least four of each", () => {
    // Arrange
    const text = TEMPLATES.flatMap((template) =>
      BUILT[template].map((document) => document.text),
    ).join("\n");

    // Assert
    for (const [key, variants] of Object.entries(LABELS)) {
      expect(new Set(variants).size, key).toBeGreaterThanOrEqual(4);
      for (const variant of variants)
        expect(text.includes(variant), `${key}: ${variant}`).toBe(true);
    }
  });

  it.each(TEMPLATES)(
    "lays a %s out in at least three ways, and writes its fields in three styles",
    (template) => {
      // Arrange
      const documents = BUILT[template];
      const texts = documents.map((document) => document.text);

      // Assert
      expect(new Set(documents.map(({ model }) => model.layout)).size).toBeGreaterThanOrEqual(3);
      expect(
        new Set(documents.map(({ model }) => model.blocks.map((block) => block.kind).join(",")))
          .size,
      ).toBeGreaterThanOrEqual(2);
      expect(new Set(documents.map(({ model }) => model.fieldStyle)).size).toBe(3);
      expect(texts.some((text) => /^[^\n:]+: \S/m.test(text))).toBe(true);
      expect(texts.some((text) => /^[^\n:]+: {3,}\S/m.test(text))).toBe(true);
      expect(texts.some((text) => /^[^\n:]+ - \S/m.test(text))).toBe(true);
    },
  );

  it("keeps titles outside every name", () => {
    // Assert
    for (const template of TEMPLATES) {
      for (const document of BUILT[template]) {
        for (const span of ofType(document, "PERSON"))
          expect(span.mark.text).not.toMatch(/^(Mr|Ms)\./);
      }
    }
  });
});

describe("the generic letter", () => {
  it("writes the letterhead, the address block, the account on a reference line, a phone, amounts and dates", () => {
    // Assert
    for (const document of BUILT.letter) {
      const labeled = entities(document).filter((span) => span.mark.mention === "labeled");
      expect(labeled.map((span) => span.mark.type)).toEqual(["ACCOUNT_NUMBER"]);
      for (const type of ["STREET_ADDRESS", "CITY", "ZIP_CODE", "PHONE"]) {
        expect(ofType(document, type).map((span) => span.mark.mention)).toEqual(["bare"]);
      }
      for (const kind of ["company-name", "company-address", "company-phone", "date", "amount"]) {
        expect(kinds(document)).toContain(kind);
      }
      const street = document.spans.find((span) => span.mark.type === "company-address");
      expect(isFacilityAddress(street?.mark.text ?? "")).toBe(true);
    }
  });

  it("names the customer in the address block, then at least three times by title and family name, given name or family name", () => {
    // Assert
    for (const document of BUILT.letter) {
      const [block, ...later] = ofType(document, "PERSON");
      expect(block?.mark.text).toContain(" ");
      expect(later.length).toBeGreaterThanOrEqual(3);
      for (const span of later) {
        expect(span.mark.mention).toBe("bare");
        expect(
          block?.mark.text.startsWith(span.mark.text) || block?.mark.text.endsWith(span.mark.text),
        ).toBe(true);
      }
    }
  });

  it("writes later mentions by title and family name, by given name and by family name alone", () => {
    // Arrange
    const later = BUILT.letter.flatMap((document) =>
      ofType(document, "PERSON")
        .slice(1)
        .map((span) => ({ preceding: textBefore(document, span) })),
    );

    // Assert
    expect(later.some(({ preceding }) => /(Mr|Ms)\. $/.test(preceding))).toBe(true);
    expect(later.some(({ preceding }) => /(Dear |, )$/.test(preceding))).toBe(true);
    expect(later.some(({ preceding }) => /the $/.test(preceding))).toBe(true);
  });
});

describe("the generic form", () => {
  it("asks for name, date of birth, SSN, address, a phone, email, an employer and a reference, all labeled", () => {
    // Assert
    for (const document of BUILT.form) {
      const refs = entities(document).map((span) => span.mark.ref);
      for (const ref of [
        "customer.name",
        "customer.dob",
        "customer.ssn",
        "customer.address",
        "customer.city",
        "customer.zip",
        "customer.phone",
        "customer.email",
        "reference.name",
        "reference.phone",
      ]) {
        expect(refs).toContain(ref);
      }
      expect(entities(document).every((span) => span.mark.mention === "labeled")).toBe(true);
      for (const kind of ["company-name", "employer-name", "amount", "date"]) {
        expect(kinds(document)).toContain(kind);
      }
    }
  });

  it("asks for a driver's license in about half, a passport in about a third and a bank account in about half", () => {
    // Act
    const license = share("form", (document) => ofType(document, "US_DRIVERS_LICENSE").length > 0);
    const passport = share("form", (document) => ofType(document, "US_PASSPORT").length > 0);
    const bank = share("form", (document) => ofType(document, "BANK_ACCOUNT").length > 0);

    // Assert
    expect(license).toBeGreaterThan(0.4);
    expect(license).toBeLessThan(0.6);
    expect(passport).toBeGreaterThan(0.25);
    expect(passport).toBeLessThan(0.42);
    expect(bank).toBeGreaterThan(0.4);
    expect(bank).toBeLessThan(0.6);
  });

  it("writes a bank account beside its routing number, and a license beside its issuing state", () => {
    // Assert
    for (const document of BUILT.form) {
      const routing = kinds(document).includes("routing-number");
      expect(ofType(document, "BANK_ACCOUNT").length > 0).toBe(routing);
      for (const span of ofType(document, "US_DRIVERS_LICENSE")) {
        const rest = document.points.slice(span.start).join("").split("\n");
        expect(`${rest[0]}\n${rest[1]}`).toMatch(/ \([A-Z]{2}\)\n|\n[^\n]*\b[A-Z]{2}$/);
      }
    }
  });
  it("numbers its parts from 1 with no gap, whichever parts it has", () => {
    // Arrange
    const numbered = BUILT.form.filter(({ model }) => model.layout === "numbered");

    // Assert
    expect(numbered.length).toBeGreaterThan(0);
    for (const document of numbered) {
      const parts = [...document.text.matchAll(/^Part ([0-9]+) - /gm)].map((match) =>
        Number(match[1]),
      );
      expect(parts).toEqual(parts.map((_, at) => at + 1));
    }
  });
});

describe("the generic ticket", () => {
  it("writes the header, the order and products, a sign-in log line, the agent, an error code and a build number", () => {
    // Assert
    for (const document of BUILT.ticket) {
      const labeled = entities(document)
        .filter((span) => span.mark.mention === "labeled")
        .map((span) => span.mark.type);
      for (const type of ["PERSON", "EMAIL", "USERNAME"]) expect(labeled).toContain(type);
      expect(ofType(document, "IP_ADDRESS").length).toBe(1);
      for (const kind of [
        "ticket-number",
        "order-number",
        "product-code",
        "error-code",
        "build-number",
        "agent-name",
        "company-name",
      ]) {
        expect(kinds(document)).toContain(kind);
      }
      expect(kinds(document).filter((kind) => kind === "date").length).toBe(2);
    }
  });

  it("greets the customer by given name in the reply, and names the customer bare more often than a form", () => {
    // Assert
    for (const document of BUILT.ticket) {
      const bare = ofType(document, "PERSON").filter((span) => span.mark.mention === "bare");
      expect(bare.length).toBeGreaterThanOrEqual(2);
      expect(
        bare.some((span) => /(Hi |Hello |writing in, )$/.test(textBefore(document, span))),
      ).toBe(true);
    }
    for (const document of BUILT.form) {
      expect(ofType(document, "PERSON").every((span) => span.mark.mention === "labeled")).toBe(
        true,
      );
    }
  });

  it("pastes a card or an account number into the message in about a third", () => {
    // Act
    const pasted = share(
      "ticket",
      (document) =>
        ofType(document, "CREDIT_CARD").length + ofType(document, "ACCOUNT_NUMBER").length > 0,
    );

    // Assert
    expect(pasted).toBeGreaterThan(0.25);
    expect(pasted).toBeLessThan(0.42);
    for (const document of BUILT.ticket) {
      for (const type of ["CREDIT_CARD", "ACCOUNT_NUMBER"]) {
        expect(ofType(document, type).every((span) => span.mark.mention === "bare")).toBe(true);
      }
    }
  });

  it("writes some usernames after an `@`, always outside the span", () => {
    // Arrange
    const usernames = BUILT.ticket.flatMap((document) =>
      ofType(document, "USERNAME").map((span) => ({ document, span })),
    );

    // Assert
    expect(usernames.some(({ document, span }) => textBefore(document, span).endsWith("@"))).toBe(
      true,
    );
    expect(usernames.some(({ span }) => span.mark.mention === "bare")).toBe(true);
    expect(usernames.every(({ span }) => !span.mark.text.startsWith("@"))).toBe(true);
  });
});
