// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// A registration form (docs/reference/generator.md): name, date of birth, SSN, address, two phones, email,
// emergency contact, insurance member, and a Medicare number in about a quarter.

import { type DocumentModel, entity, FIELD_STYLES, fields, lines, neutral } from "../model.js";
import type { Random } from "../prng.js";
import {
  email,
  groupNumber,
  medicareNumber,
  memberId,
  NAME_FORMS,
  person,
  personName,
  phone,
  ssn,
} from "../values.js";
import {
  bornMark,
  dayMark,
  facility,
  field,
  LABELS,
  nameMark,
  patient,
  payer,
  providerMark,
  recentDay,
} from "./shared.js";

const LAYOUTS = ["sections", "numbered", "plain"] as const;
const RELATIONSHIPS = [
  "Spouse",
  "Parent",
  "Sibling",
  "Partner",
  "Friend",
  "Adult child",
  "Neighbor",
] as const;
const SECTIONS = [
  ["PATIENT INFORMATION", "EMERGENCY CONTACT", "INSURANCE"],
  ["Section 1 - About You", "Section 2 - Who To Call", "Section 3 - Coverage"],
] as const;

/** Builds one registration form. */
export function intake(random: Random): DocumentModel {
  const layout = random.pick(LAYOUTS);
  const fieldStyle = random.pick(FIELD_STYLES);
  const from = facility(random);
  const who = patient(random);
  const contact = person(random);

  const head = lines(
    [neutral("facility-name", from.name)],
    random.pick(["New Patient Registration", "PATIENT INTAKE FORM", "Registration and Consent"]),
  );
  const about = fields(
    field(random, "name", nameMark(who.who, random.pick(NAME_FORMS), "labeled")),
    field(random, "dob", bornMark(random, who.born)),
    field(random, "ssn", entity("US_SSN", ssn(random), "patient.ssn", "labeled")),
    field(random, "street", entity("STREET_ADDRESS", who.street, "patient.address", "labeled")),
    field(random, "city", entity("CITY", who.place.city, "patient.city", "labeled")),
    field(random, "state", who.place.state),
    field(random, "zip", entity("ZIP_CODE", who.zip, "patient.zip", "labeled")),
    field(random, "homePhone", entity("PHONE", who.homePhone, "patient.phone.home", "labeled")),
    field(
      random,
      "mobilePhone",
      entity("PHONE", who.mobilePhone, "patient.phone.mobile", "labeled"),
    ),
    field(random, "email", entity("EMAIL", email(random, who.who), "patient.email", "labeled")),
  );
  const emergency = fields(
    field(
      random,
      "emergencyName",
      entity("PERSON", personName(contact, "first-last"), "emergency.name", "labeled"),
    ),
    field(random, "relationship", random.pick(RELATIONSHIPS)),
    field(
      random,
      "emergencyPhone",
      entity("PHONE", phone(random, who.place.areaCode), "emergency.phone", "labeled"),
    ),
  );
  const coverage = fields(
    field(random, "payer", neutral("payer-name", payer(random))),
    field(random, "memberId", entity("MEMBER_ID", memberId(random), "insurance.member", "labeled")),
    field(random, "group", neutral("group-number", groupNumber(random))),
    ...(random.chance(0.25)
      ? [
          field(
            random,
            "medicare",
            entity("MEDICARE_MBI", medicareNumber(random), "insurance.medicare", "labeled"),
          ),
        ]
      : []),
    field(random, "provider", "Dr. ", providerMark(person(random))),
  );
  const close = lines(
    random.pick([
      "I confirm that the information above is correct.",
      "The information on this form is true to the best of my knowledge.",
      "I agree to tell the front desk when any of this changes.",
    ]),
    [`${random.pick(LABELS.signed)}: `, dayMark(recentDay(random))],
  );

  if (layout === "plain")
    return { blocks: [head, about, emergency, coverage, close], fieldStyle, layout };
  const titles = layout === "sections" ? SECTIONS[0] : SECTIONS[1];
  return {
    blocks: [
      head,
      lines(titles[0]),
      about,
      lines(titles[1]),
      emergency,
      lines(titles[2]),
      coverage,
      close,
    ],
    fieldStyle,
    layout,
  };
}
