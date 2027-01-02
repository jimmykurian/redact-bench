# Public API

Everything `import ... from "redact-bench"` and `import ... from "redact-bench/browser"` give,
and the schemas that ship with them.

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

## In a browser

`redact-bench/browser` scores and generates in a page, with no server
([0030](../architecture/decisions/0030-a-browser-entry-that-scores-and-generates.md)). The
whole surface of `import ... from "redact-bench/browser"`:

```ts
export function generateCorpus(options: GenerateOptions): Corpus;
export function parseCorpus(files: CorpusFiles): Corpus;
export function parseRun(files: RunFiles): Run;
export function validateCorpus(corpus: Corpus): ValidationIssue[];
export function scoreRun(corpus: Corpus, run: Run, options?: ScoreOptions): Report;
export function evaluateGate(report: Report, gate: GateConfig, baseline?: Baseline): GateResult;
export function compareReports(reports: Report[]): Comparison;
export type { Baseline, Comparison, Corpus, CorpusDocument, CorpusFiles, Entity, GateConfig,
  GateResult, GenerateOptions, Report, Run, RunFiles, ScoreOptions, Span, ValidationIssue };
```

- A function that `redact-bench` also has takes the same arguments and gives the same result,
  digest included.
- `CorpusFiles` is `{ manifest: Uint8Array; documents: Uint8Array }`: the bytes of
  `manifest.json` and `documents.jsonl`. `RunFiles` is `{ run: Uint8Array; predictions:
  Uint8Array }`: the bytes of `run.json` and `predictions.jsonl`. They are bytes because the
  digest is taken over the file as it is.
- `parseCorpus` checks every rule of the [corpus format](corpus-format.md), the digest included,
  and throws what `readCorpus` rejects with. `parseRun` throws on a run that `score` would refuse
  to read.
- It does not run a redactor, read a file or use the network. The page gets the bytes, from a
  file picker or from its own server.
- Nothing it loads imports a `node:` module, and its types need no `@types/node`. It is plain
  ES2023 modules, with no bundled or minified build. It works in Node too.

To score a run from four files of the page's own server:

```js
import { parseCorpus, parseRun, scoreRun } from "redact-bench/browser";

const bytes = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}.`);
  return new Uint8Array(await response.arrayBuffer());
};

const corpus = parseCorpus({
  manifest: await bytes("corpus/manifest.json"),
  documents: await bytes("corpus/documents.jsonl"),
});
const run = parseRun({
  run: await bytes("run/run.json"),
  predictions: await bytes("run/predictions.jsonl"),
});
const report = scoreRun(corpus, run);
```

The entry point is `src/browser.ts`, which only re-exports. The same kind of snapshots as for
`redact-bench` hold its surface still.

## Schemas

`schemas/` holds JSON Schemas for the manifest, a document, a prediction, `run.json`,
`report.json`, the doctor report, the config, the baseline and each protocol message. They ship in the
package, and `task lint:schemas` validates every fixture and golden against them.
