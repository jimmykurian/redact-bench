// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The generator as a whole: pairing, ids, the guarantees of docs/reference/generator.md, the independence of
// the noise models and the shares of docs/reference/noise-models.md.

import fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import { corpusOf } from "../../tests/support/builders.js";
import type { CorpusDocument, Entity, Marker, NoiseModel } from "../domain/corpus.js";
import { serializeDocuments } from "../domain/corpus-serialize.js";
import { validateCorpus } from "../domain/corpus-validate.js";
import {
  baseId,
  type GenerateRequest,
  generateBase,
  generateDocuments,
  PROFILE,
  TEMPLATES,
  templatesOf,
} from "./generate.js";
import {
  canBreak,
  canChangeCase,
  canConfuse,
  canDropSpace,
  canInsertSpace,
  canRegroup,
  DEFAULT_NOISE,
  hasDiacritic,
  NO_NOISE,
  NOISE_ORDER,
  type NoiseLevels,
  stripDiacritics,
} from "./noise.js";
import { streamFor } from "./prng.js";
import { COPAYS, card } from "./templates/card.js";
import { intake } from "./templates/intake.js";
import { letter } from "./templates/letter.js";
import { LABELS } from "./templates/shared.js";
import { SERVICE_DAYS_AGO, statement } from "./templates/statement.js";
import { type Day, daysBefore, isFacilityAddress, isStreetAddress, parseDay } from "./values.js";

const DEV: GenerateRequest = { seed: "dev", profile: PROFILE, docs: 500, noise: DEFAULT_NOISE };
const ALL: NoiseLevels = {
  "label-split": 1,
  linebreak: 1,
  regroup: 1,
  confusable: 1,
  "space-drop": 1,
  "space-insert": 1,
  case: 1,
  diacritics: 1,
  columns: 1,
};

let dev: CorpusDocument[];
beforeAll(() => {
  dev = generateDocuments(DEV);
});

/** The text under a mark: its pieces one after the other, when the columns model cut it. */
function under(document: CorpusDocument, { spans }: Entity | Marker): string {
  const points = [...document.text];
  return spans.map((span) => points.slice(span.start, span.end).join("")).join("");
}

const significant = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "");
/** A value without what `case` and `diacritics` change. */
const folded = (text: string) => stripDiacritics(text).toLowerCase();
const clean = (documents: readonly CorpusDocument[]) =>
  documents.filter((document) => document.variant === "clean");
const noisy = (documents: readonly CorpusDocument[]) =>
  documents.filter((document) => document.variant === "noisy");

describe("pairing and ids", () => {
  it("writes each base clean and then noisy, with the template of its index", () => {
    // Act
    const documents = generateDocuments({ ...DEV, docs: 5 });

    // Assert
    expect(documents.map((document) => document.id)).toEqual([
      "statement-000001.clean",
      "statement-000001.noisy",
      "intake-000002.clean",
      "intake-000002.noisy",
      "letter-000003.clean",
      "letter-000003.noisy",
      "card-000004.clean",
      "card-000004.noisy",
      "statement-000005.clean",
      "statement-000005.noisy",
    ]);
    for (const document of documents) {
      expect(document.id).toBe(`${document.base}.${document.variant}`);
      expect(document.base).toBe(`${document.template}-${document.base?.slice(-6)}`);
    }
  });

  it("writes clean documents only when there is no noise", () => {
    // Act
    const documents = generateDocuments({ ...DEV, docs: 6, noise: null });

    // Assert
    expect(documents).toHaveLength(6);
    expect(documents.every((document) => document.variant === "clean")).toBe(true);
    expect(documents).toEqual(clean(generateDocuments({ ...DEV, docs: 6 })));
  });

  it("gives base 999,999 six digits", () => {
    // Assert
    expect(baseId(999_998)).toBe("letter-999999");
  });

  it("gives the same documents again, and others for another seed, profile name or index", () => {
    // Act
    const again = generateDocuments({ ...DEV, docs: 8 });
    const other = generateDocuments({ ...DEV, docs: 8, seed: "dev " });

    // Assert
    expect(serializeDocuments(again)).toBe(serializeDocuments(dev.slice(0, 16)));
    expect(serializeDocuments(other)).not.toBe(serializeDocuments(again));
    expect(generateBase(DEV, 4)[0]?.text).not.toBe(generateBase(DEV, 0)[0]?.text);
  });

  it("does not depend on how many documents are asked for", () => {
    // Act
    const few = generateDocuments({ ...DEV, docs: 3 });

    // Assert
    expect(few).toEqual(dev.slice(0, 6));
  });
});

