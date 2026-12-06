// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The text of an insurance card (SPEC 9.1): payer, member name, member id, group,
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

function copay(random: Random): string {
  return `$${random.pick([10, 15, 20, 25, 30, 35, 40, 50, 75, 100, 150, 250])}`;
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
    field(random, "officeCopay", decoy("amount", copay(random))),
    field(random, "specialistCopay", decoy("amount", copay(random))),
    field(random, "emergencyCopay", decoy("amount", copay(random))),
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
