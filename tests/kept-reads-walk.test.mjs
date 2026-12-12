/**
 * NO KEPT READ, AND NOTHING IT CALLS, READS THE PERSON OR THE REQUEST.
 *
 * `keptForAMinute` (`src/lib/cache/askedForAMinute.ts`) keeps what a read
 * answered for a minute and hands it to whoever asks next. That is right for the
 * public pages' reads and wrong, and a leak of one person's data to another, for
 * a read that depends on who is asking: the session, a cookie, a header, the
 * address. `tests/kept-reads.test.mjs` holds the PAGES and the file of kept reads
 * to that with a fixed list of files; the reads each kept read WRAPS are two or
 * three modules further down, where a list of files does not reach, and a kept
 * read added tomorrow would be on nobody's list.
 *
 * So this one walks. It finds every call of the wrapper anywhere under `src`,
 * takes the functions each call runs (the live read and the cached one), finds
 * the module each is imported from (or the file it is declared in), and walks
 * that module's value imports to the bottom, the way
 * `tests/client-server-boundary.test.mjs` walks a client file's. Every module
 * reached must be free of the session, cookies, headers and the request: no
 * import of `next/headers`, no module of the session helpers, no call of
 * `cookies()`, `headers()`, `draftMode()` or `connection()`, no read of a
 * request's headers, cookies or address.
 *
 * It reports what it cannot resolve (a callee that is neither imported from a
 * source file nor declared in the file, an import that resolves to no file)
 * and fails on it; it never skips one silently. A new wrapped read is covered
 * without anybody adding it to a list. Type-only imports are not followed: they
 * are erased and run nothing.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { repoPath, SRC, walkEachFrom } from "./lib/clientGraph.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const WRAPPER_FILE = join(SRC, "lib", "cache", "askedForAMinute.ts");
const WRAPPER_NAME = "keptForAMinute";

/** What may not be reached, as a package specifier. */
const FORBIDDEN_PACKAGES = new Map([
  ["next/headers", "reads the request's cookies or headers"],
]);
/** What may not be reached, as a module of this repository (the session and who-is-asking helpers). */
const FORBIDDEN_MODULES = new Map([
  ["src/lib/firebase/session.ts", "reads the session cookie"],
  ["src/lib/firebase/pageGates.ts", "gates on the session"],
  ["src/lib/firebase/impersonation.ts", "reads the view-as marker cookie"],
]);
/** What may not be written in the code of any module reached. Strings and comments are already emptied. */
const FORBIDDEN_CODE = [
  [/\b(?:cookies|headers|draftMode|connection)\s*\(/, "calls a request-dependent function of Next"],
  [/\b(?:getCurrentUser|getSessionUid|getCurrentCollaborator|getImpersonation\w*)\b/, "reads who is asking"],
  [/\b(?:req|request)\s*\.\s*(?:headers|cookies|url|nextUrl|ip)\b/, "reads the request"],
  [/\b(?:NextRequest|useSearchParams)\b/, "takes the request or the address"],
];

/** Callees that are the language's own, never a read of ours. */
const NOT_A_READ = new Set([
  "Date", "Promise", "Map", "Set", "Array", "Object", "String", "Number", "Boolean", "JSON", "Math", "Error", "Symbol",
  "if", "for", "while", "switch", "catch", "function", "return", "typeof", "await", "async", "new",
]);

function sourceFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

/** The text between the call's own parentheses, or null if they never close. */
function argumentsText(code, openAt) {
  let depth = 0;
  for (let at = openAt; at < code.length; at += 1) {
    const c = code[at];
    if (c === "(" || c === "[" || c === "{") depth += 1;
    else if (c === ")" || c === "]" || c === "}") {
      depth -= 1;
      if (depth === 0) return code.slice(openAt + 1, at);
    }
  }
  return null;
}

/** The first argument is the cache's name; what follows it holds the functions the wrapper runs. */
function afterTheName(text) {
  let depth = 0;
  for (let at = 0; at < text.length; at += 1) {
    const c = text[at];
    if (c === "(" || c === "[" || c === "{") depth += 1;
    else if (c === ")" || c === "]" || c === "}") depth -= 1;
    else if (c === "," && depth === 0) return text.slice(at + 1);
  }
  return "";
}

/** local name -> { specifier } for every value binding an import statement makes. */
function importBindings(code) {
  const bindings = new Map();
  for (const [, clause, specifier] of code.matchAll(/\bimport\s+(?!type\b)([^;]*?)\s+from\s+"([^"]+)"/g)) {
    const named = /\{([^}]*)\}/.exec(clause)?.[1] ?? "";
    for (const part of named.split(",").map((x) => x.trim()).filter(Boolean)) {
      if (/^type\s/.test(part)) continue;
      const [, , local] = /^(\S+)(?:\s+as\s+(\S+))?$/.exec(part) ?? [];
      const name = part.includes(" as ") ? part.split(/\s+as\s+/)[1].trim() : (local ?? part);
      bindings.set(name, specifier);
    }
    const def = clause.replace(/\{[^}]*\}/, "").replace(/,/g, " ").trim();
    if (def && !def.startsWith("*")) bindings.set(def.split(/\s+/)[0], specifier);
    const ns = /\*\s+as\s+(\w+)/.exec(clause)?.[1];
    if (ns) bindings.set(ns, specifier);
  }
  return bindings;
}

