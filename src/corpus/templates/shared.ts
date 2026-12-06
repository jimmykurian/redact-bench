// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// What the four templates share: the people and places a document is about, the label
// variants of each field, and small builders. Every draw comes from the content stream
// of the base document, so both variants agree on every value, label and layout.

import { entity, type Field, type Inline, type Mark, neutral } from "../model.js";
import type { Random } from "../prng.js";
import {
  city,
  DATE_FORMS,
  type Day,
  dateOfBirth,
  dayBetween,
  facilityAddress,
  formatDay,
  type NameForm,
  type Person,
  person,
  personName,
  phone,
  streetAddress,
  zipCode,
} from "../values.js";
import { type City, FACILITY_KINDS, FACILITY_PLACES, PAYERS } from "../vocabulary.js";

/** The label variants of every field: at least four each, because redactors key on labels. */
export const LABELS = {
  name: ["Patient", "Patient Name", "Name", "Pt Name"],
  member: ["Member Name", "Member", "Subscriber", "Subscriber Name"],
  dob: ["DOB", "Date of Birth", "D.O.B.", "Birth Date"],
  ssn: ["SSN", "Social Security No.", "Soc Sec #", "Social Security Number"],
  street: ["Address", "Street Address", "Home Address", "Mailing Address"],
  cityLine: ["City/State/ZIP", "City, State ZIP", "City/ST/Zip", "City State Zip"],
  city: ["City", "Town", "City/Town", "City or Town"],
  state: ["State", "ST", "State/Territory", "St."],
  zip: ["ZIP", "ZIP Code", "Zip", "Postal Code"],
  homePhone: ["Home Phone", "Phone (Home)", "Home Tel", "Primary Phone"],
  mobilePhone: ["Mobile", "Cell Phone", "Mobile Phone", "Cell"],
  email: ["Email", "E-mail", "Email Address", "E-mail Address"],
  emergencyName: [
    "Emergency Contact",
    "Emergency Contact Name",
    "In Case of Emergency",
    "ICE Contact",
  ],
  emergencyPhone: ["Emergency Phone", "Contact Phone", "ICE Phone", "Emergency Tel"],
  relationship: ["Relationship", "Relation", "Relationship to Patient", "Rel."],
  payer: ["Insurance", "Insurance Carrier", "Payer", "Health Plan"],
  memberId: ["Member ID", "Member No.", "Subscriber ID", "ID Number"],
  group: ["Group", "Group No.", "Group Number", "Grp #"],
  medicare: ["Medicare No.", "Medicare Number", "MBI", "Medicare Beneficiary ID"],
  account: ["Account No.", "Account Number", "Acct #", "Account"],
  mrn: ["MRN", "Medical Record No.", "Record Number", "Chart No."],
  card: ["Card Number", "Card No.", "Credit Card", "Card #"],
  claim: ["Claim No.", "Claim Number", "Claim #", "Claim ID"],
  statementDay: ["Statement Date", "Date", "Statement Dt", "Billing Date"],
  dueDay: ["Due Date", "Payment Due", "Pay By", "Due"],
  taxId: ["Tax ID", "TIN", "Federal Tax ID", "EIN"],
  provider: ["Provider", "Attending", "Rendering Provider", "Physician"],
  npi: ["NPI", "Provider NPI", "NPI No.", "NPI Number"],
  charges: ["Total Charges", "Charges", "Total Billed", "Billed"],
  paid: ["Insurance Paid", "Insurance Payment", "Plan Paid", "Paid by Insurance"],
  balance: ["Amount Due", "Balance Due", "Total Due", "Pay This Amount"],
  bin: ["RxBIN", "BIN", "Rx BIN", "RXBIN"],
  pcn: ["RxPCN", "PCN", "Rx PCN", "RXPCN"],
  rxGroup: ["RxGrp", "Rx Group", "RXGRP", "Rx Grp"],
  officeCopay: ["PCP Copay", "Office Visit", "Primary Care", "PCP"],
  specialistCopay: ["Specialist", "Specialist Copay", "SPC", "Spec."],
  emergencyCopay: ["ER", "Emergency Room", "Emergency", "ER Copay"],
  effective: ["Effective", "Effective Date", "Coverage Start", "Eff. Date"],
  signed: ["Date Signed", "Signed On", "Date", "Today's Date"],
} as const;

/** The name of a field with label variants. */
export type LabelKey = keyof typeof LABELS;

/** A field: one of the label's variants, and its value. */
export function field(random: Random, key: LabelKey, ...value: (string | Mark)[]): Field {
  return { label: random.pick(LABELS[key]), value };
}

/** The patient a document is about. Every template draws the same things in the same order. */
export interface Patient {
  readonly who: Person;
  readonly born: Day;
  readonly street: string;
  readonly place: City;
  readonly zip: string;
  readonly homePhone: string;
  readonly mobilePhone: string;
}

/** A random patient. */
export function patient(random: Random): Patient {
  const who = person(random);
  const place = city(random);
  return {
    who,
    born: dateOfBirth(random),
    street: streetAddress(random),
    place,
    zip: zipCode(random, place),
    homePhone: phone(random, place.areaCode),
    mobilePhone: phone(random, place.areaCode),
  };
}

/** The facility a document comes from. All of it is neutral. */
export interface Facility {
  readonly name: string;
  readonly street: string;
  readonly place: City;
  readonly zip: string;
  readonly phone: string;
}

/** A random facility with an invented name. */
export function facility(random: Random): Facility {
  const place = city(random);
  return {
    name: `${random.pick(FACILITY_PLACES)} ${random.pick(FACILITY_KINDS)}`,
    street: facilityAddress(random),
    place,
    zip: zipCode(random, place),
    phone: phone(random, place.areaCode),
  };
}

/** The lines of a facility's letterhead: name, street, city line and phone. */
export function letterhead(from: Facility, upper: boolean): Inline[] {
  const name = upper ? from.name.toUpperCase() : from.name;
  return [
    [neutral("facility-name", name)],
    [neutral("facility-address", from.street)],
    [neutral("facility-address", `${from.place.city}, ${from.place.state} ${from.zip}`)],
    ["Phone: ", neutral("facility-phone", from.phone)],
  ];
}

/** An invented payer. */
export function payer(random: Random): string {
  return random.pick(PAYERS);
}

/** The patient's name as an entity. */
export function nameMark(who: Person, form: NameForm, mention: "labeled" | "bare"): Mark {
  return entity("PERSON", personName(who, form), "patient.name", mention);
}

/** The patient's date of birth as a labeled entity, in a random form. */
export function bornMark(random: Random, born: Day): Mark {
  return entity(
    "DATE_OF_BIRTH",
    formatDay(born, random.pick(DATE_FORMS)),
    "patient.dob",
    "labeled",
  );
}

/** The city line of the patient's address: the city and the ZIP are entities, the state is not. */
export function cityLine(who: Patient, mention: "labeled" | "bare"): (string | Mark)[] {
  return [
    entity("CITY", who.place.city, "patient.city", mention),
    `, ${who.place.state} `,
    entity("ZIP_CODE", who.zip, "patient.zip", mention),
  ];
}

/** A recent date as a neutral span: a service, statement, due or coverage date. */
export function recentDay(random: Random): Day {
  return dayBetween(random, 2023, 2025);
}

/** A neutral date written as MM/DD/YYYY. */
export function dayMark(date: Day): Mark {
  return neutral("date", formatDay(date, "MM/DD/YYYY"));
}

/** A provider's name as a neutral span; the title and the degree stay outside it. */
export function providerMark(who: Person): Mark {
  return neutral("provider-name", personName(who, "first-last"));
}
