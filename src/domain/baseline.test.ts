// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import {
  corpusOf,
  DIGEST,
  document,
  entity,
  runOf,
  SPEC_DOCUMENT,
  SPEC_SPANS,
} from "../../tests/support/builders.js";
import {
  type Baseline,
  baselineChanges,
  baselineOf,
  improvements,
  incomparable,
  parseBaseline,
  parseRecordedReport,
  regressions,
  serializeBaseline,
} from "./baseline.js";
import { RedactBenchError } from "./errors.js";
import { scoreRun } from "./scoring.js";

const REPORT = scoreRun(
  corpusOf([SPEC_DOCUMENT]),
  runOf([{ id: SPEC_DOCUMENT.id, spans: SPEC_SPANS }]),
);
const RECORDED: Baseline = {
  format: 1,
  corpus: { name: "corpus-test", digest: DIGEST },
  scope: { types: ["CREDIT_CARD", "PERSON", "US_SSN"] },
  redactor: "my-redactor",
  recall: { all: 0.3333, byType: { CREDIT_CARD: 0, PERSON: 1, US_SSN: 0 } },
};
const FILE = ".redact-bench-baseline.json";

describe("baselineOf", () => {
  it("records the corpus, the scope, the redactor's name and recall overall and by type", () => {
    // Act
    const baseline = baselineOf(REPORT);

    // Assert
    expect(baseline).toEqual(RECORDED);
  });

  it("refuses a report with no entity in scope", () => {
    // Arrange
    const empty = scoreRun(
      corpusOf([document("letter-000001", "Nothing to find.")]),
      runOf([{ id: "letter-000001", spans: [] }]),
    );

    // Act
    const act = () => baselineOf(empty);

    // Assert
    expect(act).toThrow(RedactBenchError);
    expect(act).toThrow("no entity in scope");
  });
});

describe("serializeBaseline", () => {
  it("writes the keys in the order of docs/reference/gate.md, the types by name, with two spaces and LF", () => {
    // Arrange
    const shuffled: Baseline = {
      ...RECORDED,
      recall: { all: 0.3333, byType: { US_SSN: 0, PERSON: 1, CREDIT_CARD: 0 } },
    };

    // Act
    const text = serializeBaseline(shuffled);

    // Assert
    expect(text).toBe(
      [
        "{",
        '  "format": 1,',
        '  "corpus": {',
        '    "name": "corpus-test",',
        `    "digest": "${DIGEST}"`,
        "  },",
        '  "scope": {',
        '    "types": [',
        '      "CREDIT_CARD",',
        '      "PERSON",',
        '      "US_SSN"',
        "    ]",
        "  },",
        '  "redactor": "my-redactor",',
        '  "recall": {',
        '    "all": 0.3333,',
        '    "byType": {',
        '      "CREDIT_CARD": 0,',
        '      "PERSON": 1,',
        '      "US_SSN": 0',
        "    }",
        "  }",
        "}",
        "",
      ].join("\n"),
    );
  });

  it("reads back what it wrote", () => {
    // Act
    const read = parseBaseline(serializeBaseline(RECORDED), FILE);

    // Assert
    expect(read).toEqual(RECORDED);
  });
});

describe("parseBaseline", () => {
  const changed = (change: Record<string, unknown>) => JSON.stringify({ ...RECORDED, ...change });

  it.each([
    { name: "text that is not JSON", text: "{", says: "it is not a JSON object" },
    { name: "an array", text: "[]", says: "it is not a JSON object" },
    { name: "another format", text: changed({ format: 2 }), says: '"format" is 2' },
    {
      name: "a digest that is not sha256",
      text: changed({ corpus: { name: "corpus-test", digest: "md5:abc" } }),
      says: '"corpus" must hold',
    },
    { name: "no scope", text: changed({ scope: {} }), says: '"scope" must hold "types"' },
    { name: "a redactor that is not a name", text: changed({ redactor: 7 }), says: '"redactor"' },
    {
      name: "a recall above 1",
      text: changed({ recall: { all: 1.2, byType: {} } }),
      says: '"recall" must hold "all"',
    },
    {
      name: "a recall by type that is not a number",
      text: changed({ recall: { all: 1, byType: { PERSON: null } } }),
      says: 'the type "PERSON" must be a number',
    },
    {
      name: "a recall for a type outside its scope",
      text: changed({ recall: { all: 1, byType: { PHONE: 1 } } }),
      says: 'the type "PHONE", which is not in its scope',
    },
  ])("refuses $name, names the file and says how to record it again", ({ text, says }) => {
    // Act
    const act = () => parseBaseline(text, FILE);

    // Assert
    expect(act).toThrow(RedactBenchError);
    expect(act).toThrow(says);
    expect(act).toThrow(`${FILE} is not a baseline this version reads`);
    expect(act).toThrow("redact-bench baseline --report");
  });

  it("sorts the scope by name and ignores keys it does not know", () => {
    // Act
    const read = parseBaseline(
      changed({ scope: { types: ["US_SSN", "PERSON", "CREDIT_CARD"] }, note: "kept by hand" }),
      FILE,
    );

    // Assert
    expect(read).toEqual(RECORDED);
  });
});