function resolveSpecifier(specifier, fromFile) {
  const base = specifier.startsWith("@/") ? join(SRC, specifier.slice(2)) : resolve(dirname(fromFile), specifier);
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx"), base]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Every call of the wrapper under `src`, with the modules whose functions it runs, and what could not be placed. */
export function keptReaders(files = sourceFiles(SRC)) {
  const calls = [];
  const unresolved = [];
  for (const file of files) {
    if (file === WRAPPER_FILE) continue;
    const raw = readFileSync(file, "utf8");
    if (!raw.includes(`${WRAPPER_NAME}(`)) continue;
    const code = stripSource(raw, { keepStrings: true });
    const bindings = importBindings(code);
    // The wrapper is only a wrapper where it is imported from its own module.
    if (![...bindings].some(([name, spec]) => name === WRAPPER_NAME && resolveSpecifier(spec, file) === WRAPPER_FILE)) continue;
    for (const match of code.matchAll(new RegExp(`\\b${WRAPPER_NAME}\\s*(?:<[^()]*>)?\\s*\\(`, "g"))) {
      const open = match.index + match[0].length - 1;
      const text = argumentsText(code, open);
      const where = `${repoPath(file)} (${WRAPPER_NAME} call ${calls.length + 1})`;
      if (text === null) {
        unresolved.push(`${where}: the call's parentheses never close`);
        continue;
      }
      const roots = new Set();
      const callees = new Set();
      for (const [, name] of afterTheName(text).matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) {
        if (!NOT_A_READ.has(name)) callees.add(name);
      }
      for (const name of callees) {
        const specifier = bindings.get(name);
        if (specifier === undefined) {
          // Declared in the same file, or a parameter of the arrow: only the first is a read to walk.
          if (new RegExp(`(?:function\\s+${name}\\b|(?:const|let)\\s+${name}\\s*=)`).test(code)) roots.add(file);
          else if (!new RegExp(`[(,]\\s*${name}\\s*[,)]|=>`).test(afterTheName(text))) unresolved.push(`${where}: ${name}( is neither imported nor declared here`);
          continue;
        }
        if (!specifier.startsWith(".") && !specifier.startsWith("@/")) {
          unresolved.push(`${where}: ${name}( comes from the package ${specifier}, which is not walked`);
          continue;
        }
        const target = resolveSpecifier(specifier, file);
        if (target) roots.add(target);
        else unresolved.push(`${where}: ${name}( is imported from ${specifier}, which resolves to no file`);
      }
      // The file the wrapper is called in is walked as well: what it imports to build the call is part of the kept read.
      roots.add(file);
      calls.push({ where, file, callees: [...callees].sort(), roots: [...roots] });
    }
  }
  return { calls, unresolved };
}

/** What each root reaches, and every way a reached module breaks the rule. */
export function violationsFor(roots, { extraEntries = [] } = {}) {
  const entries = [...new Set([...roots, ...extraEntries])];
  const { sources, unresolved, walks } = walkEachFrom(entries);
  const found = [];
  for (const entry of entries) {
    const walk = walks.get(entry);
    for (const [file, chain] of walk.reached) {
      const rel = repoPath(file);
      const forbidden = FORBIDDEN_MODULES.get(rel);
      if (forbidden) found.push(`${chain.map(repoPath).join(" -> ")}: ${forbidden}`);
      const code = stripSource(sources.get(file) ?? "");
      for (const [pattern, why] of FORBIDDEN_CODE) {
        if (pattern.test(code)) found.push(`${chain.map(repoPath).join(" -> ")}: ${why} (${pattern.source.slice(0, 40)})`);
      }
    }
    for (const [specifier, chain] of walk.packages) {
      if (FORBIDDEN_PACKAGES.has(specifier)) found.push(`${chain.map(repoPath).join(" -> ")}: imports ${specifier}, which ${FORBIDDEN_PACKAGES.get(specifier)}`);
    }
  }
  return { found: [...new Set(found)], unresolved, reachedCount: [...entries].reduce((n, e) => n + (walks.get(e)?.reached.size ?? 0), 0) };
}

describe("the walk finds the kept reads it is supposed to guard", () => {
  const { calls, unresolved } = keptReaders();

  test("every call of the wrapper is found, with the function each one runs placed", () => {
    // Far below today's count (twelve calls in one file); here to catch a reader that finds nothing.
    assert.ok(calls.length >= 10, `only ${calls.length} calls of ${WRAPPER_NAME} were found under src`);
    for (const call of calls) assert.ok(call.callees.length > 0, `${call.where}: no function the call runs was found`);
    assert.deepEqual(unresolved, [], "a wrapped function that cannot be placed is not skipped: say where it comes from");
  });

  test("the reads the wrapper runs, and everything under them, read neither the person nor the request", () => {
    const roots = [...new Set(calls.flatMap((call) => call.roots)), WRAPPER_FILE];
    const { found, unresolved: broken, reachedCount } = violationsFor(roots);
    assert.ok(reachedCount > roots.length, "the walk reached nothing beyond its own entries: the resolver is broken");
    assert.deepEqual(broken, [], "an import the walk could not place is reported, never skipped");
    assert.deepEqual(found, [], "a kept read must not depend on who is asking: the cache would hand one person's answer to the next visitor");
  });
});

describe("the check sees what it is for", () => {
  test("a wrapper call is read from source, with its callee placed through the imports", () => {
    const { calls } = keptReaders([join(SRC, "features", "courses", "perCourse", "keptReads.ts")]);
    assert.ok(calls.some((call) => call.callees.includes("getPublishedCourse")), "getPublishedCourse is not among the callees");
    const call = calls.find((one) => one.callees.includes("getPublishedCourse"));
    assert.ok(call.roots.some((root) => repoPath(root) === "src/features/courses/fetchCourses.ts"), "the module the function is imported from is not a root");
  });

  test("a module that reads the session, a cookie or a header is caught, wherever it sits in the walk", () => {
    // The real session helper, as an entry: the walk has to report it for its own contents.
    const asEntry = violationsFor([join(SRC, "lib", "firebase", "session.ts")]);
    assert.ok(asEntry.found.length > 0, "the session helper was not flagged as reading the person");
    assert.ok(asEntry.found.some((line) => /next\/headers|session cookie|request-dependent/.test(line)));
  });

  test("the code patterns catch the calls they are for and leave plain words alone", () => {
    const hits = (text) => FORBIDDEN_CODE.some(([pattern]) => pattern.test(text));
    assert.ok(hits("const jar = await cookies();"));
    assert.ok(hits("const h = headers();"));
    assert.ok(hits("const user = await getCurrentUser();"));
    assert.ok(hits("const who = request.headers.get(x);"));
    assert.ok(!hits("const label = 'headers';".replace(/'[^']*'/g, "''")));
    assert.ok(!hits("const connectionCount = 1;"));
  });
});
