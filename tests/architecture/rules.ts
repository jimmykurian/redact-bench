// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// The architecture rules of AGENTS.md, as functions over file paths and their text, so the
// tests can run them on the real tree and on deliberate violations.

/** A source file: its repository-relative path with forward slashes, and its text. */
export interface SourceFile {
  readonly path: string;
  readonly text: string;
}

/** One broken rule, as a sentence that names the file and the fix. */
export interface Violation {
  readonly rule: "ring" | "purity" | "entry" | "browser" | "layout" | "lockfile";
  readonly path: string;
  readonly message: string;
}

/** The layers, innermost first. A layer may import itself and anything before it. */
export const RINGS = ["domain", "corpus", "app", "adapters", "cli"] as const;
const PURE_RINGS: readonly string[] = ["domain", "corpus"];
const BROWSER_ENTRY = "src/browser.ts";
const ENTRIES: readonly string[] = ["src/index.ts", BROWSER_ENTRY];

// What a pure layer may not mention: the clock, unseeded randomness, locale APIs, the
// process and the network (AGENTS.md, Determinism).
const IMPURE_TOKENS: readonly { readonly pattern: RegExp; readonly name: string }[] = [
  { pattern: /\bMath\.random\b/, name: "Math.random" },
  { pattern: /\bDate\b/, name: "Date" },
  { pattern: /\bIntl\b/, name: "Intl" },
  { pattern: /\.localeCompare\b/, name: "localeCompare" },
  { pattern: /\.toLocale[A-Za-z]*\b/, name: "a toLocale method" },
  { pattern: /\bprocess\./, name: "process" },
  { pattern: /\bperformance\./, name: "performance" },
  { pattern: /\bfetch\s*\(/, name: "fetch" },
];

/** Removes block comments and whole-line comments, so prose is never read as code. */
export function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n");
}

