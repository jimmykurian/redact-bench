// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// A patient billing statement (docs/reference/generator.md): facility block, patient block, account and
// insurance fields, a table of service lines, totals, and a payment stub that repeats
// the name, the address and the account number.

import {
  type Block,
  type DocumentModel,
  decoy,
  entity,
  FIELD_STYLES,
  fields,
  lines,
  neutral,
} from "../model.js";
import type { Random } from "../prng.js";
import {
  accountNumber,
  amount,
  claimNumber,
  creditCard,
  daysBefore,
  groupNumber,
  memberId,
  mrn,
  procedureCode,
  taxId,
} from "../values.js";
import { SERVICES } from "../vocabulary.js";
import {
  cityLine,
  dayMark,
  facility,
  field,
  LABELS,
  letterhead,
  nameMark,
  patient,
  payer,
  recentDay,
} from "./shared.js";

const LAYOUTS = ["facility-first", "summary-first", "patient-first"] as const;
/** How many days before the statement a service it bills was given: at least and at most. */
export const SERVICE_DAYS_AGO = { least: 7, most: 90 } as const;
const STUB_LINES = [
  "Detach this portion and return it with your payment.",
  "PLEASE DETACH AND RETURN WITH PAYMENT",
  "Return this stub with your check or card details.",
] as const;

/** Builds one billing statement. */
export function statement(random: Random): DocumentModel {
  const layout = random.pick(LAYOUTS);
  const fieldStyle = random.pick(FIELD_STYLES);
  const from = facility(random);
  const who = patient(random);
  const account = accountNumber(random);
  // Payment is due a month after the statement, on a day every month has.
  const issued = recentDay(random);
  const due = {
    year: issued.month === 12 ? issued.year + 1 : issued.year,
    month: (issued.month % 12) + 1,
    day: Math.min(issued.day, 28),
  };

  const head = lines(...letterhead(from, random.chance(0.5)), [
    `${random.pick(LABELS.taxId)}: `,
    neutral("tax-id", taxId(random)),
  ]);
  const title = lines(
    random.pick(["PATIENT STATEMENT", "Statement of Account", "BILLING STATEMENT"]),
  );
  const patientBlock = fields(
    field(
      random,
      "name",
      nameMark(who.who, random.pick(["first-last", "first-m-last"]), "labeled"),
    ),
    field(random, "street", entity("STREET_ADDRESS", who.street, "patient.address", "labeled")),
    field(random, "cityLine", ...cityLine(who, "labeled")),
  );
  const accountBlock = fields(
    field(random, "account", entity("ACCOUNT_NUMBER", account, "patient.account", "labeled")),
    field(random, "mrn", entity("MRN", mrn(random), "patient.mrn", "labeled")),
    field(random, "statementDay", dayMark(issued)),
    field(random, "dueDay", dayMark(due)),
  );
  const insuranceBlock = fields(
    field(random, "payer", neutral("payer-name", payer(random))),
    field(random, "memberId", entity("MEMBER_ID", memberId(random), "insurance.member", "labeled")),
    field(random, "group", neutral("group-number", groupNumber(random))),
    field(random, "claim", neutral("claim-number", claimNumber(random))),
  );

  // The statement bills services of the three months before it, the earliest first.
  const visits = random
    .sample(SERVICES, random.between(2, 5))
    .map((service) => ({
      service,
      daysAgo: random.between(SERVICE_DAYS_AGO.least, SERVICE_DAYS_AGO.most),
    }))
    .sort((a, b) => b.daysAgo - a.daysAgo);
  let charged = 0;
  const rows = visits.map(({ service, daysAgo }) => {
    const cents = random.between(18, 640) * 100 + random.pick([0, 0, 0, 50, 75, 95]);
    charged += cents;
    return [
      [dayMark(daysBefore(issued, daysAgo))],
      [decoy("procedure-code", procedureCode(random))],
      [service],
      [decoy("amount", amount(cents))],
    ];
  });
  const table: Block = {
    kind: "table",
    columns: [
      { title: random.pick(["Date", "Service Date", "DOS"]) },
      { title: random.pick(["Code", "CPT", "Proc"]) },
      { title: random.pick(["Description", "Service", "Details"]) },
      { title: random.pick(["Amount", "Charge", "Billed"]), right: true },
    ],
    rows,
  };
  const paid = Math.floor((charged * random.between(40, 85)) / 100);
  const totals = fields(
    field(random, "charges", decoy("amount", amount(charged))),
    field(random, "paid", decoy("amount", amount(paid))),
    field(random, "balance", decoy("amount", amount(charged - paid))),
  );

  // The stub repeats the patient without labels that name the values: bare mentions.
  const stub = lines(
    random.pick(STUB_LINES),
    [nameMark(who.who, random.pick(["LAST-FIRST-M", "last-first", "first-last"]), "bare")],
    [entity("STREET_ADDRESS", who.street, "patient.address", "bare")],
    cityLine(who, "bare"),
    [
      `${random.pick(["Re", "Ref", "Regarding"])}: `,
      entity("ACCOUNT_NUMBER", account, "patient.account", "bare"),
    ],
  );
  const payment = random.chance(1 / 3)
    ? [
        fields(
          field(
            random,
            "card",
            entity("CREDIT_CARD", creditCard(random), "payment.card", "labeled"),
          ),
          { label: random.pick(["Exp", "Expires", "Exp. Date", "Valid Thru"]), value: ["__ / __"] },
        ),
      ]
    : [
        lines(
          random.pick([
            "Make checks payable to the facility above.",
            "Pay online or by mail.",
            "Thank you for your payment.",
          ]),
        ),
      ];

  const middle =
    layout === "facility-first"
      ? [title, patientBlock, accountBlock, insuranceBlock]
      : layout === "summary-first"
        ? [title, accountBlock, patientBlock, insuranceBlock]
        : [patientBlock, title, insuranceBlock, accountBlock];
  const blocks =
    layout === "patient-first"
      ? [...middle, head, table, totals, stub, ...payment]
      : [head, ...middle, table, totals, stub, ...payment];
  return { blocks, fieldStyle, layout };
}
