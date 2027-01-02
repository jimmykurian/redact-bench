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

async function run(behaviour: string, ...flags: string[]) {
  counter += 1;
  const out = join(temp, `out-${counter}`);
  const pidFile = join(temp, `pids-${counter}`);
  const command = double("copies", pidFile, behaviour);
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
    const one = await run("work", "--concurrency", "1");

    // Assert
    expect([byDefault.code, one.code]).toEqual([0, 0]);
    expect([byDefault.pids.length, one.pids.length]).toEqual([1, 1]);
    expect(JSON.parse(read(byDefault.out, "run.json"))).not.toHaveProperty("concurrency");
    expect(JSON.parse(read(one.out, "run.json"))).not.toHaveProperty("concurrency");
  });

  it("writes the same predictions with three copies, though the first document ends last", async () => {
    // Act
    const one = await run("work");
    const three = await run("work", "--concurrency", "3");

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
    const { code, out, pids } = await run("work", "--concurrency", "50");

    // Assert
    expect(code).toBe(0);
    expect(pids).toHaveLength(DOCUMENTS);
    expect(JSON.parse(read(out, "run.json"))).toMatchObject({ concurrency: DOCUMENTS });
  });

  it("exits 2 when the copies declare different versions, and leaves none running", async () => {
    // Act
    const { code, stderr, out, pids } = await run("disagree", "--concurrency", "2");

    // Assert
    expect(code).toBe(2);
    expect(stderr).toContain("did not all declare the same");
    expect(existsSync(out)).toBe(false);
    expect(pids).toHaveLength(2);
    expect(pids.filter(alive)).toEqual([]);
  });

  it("exits 2 at the fourth broken document of the run, and leaves no copy running", async () => {
    // Act
    const { code, stderr, out, pids } = await run("hang", "--concurrency", "2", "--timeout", "0.3");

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
