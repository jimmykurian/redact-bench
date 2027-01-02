// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The process protocol (docs/reference/protocol.md): one child process, started without a shell, that
// reads JSON Lines on stdin and answers on stdout. Its stderr is passed through.

import { type ChildProcess, spawn } from "node:child_process";
import { LinkFailure, type RedactorLink } from "../app/ports.js";
import { RedactBenchError } from "../domain/errors.js";
import { byeLine, helloLine, parseReady, parseReply, redactLine } from "../domain/protocol.js";

const SHIM_HINT =
  'On Windows a .cmd or .bat shim cannot be started without a shell; call the interpreter directly, as in "node script.mjs" or "python script.py".';

interface Waiter {
  readonly resolve: (line: string) => void;
  readonly reject: (failure: LinkFailure) => void;
}

/** A redactor behind a command, given as an argument vector. */
export function processLink(
  argv: readonly string[],
  platform: string = process.platform,
): RedactorLink {
  const [program, ...args] = argv;
  const shown = argv.join(" ");
  let child: ChildProcess | undefined;
  let ended: Promise<void> = Promise.resolve();
  let gone: string | undefined;
  let buffer = "";
  let lines: string[] = [];
  let waiter: Waiter | undefined;

  function failed(reason: string): RedactBenchError {
    return new RedactBenchError(
      "redactor-failed",
      `The redactor command "${shown}" cannot be used: ${reason}`,
    );
  }

  function nextLine(): Promise<string> {
    const line = lines.shift();
    if (line !== undefined) return Promise.resolve(line);
    if (gone !== undefined) return Promise.reject(new LinkFailure("crashed", gone));
    return new Promise((resolve, reject) => {
      waiter = { resolve, reject };
    });
  }

  function onData(chunk: string): void {
    buffer += chunk;
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.endsWith("\r") ? part.slice(0, -1) : part;
      if (line.trim() === "") continue;
      if (waiter === undefined) lines.push(line);
      else {
        const { resolve } = waiter;
        waiter = undefined;
        resolve(line);
      }
    }
  }

  function onGone(reason: string): void {
    gone ??= reason;
    const waiting = waiter;
    waiter = undefined;
    waiting?.reject(new LinkFailure("crashed", gone));
  }

  function send(line: string): void {
    child?.stdin?.write(line);
  }

  return {
    async start() {
      if (program === undefined) throw failed("no command was given after --.");
      if (platform === "win32" && /\.(cmd|bat)$/i.test(program)) throw failed(SHIM_HINT);
      buffer = "";
      lines = [];
      gone = undefined;
      const started = spawn(program, args, {
        shell: false,
        stdio: ["pipe", "pipe", "inherit"],
        windowsHide: true,
      });
      child = started;
      ended = new Promise((resolve) => {
        started.once("error", (error) => {
          const code = "code" in error ? String(error.code) : "unknown";
          onGone(
            `it could not be started (${code}); check that the program is installed and on the PATH.${platform === "win32" ? ` ${SHIM_HINT}` : ""}`,
          );
          resolve();
        });
        started.once("close", (code, signal) => {
          onGone(
            signal === null
              ? `The redactor exited with code ${code} before answering.`
              : `The redactor was ended by ${signal} before answering.`,
          );
          resolve();
        });
      });
      started.stdout?.setEncoding("utf8");
      started.stdout?.on("data", onData);
      started.stdin?.on("error", () => undefined);
      send(helloLine());
      let line: string;
      try {
        line = await nextLine();
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw failed(
          reason.startsWith("it could not") ? reason : `it ended before it sent "ready". ${reason}`,
        );
      }
      const parsed = parseReady(line);
      if (!parsed.ok) throw failed(parsed.message);
      return parsed.ready;
    },
    async request(id, text) {
      send(redactLine(id, text));
      const reply = parseReply(await nextLine(), id);
      if (reply.kind === "protocol") throw new LinkFailure("protocol", reply.message);
      return reply;
    },
    async close() {
      if (child === undefined || gone !== undefined) return;
      send(byeLine());
      child.stdin?.end();
      await ended;
    },
    async stop() {
      if (child === undefined) return;
      if (gone === undefined) {
        child.kill("SIGKILL");
        // A helper the redactor started can hold these open after the redactor is gone.
        child.stdin?.destroy();
        child.stdout?.destroy();
      }
      await ended;
    },
  };
}