describe("parseRecordedReport", () => {
  const written = (change: Record<string, unknown>) => JSON.stringify({ ...REPORT, ...change });

  it.each([1, 2])("reads the recall of a report of format %i", (format) => {
    // Act
    const read = parseRecordedReport(written({ format }), "report.json");

    // Assert
    expect(read.summary.recall).toBe(0.3333);
    expect(read.byType.PERSON?.recall).toBe(1);
  });

  it("refuses a format it does not know, and names the ones it reads", () => {
    // Act
    const act = () => parseRecordedReport(written({ format: 3 }), "report.json");

    // Assert
    expect(act).toThrow(RedactBenchError);
    expect(act).toThrow('its "format" is 3, and must be 1 or 2');
  });
});

describe("incomparable", () => {
  it.each([
    { name: "the same digest and scope", other: REPORT, reason: undefined },
    {
      name: "the same scope in another order",
      other: { ...REPORT, scope: { types: ["US_SSN", "CREDIT_CARD", "PERSON"] } },
      reason: undefined,
    },
    {
      name: "another digest",
      other: { ...REPORT, corpus: { digest: `sha256:${"cd".repeat(32)}` } },
      reason:
        "it was recorded on a corpus with digest sha256:abababab, and the report is on sha256:cdcdcdcd",
    },
    {
      name: "another scope",
      other: { ...REPORT, scope: { types: ["PERSON"] } },
      reason:
        "it was recorded with the scope CREDIT_CARD, PERSON, US_SSN, and the report has the scope PERSON",
    },
  ])("answers for $name", ({ other, reason }) => {
    // Act
    const found = incomparable(RECORDED, other);

    // Assert
    expect(found).toBe(reason);
  });
});

describe("regressions and improvements", () => {
  const text = "Name: Jane Doe\nSSN: 536-48-1297\n";
  const one = document("intake-000002", text, {
    entities: [
      entity(text, "e1", "PERSON", "Jane Doe"),
      entity(text, "e2", "US_SSN", "536-48-1297"),
    ],
  });
  const report = (covered: readonly string[]) =>
    scoreRun(
      corpusOf([one]),
      runOf([
        {
          id: one.id,
          spans: one.entities
            .filter((item) => covered.includes(item.id))
            .flatMap((item) => item.spans),
        },
      ]),
    );
  const half: Baseline = { ...baselineOf(report(["e1"])) };

  it("lists every recorded number beside the report's, overall first and types by name", () => {
    // Act
    const changes = baselineChanges(half, report(["e2"]));

    // Assert
    expect(changes).toEqual([
      { check: "recall", recorded: 0.5, actual: 0.5 },
      { check: "recall.byType.PERSON", recorded: 1, actual: 0 },
      { check: "recall.byType.US_SSN", recorded: 0, actual: 1 },
    ]);
  });

  it.each([
    { name: "the same report", covered: ["e1"], down: [], up: [] },
    {
      name: "a report that catches more",
      covered: ["e1", "e2"],
      down: [],
      up: ["recall", "recall.byType.US_SSN"],
    },
    {
      name: "a report that catches less",
      covered: [],
      down: ["recall", "recall.byType.PERSON"],
      up: [],
    },
    {
      name: "a report that trades one type for another",
      covered: ["e2"],
      down: ["recall.byType.PERSON"],
      up: ["recall.byType.US_SSN"],
    },
  ])("finds what went down and up for $name", ({ covered, down, up }) => {
    // Act
    const next = report(covered);

    // Assert
    expect(regressions(half, next).map((change) => change.check)).toEqual(down);
    expect(improvements(half, next).map((change) => change.check)).toEqual(up);
  });

  it("counts a type the report no longer has as gone down", () => {
    // Arrange
    const next = { ...report(["e1"]), byType: {} };

    // Act
    const down = regressions(half, next);

    // Assert
    expect(down).toEqual([
      { check: "recall.byType.PERSON", recorded: 1, actual: null },
      { check: "recall.byType.US_SSN", recorded: 0, actual: null },
    ]);
  });
});