describe("the guarantees of docs/reference/generator.md, over 500 base documents", () => {
  it("passes every rule of docs/reference/corpus-format.md", () => {
    // Act
    const issues = validateCorpus(corpusOf(dev));

    // Assert
    expect(issues).toEqual([]);
  });

  it("writes LF only, no private-use character, no tab, and text in NFC", () => {
    // Assert
    for (const { text } of dev) {
      expect(text).not.toMatch(/[\r\t\uE000-\uF8FF]/);
      expect(text.normalize("NFC")).toBe(text);
      expect(text.endsWith("\n")).toBe(false);
    }
  });

  it("gives both variants of a base the same entities, with the same ids, types, refs and canonical values", () => {
    // Arrange
    const key = (document: CorpusDocument) =>
      document.entities.map(({ id, type, ref, mention, canonical }) => ({
        id,
        type,
        ref,
        mention,
        canonical,
      }));

    // Assert
    const pairs = clean(dev).map((document, index) => [document, noisy(dev)[index]] as const);
    for (const [first, second] of pairs) {
      expect(second?.base).toBe(first.base);
      expect(key(second as CorpusDocument)).toEqual(key(first));
      expect(second?.decoys.map(({ id, kind }) => ({ id, kind }))).toEqual(
        first.decoys.map(({ id, kind }) => ({ id, kind })),
      );
      expect(second?.neutral.map(({ id, kind }) => ({ id, kind }))).toEqual(
        first.neutral.map(({ id, kind }) => ({ id, kind })),
      );
    }
  });

  it("puts every clean entity on exactly its canonical value, with no noise", () => {
    // Assert
    for (const document of clean(dev)) {
      for (const entity of document.entities) {
        expect(under(document, entity)).toBe(entity.canonical);
        expect(entity.noise).toEqual([]);
        expect(entity.spans).toHaveLength(1);
      }
    }
  });

  it("leaves a noisy entity that no character model touched on exactly its canonical value", () => {
    // Assert
    for (const document of noisy(dev)) {
      for (const entity of document.entities) {
        const character = (entity.noise ?? []).filter((model) => model !== "label-split");
        if (character.length === 0) expect(under(document, entity)).toBe(entity.canonical);
        else expect(under(document, entity)).not.toBe(entity.canonical);
      }
    }
  });

  it("keeps the letters and digits of a value that only regroup or linebreak touched", () => {
    // Assert
    for (const document of noisy(dev)) {
      for (const entity of document.entities) {
        if (entity.noise?.includes("confusable")) continue;
        expect(significant(under(document, entity))).toBe(significant(entity.canonical ?? ""));
      }
    }
  });

  it("numbers entities, decoys and neutral spans from 1 in each document", () => {
    // Assert
    for (const document of dev) {
      expect(document.entities.map((entity) => entity.id)).toEqual(
        document.entities.map((_, index) => `e${index + 1}`),
      );
      expect(document.decoys.map((decoy) => decoy.id)).toEqual(
        document.decoys.map((_, index) => `d${index + 1}`),
      );
      expect(document.neutral.map((span) => span.id)).toEqual(
        document.neutral.map((_, index) => `n${index + 1}`),
      );
    }
  });

  it("gives every entity a type, a ref and a mention, and keeps titles outside name spans", () => {
    // Assert
    for (const document of dev) {
      for (const entity of document.entities) {
        expect(entity.ref).toMatch(/^(patient|emergency|insurance|payment)\.[a-z.]+$/);
        expect(["labeled", "bare"]).toContain(entity.mention);
        if (entity.type === "PERSON") expect(entity.canonical).not.toMatch(/^(Mr|Ms|Dr)\./);
      }
    }
  });
});

