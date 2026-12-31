/**
 * The modules a client component reaches, walked once for every guard that
 * asks a question of them.
 *
 * `tests/client-server-boundary.test.mjs` asks whether any of them imports
 * `server-only` or the Admin SDK. `tests/fetch-keepalive.test.mjs` asks how
 * each `fetch(...)` among them treats its promise. Both need the same graph,
 * and a second copy of the walk would be a second place for the resolver to
 * go quiet, so the walk lives here.
 *
 * ## What the walk is
 *
 * Every file under `src` that begins with `"use client"`, then transitively
 * every relative and `@/` specifier those files reach. TYPE-ONLY IMPORTS ARE
 * SKIPPED, because TypeScript erases them and they carry nothing into the
 * bundle: `import type { AppointmentQueueRow } from
 * "@/lib/admissions/appointmentQueue"` reaches nothing. A value import of the
 * same module does, and that is the distinction the walker makes.
 *
 * Each client file is walked breadth first on its own, so the chain a caller
 * is handed is the shortest one from that file to the module it is about.
 * A package specifier (`react`, `server-only`, `firebase-admin/firestore`) is
 * not followed; it is handed to the caller's `onPackage`, with the chain that
 * reached the module importing it, and the caller decides what it means.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { flatText } from "./flatText.mjs";

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SRC = join(REPO_ROOT, "src");

/**
 * What an import is reported as when it resolves to a file the walk does not
 * read (a `.js` file under `src`, say): handed back rather than dropped,
 * because a module the walk cannot read is a module no guard on it can see.
 * Each walk hands these back as `unread`, apart from `unresolved` (a
 * specifier that resolves to nothing), so a guard that reads only
 * `unresolved` reads what it always read, and a guard that holds every module
 * it reaches reads both. Today only `tests/see-as-writes-by-construction.test.mjs`
 * reads `unread`; the other callers pass over the one such import there is
 * (`src/features/hero/scene.ts` to `./engine.js`, frozen by
 * `tests/hero-scene.test.mjs`).
 */
const UNREAD = "resolves to a file the walk does not read";

/** Specifiers that are not JavaScript and so import nothing. */
const NOT_CODE = /\.(css|scss|sass|json|png|jpe?g|svg|webp|gif|avif|woff2?|md|txt|ico)$/i;

export function repoPath(file) {
  return file.slice(REPO_ROOT.length + 1).split(sep).join("/");
}

// ---------------------------------------------------------------------------
// Reading a module: comments out, then the import statements
// ---------------------------------------------------------------------------

/**
 * Strip comments while respecting strings, so a `//` inside a URL literal and
 * an apostrophe inside a prose comment both survive. This codebase comments
 * heavily and its comments are full of quotes and slashes, so a naive
 * comment-stripper would swallow half a file and the walk would go quiet,
 * which is the failure mode every guard built on this walk exists to prevent.
 */
function stripComments(source) {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i += 1;
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < source.length) {
        if (source[i] === "\\") {
          out += source.slice(i, i + 2);
          i += 2;
          continue;
        }
        out += source[i];
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  // Built a character at a time, so handed back as one flat string (see flatText.mjs).
  return flatText(out);
}

/**
 * `import ... from "x"` and `export ... from "x"`, however many lines it spans.
 * A statement ends at its semicolon, or at the next line that starts with
 * `import` or `export`: with no semicolon after it, a statement that has no
 * `from` (`export type Kept = "a" | "b"`) would otherwise run on into the
 * import below it, be judged by its own first word, and hide that import.
 */
const FROM_STATEMENT = /(?:^|\n)([ \t]*(?:import|export)\b(?:(?!\n[ \t]*(?:import|export)\b)[^;])*?\bfrom\s*["']([^"']+)["'])/g;
/** `import "x"`, the side-effect form, which is how `server-only` is pulled in. */
const BARE_IMPORT = /(?:^|\n)([ \t]*import\s*["']([^"']+)["'])/g;
/** `import("x")`, which does reach the bundle. */
const DYNAMIC_IMPORT = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

