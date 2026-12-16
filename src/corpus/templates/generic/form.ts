// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// An application (docs/reference/generator.md): renting a home, a job, or opening an
// account. Name, date of birth, SSN, address, a phone, email; a driver's license number in
// about half and a passport number in about a third; an employer; a bank account with its
// routing number in about half; a reference person with a name and phone.

import {
  type Block,
  type DocumentModel,
  decoy,
  entity,
  FIELD_STYLES,
  type Field,
  fields,
  lines,
  neutral,
} from "../../model.js";
import type { Random } from "../../prng.js";
import {
  amount,
  bankAccount,
  driversLicense,
  email,
  NAME_FORMS,
  passportNumber,
  person,
  personName,
  phone,
  routingNumber,
  ssn,
} from "../../values.js";
import { BANKS, EMPLOYERS, LANDLORDS } from "../../vocabulary.js";
import {
  bornMark,
  companyMark,
  customer,
  dayMark,
  field,
  LABELS,
  nameMark,
  recentDay,
} from "./shared.js";

const LAYOUTS = ["sections", "numbered", "plain"] as const;

/** What a form applies for: who receives it, and its title. */
const PURPOSES = [
  {
    names: LANDLORDS,
    titles: ["Rental Application", "APPLICATION TO RENT", "Residential Lease Application"],
  },
  {
    names: EMPLOYERS,
    titles: ["Employment Application", "APPLICATION FOR EMPLOYMENT", "Job Application"],
  },
  {
    names: BANKS,
    titles: ["New Account Application", "ACCOUNT OPENING FORM", "Application to Open an Account"],
  },
] as const;

const POSITIONS = [
  "Warehouse lead",
  "Line cook",
  "Office manager",
  "Delivery driver",
  "Dental assistant",
  "Software tester",
  "Retail associate",
  "Bookkeeper",
  "Electrician",
  "Teacher's aide",
] as const;

const RELATIONSHIPS = [
  "Former roommate",
  "Former supervisor",
  "Coworker",
  "Friend",
  "Neighbor",
  "Teacher",
  "Family friend",
] as const;

const SECTIONS = {
  sections: ["APPLICANT", "IDENTIFICATION", "EMPLOYMENT", "BANKING", "REFERENCE"],
  // Numbered by place among the parts the form has, so no number is skipped.
  numbered: ["About You", "Your ID", "Your Work", "Your Bank", "Someone Who Knows You"],
} as const;

/** Builds one application form. */
export function form(random: Random): DocumentModel {
  const layout = random.pick(LAYOUTS);
  const fieldStyle = random.pick(FIELD_STYLES);
  const purpose = random.pick(PURPOSES);
  const to = random.pick(purpose.names);
  const who = customer(random);
  const reference = person(random);
  // The applicant's bank and employer are never the company the form goes to.
  const bank = random.pick(BANKS.filter((name) => name !== to));
  const employer = random.pick(EMPLOYERS.filter((name) => name !== to));

  const head = lines([companyMark(to)], random.pick(purpose.titles));
  const about = fields(
    field(random, "name", nameMark(who.who, random.pick(NAME_FORMS), "labeled")),
    field(random, "dob", bornMark(random, who.born)),
    field(random, "ssn", entity("US_SSN", ssn(random), "customer.ssn", "labeled")),
    field(random, "street", entity("STREET_ADDRESS", who.street, "customer.address", "labeled")),
    field(random, "city", entity("CITY", who.place.city, "customer.city", "labeled")),
    field(random, "state", who.place.state),
    field(random, "zip", entity("ZIP_CODE", who.zip, "customer.zip", "labeled")),
    field(random, "phone", entity("PHONE", who.phone, "customer.phone", "labeled")),
    field(random, "email", entity("EMAIL", email(random, who.who), "customer.email", "labeled")),
  );

  // Identification: the issuing state is plain text, in the license's field or its own.
  const ids: Field[] = [];
  if (random.chance(0.5)) {
    const license = entity(
      "US_DRIVERS_LICENSE",
      driversLicense(random),
      "customer.license",
      "labeled",
    );
    if (random.chance(0.5)) ids.push(field(random, "license", license, ` (${who.place.state})`));
    else
      ids.push(field(random, "license", license), field(random, "licenseState", who.place.state));
  }
  if (random.chance(1 / 3)) {
    ids.push(
      field(
        random,
        "passport",
        entity("US_PASSPORT", passportNumber(random), "customer.passport", "labeled"),
      ),
    );
  }

  const work = fields(
    field(random, "employer", neutral("employer-name", employer)),
    field(random, "position", random.pick(POSITIONS)),
    field(
      random,
      "income",
      decoy("amount", amount(random.between(18, 95) * 10000 + random.pick([0, 0, 2500, 5000]))),
    ),
  );
  const banking = random.chance(0.5)
    ? fields(
        field(random, "bank", companyMark(bank)),
        field(random, "routing", neutral("routing-number", routingNumber(random))),
        field(
          random,
          "bankAccount",
          entity("BANK_ACCOUNT", bankAccount(random), "customer.bank", "labeled"),
        ),
      )
    : undefined;
  const referee = fields(
    field(
      random,
      "referenceName",
      entity("PERSON", personName(reference, "first-last"), "reference.name", "labeled"),
    ),
    field(random, "relationship", random.pick(RELATIONSHIPS)),
    field(
      random,
      "referencePhone",
      entity("PHONE", phone(random, who.place.areaCode), "reference.phone", "labeled"),
    ),
  );
  const close = lines(
    random.pick([
      "I certify that the information on this application is true and complete.",
      "I authorize you to check the information I have given here.",
      "I understand that a false answer may be a reason to turn down this application.",
    ]),
    [`${random.pick(LABELS.signed)}: `, dayMark(recentDay(random))],
  );

  const parts: (readonly [number, Block | undefined])[] = [
    [0, about],
    [1, ids.length > 0 ? fields(...ids) : undefined],
    [2, work],
    [3, banking],
    [4, referee],
  ];
  const present = parts.filter((part): part is readonly [number, Block] => part[1] !== undefined);
  if (layout === "plain") {
    return { blocks: [head, ...present.map(([, block]) => block), close], fieldStyle, layout };
  }
  const title = (at: number, place: number) =>
    layout === "sections"
      ? SECTIONS.sections[at]
      : `Part ${place + 1} - ${SECTIONS.numbered[at] ?? ""}`;
  return {
    blocks: [
      head,
      ...present.flatMap(([at, block], place) => [lines(title(at, place) ?? ""), block]),
      close,
    ],
    fieldStyle,
    layout,
  };
}