describe("the templates", () => {
  const of = (template: string) => clean(dev).filter((document) => document.template === template);
  const types = (document: CorpusDocument) => document.entities.map((entity) => entity.type);
  const kinds = (document: CorpusDocument) =>
    [...document.decoys, ...document.neutral].map((span) => span.kind);
  /** The text under every decoy or neutral span of one kind, in the order of the text. */
  const marked = (document: CorpusDocument, markers: readonly Marker[], kind: string) =>
    markers
      .filter((marker) => marker.kind === kind)
      .flatMap((marker) => marker.spans)
      .sort((a, b) => a.start - b.start)
      .map((span) => [...document.text].slice(span.start, span.end).join(""));

  it("writes a statement with its facility, patient, account, insurance, service lines, totals and stub", () => {
    // Assert
    for (const document of of("statement")) {
      for (const type of [
        "PERSON",
        "STREET_ADDRESS",
        "CITY",
        "ZIP_CODE",
        "ACCOUNT_NUMBER",
        "MEMBER_ID",
      ]) {
        expect(types(document)).toContain(type);
      }
      for (const kind of [
        "facility-name",
        "facility-address",
        "facility-phone",
        "tax-id",
        "payer-name",
        "group-number",
        "claim-number",
        "date",
        "procedure-code",
        "amount",
      ]) {
        expect(kinds(document)).toContain(kind);
      }
      const bare = document.entities
        .filter((entity) => entity.mention === "bare")
        .map((entity) => entity.ref);
      expect(bare).toEqual([
        "patient.name",
        "patient.address",
        "patient.city",
        "patient.zip",
        "patient.account",
      ]);
    }
    const withCard = of("statement").filter((document) =>
      types(document).includes("CREDIT_CARD"),
    ).length;
    expect(withCard / of("statement").length).toBeGreaterThan(0.22);
    expect(withCard / of("statement").length).toBeLessThan(0.45);
  });

  it("writes an intake form with name, date of birth, SSN, address, two phones, email, emergency contact and member", () => {
    // Assert
    for (const document of of("intake")) {
      const refs = document.entities.map((entity) => entity.ref);
      for (const ref of [
        "patient.name",
        "patient.dob",
        "patient.ssn",
        "patient.address",
        "patient.city",
        "patient.zip",
        "patient.phone.home",
        "patient.phone.mobile",
        "patient.email",
        "emergency.name",
        "emergency.phone",
        "insurance.member",
      ]) {
        expect(refs).toContain(ref);
      }
      expect(document.entities.every((entity) => entity.mention === "labeled")).toBe(true);
    }
    const withMedicare = of("intake").filter((document) =>
      types(document).includes("MEDICARE_MBI"),
    ).length;
    expect(withMedicare / of("intake").length).toBeGreaterThan(0.15);
    expect(withMedicare / of("intake").length).toBeLessThan(0.36);
  });

  it("writes a letter with a reference line, at least three later mentions, a phone number and diagnosis codes", () => {
    // Assert
    for (const document of of("letter")) {
      const labeled = document.entities
        .filter((entity) => entity.mention === "labeled")
        .map((entity) => entity.type);
      const later = document.entities.filter(
        (entity) => entity.mention === "bare" && entity.type === "PERSON",
      );
      expect(labeled.sort()).toEqual(["DATE_OF_BIRTH", "MRN", "PERSON"]);
      expect(later.length).toBeGreaterThanOrEqual(3);
      expect(later.every((entity) => entity.ref === "patient.name")).toBe(true);
      expect(types(document)).toContain("PHONE");
      expect(kinds(document)).toContain("diagnosis-code");
      expect(kinds(document)).toContain("provider-name");
      expect(document.text).toMatch(/(Mr|Ms)\. /);
    }
  });

  it("writes a card with payer, member, group, plan codes and copays, or the Medicare variant", () => {
    // Arrange
    const cards = of("card");
    const medicare = cards.filter((document) => types(document).includes("MEDICARE_MBI"));

    // Assert
    for (const document of cards) {
      expect(types(document)).toContain("PERSON");
      if (medicare.includes(document)) continue;
      expect(types(document)).toContain("MEMBER_ID");
      for (const kind of ["payer-name", "group-number", "plan-code", "amount", "date"]) {
        expect(kinds(document)).toContain(kind);
      }
    }
    expect(medicare.length / cards.length).toBeGreaterThan(0.15);
    expect(medicare.length / cards.length).toBeLessThan(0.36);
    const upper = cards.filter((document) =>
      /^[^a-z]+, [^a-z]+$/.test(document.entities[0]?.canonical ?? ""),
    ).length;
    expect(upper / cards.length).toBeGreaterThan(0.45);
  });

  it("dates a statement's services in the three months before it, the earliest first", () => {
    // Arrange
    const order = (day: Day | undefined) =>
      day === undefined ? Number.NaN : day.year * 10000 + day.month * 100 + day.day;

    // Assert
    for (const document of of("statement")) {
      // In every layout the statement date and the due date come before the service lines.
      const [issued, due, ...services] = marked(document, document.neutral, "date").map(parseDay);
      if (issued === undefined) throw new Error(`${document.id} has no statement date.`);
      const first = order(daysBefore(issued, SERVICE_DAYS_AGO.most));
      const last = order(daysBefore(issued, SERVICE_DAYS_AGO.least));
      const served = services.map(order);
      expect(order(due)).toBeGreaterThan(order(issued));
      expect(served.length).toBeGreaterThanOrEqual(2);
      expect(served.every((day) => day >= first && day <= last)).toBe(true);
      expect(served).toEqual([...served].sort((a, b) => a - b));
    }
  });

  it("writes copays that rise from primary care to a specialist to the emergency room", () => {
    // Arrange
    const cards = of("card").filter((document) => !types(document).includes("MEDICARE_MBI"));

    // Assert
    expect(cards.length).toBeGreaterThan(0);
    for (const document of cards) {
      const [office, specialist, emergency, ...others] = marked(
        document,
        document.decoys,
        "amount",
      ).map((written) => Number(written.replace("$", "")));
      expect(others).toEqual([]);
      expect(COPAYS.office).toContain(office);
      expect(COPAYS.specialist).toContain(specialist);
      expect(COPAYS.emergency).toContain(emergency);
      expect(Math.max(...COPAYS.office)).toBeLessThan(Math.min(...COPAYS.specialist));
      expect(Math.max(...COPAYS.specialist)).toBeLessThan(Math.min(...COPAYS.emergency));
    }
  });

  it("gives a facility a suite and a home an apartment or a unit, never the other way round", () => {
    // Arrange: a letterhead is the facility's street line, then its city line.
    const letterheads = [...of("statement"), ...of("letter")].map(
      (document) => marked(document, document.neutral, "facility-address")[0] ?? "",
    );
    const homes = clean(dev).flatMap((document) =>
      document.entities
        .filter((entity) => entity.type === "STREET_ADDRESS")
        .map((entity) => under(document, entity)),
    );

    // Assert
    expect(letterheads.every(isFacilityAddress)).toBe(true);
    expect(letterheads.some((street) => street.includes(", Suite "))).toBe(true);
    expect(letterheads.some((street) => /Apt|Unit|#/.test(street))).toBe(false);
    expect(homes.every(isStreetAddress)).toBe(true);
    expect(homes.some((street) => street.includes("Suite"))).toBe(false);
  });

  it("uses every label variant of every field, and at least four of each", () => {
    // Arrange
    const text = clean(dev)
      .map((document) => document.text)
      .join("\n");

    // Assert
    for (const [key, variants] of Object.entries(LABELS)) {
      expect(new Set(variants).size, key).toBeGreaterThanOrEqual(4);
      for (const variant of variants)
        expect(text.includes(variant), `${key}: ${variant}`).toBe(true);
    }
  });

  it("lays each template out in at least three ways, and writes fields in three styles", () => {
    // Arrange
    const builders: Readonly<Record<string, typeof statement>> = {
      statement,
      intake,
      letter,
      card,
    };

    // Assert
    for (const template of TEMPLATES) {
      const models = Array.from({ length: 200 }, (_, index) =>
        (builders[template] ?? statement)(
          streamFor({ seed: "layouts", profile: PROFILE, index, stream: "content" }),
        ),
      );
      const orders = new Set(
        models.map((model) => model.blocks.map((block) => block.kind).join(",")),
      );
      const texts = of(template).map((document) => document.text);
      expect(new Set(models.map((model) => model.layout)).size, template).toBeGreaterThanOrEqual(3);
      expect(orders.size, template).toBeGreaterThanOrEqual(2);
      expect(new Set(models.map((model) => model.fieldStyle)).size, template).toBe(3);
      expect(texts.some((text) => /^[^\n:]+: \S/m.test(text))).toBe(true);
      expect(texts.some((text) => /^[^\n:]+: {3,}\S/m.test(text))).toBe(true);
      expect(texts.some((text) => /^[^\n:]+ - \S/m.test(text))).toBe(true);
    }
  });

  it("writes names in all four forms and dates of birth in all five", () => {
    // Arrange
    const values = (type: string) =>
      clean(dev).flatMap((document) =>
        document.entities
          .filter((entity) => entity.type === type)
          .map((entity) => entity.canonical ?? ""),
      );
    const shapes = (list: string[]) =>
      new Set(
        list.map((value) =>
          value
            .replace(/\p{Lu}/gu, "A")
            .replace(/\p{Ll}+/gu, "a")
            .replace(/[0-9]+/g, "9"),
        ),
      );

    // Assert
    expect(values("PERSON").some((value) => /^\p{Lu}[^,]* \p{Lu}\. /u.test(value))).toBe(true);
    expect(values("PERSON").some((value) => /^[^a-z]+, [^a-z]+ [A-Z]$/.test(value))).toBe(true);
    expect(values("PERSON").some((value) => /^[^,]+, \p{Lu}\p{Ll}/u.test(value))).toBe(true);
    expect([...shapes(values("DATE_OF_BIRTH"))].sort()).toEqual([
      "9-9-9",
      "9-AAA-9",
      "9/9/9",
      "Aa 9, 9",
    ]);
  });
});

describe("the noise models, on seed dev with 500 base documents", () => {
  it.each([
    { model: "regroup", can: (entity: Entity) => canRegroup(entity.type, entity.canonical ?? "") },
    {
      model: "confusable",
      can: (entity: Entity) => canConfuse(entity.type, entity.canonical ?? ""),
    },
    { model: "linebreak", can: (entity: Entity) => canBreak(entity.canonical ?? "") },
  ] as const)(
    "records $model on a share of the entities it can change within 0.05 of its probability",
    ({ model, can }) => {
      // Act
      const entities = noisy(dev).flatMap((document) => document.entities);
      const eligible = entities.filter(can);
      const touched = entities.filter((entity) => entity.noise?.includes(model));

      // Assert
      expect(eligible.length).toBeGreaterThan(500);
      expect(touched.every(can)).toBe(true);
      expect(Math.abs(touched.length / eligible.length - DEFAULT_NOISE[model])).toBeLessThan(0.05);
    },
  );

  it("records label-split in every template, on labeled entities only", () => {
    // Act
    const split = noisy(dev).flatMap((document) =>
      document.entities
        .filter((entity) => entity.noise?.includes("label-split"))
        .map((entity) => ({ template: document.template, entity })),
    );

    // Assert
    expect([...new Set(split.map(({ template }) => template))].sort()).toEqual(
      [...TEMPLATES].sort(),
    );
    expect(split.every(({ entity }) => entity.mention === "labeled")).toBe(true);
  });

  it("splits a field block in each of the three forms", () => {
    // Arrange: a line that is only a label, and what stands on the lines around it.
    const texts = noisy(dev).map((document) => document.text);

    // Assert
    expect(texts.some((text) => /^[^\n:]+:\n[^\n:]+:\n[^\n:]+:$/m.test(text))).toBe(true);
    expect(texts.some((text) => /^[^\n:]+:\n[^\n]*[0-9][^\n:]*\n[^\n:]+:\n/m.test(text))).toBe(
      true,
    );
    expect(texts.some((text) => /\n\n[^\n:]*[0-9][^\n:]*\n[^\n:]+:\n/.test(text))).toBe(true);
  });

  it("records the models in the order they are applied", () => {
    // Assert
    const all = generateDocuments({ ...DEV, docs: 60, noise: ALL });
    const order: readonly NoiseModel[] = NOISE_ORDER;
    const place = (model: NoiseModel) => order.indexOf(model);
    for (const document of noisy([...dev, ...all])) {
      for (const { noise = [] } of document.entities) {
        expect([...noise].sort((a, b) => place(a) - place(b))).toEqual(noise);
        expect(new Set(noise).size).toBe(noise.length);
      }
    }
  });

  it.each(["label-split", "regroup", "confusable", "linebreak"] as const)(
    "leaves the clean documents and every other model's entries as they were when %s is set to 0",
    (model) => {
      // Arrange
      const base = generateDocuments({ ...DEV, docs: 120 });
      const without = (entity: Entity) => (entity.noise ?? []).filter((name) => name !== model);

      // Act
      const changed = generateDocuments({
        ...DEV,
        docs: 120,
        noise: { ...DEFAULT_NOISE, [model]: 0 },
      });

      // Assert
      expect(serializeDocuments(clean(changed))).toBe(serializeDocuments(clean(base)));
      const entries = (documents: CorpusDocument[]) =>
        noisy(documents).map((document) => document.entities.map(without));
      expect(entries(changed)).toEqual(entries(base));
      expect(
        noisy(changed).some((document) =>
          document.entities.some((entity) => entity.noise?.includes(model)),
        ),
      ).toBe(false);
    },
  );

  it("writes noisy documents equal to the clean ones when every probability is 0", () => {
    // Act
    const documents = generateDocuments({
      ...DEV,
      docs: 40,
      noise: NO_NOISE,
    });

    // Assert
    expect(noisy(documents).map((document) => document.text)).toEqual(
      clean(documents).map((document) => document.text),
    );
  });
});

describe("the noise models that are off by default, on seed dev", () => {
  const MODELS = [
    { model: "diacritics", can: (_: string, value: string) => hasDiacritic(value), grows: 0 },
    { model: "case", can: (_: string, value: string) => canChangeCase(value), grows: 0 },
    { model: "space-insert", can: canInsertSpace, grows: 1 },
    { model: "space-drop", can: canDropSpace, grows: -1 },
  ] as const;
  const HALF: NoiseLevels = {
    ...DEFAULT_NOISE,
    "space-drop": 0.5,
    "space-insert": 0.5,
    case: 0.5,
    diacritics: 0.5,
    columns: 0.5,
  };
  let half: CorpusDocument[];
  beforeAll(() => {
    // Few values carry a diacritic, and a share of them within 0.05 takes this many documents.
    half = generateDocuments({ ...DEV, docs: 2000, noise: HALF });
  });

  it("touch nothing until they are asked for", () => {
    // Act
    const named = new Set(dev.flatMap(({ entities }) => entities.flatMap((e) => e.noise ?? [])));

    // Assert
    expect([...named].sort()).toEqual(["confusable", "label-split", "linebreak", "regroup"]);
  });

  it.each(MODELS)(
    "records $model on a share of the entities it can change within 0.05 of its probability",
    ({ model, can }) => {
      // Act
      const entities = noisy(half).flatMap((document) => document.entities);
      const eligible = entities.filter((entity) => can(entity.type, entity.canonical ?? ""));
      const touched = entities.filter((entity) => entity.noise?.includes(model));

      // Assert
      expect(eligible.length).toBeGreaterThan(500);
      expect(touched.every((entity) => eligible.includes(entity))).toBe(true);
      expect(Math.abs(touched.length / eligible.length - HALF[model])).toBeLessThan(0.05);
    },
  );

  it.each(MODELS)(
    "leaves the clean documents and every other model's entries as they were when $model is turned on",
    ({ model }) => {
      // Arrange
      const base = dev.slice(0, 240);

      // Act
      const changed = generateDocuments({
        ...DEV,
        docs: 120,
        noise: { ...DEFAULT_NOISE, [model]: 1 },
      });

      // Assert
      const entries = (documents: CorpusDocument[]) =>
        noisy(documents).map((document) =>
          document.entities.map(({ noise = [] }) => noise.filter((name) => name !== model)),
        );
      expect(serializeDocuments(clean(changed))).toBe(serializeDocuments(clean(base)));
      expect(entries(changed)).toEqual(entries(base));
    },
  );

  it.each(MODELS)(
    "changes the length of a value by $grows with $model alone",
    ({ model, grows }) => {
      // Act
      const documents = generateDocuments({
        ...DEV,
        docs: 200,
        noise: { ...NO_NOISE, [model]: 1 },
      });
      const touched = noisy(documents).flatMap((document) =>
        document.entities
          .filter((entity) => entity.noise?.includes(model))
          .map((entity) => ({ value: under(document, entity), canonical: entity.canonical ?? "" })),
      );

      // Assert
      expect(touched.length).toBeGreaterThan(50);
      for (const { value, canonical } of touched) {
        expect([...value].length).toBe([...canonical].length + grows);
        expect(folded(value).replaceAll(" ", "")).toBe(folded(canonical).replaceAll(" ", ""));
        expect(value).not.toBe(canonical);
      }
    },
  );

  it("records columns on every entity outside a table of the documents it sets, at its probability", () => {
    // Act
    const across = noisy(half).filter((document) =>
      document.entities.some((entity) => entity.noise?.includes("columns")),
    );

    // Assert: no template puts an entity in a table.
    expect(Math.abs(across.length / noisy(half).length - HALF.columns)).toBeLessThan(0.05);
    expect([...new Set(across.map((document) => document.template))].sort()).toEqual(
      [...TEMPLATES].sort(),
    );
    for (const { entities } of across) {
      expect(entities.every((entity) => entity.noise?.includes("columns"))).toBe(true);
    }
  });

  it("cuts some entities, decoys and neutral spans in pieces with columns, and none without", () => {
    // Act
    const cut = (marks: (document: CorpusDocument) => readonly (Entity | Marker)[]) =>
      noisy(half)
        .flatMap(marks)
        .filter((mark) => mark.spans.length > 1);
    const entities = cut((document) => document.entities) as Entity[];

    // Assert
    expect(entities.length).toBeGreaterThan(100);
    expect(entities.every((entity) => entity.noise?.includes("columns"))).toBe(true);
    expect(cut((document) => document.neutral).length).toBeGreaterThan(0);
    expect(
      dev.every((document) =>
        [...document.entities, ...document.decoys, ...document.neutral].every(
          (mark) => mark.spans.length === 1,
        ),
      ),
    ).toBe(true);
  });

  it("keeps a table at its full width", () => {
    // Act
    const documents = generateDocuments({ ...DEV, docs: 40, noise: { ...NO_NOISE, columns: 1 } });
    /** The block that has the first procedure code: the table of services. */
    const table = (document: CorpusDocument) => {
      const code = document.decoys.find((decoy) => decoy.kind === "procedure-code");
      const at = code?.spans[0]?.start ?? 0;
      const points = [...document.text];
      const before = points.slice(0, at).join("").split("\n\n").at(-1) ?? "";
      return before + (points.slice(at).join("").split("\n\n")[0] ?? "");
    };
    const statements = documents.filter((document) => document.template === "statement");

    // Assert
    for (const [at, document] of clean(statements).entries()) {
      expect(table(document).split("\n").length).toBeGreaterThan(2);
      expect(noisy(statements)[at]?.text).toContain(`\n\n${table(document)}\n\n`);
    }
  });

  it("leaves every other model's entries as they were when columns is turned on", () => {
    // Act
    const changed = generateDocuments({
      ...DEV,
      docs: 120,
      noise: { ...DEFAULT_NOISE, columns: 1 },
    });
    const entries = (documents: CorpusDocument[]) =>
      noisy(documents).map((document) =>
        document.entities.map(({ noise = [] }) => noise.filter((name) => name !== "columns")),
      );

    // Assert
    expect(serializeDocuments(clean(changed))).toBe(serializeDocuments(clean(dev.slice(0, 240))));
    expect(entries(changed)).toEqual(entries(dev.slice(0, 240)));
  });

  it("never give back the clean value when both touch an entity", () => {
    // Act
    const documents = generateDocuments({
      ...DEV,
      noise: { ...NO_NOISE, "space-drop": 1, "space-insert": 1 },
    });
    const both = noisy(documents).flatMap((document) =>
      document.entities
        .filter((entity) => entity.noise?.length === 2)
        .map((entity) => ({ value: under(document, entity), canonical: entity.canonical })),
    );

    // Assert
    expect(both.length).toBeGreaterThan(500);
    for (const { value, canonical } of both) expect(value).not.toBe(canonical);
  });
});

describe("after any sequence of models", () => {
  const level = fc.constantFrom(0, 0.5, 1);
  const levels = fc.record({
    "label-split": level,
    linebreak: level,
    regroup: level,
    confusable: level,
    "space-drop": level,
    "space-insert": level,
    case: level,
    diacritics: level,
    columns: level,
  });

  it("each entity's span covers exactly its value, and no spans overlap", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 8 }),
        fc.nat({ max: 400 }),
        levels,
        (seed, index, noise) => {
          // Act
          const documents = generateBase({ seed, profile: PROFILE, docs: 1, noise }, index);

          // Assert
          expect(validateCorpus(corpusOf(documents))).toEqual([]);
          const [first, second] = documents;
          if (first === undefined || second === undefined) throw new Error("Expected a pair.");
          const points = [...second.text];
          const spans = [...second.entities, ...second.decoys, ...second.neutral]
            .flatMap((marked) => marked.spans)
            .sort((a, b) => a.start - b.start);
          let position = 0;
          for (const span of spans) {
            expect(span.start).toBeGreaterThanOrEqual(position);
            expect(span.end).toBeGreaterThan(span.start);
            position = span.end;
          }
          expect(position).toBeLessThanOrEqual(points.length);
          for (const [at, entity] of second.entities.entries()) {
            const value = under(second, entity);
            // The value has no text of its neighbours: its edges are its own characters.
            for (const span of entity.spans) {
              const piece = points.slice(span.start, span.end).join("");
              expect(piece.trim()).toBe(piece);
            }
            if (!entity.noise?.includes("columns")) expect(entity.spans).toHaveLength(1);
            expect(/[\p{L}\p{N}]/u.test(value)).toBe(true);
            if (!entity.noise?.includes("confusable")) {
              expect(significant(folded(value))).toBe(
                significant(folded(first.entities[at]?.canonical ?? "")),
              );
            }
          }
          // Noise never changes a decoy or a neutral span, though columns can cut one.
          const kept = (document: CorpusDocument) =>
            [...document.decoys, ...document.neutral].map((marker) =>
              under(document, marker).replace(/\s/g, ""),
            );
          expect(kept(second)).toEqual(kept(first));
        },
      ),
      { numRuns: 300 },
    );
  });

  it("touches every entity each model can change when every probability is 1", () => {
    // Act
    const documents = noisy(generateDocuments({ ...DEV, docs: 60, noise: ALL }));

    // Assert
    for (const document of documents) {
      for (const entity of document.entities) {
        const { type, canonical = "" } = entity;
        expect(entity.noise?.includes("regroup")).toBe(canRegroup(type, canonical));
        expect(entity.noise?.includes("confusable")).toBe(canConfuse(type, canonical));
        expect(entity.noise?.includes("diacritics")).toBe(hasDiacritic(canonical));
        expect(entity.noise?.includes("case")).toBe(canChangeCase(canonical));
        expect(entity.noise?.includes("space-insert")).toBe(canInsertSpace(type, canonical));
        expect(entity.noise?.includes("space-drop")).toBe(canDropSpace(type, canonical));
        expect(entity.noise?.includes("linebreak")).toBe(canBreak(canonical));
      }
    }
  });
});