/**
 * Is this statement erased at compile time?
 *
 * Two forms count: `import type { ... } from`, and a braces-only statement
 * whose every named specifier carries the inline `type` keyword. A default or
 * namespace binding outside the braces is a value, so those follow.
 */
function isTypeOnly(statement) {
  if (/^\s*(?:import|export)\s+type\b/.test(statement)) return true;
  const open = statement.indexOf("{");
  const close = statement.lastIndexOf("}");
  if (open === -1 || close < open) return false;
  const before = statement
    .slice(0, open)
    .replace(/^\s*(?:import|export)\s*/, "")
    .replace(/[,\s]/g, "");
  if (before.length > 0) return false;
  const specifiers = statement
    .slice(open + 1, close)
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (specifiers.length === 0) return false;
  return specifiers.every((entry) => /^type\s/.test(entry));
}

/** Every specifier this module pulls VALUES from, in source order. */
function valueSpecifiers(source) {
  const clean = stripComments(source);
  const out = [];
  for (const [, statement, specifier] of clean.matchAll(FROM_STATEMENT)) {
    if (isTypeOnly(statement)) continue;
    out.push(specifier);
  }
  for (const [, , specifier] of clean.matchAll(BARE_IMPORT)) out.push(specifier);
  for (const [, specifier] of clean.matchAll(DYNAMIC_IMPORT)) out.push(specifier);
  return out;
}

/**
 * Does this file open with the client directive?
 *
 * The directive has to be the first statement, but a leading docblock and
 * blank lines are allowed before it, so the check strips those first rather
 * than testing `startsWith`.
 */
