// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { parseConfig } from "../../src/domain/config.js";
import type { Report } from "../../src/domain/report.js";
import { cli } from "../support/cli.js";

// The scoreboard (docs/reference/scoreboard.md) and the README are held to what the code does. Every row names
// a version, its options, the corpus digest and the command, and that command gives the
// row's report byte for byte. `task scoreboard:check` regenerates all of it in CI.

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const DIGEST = "sha256:48fc85cd361bf0047e9faafeabdf24d396e0ff97a573745db839ff9a9238c40a";
const page = read("docs/scoreboard/us-medical-v1.md");
const readme = read("README.md");
const reports = readdirSync(new URL("docs/scoreboard/us-medical-v1/", root))
  .filter((name) => name.endsWith(".report.json"))
  .map((name) => ({
    id: name.replace(".report.json", ""),
    text: read(`docs/scoreboard/us-medical-v1/${name}`),
  }));

const temp = mkdtempSync(join(tmpdir(), "redact-bench-scoreboard-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

/** The command the page gives for a row. */
function commandOf(id: string): string {
  const found = new RegExp(
    `\\| \\[\`${id}\`\\]\\(us-medical-v1/${id}\\.report\\.json\\) \\| \`([^\`]+)\` \\|`,
  ).exec(page);
  if (found?.[1] === undefined) throw new Error(`The page gives no command for the row "${id}".`);
  return found[1];
}

describe("the scoreboard", () => {
  it("has the rows of docs/reference/scoreboard.md that task scoreboard writes", () => {
    // Assert
    expect(reports.map((report) => report.id)).toEqual(
      expect.arrayContaining([
        "noop",
        "openredaction",
        "openredaction-hipaa",
        "redact-all",
        "redactpii",
        "redactpii-aggressive",
        "regex-baseline",
      ]),
    );
  });

  it.each(reports)(
    "row $id names a version, the corpus, its digest and its command",
    ({ id, text }) => {
      // Act
      const report = JSON.parse(text) as Report;
      const command = commandOf(id);

      // Assert
      expect(report.corpus).toEqual({ name: "us-medical-v1", digest: DIGEST, documents: 1000 });
      expect(report.redactor.version).toEqual(expect.any(String));
      expect(report.summary.errors).toBe(0);
      expect(command.startsWith("redact-bench bench --corpus us-medical-v1 --redactor ")).toBe(
        true,
      );
      for (const [key, value] of Object.entries(report.redactor.options)) {
        expect(command).toContain(`--opt ${key}=${String(value)}`);
      }
      expect(page).toContain(`| \`${report.redactor.name}\` | ${report.redactor.version} |`);
    },
  );

  it("shows the digest of the frozen corpus in full", () => {
    // Assert
    expect(page).toContain(`\n    ${DIGEST}\n`);
  });

  it.each(["noop", "regex-baseline"])(
    "gives the report of row %s again when its command is run",
    async (id) => {
      // Arrange: the command as the page prints it, with a directory to write to.
      const out = join(temp, id);
      const [program, ...args] = commandOf(id).split(" ");

      // Act
      const result = await cli([...args, "--out", out]);

      // Assert
      expect(program).toBe("redact-bench");
      expect(result.code).toBe(0);
      expect(readFileSync(join(out, "report.json"), "utf8")).toBe(
        reports.find((report) => report.id === id)?.text,
      );
    },
  );

  it("repeats the limits, invites library maintainers, and says how to use a fresh seed", () => {
    // Assert
    expect(page).toContain("## Limits\n");
    expect(page).toContain("Nothing is rendered to an image and\n  read back.");
    expect(page).toContain("It is not a\n  certification");
    expect(page).toContain("## If you maintain one of these libraries\n");
    expect(page).toContain("send it as a pull request");
    expect(page).toContain("redact-bench generate --seed any-string --docs 500 --out fresh\n");
  });

  it("shows label agreement after precision, as docs/reference/labels.md says, and the README does not", () => {
    // Arrange
    const header = (text: string) =>
      (text.split("\n").find((line) => line.startsWith("| Redactor |")) ?? "")
        .split("|")
        .map((cell) => cell.trim());
    const block = readme.slice(
      readme.indexOf("<!-- scoreboard:begin"),
      readme.indexOf("<!-- scoreboard:end -->"),
    );

    // Act
    const columns = header(page);
    const short = header(block);

    // Assert
    expect(columns[columns.indexOf("Precision") + 1]).toBe("Label agreement");
    expect(short).toContain("Precision");
    expect(short).not.toContain("Label agreement");
  });

  it("holds no document text and no value", () => {
    // Assert: a name or an address would have letters where these files have only keys.
    for (const { text } of reports) {
      const report = JSON.parse(text) as Report;
      expect(Object.keys(report)).toEqual([
        "format",
        "corpus",
        "redactor",
        "scope",
        "summary",
        "byType",
        "byVariant",
        "byNoise",
        "byMention",
        "pairs",
        "labels",
        "gate",
        "leaks",
      ]);
      expect(text).not.toMatch(/"(text|canonical|value)"/);
    }
  });
});

describe("the README", () => {
  it("opens its numbers with the scoreboard block, between the two markers", () => {
    // Act
    const start = readme.indexOf("<!-- scoreboard:begin");
    const end = readme.indexOf("<!-- scoreboard:end -->");
    const block = readme.slice(start, end);

    // Assert
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    expect(block).toContain("On the frozen corpus `us-medical-v1`");
    expect(block).toContain("redact-bench bench --corpus us-medical-v1 --redactor ");
    expect(block).toContain("| `regex-baseline` |");
    expect(block).toContain("[scoreboard](docs/scoreboard/us-medical-v1.md)");
  });

  it("gives an in-process adapter that works as it is printed", async () => {
    // Arrange: the first JavaScript block of the README, saved as a module.
    const found = /```js\n(\/\/ redactor\.mjs\n[\s\S]*?)```/.exec(readme);
    const file = join(temp, "redactor.mjs");
    writeFileSync(file, found?.[1] ?? "");

    // Act
    const examined = await cli(["doctor", "--adapter", file]);
    const benched = await cli([
      "bench",
      "--corpus",
      "us-medical-v1",
      "--adapter",
      file,
      "--out",
      join(temp, "adapter"),
      "--format",
      "json",
    ]);
    const report = JSON.parse(benched.stdout) as Report;

    // Assert
    expect(found).not.toBeNull();
    expect(examined.code).toBe(0);
    expect(examined.stdout).toContain("verdict: PASS\n");
    expect(benched.code).toBe(0);
    expect(report.redactor).toEqual({ name: "my-redactor", version: "1.0.0", options: {} });
    expect(report.byType.US_SSN?.recall).toBeGreaterThan(0.3);
    expect(report.byType.PERSON?.recall).toBe(0);
  });

  it("gives a config that the parser accepts", () => {
    // Arrange
    const found = /```json\n(\{\n {2}"corpus"[\s\S]*?)```/.exec(readme);

    // Act
    const config = parseConfig(found?.[1] ?? "", "redact-bench.config.json");

    // Assert
    expect(config.corpus).toBe("us-medical-v1");
    expect(config.gate).toEqual({
      recall: { min: 0.95, byType: { US_SSN: 1 } },
      overRedaction: { max: 0.05 },
      baseline: ".redact-bench-baseline.json",
    });
  });

  it("lists every command of the CLI but version", () => {
    // Assert
    for (const command of [
      "generate",
      "validate",
      "run",
      "score",
      "bench",
      "compare",
      "baseline",
      "explain",
      "doctor",
    ]) {
      expect(readme).toContain(`| \`${command}\` |`);
    }
  });

  it("states the limits and holds the comparison table", () => {
    // Assert
    expect(readme).toContain("## Limits\n");
    expect(readme).toContain("imitate OCR artifacts in text, and so does the frozen corpus.");
    expect(readme).toContain("It is not a certification");
    expect(readme).toContain("## How it compares\n");
    expect(readme).toContain("| presidio-evaluator (presidio-research) |");
    expect(readme).toContain('>> "$GITHUB_STEP_SUMMARY"');
  });
});
