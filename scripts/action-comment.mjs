// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The comment step of the GitHub Action (action.yml, docs/reference/action.md). Writes the
// markdown the bench step wrote (MARKDOWN) to one pull request comment, found by a marker
// on its first line, through the GitHub REST API at GITHUB_API_URL with TOKEN. It creates
// the comment on the first run and edits it on every later one.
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

/** A failed API call: its status and GitHub's message, which hold no report text. */
class ApiError extends Error {
  constructor(method, path, status, message) {
    super(`${method} ${path} answered HTTP ${status}${message ? `: ${message}` : ""}`);
    this.status = status;
  }
}

async function api(method, path, body) {
  const response = await fetch(`${input("GITHUB_API_URL") || "https://api.github.com"}${path}`, {
    method,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${input("TOKEN")}`,
      "user-agent": "redact-bench-action",
      "x-github-api-version": "2022-11-28",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const json = text === "" ? undefined : JSON.parse(text);
  if (!response.ok) throw new ApiError(method, path, response.status, json?.message);
  return json;
}

/** Every comment on the pull request, oldest first, page by page. */
async function commentsOn(repo, number) {
  const comments = [];
  for (let page = 1; ; page += 1) {
    const batch = await api(
      "GET",
      `/repos/${repo}/issues/${number}/comments?per_page=100&page=${page}`,
    );
    comments.push(...batch);
    if (batch.length < 100) return comments;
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

  const marked = (await commentsOn(repo, pull.number)).filter(
    (comment) => (comment.body ?? "").split("\n", 1)[0].trim() === marker,
  );
  const [oldest, ...others] = marked;
  const written = oldest
    ? await api("PATCH", `/repos/${repo}/issues/comments/${oldest.id}`, { body })
    : await api("POST", `/repos/${repo}/issues/${pull.number}/comments`, { body });
  console.log(`${oldest ? "Edited" : "Wrote"} the comment: ${written.html_url}`);
  if (others.length > 0) {
    warn(
      `${others.length} more ${others.length === 1 ? "comment carries" : "comments carry"} the marker ${marker}, from runs that overlapped: ${others.map((comment) => comment.html_url).join(", ")}. The action edits the oldest; delete the others.`,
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
