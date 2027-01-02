// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cli, double, fixture } from "../support/cli.js";

// `--concurrency` against real child processes: each copy notes its process id, so the
// tests can count the copies and see that none is left behind.

const CORPUS = ["--corpus", fixture("corpus-handmade")];
const DOCUMENTS = 5;
const temp = mkdtempSync(join(tmpdir(), "redact-bench-concurrency-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

let counter = 0;

/** Runs the double; `failures` are its `id=failure` pairs. */
async function run(behaviour: string, flags: string[] = [], failures: string[] = []) {
  counter += 1;
  const out = join(temp, `out-${counter}`);
  const pidFile = join(temp, `pids-${counter}`);
  const command = double("copies", pidFile, behaviour, ...failures);
  const result = await cli(["run", ...CORPUS, "--out", out, ...flags, ...command]);
  const pids = existsSync(pidFile)
    ? readFileSync(pidFile, "utf8").trimEnd().split("\n").map(Number)
    : [];
  return { ...result, out, pids };
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const read = (dir: string, file: string) => readFileSync(join(dir, file), "utf8");

describe("run --concurrency", () => {
  it("starts one process by default, and leaves concurrency out of run.json", async () => {
    // Act
    const byDefault = await run("work");
    const one = await run("work", ["--concurrency", "1"]);

    // Assert
    expect([byDefault.code, one.code]).toEqual([0, 0]);
    expect([byDefault.pids.length, one.pids.length]).toEqual([1, 1]);
    expect(JSON.parse(read(byDefault.out, "run.json"))).not.toHaveProperty("concurrency");
    expect(JSON.parse(read(one.out, "run.json"))).not.toHaveProperty("concurrency");
  });

  it("writes the same predictions with three copies, though the first document ends last", async () => {
    // Act
    const one = await run("work");
    const three = await run("work", ["--concurrency", "3"]);

    // Assert
    expect(three.stderr).toBe("");
    expect(three.code).toBe(0);
    expect(three.pids).toHaveLength(3);
    expect(read(three.out, "predictions.jsonl")).toBe(read(one.out, "predictions.jsonl"));
    expect(JSON.parse(read(three.out, "run.json"))).toMatchObject({ concurrency: 3, errors: 0 });
    expect(three.pids.filter(alive)).toEqual([]);
  });

  it("starts no more copies than there are documents, and records how many ran", async () => {
    // Act
    const { code, out, pids } = await run("work", ["--concurrency", "50"]);

    // Assert
    expect(code).toBe(0);
    expect(pids).toHaveLength(DOCUMENTS);
    expect(JSON.parse(read(out, "run.json"))).toMatchObject({ concurrency: DOCUMENTS });
  });

  it("exits 2 when the copies declare different versions, and leaves none running", async () => {
    // Act
    const { code, stderr, out, pids } = await run("disagree", ["--concurrency", "2"]);

    // Assert
    expect(code).toBe(2);
    expect(stderr).toContain("did not all declare the same");
    expect(existsSync(out)).toBe(false);
    expect(pids).toHaveLength(2);
    expect(pids.filter(alive)).toEqual([]);
  });

  it("exits 2 at the fourth broken document of the run, and leaves no copy running", async () => {
    // Act
    const { code, stderr, out, pids } = await run("hang", [
      "--concurrency",
      "2",
      "--timeout",
      "0.3",
    ]);

    // Assert
    expect(code).toBe(2);
    expect(stderr).toContain("needed a fourth restart in one run");
    expect(existsSync(out)).toBe(false);
    expect(pids.filter(alive)).toEqual([]);
  });

  it("exits 2 with a built-in redactor", async () => {
    // Act
    const out = join(temp, "built-in");
    const { code, stderr } = await cli([
      ...["bench", ...CORPUS, "--out", out],
      ...["--redactor", "noop", "--concurrency", "2"],
    ]);

    // Assert
    expect(code).toBe(2);
    expect(stderr).toContain("--concurrency above 1 needs a command after --");
    expect(existsSync(out)).toBe(false);
  });
});

describe("run --concurrency, when documents fail", () => {
  const TWO = ["--concurrency", "2"];

  it("gives each failure to its own document, and the same predictions as one copy", async () => {
    // Arrange: `--timeout` is well above the 200 ms the first document takes.
    const limit = ["--timeout", "2"];
    const failures = [
      "intake-000002=crash",
      "intake-000003.clean=garbage",
      "intake-000003.noisy=hang",
      "statement-000004=refuse",
    ];

    // Act
    const [one, two] = await Promise.all([
      run("work", limit, failures),
      run("work", [...limit, ...TWO], failures),
    ]);

    // Assert
    expect([one.code, two.code]).toEqual([0, 0]);
    const lines = read(two.out, "predictions.jsonl")
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line) as { id: string; error?: string });
    expect(lines.map(({ id, error }) => [id, error])).toEqual([
      ["letter-000001", undefined],
      ["intake-000002", "crashed"],
      ["intake-000003.clean", "protocol"],
      ["intake-000003.noisy", "timeout"],
      ["statement-000004", "redactor-error"],
    ]);
    expect(read(two.out, "predictions.jsonl")).toBe(read(one.out, "predictions.jsonl"));
    expect(two.pids.filter(alive)).toEqual([]);
  });

  it("starts only the broken copy again", async () => {
    // Act: one copy holds the first document until the other, which dies on the second, is back.
    const { code, out, pids } = await run("restart", TWO, ["intake-000002=crash"]);

    // Assert: the crash is the only error, so the copy that held the first document went on.
    expect(code).toBe(0);
    expect(JSON.parse(read(out, "run.json"))).toMatchObject({ errors: 1 });
    expect(pids).toHaveLength(3);
    expect(pids.filter(alive)).toEqual([]);
  });

  it("finishes when the fourth broken document is the last of the corpus", async () => {
    // Act
    const { code, out } = await run("work", TWO, [
      "intake-000002=crash",
      "intake-000003.clean=crash",
      "intake-000003.noisy=crash",
      "statement-000004=crash",
    ]);

    // Assert
    expect(code).toBe(0);
    expect(JSON.parse(read(out, "run.json"))).toMatchObject({ errors: 4 });
  });

  it("exits 2 at the fourth crash, whichever copies crashed, and leaves none running", async () => {
    // Act
    const { code, stderr, out, pids } = await run("work", TWO, [
      "letter-000001=crash",
      "intake-000002=crash",
      "intake-000003.clean=crash",
      "intake-000003.noisy=crash",
    ]);

    // Assert
    expect(code).toBe(2);
    expect(stderr).toContain("needed a fourth restart in one run");
    expect(existsSync(out)).toBe(false);
    expect(pids.filter(alive)).toEqual([]);
  });

  it("prints what the redactor said in corpus order", async () => {
    // Arrange: the first document is held back, so its refusal comes last.
    const ids = ["letter-000001", "intake-000002", "intake-000003.clean", "statement-000004"];

    // Act
    const { code, stderr } = await run(
      "work",
      ["--concurrency", "4"],
      ids.map((id) => `${id}=refuse`),
    );

    // Assert
    expect(code).toBe(0);
    expect(stderr).toBe(
      ids.map((id) => `Document "${id}": the redactor said: refused ${id}\n`).join(""),
    );
  });

  it("exits 2 when a copy cannot start beside another, and leaves none running", async () => {
    // Act
    const { code, stderr, out, pids } = await run("lock", TWO);

    // Assert
    expect(code).toBe(2);
    expect(stderr).toContain("The redactor exited with code 4");
    expect(existsSync(out)).toBe(false);
    expect(pids.filter(alive)).toEqual([]);
  });
});