describe("the generic profile, on seed dev with 300 base documents", () => {
  const GENERIC: GenerateRequest = { ...DEV, profile: "generic", docs: 300 };
  let generic: CorpusDocument[];
  beforeAll(() => {
    generic = generateDocuments(GENERIC);
  });

  it("passes every rule of docs/reference/corpus-format.md", () => {
    // Act
    const issues = validateCorpus(corpusOf(generic));

    // Assert
    expect(issues).toEqual([]);
  });

  it("writes base i with template i mod 3, in the order letter, form, ticket", () => {
    // Assert
    expect(templatesOf("generic")).toEqual(["letter", "form", "ticket"]);
    expect(
      clean(generic)
        .slice(0, 4)
        .map((document) => document.id),
    ).toEqual([
      "letter-000001.clean",
      "form-000002.clean",
      "ticket-000003.clean",
      "letter-000004.clean",
    ]);
    expect(baseId(4, "generic")).toBe("form-000005");
  });

  it("gives both variants of a base the same entities, and every clean entity its canonical value", () => {
    // Arrange
    const key = (document: CorpusDocument) =>
      document.entities.map(({ id, type, ref, mention, canonical }) => [
        id,
        type,
        ref,
        mention,
        canonical,
      ]);

    // Assert
    const pairs = clean(generic).map(
      (document, index) => [document, noisy(generic)[index]] as const,
    );
    for (const [first, second] of pairs) {
      expect(key(second as CorpusDocument)).toEqual(key(first));
      for (const entity of first.entities) expect(under(first, entity)).toBe(entity.canonical);
    }
  });

  it("regroups licenses, passports and bank accounts, and never an IP address or a username", () => {
    // Act
    const all = generateDocuments({ ...GENERIC, docs: 60, noise: ALL });
    const regrouped = new Set(
      noisy(all).flatMap((document) =>
        document.entities
          .filter((entity) => entity.noise?.includes("regroup"))
          .map((entity) => entity.type),
      ),
    );

    // Assert
    for (const type of ["US_DRIVERS_LICENSE", "US_PASSPORT", "BANK_ACCOUNT"]) {
      expect(regrouped.has(type), type).toBe(true);
    }
    expect(regrouped.has("IP_ADDRESS")).toBe(false);
    expect(regrouped.has("USERNAME")).toBe(false);
  });

  it("records label-split in every template", () => {
    // Act
    const split = new Set(
      noisy(generic)
        .filter((document) =>
          document.entities.some((entity) => entity.noise?.includes("label-split")),
        )
        .map((document) => document.template),
    );

    // Assert
    expect([...split].sort()).toEqual(["form", "letter", "ticket"]);
  });

  it("gives the same seed and index another template and another document in each profile", () => {
    // Act
    const [medical] = generateBase({ ...DEV, docs: 1 }, 2);
    const [other] = generateBase({ ...GENERIC, docs: 1 }, 2);

    // Assert
    expect(medical?.template).toBe("letter");
    expect(other?.template).toBe("ticket");
    expect(generic[4]?.text).not.toBe(dev[4]?.text);
  });
});
