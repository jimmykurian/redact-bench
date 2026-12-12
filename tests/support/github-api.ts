// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

// A stand-in for the few GitHub REST API routes the action's comment step calls: one pull
// request's head, its comments (paged), creating a comment and editing one. It records
// every request so a test can say which calls were made.

export const REPO = "example-owner/example-repo";
export const PULL = 7;

export interface FakeComment {
  readonly id: number;
  body: string;
  readonly html_url: string;
}

export interface FakeRequest {
  readonly method: string;
  readonly path: string;
  readonly authorization: string | undefined;
  readonly body: unknown;
}

export interface FakeApi {
  /** The URL to give as GITHUB_API_URL. */
  readonly url: string;
  readonly comments: FakeComment[];
  readonly requests: FakeRequest[];
  /** The pull request's head commit, as the API reports it now. */
  head: string;
  /** When false, creating or editing a comment answers 403, as for a fork's token. */
  canWrite: boolean;
  /** Adds a comment as if someone had written it before the run, and returns it. */
  add(body: string): FakeComment;
  close(): Promise<void>;
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

async function bodyOf(request: IncomingMessage): Promise<unknown> {
  let text = "";
  for await (const chunk of request) text += String(chunk);
  return text === "" ? undefined : JSON.parse(text);
}

/** Starts the stand-in on a free local port. */
export async function fakeGitHubApi(head: string): Promise<FakeApi> {
  let nextId = 1000;
  const api = {
    url: "",
    comments: [] as FakeComment[],
    requests: [] as FakeRequest[],
    head,
    canWrite: true,
    add(body: string): FakeComment {
      nextId += 1;
      const comment = {
        id: nextId,
        body,
        html_url: `https://github.example/${REPO}/pull/${PULL}#issuecomment-${nextId}`,
      };
      api.comments.push(comment);
      return comment;
    },
    close: async () => {},
  };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const body = await bodyOf(request);
    api.requests.push({
      method: request.method ?? "",
      path: url.pathname + url.search,
      authorization: request.headers.authorization,
      body,
    });
    const base = `/repos/${REPO}`;
    if (request.method === "GET" && url.pathname === `${base}/pulls/${PULL}`) {
      send(response, 200, { number: PULL, head: { sha: api.head } });
    } else if (request.method === "GET" && url.pathname === `${base}/issues/${PULL}/comments`) {
      const size = Number(url.searchParams.get("per_page") ?? "30");
      const page = Number(url.searchParams.get("page") ?? "1");
      send(response, 200, api.comments.slice((page - 1) * size, page * size));
    } else if (
      request.method === "POST" &&
      url.pathname === `${base}/issues/${PULL}/comments` &&
      api.canWrite
    ) {
      send(response, 201, api.add((body as { body: string }).body));
    } else if (request.method === "PATCH" && url.pathname.startsWith(`${base}/issues/comments/`)) {
      const id = Number(url.pathname.split("/").pop());
      const comment = api.comments.find((each) => each.id === id);
      if (!api.canWrite || comment === undefined) {
        send(response, api.canWrite ? 404 : 403, {
          message: "Resource not accessible by integration",
        });
        return;
      }
      comment.body = (body as { body: string }).body;
      send(response, 200, comment);
    } else if (!api.canWrite && request.method === "POST") {
      send(response, 403, { message: "Resource not accessible by integration" });
    } else {
      send(response, 404, { message: "Not Found" });
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  api.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  api.close = () => new Promise<void>((done) => server.close(() => done()));
  return api;
}
