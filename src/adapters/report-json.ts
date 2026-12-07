// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import type { Report } from "../domain/report.js";

/** `report.json`: two-space indent, LF, final newline, keys in the order of docs/reference/reports.md. */
export function renderJson(report: Report): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
