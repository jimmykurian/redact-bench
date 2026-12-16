// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// What the three templates of the generic profile share: the customer a document is
// about, the company that wrote it, the label variants of each field, and small
// builders. Every draw comes from the content stream of the base document, so both
// variants agree on every value, label and layout.

import { entity, type Field, type Inline, type Mark, neutral } from "../../model.js";
import type { Random } from "../../prng.js";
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
} from "../../values.js";
import type { City } from "../../vocabulary.js";

/** The label variants of every field: at least four each, because redactors key on labels. */
export const LABELS = {
  name: ["Name", "Full Name", "Applicant Name", "Applicant"],
  customer: ["Customer", "Customer Name", "Requester", "Contact"],
  dob: ["DOB", "Date of Birth", "D.O.B.", "Birth Date"],
  ssn: ["SSN", "Social Security No.", "Soc Sec #", "Social Security Number"],
  street: ["Address", "Street Address", "Home Address", "Current Address"],
  city: ["City", "Town", "City/Town", "City or Town"],
  state: ["State", "ST", "State/Territory", "St."],
  zip: ["ZIP", "ZIP Code", "Zip", "Postal Code"],
  phone: ["Phone", "Phone Number", "Best Phone", "Contact Number"],
  email: ["Email", "E-mail", "Email Address", "E-mail Address"],
  username: ["Username", "User Name", "Login", "Screen Name"],
  license: ["Driver's License", "Driver License No.", "DL #", "License Number"],
  licenseState: ["Issuing State", "State Issued", "DL State", "License State"],
  passport: ["Passport No.", "Passport Number", "US Passport", "Passport #"],
  employer: ["Employer", "Current Employer", "Employer Name", "Company"],
  position: ["Position", "Job Title", "Title", "Role"],
  income: ["Monthly Income", "Gross Monthly Income", "Income per Month", "Monthly Pay"],
  bank: ["Bank", "Bank Name", "Financial Institution", "Institution"],
  routing: ["Routing Number", "Routing No.", "ABA", "ABA Routing #"],
  bankAccount: ["Account Number", "Bank Account No.", "Checking Account", "Acct #"],
  referenceName: ["Reference", "Reference Name", "Personal Reference", "Reference Contact"],
  referencePhone: ["Reference Phone", "Reference Tel", "Phone (Reference)", "Reference's Phone"],
  relationship: ["Relationship", "Relation", "How Known", "Rel."],
  account: ["Account No.", "Account Number", "Acct #", "Customer Account"],
  lease: ["Tenant Account", "Resident ID", "Lease Account", "Ledger No."],
  policy: ["Policy No.", "Policy Number", "Policy #", "Policy"],
  letterDay: ["Date", "Letter Date", "Dated", "Issued"],
  signed: ["Date Signed", "Signed On", "Date", "Today's Date"],
  ticket: ["Ticket", "Ticket No.", "Case", "Request #"],
  opened: ["Opened", "Created", "Submitted", "Received"],
  status: ["Status", "Ticket Status", "State", "Stage"],
} as const;

/** The name of a field with label variants. */
export type LabelKey = keyof typeof LABELS;

/** A field: one of the label's variants, and its value. */
export function field(random: Random, key: LabelKey, ...value: (string | Mark)[]): Field {
  return { label: random.pick(LABELS[key]), value };
}

/** The customer a document is about. */
export interface Customer {
  readonly who: Person;
  readonly born: Day;
  readonly street: string;
  readonly place: City;
  readonly zip: string;
  readonly phone: string;
}

/** A random customer. */
export function customer(random: Random): Customer {
  const who = person(random);
  const place = city(random);
  return {
    who,
    born: dateOfBirth(random),
    street: streetAddress(random),
    place,
    zip: zipCode(random, place),
    phone: phone(random, place.areaCode),
  };
}

/** The company a document comes from. All of it is neutral. */
export interface Company {
  readonly name: string;
  readonly street: string;
  readonly place: City;
  readonly zip: string;
  readonly phone: string;
}

/** A random company with one of the invented names given. */
export function company(random: Random, names: readonly string[]): Company {
  const place = city(random);
  return {
    name: random.pick(names),
    street: facilityAddress(random),
    place,
    zip: zipCode(random, place),
    phone: phone(random, place.areaCode),
  };
}

/** The company's name as a neutral span. */
export function companyMark(name: string): Mark {
  return neutral("company-name", name);
}

/** The lines of a company's letterhead: name, street, city line and phone. */
export function letterhead(from: Company, upper: boolean): Inline[] {
  return [
    [companyMark(upper ? from.name.toUpperCase() : from.name)],
    [neutral("company-address", from.street)],
    [neutral("company-address", `${from.place.city}, ${from.place.state} ${from.zip}`)],
    ["Phone: ", neutral("company-phone", from.phone)],
  ];
}

/** The customer's name as an entity. */
export function nameMark(who: Person, form: NameForm, mention: "labeled" | "bare"): Mark {
  return entity("PERSON", personName(who, form), "customer.name", mention);
}

/** The customer's given name, a later mention. */
export function givenMark(who: Person): Mark {
  return entity("PERSON", who.given, "customer.name", "bare");
}

/** The customer's family name, a later mention. Write the title before it, outside the span. */
export function familyMark(who: Person): Mark {
  return entity("PERSON", who.family, "customer.name", "bare");
}

/** The customer's date of birth as a labeled entity, in a random form. */
export function bornMark(random: Random, born: Day): Mark {
  return entity(
    "DATE_OF_BIRTH",
    formatDay(born, random.pick(DATE_FORMS)),
    "customer.dob",
    "labeled",
  );
}

/** The city line of the customer's address: the city and the ZIP are entities, the state is not. */
export function cityLine(who: Customer, mention: "labeled" | "bare"): (string | Mark)[] {
  return [
    entity("CITY", who.place.city, "customer.city", mention),
    `, ${who.place.state} `,
    entity("ZIP_CODE", who.zip, "customer.zip", mention),
  ];
}

/** A recent date: a letter, a due date, a signature. */
export function recentDay(random: Random): Day {
  return dayBetween(random, 2023, 2025);
}

/** A neutral date written as MM/DD/YYYY. */
export function dayMark(date: Day): Mark {
  return neutral("date", formatDay(date, "MM/DD/YYYY"));
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** A neutral date and time of day on a given day, as a ticket or a sign-in log writes it. */
export function timeMark(random: Random, day: Day): Mark {
  const hour = random.between(0, 23);
  const minute = pad(random.between(0, 59));
  const second = pad(random.between(0, 59));
  const iso = formatDay(day, "YYYY-MM-DD");
  const written = random.pick([
    `${iso} ${pad(hour)}:${minute}:${second}`,
    `${iso}T${pad(hour)}:${minute}:${second}Z`,
    `${formatDay(day, "MM/DD/YYYY")} ${hour % 12 === 0 ? 12 : hour % 12}:${minute} ${hour < 12 ? "AM" : "PM"}`,
  ]);
  return neutral("date", written);
}
