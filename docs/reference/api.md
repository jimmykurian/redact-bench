# Public API

Everything `import ... from "redact-bench"` gives, and the schemas that ship with it.

The whole surface of `import ... from "redact-bench"`:

```ts
export function generateCorpus(options: GenerateOptions): Corpus;
export function validateCorpus(corpus: Corpus): ValidationIssue[];
export function readCorpus(dirOrName: string): Promise<Corpus>;
export function writeCorpus(dir: string, corpus: Corpus): Promise<void>;
export function builtinRedactor(name: string, options?: object): Promise<Redactor>;
export function runRedactor(corpus: Corpus, redactor: Redactor, options?: RunOptions): Promise<Run>;
export function scoreRun(corpus: Corpus, run: Run, options?: ScoreOptions): Report;
export function evaluateGate(report: Report, gate: GateConfig, baseline?: Baseline): GateResult;
export function compareReports(reports: Report[]): Comparison;
export function renderMarkdown(report: Report | Comparison): string;
export type { Redactor, RedactorResult, Corpus, CorpusDocument, Entity, Span, Run, Report,
  Comparison, GateConfig, GateResult, Baseline, GenerateOptions, RunOptions, ScoreOptions,
  ValidationIssue };
```

`ScoreOptions` is `{ types?: string[]; gate?: GateConfig; baseline?: Baseline; maxLeaks?:
number; labels?: Record<string, string | string[]> }`. `labels` is a label map, as the
config's `labels` is: laid over the built-in map of a built-in redactor, with
`report.labels.map` set to `config` ([labels](labels.md)).

`RunOptions` is `{ timeout?: number; startupTimeout?: number; options?: object }`.
`timeout` and `startupTimeout` are in seconds, with the defaults of `--timeout` and
`--startup-timeout` ([protocol](protocol.md)). `options` is what the redactor was built with; it is recorded
in the run as it is and changes nothing else. `runRedactor` records the redactor's `kind`
as `adapter`.

Anything not listed is not exported. A test snapshots the exported names and the emitted
declaration file, so a change to the surface shows up in review.

The entry point is `src/index.ts`. It only re-exports, it may import from any layer, and
nothing imports it. `generateCorpus` is the generate use case with the `node:crypto` digest
already wired, so the corpus it returns carries its digest. `validateCorpus` checks every
rule of the [corpus format](corpus-format.md) except the digest, which `readCorpus` checks against the file.

`schemas/` holds JSON Schemas for the manifest, a document, a prediction, `run.json`,
`report.json`, the doctor report, the config, the baseline and each protocol message. They ship in the
package, and `task lint:schemas` validates every fixture and golden against them.
