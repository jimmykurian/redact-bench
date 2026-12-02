// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// A task whose subject arrives in a later phase of docs/PLAN.md. It says so and passes.
// Usage: node scripts/stub.mjs <task> <phase>

const [task, phase] = process.argv.slice(2);
if (!task || !phase) {
  console.error(
    "stub: give the task name and the phase, as in: node scripts/stub.mjs lint:schemas 1",
  );
  process.exit(1);
}
console.log(`${task}: nothing to do until Phase ${phase} of docs/PLAN.md; passing.`);
