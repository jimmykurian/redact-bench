#!/usr/bin/env node
// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { readPackageInfo } from "../adapters/package-info.js";
import { processLink } from "../adapters/process-link.js";
import { corpusPorts } from "../adapters/storage.js";
import { systemSurroundings } from "../adapters/surroundings.js";
import { tesseractEngine } from "../adapters/tesseract.js";
import { workerLink } from "../adapters/worker-link.js";
import { runCli } from "./run.js";

process.exitCode = await runCli(
  process.argv.slice(2),
  {
    stdout: (line) => process.stdout.write(`${line}\n`),
    stderr: (line) => process.stderr.write(`${line}\n`),
  },
  {
    packageInfo: readPackageInfo,
    ports: { ...corpusPorts, surroundings: systemSurroundings },
    links: { inProcess: workerLink, command: processLink },
    ocr: tesseractEngine,
  },
);
