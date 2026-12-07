// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import {
  type DoctorReport,
  diagnose,
  doctorProbes,
  type Probe,
  type ProbeAnswer,
  type ProbeRecord,
} from "../domain/doctor.js";
import type { RedactorLink, Surroundings } from "./ports.js";
import { type Limits, type RedactorSession, superviseLink } from "./session.js";

async function ask(
  session: RedactorSession,
  probe: Probe,
  surroundings: Surroundings,
): Promise<ProbeAnswer> {
  const before = surroundings.now();
  const answer = await session.redact(probe.id, probe.text);
  const ms = surroundings.now() - before;
  return answer.ok
    ? { ok: true, mode: answer.mode, result: answer.result, ms }
    : { ok: false, error: answer.error, ms };
}

/**
 * The doctor use case (docs/reference/doctor.md): starts the redactor, sends each of the eight probes
 * twice and reads the answers. Rejects when the redactor cannot start or keeps crashing.
 */
export async function examineRedactor(
  link: RedactorLink,
  limits: Limits,
  surroundings: Surroundings,
): Promise<DoctorReport> {
  const session = await superviseLink(link, limits);
  const records: ProbeRecord[] = [];
  try {
    for (const probe of doctorProbes()) {
      const first = await ask(session, probe, surroundings);
      const second = await ask(session, probe, surroundings);
      records.push({ probe, answers: [first, second] });
    }
  } finally {
    await session.close();
  }
  return diagnose(session.ready(), records);
}
