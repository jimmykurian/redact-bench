// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

// A stand-in for the few GitHub API calls the action's comment step makes: one pull
// request's head (REST), its comments with their authors and the token's own login
// (GraphQL, paged), creating a comment and editing one (REST). It records every request so
// a test can say which calls were made.

export const REPO = "example-owner/example-repo";
export const PULL = 7;
/** The login GraphQL gives as a comment's author when the job's token wrote it. */
export const ACTIONS = "github-actions";
/** The author of a comment a person wrote. */
export const PERSON = "a-reviewer";

export interface FakeComment {
  readonly id: number;
  body: string;
  readonly html_url: string;
  /** The author's login as GraphQL gives it; null for a deleted account. */
  readonly author: string | null;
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
  /** The URL to give as GITHUB_GRAPHQL_URL. */
  readonly graphqlUrl: string;
  readonly comments: FakeComment[];
  readonly requests: FakeRequest[];
  /** The pull request's head commit, as the API reports it now. */
  head: string;
  /** When false, creating or editing a comment answers 403, as for a fork's token. */
  canWrite: boolean;
  /**
   * The token's own login, as GraphQL's viewer gives it. For the job's token that is
   * `github-actions[bot]`, while its comments' author is `github-actions`.
   */
  viewer: string;
  /** When true, the head of the pull request answers with a body that never ends. */
  stall: boolean;
  /** Adds a comment as if `author` had written it before the run, and returns it. */
  add(body: string, author?: string | null): FakeComment;
  close(): Promise<void>;
}

interface GraphQlRequest {
  readonly query: string;
  readonly variables: {
    readonly owner: string;
    readonly name: string;
    readonly number: number;
    readonly after: string | null;
  };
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
    graphqlUrl: "",
    comments: [] as FakeComment[],
    requests: [] as FakeRequest[],
    head,
    canWrite: true,
    viewer: `${ACTIONS}[bot]`,
    stall: false,
    add(body: string, author: string | null = PERSON): FakeComment {
      nextId += 1;
      const comment = {
        id: nextId,
        body,
        html_url: `https://github.example/${REPO}/pull/${PULL}#issuecomment-${nextId}`,
        author,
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
    if (request.method === "GET" && url.pathname === `${base}/pulls/${PULL}` && api.stall) {
      response.writeHead(200, { "content-type": "application/json" });
      response.write("{");
    } else if (request.method === "GET" && url.pathname === `${base}/pulls/${PULL}`) {
      send(response, 200, { number: PULL, head: { sha: api.head } });
    } else if (request.method === "POST" && url.pathname === "/graphql") {
      send(response, 200, comments(body as GraphQlRequest));
    } else if (
      request.method === "POST" &&
      url.pathname === `${base}/issues/${PULL}/comments` &&
      api.canWrite
    ) {
      const own = api.viewer.replace(/\[bot\]$/, "");
      const comment = api.add((body as { body: string }).body, own);
      send(response, 201, { id: comment.id, body: comment.body, html_url: comment.html_url });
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
      send(response, 200, { id: comment.id, body: comment.body, html_url: comment.html_url });
    } else if (!api.canWrite && request.method === "POST") {
      send(response, 403, { message: "Resource not accessible by integration" });
    } else {
      send(response, 404, { message: "Not Found" });
    }
  });
  /** One page of the comments query: 100 comments after the cursor, which is an index. */
  function comments({ query, variables }: GraphQlRequest): unknown {
    const [owner, name] = REPO.split("/");
    if (
      !query.includes("comments(first: 100") ||
      variables.owner !== owner ||
      variables.name !== name ||
      variables.number !== PULL
    ) {
      return { errors: [{ message: "Could not resolve to a PullRequest." }] };
    }
    const start = variables.after === null ? 0 : Number(variables.after);
    const page = api.comments.slice(start, start + 100);
    return {
      data: {
        viewer: { login: api.viewer },
        repository: {
          pullRequest: {
            comments: {
              nodes: page.map((each) => ({
                fullDatabaseId: String(each.id),
                body: each.body,
                url: each.html_url,
                author: each.author === null ? null : { login: each.author },
              })),
              pageInfo: {
                hasNextPage: start + 100 < api.comments.length,
                endCursor: String(start + page.length),
              },
            },
          },
        },
      },
    };
  }

  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  api.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  api.graphqlUrl = `${api.url}/graphql`;
  api.close = () =>
    new Promise<void>((done) => {
      server.close(() => done());
      server.closeAllConnections();
    });
  return api;
}