function isClientModule(source) {
  let rest = source.replace(/^﻿/, "");
  for (;;) {
    const trimmed = rest.replace(/^\s+/, "");
    if (trimmed.startsWith("/*")) {
      const end = trimmed.indexOf("*/");
      if (end === -1) return false;
      rest = trimmed.slice(end + 2);
      continue;
    }
    if (trimmed.startsWith("//")) {
      const end = trimmed.indexOf("\n");
      if (end === -1) return false;
      rest = trimmed.slice(end + 1);
      continue;
    }
    return /^["']use client["']/.test(trimmed);
  }
}

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

function resolveLocal(specifier, fromFile) {
  const base = specifier.startsWith("@/")
    ? join(SRC, specifier.slice(2))
    : resolve(dirname(fromFile), specifier);
  const candidates = [
    `${base}.ts`,
    `${base}.tsx`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
    base,
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function sourceFilesUnder(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sourceFilesUnder(full, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The walk
// ---------------------------------------------------------------------------

/**
 * Walk the graph.
 *
 * `onPackage({ entry, chain, file, specifier })` is called for every package
 * specifier a reached module pulls values from: `entry` is the client file
 * whose walk met it, `chain` the modules from `entry` down to `file`, the
 * module that imports it.
 *
 * Returns `sources` (every file under `src`, by path, with its text),
 * `clientFiles`, `edgesFollowed`, `unresolved` (each `file -> specifier` a
 * walk could not resolve, every time a walk met it), `unread` (each that
 * resolves to a file the walk does not read), and `reached`: every
 * module of the graph, client files included, each with the shortest chain
 * from the first client file whose walk reached it.
 */
export function walkClientGraph({ onPackage = () => {} } = {}) {
  const allFiles = sourceFilesUnder(SRC);
  const sources = new Map(allFiles.map((file) => [file, readFileSync(file, "utf8")]));
  const clientFiles = allFiles.filter((file) => isClientModule(sources.get(file)));

  let edgesFollowed = 0;
  const unresolved = [];
  const unread = [];
  const reached = new Map();

  for (const entry of clientFiles) {
    // Breadth first, so the chain reported is the shortest one to the offender.
    const queue = [[entry]];
    const seen = new Set([entry]);
    if (!reached.has(entry)) reached.set(entry, [entry]);
    while (queue.length > 0) {
      const chain = queue.shift();
      const file = chain[chain.length - 1];
      for (const specifier of valueSpecifiers(sources.get(file) ?? "")) {
        if (!specifier.startsWith(".") && !specifier.startsWith("@/")) {
          onPackage({ entry, chain, file, specifier });
          continue;
        }
        if (NOT_CODE.test(specifier)) continue;
        const target = resolveLocal(specifier, file);
        if (!target) {
          unresolved.push(`${repoPath(file)} -> ${specifier}`);
          continue;
        }
        if (!sources.has(target)) {
          unread.push(`${repoPath(file)} -> ${specifier} (${UNREAD})`);
          continue;
        }
        edgesFollowed += 1;
        if (seen.has(target)) continue;
        seen.add(target);
        const next = [...chain, target];
        if (!reached.has(target)) reached.set(target, next);
        queue.push(next);
      }
    }
  }

  return { sources, clientFiles, edgesFollowed, unresolved, unread, reached };
}

/**
 * The same walk from files the CALLER names rather than from the client
 * files: every module those files reach through value imports, each with the
 * shortest chain from the first entry whose walk reached it. For a guard that
 * asks a question of what a server door reaches (the senders of mail, say).
 * `entries` are absolute paths under `src`; `sources` is every file under
 * `src` with its text, for the caller to read the reached modules from.
 */
export function walkModulesFrom(entries) {
  const allFiles = sourceFilesUnder(SRC);
  const sources = new Map(allFiles.map((file) => [file, readFileSync(file, "utf8")]));
  const unresolved = [];
  const unread = [];
  const reached = new Map();
  for (const entry of entries) {
    if (!sources.has(entry)) {
      unresolved.push(`${repoPath(entry)} (an entry that is not a source file)`);
      continue;
    }
    const queue = [[entry]];
    const seen = new Set([entry]);
    if (!reached.has(entry)) reached.set(entry, [entry]);
    while (queue.length > 0) {
      const chain = queue.shift();
      const file = chain[chain.length - 1];
      for (const specifier of valueSpecifiers(sources.get(file) ?? "")) {
        if (!specifier.startsWith(".") && !specifier.startsWith("@/")) continue;
        if (NOT_CODE.test(specifier)) continue;
        const target = resolveLocal(specifier, file);
        if (!target) {
          unresolved.push(`${repoPath(file)} -> ${specifier}`);
          continue;
        }
        if (!sources.has(target)) {
          unread.push(`${repoPath(file)} -> ${specifier} (${UNREAD})`);
          continue;
        }
        if (seen.has(target)) continue;
        seen.add(target);
        const next = [...chain, target];
        if (!reached.has(target)) reached.set(target, next);
        queue.push(next);
      }
    }
  }
  return { sources, unresolved, unread, reached };
}

/**
 * The same walk from each of `entries` ON ITS OWN, for a guard that asks a
 * question of every entry separately (which server pages reach the Admin SDK,
 * say). The sources are read once for all of them.
 *
 * `stopAt(file, source)` names modules the walk records as reached but does
 * not walk into: a `"use client"` module, whose imports run in the browser,
 * or a module the caller has already accounted for. An entry is always walked.
 *
 * `overrides` (a Map of absolute path to text) stands in for what is on disk
 * for the files it names, so a guard can show, in its own self-test, that it
 * fails when the thing it guards is put back, without touching a file.
 *
 * Returns `sources`, `unresolved` (each `file -> specifier` a walk could not
 * resolve), `unread` (each that resolves to a file the walk does not read)
 * and `walks`: for each entry, `reached` (every module, with the
 * shortest chain from the entry) and `packages` (each package specifier a
 * walked module pulls values from, with the chain to the module importing it).
 */
export function walkEachFrom(entries, { stopAt = () => false, overrides = new Map() } = {}) {
  const allFiles = sourceFilesUnder(SRC);
  const sources = new Map(allFiles.map((file) => [file, overrides.has(file) ? overrides.get(file) : readFileSync(file, "utf8")]));
  const unresolved = new Set();
  const unread = new Set();
  const walks = new Map();
  for (const entry of entries) {
    const reached = new Map();
    const packages = new Map();
    walks.set(entry, { reached, packages });
    if (!sources.has(entry)) {
      unresolved.add(`${repoPath(entry)} (an entry that is not a source file)`);
      continue;
    }
    reached.set(entry, [entry]);
    const queue = [[entry]];
    while (queue.length > 0) {
      const chain = queue.shift();
      const file = chain[chain.length - 1];
      for (const specifier of valueSpecifiers(sources.get(file) ?? "")) {
        if (!specifier.startsWith(".") && !specifier.startsWith("@/")) {
          if (!packages.has(specifier)) packages.set(specifier, chain);
          continue;
        }
        if (NOT_CODE.test(specifier)) continue;
        const target = resolveLocal(specifier, file);
        if (!target) {
          unresolved.add(`${repoPath(file)} -> ${specifier}`);
          continue;
        }
        if (!sources.has(target)) {
          unread.add(`${repoPath(file)} -> ${specifier} (${UNREAD})`);
          continue;
        }
        if (reached.has(target)) continue;
        const next = [...chain, target];
        reached.set(target, next);
        if (stopAt(target, sources.get(target))) continue;
        queue.push(next);
      }
    }
  }
  return { sources, unresolved: [...unresolved], unread: [...unread], walks };
}

/**
 * The same reading of imports and the same resolver, run the other way: every
 * file under `src` that reaches one of `targets` (absolute paths) through value
 * imports, however deep, each with the shortest chain from it down to a
 * target, the targets themselves among them. For a guard that asks who can
 * ever be handed what a module reads (the times an answer was first read, say).
 * `unresolved` is each `file -> specifier` anywhere under `src` the resolver
 * could not place, which a caller reports rather than skips.
 */
export function importersOf(targets) {
  const allFiles = sourceFilesUnder(SRC);
  const sources = new Map(allFiles.map((file) => [file, readFileSync(file, "utf8")]));
  const unresolved = [];
  const unread = [];
  const importers = new Map();
  for (const file of allFiles) {
    for (const specifier of valueSpecifiers(sources.get(file) ?? "")) {
      if (!specifier.startsWith(".") && !specifier.startsWith("@/")) continue;
      if (NOT_CODE.test(specifier)) continue;
      const target = resolveLocal(specifier, file);
      if (!target) {
        unresolved.push(`${repoPath(file)} -> ${specifier}`);
        continue;
      }
      if (!sources.has(target)) {
        unread.push(`${repoPath(file)} -> ${specifier} (${UNREAD})`);
        continue;
      }
      if (!importers.has(target)) importers.set(target, new Set());
      importers.get(target).add(file);
    }
  }
  const reached = new Map();
  const queue = [];
  for (const target of targets) {
    reached.set(target, [target]);
    queue.push(target);
  }
  while (queue.length > 0) {
    const file = queue.shift();
    for (const importer of importers.get(file) ?? []) {
      if (reached.has(importer)) continue;
      reached.set(importer, [importer, ...reached.get(file)]);
      queue.push(importer);
    }
  }
  return { sources, unresolved, unread, reached };
}

/** A module's text with its comments taken out, strings kept: what a guard reads code from. */
export { stripComments };

/**
 * The walk's own reading of an `import` or `export ... from` statement, for a
 * guard that reads the names each statement takes: the same rule for where a
 * statement ends, so a guard and the walk cannot disagree on what a module
 * imports. Group 1 is the statement, group 2 its specifier.
 */
export { FROM_STATEMENT };

/**
 * Where a relative or `@/` specifier in `fromFile` resolves, read the way the
 * walk reads it, or null when it resolves to nothing.
 */
export { resolveLocal as resolveSpecifier };

/** Whether a module opens with the client directive, read the way the walk reads it. */
export { isClientModule };
