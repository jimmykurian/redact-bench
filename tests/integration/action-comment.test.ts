// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanEnvironment, run } from "../support/action.js";
import { ACTIONS, type FakeApi, fakeGitHubApi, PERSON, PULL, REPO } from "../support/github-api.js";

// The action's comment step, scripts/action-comment.mjs, against a stand-in for the GitHub
// API (docs/reference/action.md, "The comment").

const root = fileURLToPath(new URL("../../", import.meta.url));
const HEAD = "1111111111111111111111111111111111111111";
const NEWER = "2222222222222222222222222222222222222222";
const MARKDOWN = "## redact-bench: PASS\n\n| Recall | 94.12% |\n";
const MARKER = "<!-- redact-bench:redact-bench -->";

describe("the action's comment step", () => {
  const work = mkdtempSync(join(tmpdir(), "redact-bench-comment-"));
  afterAll(() => rmSync(work, { recursive: true, force: true }));
  let api: FakeApi;
  beforeEach(async () => {
    api = await fakeGitHubApi(HEAD);
  });
  afterEach(() => api.close());

  /**
   * Runs the step for a pull_request event on HEAD, with `env` over the defaults and
   * `node` as Node's own arguments.
   */
  async function comment(env: Record<string, string> = {}, node: string[] = []) {
    const dir = mkdtempSync(join(work, "run-"));
    const event = join(dir, "event.json");
    const markdown = join(dir, "summary.md");
    const output = join(dir, "output");
    writeFileSync(event, JSON.stringify({ pull_request: { number: PULL, head: { sha: HEAD } } }));
    writeFileSync(markdown, MARKDOWN);
    writeFileSync(output, "");
    const script = join(root, "scripts", "action-comment.mjs");
    const result = await run(process.execPath, [...node, script], {
      cwd: dir,
      env: {
        ...cleanEnvironment(),
        GITHUB_API_URL: api.url,
        GITHUB_GRAPHQL_URL: api.graphqlUrl,
        GITHUB_EVENT_NAME: "pull_request",
        GITHUB_EVENT_PATH: event,
        GITHUB_OUTPUT: output,
        GITHUB_REPOSITORY: REPO,
        COMMENT: "true",
        COMMENT_KEY: "redact-bench",
        MARKDOWN: markdown,
        TOKEN: "test-token",
        ...env,
      },
    });
    return { ...result, output: readFileSync(output, "utf8") };
  }

  const writes = () =>
    api.requests.filter((request) => request.method !== "GET" && request.path !== "/graphql");

  it("writes the first comment: the marker on its own first line, then the markdown", async () => {
    // Act
    const result = await comment();

    // Assert
    expect(result.status).toBe(0);
    expect(api.comments.map((each) => each.body)).toEqual([`${MARKER}\n${MARKDOWN}`]);
    const url = api.comments[0]?.html_url;
    expect(result.stdout).toBe(`Wrote the comment: ${url}\n`);
    expect(result.output).toBe(`comment-url=${url}\n`);
    expect(api.requests.every((request) => request.authorization === "Bearer test-token")).toBe(
      true,
    );
  });

  it("edits its comment in place on a later run, and writes no other", async () => {
    // Arrange
    api.add("a reviewer's comment");
    const own = api.add(`${MARKER}\nan earlier report\n`, ACTIONS);

    // Act
    const result = await comment();

    // Assert
    expect(result.status).toBe(0);
    expect(writes().map((request) => [request.method, request.path])).toEqual([
      ["PATCH", `/repos/${REPO}/issues/comments/${own.id}`],
    ]);
    expect(api.comments.map((each) => each.body)).toEqual([
      "a reviewer's comment",
      `${MARKER}\n${MARKDOWN}`,
    ]);
    expect(result.output).toBe(`comment-url=${own.html_url}\n`);
  });

  it("finds its comment on a later page of comments", async () => {
    // Arrange
    for (let index = 0; index < 100; index += 1) api.add(`comment ${index}`);
    const own = api.add(`${MARKER}\nan earlier report\n`, ACTIONS);

    // Act
    await comment();

    // Assert
    expect(writes().map((request) => request.method)).toEqual(["PATCH"]);
    expect(own.body).toBe(`${MARKER}\n${MARKDOWN}`);
  });

  it("keeps one comment per key, and leaves another key's comment alone", async () => {
    // Arrange
    const other = api.add("<!-- redact-bench:second-config -->\nanother job's report\n");

    // Act
    await comment();

    // Assert
    expect(writes().map((request) => request.method)).toEqual(["POST"]);
    expect(other.body).toBe("<!-- redact-bench:second-config -->\nanother job's report\n");
    expect(api.comments).toHaveLength(2);
  });

  it("never edits a comment someone else wrote, even one that starts with the marker", async () => {
    // Arrange: a person's comment, and one whose author's account was deleted.
    const person = api.add(`${MARKER}\na person's own notes\n`, PERSON);
    const ghost = api.add(`${MARKER}\nan old report\n`, null);

    // Act
    const result = await comment();

    // Assert
    expect(writes().map((request) => [request.method, request.path])).toEqual([
      ["POST", `/repos/${REPO}/issues/${PULL}/comments`],
    ]);
    expect(person.body).toBe(`${MARKER}\na person's own notes\n`);
    expect(ghost.body).toBe(`${MARKER}\nan old report\n`);
    expect(result.stdout).not.toContain("::warning");
  });

  it("finds the comments of a token that is a person's, not the job's", async () => {
    // Arrange
    api.viewer = "example-user";
    api.add(`${MARKER}\nthe job token's report\n`, ACTIONS);
    const own = api.add(`${MARKER}\nan earlier report\n`, "example-user");

    // Act
    await comment();

    // Assert
    expect(writes().map((request) => [request.method, request.path])).toEqual([
      ["PATCH", `/repos/${REPO}/issues/comments/${own.id}`],
    ]);
  });

  it("takes the marker only on a comment's first line", async () => {
    // Arrange: someone quoted the marker further down.
    api.add(`a reply\n${MARKER}\n`);

    // Act
    await comment();

    // Assert
    expect(writes().map((request) => request.method)).toEqual(["POST"]);
  });

  it("leaves the comment alone when a newer push moved the head, and says so", async () => {
    // Arrange
    api.head = NEWER;

    // Act
    const result = await comment();

    // Assert
    expect(result.status).toBe(0);
    expect(writes()).toEqual([]);
    expect(result.stdout).toBe(
      `The pull request's head is now ${NEWER}, and this run scored ${HEAD}: the comment is left to the newer run.\n`,
    );
    expect(result.output).toBe("");
  });

  it("edits the oldest of two marked comments and names the other in a warning", async () => {
    // Arrange
    const oldest = api.add(`${MARKER}\nfirst\n`, ACTIONS);
    const second = api.add(`${MARKER}\nsecond\n`, ACTIONS);

    // Act
    const result = await comment();

    // Assert
    expect(writes().map((request) => [request.method, request.path])).toEqual([
      ["PATCH", `/repos/${REPO}/issues/comments/${oldest.id}`],
    ]);
    expect(second.body).toBe(`${MARKER}\nsecond\n`);
    expect(result.stdout).toContain(
      `::warning title=redact-bench::1 more comment carries the marker ${MARKER}, from runs that overlapped: ${second.html_url}. The action edits the oldest; delete the others.\n`,
    );
  });

  it("warns and exits 0 when the token cannot write, as for a pull request from a fork", async () => {
    // Arrange
    api.canWrite = false;

    // Act
    const result = await comment();

    // Assert
    expect(result.status).toBe(0);
    expect(api.comments).toEqual([]);
    expect(result.stdout).toBe(
      `::warning title=redact-bench::The token cannot write the comment (POST /repos/${REPO}/issues/${PULL}/comments answered HTTP 403: Resource not accessible by integration). A pull request from a fork gets a read-only token, and the token needs pull-requests: write. The job summary has the report.\n`,
    );
    expect(result.output).toBe("");
  });

  it("warns and exits 0 when the API cannot be reached", async () => {
    // Arrange: nothing listens there once the stand-in is closed.
    const url = api.url;
    await api.close();
    api = await fakeGitHubApi(HEAD);

    // Act
    const result = await comment({ GITHUB_API_URL: url });

    // Assert
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(
      /^::warning title=redact-bench::The comment was not written: .+\. The job summary has the report\.\n$/,
    );
  });

  it("warns and exits 0 when an answer never ends, once the deadline passes", async () => {
    // Arrange: the answer starts and stops; the deadline is cut to 200 ms for the test.
    api.stall = true;
    const short =
      "const timeout = AbortSignal.timeout.bind(AbortSignal); AbortSignal.timeout = () => timeout(200);";

    // Act
    const result = await comment({}, [
      "--import",
      `data:text/javascript,${encodeURIComponent(short)}`,
    ]);

    // Assert
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      `::warning title=redact-bench::The comment was not written: GET /repos/${REPO}/pulls/${PULL} did not answer within 30 seconds. The job summary has the report.\n`,
    );
    expect(writes()).toEqual([]);
  });

  it.each([
    { event: "push", line: "the event is push" },
    { event: "pull_request_target", line: "the event is pull_request_target" },
  ])(
    "makes no call on a $event event, and says there is no pull request",
    async ({ event, line }) => {
      // Act
      const result = await comment({ GITHUB_EVENT_NAME: event });

      // Assert
      expect(result.status).toBe(0);
      expect(api.requests).toEqual([]);
      expect(result.stdout).toBe(
        `There is no pull request to comment on: ${line}, and the action comments on pull_request only. The job summary has the report.\n`,
      );
    },
  );

  it("makes no call with comment set to false", async () => {
    // Act
    const result = await comment({ COMMENT: "false" });

    // Assert
    expect(result.status).toBe(0);
    expect(api.requests).toEqual([]);
    expect(result.stdout).toBe(
      "comment is false: the job summary has the report, and no comment is written.\n",
    );
  });

  it("never prints the report it posts", async () => {
    // Act
    const results = [await comment(), await comment()];

    // Assert
    for (const result of results) {
      expect(result.stdout + result.stderr).not.toContain("Recall");
    }
  });
});