// A slash starts a regular expression, not a division, after one of these or at the start.
const BEFORE_REGEX = /[(,=:[!&|?{};+\-*%<>~^]$/;

/**
 * Empties every string literal, so a label such as "Statement Date" in a word list is not
 * read as a use of the clock. It walks the code: quoted strings and the text of template
 * literals are emptied, the expressions inside `${}` are kept, and a regular expression
 * is kept whole so that a quote inside it starts nothing. Whatever it cannot read as a
 * closed string on one line stays, so a doubt is checked as code.
 */
export function stripStrings(code: string): string {
  return scan(code, 0, false).out;
}

function scan(code: string, from: number, untilBrace: boolean): { out: string; next: number } {
  let out = "";
  let at = from;
  let depth = 0;
  while (at < code.length) {
    const character = code[at] ?? "";
    if (untilBrace && character === "}" && depth === 0) return { out, next: at + 1 };
    if (character === "{") depth += 1;
    if (character === "}") depth -= 1;
    if (character === '"' || character === "'") {
      const end = closing(code, at, character);
      // An unclosed quote, as in a trailing comment: leave the rest of the line as code.
      out += end === -1 ? character : character + character;
      at = end === -1 ? at + 1 : end + 1;
    } else if (character === "`") {
      const template = scanTemplate(code, at + 1);
      out += template.out;
      at = template.next;
    } else if (character === "/" && !"/*".includes(code[at + 1] ?? "") && startsRegex(out)) {
      const end = closingRegex(code, at);
      out += end === -1 ? character : code.slice(at, end + 1);
      at = end === -1 ? at + 1 : end + 1;
    } else {
      out += character;
      at += 1;
    }
  }
  return { out, next: at };
}

function startsRegex(before: string): boolean {
  const code = before.trimEnd();
  return code === "" || BEFORE_REGEX.test(code) || /\b(return|typeof|case|in|of)$/.test(code);
}

// The index of the quote that closes the one at `from`, on the same line, or -1.
function closing(code: string, from: number, quote: string): number {
  for (let at = from + 1; at < code.length; at += 1) {
    if (code[at] === "\\") at += 1;
    else if (code[at] === quote) return at;
    else if (code[at] === "\n") return -1;
  }
  return -1;
}

// The index of the slash that closes the regular expression at `from`, or -1.
function closingRegex(code: string, from: number): number {
  let inClass = false;
  for (let at = from + 1; at < code.length; at += 1) {
    const character = code[at];
    if (character === "\\") at += 1;
    else if (character === "\n") return -1;
    else if (character === "[") inClass = true;
    else if (character === "]") inClass = false;
    else if (character === "/" && !inClass) return at;
  }
  return -1;
}

// A template literal from just after its backtick: the text goes, each `${}` stays.
function scanTemplate(code: string, from: number): { out: string; next: number } {
  let out = "`";
  let at = from;
  while (at < code.length) {
    if (code[at] === "\\") at += 2;
    else if (code[at] === "`") return { out: `${out}\``, next: at + 1 };
    else if (code[at] === "$" && code[at + 1] === "{") {
      const inner = scan(code, at + 2, true);
      out += `\${${inner.out}}`;
      at = inner.next;
    } else at += 1;
  }
  return { out, next: at };
}

/** Every module specifier a file imports, re-exports, requires or loads dynamically. */
export function importsOf(text: string): string[] {
  const code = stripComments(text);
  const patterns = [
    /\b(?:import|export)\b[^"';]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*[,)]/g,
    /\b(?:import|require)\s*\(\s*`([^`$]+)`\s*[,)]/g,
  ];
  const found: string[] = [];
  for (const pattern of patterns) {
    for (const match of code.matchAll(pattern)) {
      if (match[1] !== undefined) found.push(match[1]);
    }
  }
  return found;
}

/** Resolves a relative specifier against the importing file, as a `.ts` path. */
export function resolveImport(from: string, specifier: string): string | undefined {
  if (!specifier.startsWith(".")) return undefined;
  const parts = from.split("/").slice(0, -1);
  for (const segment of specifier.split("/")) {
    if (segment === "." || segment === "") continue;
    if (segment === "..") parts.pop();
    else parts.push(segment);
  }
  return parts.join("/").replace(/\.js$/, ".ts");
}

function ringOf(path: string): string | undefined {
  const [top, ring] = path.split("/");
  return top === "src" && ring !== undefined && (RINGS as readonly string[]).includes(ring)
    ? ring
    : undefined;
}

function isTest(path: string): boolean {
  return path.endsWith(".test.ts");
}

/** Every file under src/ is an entry point or sits in one of the five layers. */
export function checkLayout(files: readonly SourceFile[]): Violation[] {
  return files
    .filter(
      ({ path }) =>
        path.startsWith("src/") && !ENTRIES.includes(path) && ringOf(path) === undefined,
    )
    .map(({ path }) => ({
      rule: "layout" as const,
      path,
      message: `${path} is outside the five layers; move it into src/${RINGS.join("/, src/")}/.`,
    }));
}

/** Dependencies point inward: cli to adapters to app to corpus to domain. */
export function checkRings(files: readonly SourceFile[]): Violation[] {
  const violations: Violation[] = [];
  for (const { path, text } of files) {
    const ring = ringOf(path);
    if (ring === undefined) continue;
    for (const specifier of importsOf(text)) {
      const target = resolveImport(path, specifier);
      const targetRing = target === undefined ? undefined : ringOf(target);
      if (targetRing === undefined) continue;
      if (
        (RINGS as readonly string[]).indexOf(targetRing) >
        (RINGS as readonly string[]).indexOf(ring)
      ) {
        violations.push({
          rule: "ring",
          path,
          message: `${path} is in ${ring} and imports "${specifier}" from ${targetRing}; dependencies point inward, so move the code or pass it in through a port.`,
        });
      }
    }
  }
  return violations;
}

/** domain and corpus are pure: no imports but their own files, no I/O, no clock, no locale. */
export function checkPurity(files: readonly SourceFile[]): Violation[] {
  const violations: Violation[] = [];
  for (const { path, text } of files) {
    const ring = ringOf(path);
    if (ring === undefined || !PURE_RINGS.includes(ring) || isTest(path)) continue;
    for (const specifier of importsOf(text)) {
      if (!specifier.startsWith(".")) {
        violations.push({
          rule: "purity",
          path,
          message: `${path} is in ${ring} and imports "${specifier}"; ${ring} imports only domain and corpus files, so move the I/O to adapters.`,
        });
      }
    }
    const code = stripStrings(stripComments(text));
    for (const { pattern, name } of IMPURE_TOKENS) {
      if (pattern.test(code)) {
        violations.push({
          rule: "purity",
          path,
          message: `${path} is in ${ring} and uses ${name}; ${ring} has no clock, locale, process or network, so take the value as an argument.`,
        });
      }
    }
  }
  return violations;
}

/** The entry points hold only re-exports, and nothing under src/ imports them. */
export function checkEntry(files: readonly SourceFile[]): Violation[] {
  const violations: Violation[] = [];
  const reExport =
    /^export\s+(?:type\s+)?(?:\{[^}]*\}|\*(?:\s+as\s+\w+)?)\s*(?:from\s*["'][^"']+["'])?$/;
  for (const { path, text } of files) {
    if (ENTRIES.includes(path)) {
      const statements = stripComments(text)
        .split(";")
        .map((statement) => statement.trim().replace(/\s+/g, " "))
        .filter((statement) => statement !== "");
      for (const statement of statements) {
        if (!reExport.test(statement)) {
          violations.push({
            rule: "entry",
            path,
            message: `${path} holds "${statement.slice(0, 60)}", which is not a re-export; put the code in a layer and re-export it.`,
          });
        }
      }
      continue;
    }
    if (!path.startsWith("src/")) continue;
    for (const specifier of importsOf(text)) {
      if (ENTRIES.includes(resolveImport(path, specifier) ?? "")) {
        violations.push({
          rule: "entry",
          path,
          message: `${path} imports the public entry point "${specifier}"; import from the layer that owns the code.`,
        });
      }
    }
  }
  return violations;
}

// What only Node has without an import.
const NODE_GLOBALS = /\b(?:process|Buffer|global|require|__dirname|__filename|setImmediate)\b/;

// A dynamic import of anything but one plain string, once the strings are emptied.
const COMPUTED_IMPORT = /\bimport\s*\((?!\s*(?:""|''|``)\s*[,)])/;

/**
 * src/browser.ts loads in a browser: nothing it reaches, by any chain of imports, imports a
 * node: module or a package, or uses a global that only Node has. An import whose target is
 * worked out at run time is refused too, because it cannot be followed.
 */
export function checkBrowser(files: readonly SourceFile[]): Violation[] {
  const byPath = new Map(files.map((file) => [file.path, file.text]));
  const violations: Violation[] = [];
  const reached = [{ path: BROWSER_ENTRY, chain: BROWSER_ENTRY }];
  const seen = new Set([BROWSER_ENTRY]);
  const report = (path: string, chain: string, what: string) =>
    violations.push({
      rule: "browser",
      path,
      message: `${path} ${what}, which a browser does not have, and the browser entry reaches it (${chain}); move the code out of that chain.`,
    });
  for (const { path, chain } of reached) {
    const text = byPath.get(path) ?? "";
    for (const specifier of importsOf(text)) {
      const target = resolveImport(path, specifier);
      if (target === undefined || !byPath.has(target)) {
        report(path, chain, `imports "${specifier}"`);
      } else if (!seen.has(target)) {
        seen.add(target);
        reached.push({ path: target, chain: `${chain} > ${target}` });
      }
    }
    const code = stripStrings(stripComments(text));
    if (COMPUTED_IMPORT.test(code)) {
      violations.push({
        rule: "browser",
        path,
        message: `${path} has an import whose target is not a plain string, and the browser entry reaches it (${chain}); name the file, so that the chain can be checked.`,
      });
    }
    const [name] = NODE_GLOBALS.exec(code) ?? [];
    if (name !== undefined) report(path, chain, `uses ${name}`);
  }
  return violations;
}

/**
 * The lockfile is resolved against the public npm registry. One resolved through a proxy
 * feed carries that feed's tarball URLs and sha1 integrity.
 */
export function checkLockfile(text: string): Violation[] {
  const violations: Violation[] = [];
  const lines = text.split("\n");
  for (const [index, line] of lines.entries()) {
    const found = /\btarball:/.test(line)
      ? "a tarball URL"
      : /\bintegrity:\s*sha1-/.test(line)
        ? "a sha1 integrity"
        : undefined;
    if (found !== undefined) {
      violations.push({
        rule: "lockfile",
        path: "pnpm-lock.yaml",
        message: `pnpm-lock.yaml line ${index + 1} has ${found}; take the lockfile from the lock workflow, which resolves it against the public npm registry.`,
      });
    }
  }
  return violations;
}
