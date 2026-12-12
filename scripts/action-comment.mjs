// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The comment step of the GitHub Action (action.yml, docs/reference/action.md). Writes the
// markdown the bench step wrote (MARKDOWN) to one pull request comment, found by a marker
// on its first line among the comments TOKEN's own identity wrote. It reads the comments
// through the GraphQL API at GITHUB_GRAPHQL_URL and writes through the REST API at
// GITHUB_API_URL. It creates the comment on the first run and edits it on every later one.
//
// It always exits 0: a comment that cannot be written is a warning in the log, never the
// reason a step fails. It never prints the comment's body.

import { appendFileSync, readFileSync } from "node:fs";

/** The value of an environment variable, or "" when it is unset. */
function input(name) {
  return process.env[name] ?? "";
}

function warn(message) {
  console.log(`::warning title=redact-bench::${message}`);
}

/** The seconds one API call may take, its answer's body included. */
const DEADLINE_SECONDS = 30;

/** A failed API call: its status and GitHub's message, which hold no report text. */
class ApiError extends Error {
  constructor(method, path, status, message) {
    super(`${method} ${path} answered HTTP ${status}${message ? `: ${message}` : ""}`);
    this.status = status;
  }
}

/** One call to `url`, shown in messages as `method path`. Gives up after the deadline. */
async function call(url, method, path, body) {
  try {
    const response = await fetch(url, {
      method,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${input("TOKEN")}`,
        "user-agent": "redact-bench-action",
        "x-github-api-version": "2022-11-28",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      // The signal covers reading the body too, so an answer that never ends still ends.
      signal: AbortSignal.timeout(DEADLINE_SECONDS * 1000),
    });
    const text = await response.text();
    const json = text === "" ? undefined : JSON.parse(text);
    if (!response.ok) throw new ApiError(method, path, response.status, json?.message);
    return json;
  } catch (error) {
    if (error?.name !== "TimeoutError") throw error;
    throw new Error(`${method} ${path} did not answer within ${DEADLINE_SECONDS} seconds`);
  }
}

/** A call to the REST API. */
function api(method, path, body) {
  const base = input("GITHUB_API_URL") || "https://api.github.com";
  return call(`${base}${path}`, method, path, body);
}

const COMMENTS = `query ($owner: String!, $name: String!, $number: Int!, $after: String) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      comments(first: 100, after: $after) {
        nodes { fullDatabaseId body url author { login } }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}`;

/** A bot's login is `name[bot]` in some answers and `name` in others. */
function login(name) {
  return name.replace(/\[bot\]$/, "");
}

/**
 * The comments on the pull request that the token's own identity wrote, oldest first,
 * page by page. Someone else's comment is never one of them, whatever its first line.
 */
async function ownCommentsOn(repo, number) {
  const [owner, name] = repo.split("/");
  const url = input("GITHUB_GRAPHQL_URL") || "https://api.github.com/graphql";
  const own = [];
  for (let after = null; ; ) {
    const answer = await call(url, "POST", "/graphql", {
      query: COMMENTS,
      variables: { owner, name, number, after },
    });
    if (answer?.errors?.length) {
      throw new Error(`the GraphQL query for the comments failed: ${answer.errors[0].message}`);
    }
    const viewer = login(answer.data.viewer.login);
    const { nodes, pageInfo } = answer.data.repository.pullRequest.comments;
    own.push(
      ...nodes.filter((node) => node.author !== null && login(node.author.login) === viewer),
    );
    if (!pageInfo.hasNextPage) return own;
    after = pageInfo.endCursor;
  }
}

async function main() {
  if (input("COMMENT") === "false") {
    console.log("comment is false: the job summary has the report, and no comment is written.");
    return;
  }
  const event = input("GITHUB_EVENT_NAME");
  if (event !== "pull_request") {
    console.log(
      `There is no pull request to comment on: the event is ${event || "unknown"}, and the action comments on pull_request only. The job summary has the report.`,
    );
    return;
  }
  if (input("TOKEN") === "") {
    warn("The token input is empty, so no comment is written. The job summary has the report.");
    return;
  }

  const repo = input("GITHUB_REPOSITORY");
  const pull = JSON.parse(readFileSync(input("GITHUB_EVENT_PATH"), "utf8")).pull_request;
  const marker = `<!-- redact-bench:${input("COMMENT_KEY")} -->`;
  const body = `${marker}\n${readFileSync(input("MARKDOWN"), "utf8")}`;

  // A newer push has its own run; an older report must never replace its comment.
  const current = await api("GET", `/repos/${repo}/pulls/${pull.number}`);
  if (current.head.sha !== pull.head.sha) {
    console.log(
      `The pull request's head is now ${current.head.sha}, and this run scored ${pull.head.sha}: the comment is left to the newer run.`,
    );
    return;
  }

  const marked = (await ownCommentsOn(repo, pull.number)).filter(
    (comment) => comment.body.split("\n", 1)[0].trim() === marker,
  );
  const [oldest, ...others] = marked;
  const written = oldest
    ? await api("PATCH", `/repos/${repo}/issues/comments/${oldest.fullDatabaseId}`, { body })
    : await api("POST", `/repos/${repo}/issues/${pull.number}/comments`, { body });
  console.log(`${oldest ? "Edited" : "Wrote"} the comment: ${written.html_url}`);
  if (others.length > 0) {
    warn(
      `${others.length} more ${others.length === 1 ? "comment carries" : "comments carry"} the marker ${marker}, from runs that overlapped: ${others.map((comment) => comment.url).join(", ")}. The action edits the oldest; delete the others.`,
    );
  }
  appendFileSync(input("GITHUB_OUTPUT"), `comment-url=${written.html_url}\n`);
}

try {
  await main();
} catch (error) {
  const cannotWrite = error instanceof ApiError && (error.status === 403 || error.status === 404);
  warn(
    cannotWrite
      ? `The token cannot write the comment (${error.message}). A pull request from a fork gets a read-only token, and the token needs pull-requests: write. The job summary has the report.`
      : `The comment was not written: ${error.message}. The job summary has the report.`,
  );
}
