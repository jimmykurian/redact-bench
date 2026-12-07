// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The worker thread of an in-process redactor (docs/reference/redactors.md). The main thread terminates it
// after a timeout, which is the only way to stop a synchronous `redact` that never returns.

import { parentPort, workerData } from "node:worker_threads";
import { RedactBenchError } from "../domain/errors.js";
import { openHost, type RedactorHost, type RedactorSpec } from "./redactor-host.js";

const port = parentPort;
if (port === null) throw new Error("worker-entry runs only as a worker thread.");

let host: RedactorHost | undefined;
try {
  host = await openHost(workerData as RedactorSpec);
  port.postMessage({ type: "ready", ready: host.ready });
} catch (error) {
  port.postMessage({
    type: "failed",
    code: error instanceof RedactBenchError ? error.code : "redactor-failed",
    message: error instanceof Error ? error.message : String(error),
  });
}

port.on("message", (message: { type: string; id?: string; text?: string }) => {
  const started = host;
  if (started === undefined) return;
  if (message.type === "close") {
    // Ends this thread only, whatever handles the redactor left open.
    void started
      .close()
      .catch(() => undefined)
      .then(() => process.exit(0));
    return;
  }
  const { id = "", text = "" } = message;
  void started.answer(id, text).then((reply) => {
    try {
      port.postMessage(reply);
    } catch {
      port.postMessage({
        type: "error",
        id,
        message:
          "The result could not be sent to the main thread: it holds a value that is not plain data.",
      });
    }
  });
});
