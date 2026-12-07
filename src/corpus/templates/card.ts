// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The text of an insurance card (docs/reference/generator.md): payer, member name, member id, group,
// pharmacy plan codes, copay amounts; and a Medicare variant with the Medicare number.

import {
  type DocumentModel,
  decoy,
  entity,
  FIELD_STYLES,
  fields,
  lines,
  neutral,
} from "../model.js";
import type { Random } from "../prng.js";
import { groupNumber, medicareNumber, memberId, phone, planCodes } from "../values.js";
import { dayMark, field, nameMark, patient, payer, recentDay } from "./shared.js";

const LAYOUTS = ["front-then-back", "codes-first", "compact"] as const;

/** What a visit costs the member, in dollars: every amount of one kind is below the next kind's. */
export const COPAYS = {
  office: [10, 15, 20, 25, 30, 35],
  specialist: [40, 45, 50, 60, 70, 75],
  emergency: [100, 150, 200, 250, 300, 350],
} as const;

function copay(random: Random, visit: keyof typeof COPAYS): string {
  return `$${random.pick(COPAYS[visit])}`;
}

/** Builds the text of one insurance card. */
export function card(random: Random): DocumentModel {
  const layout = random.pick(LAYOUTS);
  const fieldStyle = random.pick(FIELD_STYLES);
  const who = patient(random);
  const name = nameMark(
    who.who,
    random.chance(0.6) ? "LAST-FIRST-M" : random.pick(["first-m-last", "first-last"]),
    "labeled",
  );

  if (random.chance(0.25)) {
    // The Medicare card: no payer, no plan codes.
    return {
      fieldStyle,
      layout,
      blocks: [
        lines(random.pick(["MEDICARE HEALTH INSURANCE", "Medicare Health Insurance Card"])),
        fields(
          field(random, "member", name),
          field(
            random,
            "medicare",
            entity("MEDICARE_MBI", medicareNumber(random), "insurance.medicare", "labeled"),
          ),
        ),
        lines(
          random.pick(["Entitled to", "Coverage starts", "Benefits begin"]),
          ["HOSPITAL (PART A)  ", dayMark(recentDay(random))],
          ["MEDICAL (PART B)   ", dayMark(recentDay(random))],
        ),
      ],
    };
  }

  const codes = planCodes(random);
  const head = lines(
    [neutral("payer-name", payer(random))],
    random.pick(["PPO", "HMO", "EPO", "Choice Plus", "Open Access"]),
  );
  const member = fields(
    field(random, "member", name),
    field(random, "memberId", entity("MEMBER_ID", memberId(random), "insurance.member", "labeled")),
    field(random, "group", neutral("group-number", groupNumber(random))),
    field(random, "effective", dayMark(recentDay(random))),
  );
  const pharmacy = fields(
    field(random, "bin", decoy("plan-code", codes.bin)),
    field(random, "pcn", decoy("plan-code", codes.pcn)),
    field(random, "rxGroup", decoy("plan-code", codes.group)),
  );
  const copays = fields(
    field(random, "officeCopay", decoy("amount", copay(random, "office"))),
    field(random, "specialistCopay", decoy("amount", copay(random, "specialist"))),
    field(random, "emergencyCopay", decoy("amount", copay(random, "emergency"))),
  );
  const back = lines(
    [
      `${random.pick(["Member Services", "Customer Service", "Questions? Call"])}: `,
      neutral("facility-phone", phone(random, who.place.areaCode)),
    ],
    random.pick([
      "This card does not guarantee coverage.",
      "Present this card at each visit.",
      "Possession of this card does not guarantee eligibility.",
    ]),
  );

  if (layout === "compact")
    return { blocks: [head, member, copays, pharmacy, back], fieldStyle, layout };
  if (layout === "codes-first")
    return { blocks: [head, pharmacy, member, copays, back], fieldStyle, layout };
  return { blocks: [head, member, copays, back, pharmacy], fieldStyle, layout };
}
