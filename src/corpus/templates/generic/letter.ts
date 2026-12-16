// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// A letter from a company to a customer, in prose (docs/reference/generator.md): a bank,
// a utility, a landlord or an insurer. Letterhead, the customer's name and address block,
// a reference line with the customer's account number, at least three later mentions of
// the customer, a phone number, amounts and dates. The prose is written for this repo.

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
} from "../../model.js";
import type { Random } from "../../prng.js";
import { accountNumber, amount, daysBefore } from "../../values.js";
import { BANKS, INSURERS, LANDLORDS, UTILITIES } from "../../vocabulary.js";
import {
  cityLine,
  company,
  companyMark,
  customer,
  dayMark,
  familyMark,
  field,
  givenMark,
  LABELS,
  type LabelKey,
  letterhead,
  nameMark,
  recentDay,
} from "./shared.js";

const LAYOUTS = [
  "address-then-reference",
  "reference-then-address",
  "reference-after-greeting",
] as const;

/** The kinds of company that write a letter, with their names and the label of the account. */
const SENDERS = [
  { kind: "bank", names: BANKS, account: "account", team: "Customer Care" },
  { kind: "utility", names: UTILITIES, account: "account", team: "Billing Services" },
  { kind: "landlord", names: LANDLORDS, account: "lease", team: "Resident Services" },
  { kind: "insurer", names: INSURERS, account: "policy", team: "Policy Services" },
] as const satisfies readonly {
  kind: string;
  names: readonly string[];
  account: LabelKey;
  team: string;
}[];

/** What the body of a letter can say: a mention of the customer, amounts and dates. */
interface Says {
  readonly title: string;
  readonly given: () => Mark;
  readonly family: () => Mark;
  readonly money: (low: number, high: number) => Mark;
  /** A day before the letter: a due date, a payment. */
  readonly before: () => Mark;
  /** A day after the letter: a change, a renewal, an appointment. */
  readonly after: () => Mark;
}

const BODIES: Readonly<
  Record<(typeof SENDERS)[number]["kind"], readonly ((say: Says) => Inline)[]>
> = {
  bank: [
    (say) => [
      "The monthly service fee on the ",
      say.family(),
      " checking account will change from ",
      say.money(4, 9),
      " to ",
      say.money(10, 15),
      " on ",
      say.after(),
      ".",
    ],
    (say) => [
      "We have approved the overdraft line you asked for, ",
      say.given(),
      ". It is set at ",
      say.money(300, 1500),
      " and is ready to use from ",
      say.after(),
      ".",
    ],
    (say) => [
      "A deposit of ",
      say.money(80, 2400),
      " was returned unpaid on ",
      say.before(),
      ", and a fee of ",
      say.money(25, 35),
      ` has been charged to this account. We know this is frustrating, ${say.title} `,
      say.family(),
      ".",
    ],
  ],
  utility: [
    (say) => [
      "Your bill of ",
      say.money(60, 420),
      " was due on ",
      say.before(),
      ". To keep service on at the ",
      say.family(),
      " residence, please pay it or call us to set up a plan.",
    ],
    (say) => [
      "Good news, ",
      say.given(),
      ": your payment plan is approved. You will pay ",
      say.money(40, 120),
      " a month, starting on ",
      say.after(),
      ", until the balance of ",
      say.money(300, 900),
      " is paid.",
    ],
    (say) => [
      "We will replace the meter at your address on ",
      say.after(),
      `. The visit is free, ${say.title} `,
      say.family(),
      ", but a missed appointment costs ",
      say.money(35, 50),
      ".",
    ],
  ],
  landlord: [
    (say) => [
      "Your lease ends on ",
      say.after(),
      `. We would be glad to renew it, ${say.title} `,
      say.family(),
      ", at a monthly rent of ",
      say.money(900, 2800),
      ".",
    ],
    (say) => [
      "The ",
      say.family(),
      " household's rent of ",
      say.money(900, 2800),
      " for this month has not reached us. A late fee of ",
      say.money(50, 95),
      " applies after ",
      say.after(),
      ".",
    ],
    (say) => [
      "Thank you for your notice, ",
      say.given(),
      ". Your move-out inspection is set for ",
      say.after(),
      ", and your deposit of ",
      say.money(500, 2500),
      " will be returned within 30 days of it, less any repairs.",
    ],
  ],
  insurer: [
    (say) => [
      "Your policy renews on ",
      say.after(),
      `, ${say.title} `,
      say.family(),
      ". The new premium is ",
      say.money(900, 1900),
      " a year, up from ",
      say.money(600, 890),
      ", because of rate changes in your area.",
    ],
    (say) => [
      "We have received your claim, ",
      say.given(),
      ", and an adjuster will contact you by ",
      say.after(),
      ". Your deductible on this policy is ",
      say.money(250, 1000),
      ".",
    ],
    (say) => [
      "We received your payment of ",
      say.money(80, 600),
      " on ",
      say.before(),
      ". The ",
      say.family(),
      " policy is paid in full for this term.",
    ],
  ],
};

