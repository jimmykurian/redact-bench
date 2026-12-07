// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// A referral letter, in prose (docs/reference/generator.md): letterhead, a reference line with name, date
// of birth and record number, at least three later mentions of the patient, a phone
// number, and diagnosis codes. The prose is written for this repo and kept generic.

import {
  type Block,
  type DocumentModel,
  decoy,
  entity,
  FIELD_STYLES,
  fields,
  type Inline,
  lines,
  type Mark,
  neutral,
} from "../model.js";
import type { Random } from "../prng.js";
import { diagnosisCode, mrn, npi, person } from "../values.js";
import { CONCERNS, SPECIALTIES } from "../vocabulary.js";
import {
  bornMark,
  dayMark,
  facility,
  field,
  LABELS,
  letterhead,
  nameMark,
  patient,
  providerMark,
  recentDay,
} from "./shared.js";

const LAYOUTS = ["reference-line", "reference-block", "reference-after-greeting"] as const;

/** Builds one referral letter. */
export function letter(random: Random): DocumentModel {
  const layout = random.pick(LAYOUTS);
  const fieldStyle = random.pick(FIELD_STYLES);
  const from = facility(random);
  const who = patient(random);
  const author = person(random);
  const reader = person(random);
  const { title, given, family } = who.who;
  const specialty = random.pick(SPECIALTIES);
  const concern = random.pick(CONCERNS);
  const record = entity("MRN", mrn(random), "patient.mrn", "labeled");
  const born = bornMark(random, who.born);
  const named = nameMark(
    who.who,
    random.pick(["first-m-last", "first-last", "last-first"]),
    "labeled",
  );

  // Later mentions: the family name after a title, the given name, the family name alone.
  const byFamily = (): Mark => entity("PERSON", family, "patient.name", "bare");
  const byGiven = (): Mark => entity("PERSON", given, "patient.name", "bare");
  const reach = entity("PHONE", who.homePhone, "patient.phone.home", "bare");
  const codes: (string | Mark)[] = [];
  for (let index = random.between(1, 3); index > 0; index -= 1) {
    codes.push(decoy("diagnosis-code", diagnosisCode(random)), index > 1 ? ", " : "");
  }

  const opening: Inline = random.pick<Inline>([
    [`I am referring ${title} `, byFamily(), ` to your ${specialty} clinic for ${concern}.`],
    [`Thank you for agreeing to see ${title} `, byFamily(), `, who has had ${concern}.`],
    [
      `${title} `,
      byFamily(),
      ` has been in my care, and I would value your opinion on ${concern}.`,
    ],
  ]);
  const history: Inline = random.pick<Inline>([
    [
      byGiven(),
      " has been a patient of this practice for several years and keeps appointments reliably.",
    ],
    [
      "Over the past few months ",
      byGiven(),
      " has tried the usual first steps without lasting relief.",
    ],
    [byGiven(), " tells me the problem started earlier this year and has slowly become worse."],
  ]);
  const records: Inline = random.pick<Inline>([
    ["Recent notes and results from the ", byFamily(), " chart are enclosed."],
    ["I have asked my staff to send the ", byFamily(), " file ahead of the visit."],
    ["Please add your findings to the ", byFamily(), " record and send me a copy."],
  ]);
  const contact: Inline = random.pick<Inline>([
    ["Your office can reach the patient at ", reach, " to arrange a visit."],
    ["The best number for scheduling is ", reach, "."],
    ["Please call ", reach, " to set up an appointment."],
  ]);
  const coded: Inline = [
    `${random.pick(["Diagnosis codes", "Dx", "ICD-10"])}: `,
    ...codes.filter((part) => part !== ""),
  ];

  const reference: Block =
    layout === "reference-line"
      ? lines([
          `${random.pick(["RE", "Re", "Regarding"])}: `,
          named,
          `, ${random.pick(["DOB", "born", "D.O.B."])} `,
          born,
          `, ${random.pick(["MRN", "chart", "record"])} `,
          record,
        ])
      : fields(
          field(random, "name", named),
          field(random, "dob", born),
          field(random, "mrn", record),
        );
  const greeting = lines([
    "Dear Dr. ",
    neutral("provider-name", reader.family),
    random.pick([",", ":"]),
  ]);
  const body = lines(opening, history, records, contact, coded);
  const close = lines(
    random.pick(["Sincerely,", "With thanks,", "Kind regards,"]),
    [providerMark(author), random.pick([", MD", ", DO", ", NP"])],
    [`${random.pick(LABELS.npi)}: `, neutral("provider-npi", npi(random))],
  );
  const dated = lines([dayMark(recentDay(random))]);
  const head = lines(...letterhead(from, random.chance(0.5)));

  const blocks =
    layout === "reference-after-greeting"
      ? [head, dated, greeting, reference, body, close]
      : [head, dated, reference, greeting, body, close];
  return { blocks, fieldStyle, layout };
}