/** Builds one letter from a company to a customer. */
export function letter(random: Random): DocumentModel {
  const layout = random.pick(LAYOUTS);
  const fieldStyle = random.pick(FIELD_STYLES);
  const sender = random.pick(SENDERS);
  const from = company(random, sender.names);
  const to = customer(random);
  const { title } = to.who;
  // The letter is dated 15 to 45 days before what it announces, and after what it reports.
  const announced = recentDay(random);
  const dated = daysBefore(announced, random.between(15, 45));
  const reported = daysBefore(dated, random.between(3, 20));
  const account = entity("ACCOUNT_NUMBER", accountNumber(random), "customer.account", "labeled");
  const say: Says = {
    title,
    given: () => givenMark(to.who),
    family: () => familyMark(to.who),
    money: (low, high) =>
      decoy("amount", amount(random.between(low, high) * 100 + random.pick([0, 0, 0, 50, 99]))),
    before: () => dayMark(reported),
    after: () => dayMark(announced),
  };

  // Later mentions: the greeting, the body and the close, by title and family name,
  // given name, or family name alone.
  const greeting = lines(
    random.pick<Inline>([
      [`Dear ${title} `, familyMark(to.who), ","],
      [`Dear ${title} `, familyMark(to.who), ":"],
      ["Dear ", givenMark(to.who), ","],
    ]),
  );
  const body = random.pick(BODIES[sender.kind])(say);
  const reach = entity("PHONE", to.phone, "customer.phone", "bare");
  const contact = random.pick<Inline>([
    ["We will call you at ", reach, " if we need anything else."],
    ["The phone number we have on file for you is ", reach, ". Please tell us if it has changed."],
    ["If we cannot reach you at ", reach, ", we will write to you again."],
  ]);
  const thanks = random.pick<Inline>([
    [`Thank you for being a customer, ${title} `, familyMark(to.who), "."],
    ["We appreciate your patience, ", givenMark(to.who), "."],
    ["Please keep this letter with your records for the ", familyMark(to.who), " account."],
  ]);

  const accountLabel = random.pick(LABELS[sender.account]);
  const reference: Block = random.chance(0.5)
    ? lines([`${random.pick(["RE", "Re", "Regarding"])}: ${accountLabel} `, account])
    : fields({ label: accountLabel, value: [account] }, field(random, "letterDay", dayMark(dated)));
  const address = lines(
    [nameMark(to.who, random.pick(["first-last", "first-m-last"]), "bare")],
    [entity("STREET_ADDRESS", to.street, "customer.address", "bare")],
    cityLine(to, "bare"),
  );
  const head = lines(...letterhead(from, random.chance(0.5)));
  const date = lines([dayMark(dated)]);
  const text = lines(body, contact, thanks);
  const close = lines(random.pick(["Sincerely,", "Kind regards,", "With thanks,"]), sender.team, [
    companyMark(from.name),
  ]);

  const blocks =
    layout === "address-then-reference"
      ? [head, date, address, reference, greeting, text, close]
      : layout === "reference-then-address"
        ? [head, date, reference, address, greeting, text, close]
        : [head, date, address, greeting, reference, text, close];
  return { blocks, fieldStyle, layout };
}
