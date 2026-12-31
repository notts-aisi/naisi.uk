/**
 * NOTHING TYPED ON A COURSE PAGE IN THE EDITOR REACHES THE DATABASE EXCEPT
 * THROUGH SAVE (Start here, `/edit/[runId]/pages/[page]`), held as the week
 * editor's page is held (`tests/week-editor-writes-guard.test.mjs`, whose
 * reading of the browser half this file uses as it is).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *  1. A REQUEST TO ANY ROUTE BUT ITS SAVE: every module the page runs in the
 *     browser (each `"use client"` module the page and its layout reach, and
 *     everything that one imports) is read, and every `fetch` in it must be
 *     to the course page's Save, its address readable and every filled part
 *     `encodeURIComponent(<a name>)`; both directions, so the Save is still
 *     called. No other way of sending (`sendBeacon`, `XMLHttpRequest`, a form
 *     with an action, a global reached by a name built in brackets). "See it
 *     as" is a move to the See it as page, never a request.
 *  2. THE FIREBASE CLIENT, under any name, and the app's own client handle.
 *  3. THE LIVE WRITES of the member's pages.
 *  4. THE BROWSER'S STORAGE, and a state handed to the history but the two
 *     marks listed (the kit's dialog, and the week editor's own entry while
 *     something is unsaved, which the frame reuses).
 *  5. A SERVER ACTION.
 *
 * And the frame and the gate: the frame asks before the page is left, with the
 * week editor's own parts; the tree's layout and its page each ask the gate.
 *
 * `RED_CASES` puts each way round the guard back, in memory, and holds that
 * the guard finds it.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SRC, isClientModule, repoPath, stripComments, walkEachFrom } from "./lib/clientGraph.mjs";
import { LIVE_PROVIDER, WRITE_MODULES } from "./lib/memberWriteModules.mjs";

const ROOT = join(SRC, "..");
const abs = (path) => join(ROOT, path);
const read = (path) => readFileSync(abs(path), "utf8");

const TREE = "src/app/(app)/edit/[runId]/pages/[page]";
const ENTRIES = [`${TREE}/page.tsx`, `${TREE}/layout.tsx`];

/** THE ROUTES A COURSE PAGE MAY CALL, by their address with each filled segment as `[x]`, each with why. */
const ROUTES = {
  "/api/courses/runs/[x]/guide/[x]/save":
    "the course page's Save (sendPageSave): the one write, the page sent whole with the mark it opened on when Save is pressed, never as anything is typed; it emails nobody",
};

/** Packages no module in the browser may import, under any name: the Firebase client and the Admin SDK. */
const SENDING_PACKAGES = /^(?:@?firebase|firebase-admin)(?:\/|$)/;
/** The app's own handle on the Firebase client. */
const CLIENT_HANDLE = "src/lib/firebase/client.ts";
const STORAGE = /\b(?:localStorage|sessionStorage|indexedDB|caches)\b|\bdocument\s*\.\s*cookie\b|\bnavigator\s*\.\s*storage\b/;
/** A state kept on the history: `pushState` or `replaceState` handed anything but `null` first. */
const HISTORY_STATE = /\b(?:pushState|replaceState)\s*\(\s*(?!null\s*[,)])/;
/**
 * The modules that put a MARK on the history, never anything typed, each with
 * why. Held both ways: a listed module the page no longer reaches, or that no
 * longer puts a state on the history, fails.
 */
const HISTORY_MARKS = {
  "src/hooks/useHistoryDismiss.ts":
    "the kit's dialog, open (the page's question before leaving): an entry of its own so Back closes it first, holding the history's state as it was and the numbers of the overlays open",
  "src/features/courses/weekEditor/backGuard.ts":
    "the week editor's own entry while something is unsaved, reused by the frame, so Back asks first: the history's state as it was and one mark that it is the editor's",
};
/**
 * The modules the page reaches that keep something in the browser's storage,
 * never anything typed, each with why. Held both ways: a listed module the
 * page no longer reaches, or that no longer keeps anything, fails.
 */
const STORAGE_KEEPS = {};
/** Every other way a page sends something, and a global reached by a name built in brackets. */
const OTHER_SENDS = [
  [/\bsendBeacon\b/, "navigator.sendBeacon"],
  [/\bXMLHttpRequest\b/, "an XMLHttpRequest"],
  [/<form\b[^>]*\baction\s*=/, "a form with an action"],
  [/\b(?:window|globalThis|self)\s*\[/, "a global reached by a name built in brackets"],
];
const USE_SERVER = /["']use server["']/;

/** What a filled part of an address may be: a name, encoded, so it cannot carry a `/` or a `?` into another route. */
const FILLED = /^\s*encodeURIComponent\(\s*[A-Za-z_$][\w$]*\s*\)\s*$/;

/**
 * An address as written: a string, or a template with each filled part as
 * `[x]`. Null when it is neither; `{ problem }` for a template with a filled
 * part that is not `encodeURIComponent(<a name>)`.
 */
function addressText(expression) {
  const text = expression.trim();
  const quoted = /^(["'])([^"'`]*)\1$/.exec(text);
  if (quoted) return quoted[2];
  if (/^`[^`]*`$/.test(text)) {
    const body = text.slice(1, -1);
    const filled = [...body.matchAll(/\$\{([^}]*)\}/g)].map((match) => match[1]);
    const loose = filled.find((part) => !FILLED.test(part));
    if (loose !== undefined) return { problem: `a filled part of an address that is not encodeURIComponent of a name: \${${loose.trim()}}` };
    return body.replace(/\$\{[^}]*\}/g, "[x]");
  }
  return null;
}

/** The first argument of the call whose `(` is at `open`: the text up to its first comma or closing bracket at depth one. */
function firstArgument(code, open) {
  let depth = 0;
  let inTemplate = false;
  for (let at = open; at < code.length; at += 1) {
    const ch = code[at];
    if (ch === "`") inTemplate = !inTemplate;
    if (inTemplate) continue;
    if (ch === "(" || ch === "{" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "}" || ch === "]") {
      depth -= 1;
      if (depth === 0) return code.slice(open + 1, at);
    } else if (ch === "," && depth === 1) return code.slice(open + 1, at);
  }
  return null;
}

/** Every `fetch` in a module: its address with each filled part as `[x]`, or why it cannot be read. */
function fetchesIn(source) {
  const code = stripComments(source);
  const out = [];
  for (const match of code.matchAll(/\bfetch\b/g)) {
    const after = code.slice(match.index + 5);
    const open = /^\s*\(/.exec(after);
    if (!open) {
      out.push({ problem: `a fetch that is not a call: ${code.slice(match.index, match.index + 40)}` });
      continue;
    }
    const arg = firstArgument(code, match.index + 5 + open[0].length - 1);
    if (arg === null) {
      out.push({ problem: "a fetch whose address the guard cannot read" });
      continue;
    }
    let address = addressText(arg);
    if (address === null && /^\s*[A-Za-z_$][\w$]*\s*$/.test(arg)) {
      const name = arg.trim();
      // The name must be declared once in its module: a second declaration could hold another address in another function.
      const declarations = [...code.matchAll(new RegExp(`\\b(?:const|let|var)\\s+${name}\\b`, "g"))].length;
      if (declarations > 1) {
        out.push({ problem: `a fetch whose address is a name declared ${declarations} times in its module: fetch(${name})` });
        continue;
      }
      const declared = new RegExp(`\\b(?:const|let)\\s+${name}\\s*=\\s*(\`[^\`]*\`|"[^"]*"|'[^']*')`).exec(code);
      if (declared) address = addressText(declared[1]);
    }
    if (address !== null && typeof address === "object") {
      out.push(address);
      continue;
    }
    out.push(address === null ? { problem: `a fetch whose address is not written where it can be read: fetch(${arg.trim()}` } : { address });
  }
  return out;
}

/**
 * The page's browser half: every `"use client"` module the page and its
 * layout reach, and everything each of those imports, at any depth, read
 * from `overrides` where given.
 */
function browserHalf(overrides = new Map()) {
  const entries = ENTRIES.map(abs);
  const server = walkEachFrom(entries, { stopAt: (_file, source) => isClientModule(source), overrides });
  const clientEntries = new Set();
  for (const { reached } of server.walks.values()) {
    for (const file of reached.keys()) if (isClientModule(server.sources.get(file) ?? "")) clientEntries.add(file);
  }
  const browser = walkEachFrom([...clientEntries], { overrides });
  const modules = new Map();
  const packages = new Map();
  for (const { reached, packages: pulled } of browser.walks.values()) {
    for (const [file, chain] of reached) if (!modules.has(file)) modules.set(file, chain);
    for (const [specifier, chain] of pulled) if (!packages.has(specifier)) packages.set(specifier, chain);
  }
  const everything = new Set([...modules.keys()]);
  for (const { reached } of server.walks.values()) for (const file of reached.keys()) everything.add(file);
  return {
    sources: browser.sources,
    modules,
    packages,
    everything,
    unresolved: [...server.unresolved, ...browser.unresolved],
    unread: [...server.unread, ...browser.unread],
  };
}

const chainWords = (chain) => chain.map(repoPath).join(" -> ");

/** Everything the guard finds wrong with the page's browser half, and the routes it calls. */
function findings(overrides = new Map()) {
  const half = browserHalf(overrides);
  const problems = [...half.unresolved.map((line) => `cannot resolve ${line}`), ...half.unread.map((line) => `cannot read ${line}`)];
  const called = new Set();
  const marking = new Set();
  const keeping = new Set();
  for (const [specifier, chain] of half.packages) {
    if (SENDING_PACKAGES.test(specifier)) problems.push(`the Firebase SDK (${specifier}): ${chainWords(chain)}`);
  }
  const barred = new Map([[abs(CLIENT_HANDLE), "the app's Firebase client"], [abs(LIVE_PROVIDER), "the live write provider"]]);
  for (const [file, why] of Object.entries(WRITE_MODULES)) barred.set(abs(file), `a live write (${why})`);
  for (const [file, chain] of half.modules) {
    const source = half.sources.get(file) ?? "";
    if (barred.has(file)) problems.push(`${barred.get(file)}: ${chainWords(chain)}`);
    const code = stripComments(source);
    if (STORAGE.test(code)) {
      if (Object.hasOwn(STORAGE_KEEPS, repoPath(file))) keeping.add(repoPath(file));
      else problems.push(`the browser's storage in ${repoPath(file)}`);
    }
    if (HISTORY_STATE.test(code)) {
      if (Object.hasOwn(HISTORY_MARKS, repoPath(file))) marking.add(repoPath(file));
      else problems.push(`a state kept on the history in ${repoPath(file)}`);
    }
    for (const [pattern, what] of OTHER_SENDS) if (pattern.test(code)) problems.push(`${what} in ${repoPath(file)}`);
    for (const found of fetchesIn(source)) {
      if (found.problem) problems.push(`${repoPath(file)}: ${found.problem}`);
      else if (!Object.hasOwn(ROUTES, found.address)) problems.push(`${repoPath(file)}: a request to ${found.address}, which is not a route the editor may call`);
      else called.add(found.address);
    }
  }
  for (const file of half.everything) {
    if (USE_SERVER.test(stripComments(half.sources.get(file) ?? readFileSync(file, "utf8")))) problems.push(`a server action reached: ${repoPath(file)}`);
  }
  for (const file of Object.keys(HISTORY_MARKS)) {
    if (!marking.has(file)) problems.push(`${file} is listed as putting a mark on the history, and the page no longer reaches it doing so`);
  }
  for (const file of Object.keys(STORAGE_KEEPS)) {
    if (!keeping.has(file)) problems.push(`${file} is listed as keeping something in the browser's storage, and the page no longer reaches it doing so`);
  }
  return { problems, called, half };
}

describe("a course page in the editor writes nothing but its Save", () => {
  const real = findings();

  test("its browser half reaches no Firebase client, no live write, no storage, no server action, and calls only its Save", () => {
    assert.deepEqual(real.problems, []);
    assert.ok(real.half.modules.has(abs("src/features/courses/weekEditor/coursePage/StartHereWords.tsx")), "the walk reached the page's text editor");
    assert.ok(real.half.modules.has(abs("src/features/courses/weekEditor/pageFrame/PageFrame.tsx")), "and its frame");
  });

  test("its Save is still called (both directions)", () => {
    assert.deepEqual(Object.keys(ROUTES).filter((address) => !real.called.has(address)), []);
  });
});

const SENDER = "src/features/courses/weekEditor/pageFrame/sendPageSave.ts";
const WORDS = "src/features/courses/weekEditor/coursePage/StartHereWords.tsx";
const RED_CASES = [
  ["a request to a route not listed", WORDS, 'export async function sneak(id) { await fetch(`/api/courses/runs/${encodeURIComponent(id)}/guide/start-here`, { method: "PUT" }); }', /not a route the editor may call/],
  ["the week's Save called from a course page", WORDS, 'export async function sneak(id, w) { await fetch(`/api/courses/runs/${encodeURIComponent(id)}/weeks/${encodeURIComponent(w)}/save`, { method: "PUT" }); }', /not a route the editor may call/],
  ["a filled part that is not an encoded name", SENDER, 'export async function sneak(a) { await fetch(`/api/courses/runs/${a}/guide/start-here/save`, { method: "PUT" }); }', /not encodeURIComponent of a name/],
  ["the Firebase client", WORDS, 'import { setDoc as keep } from "firebase/firestore";', /the Firebase SDK \(firebase\/firestore\)/],
  ["the app's own client handle", WORDS, 'import { getClientDb } from "@/lib/firebase/client";', /the app's Firebase client/],
  ["the browser's storage", WORDS, 'export const keep = (words) => window.localStorage.setItem("draft", words);', /the browser's storage/],
  ["a state kept on the history", WORDS, 'export const keep = (words) => window.history.pushState({ words }, "");', /a state kept on the history/],
  ["navigator.sendBeacon", WORDS, 'export const sneak = (words) => navigator.sendBeacon("/api/elsewhere", words);', /navigator\.sendBeacon in/],
  ["a server action reached", "src/lib/courses/weekEditor/coursePageDoc.ts", '"use server";', /a server action reached/],
];

describe("the guard's own red cases", () => {
  for (const [what, file, line, finds] of RED_CASES) {
    test(`finds ${what}`, () => {
      const text = file.endsWith("coursePageDoc.ts") ? `${line}\n${read(file)}` : `${read(file)}\n${line}\n`;
      const { problems } = findings(new Map([[abs(file), text]]));
      assert.ok(problems.some((problem) => finds.test(problem)), `${what}: ${JSON.stringify(problems)}`);
    });
  }
  test("the Save no longer called is found", () => {
    const text = read(SENDER).replace("/save`, {", "/keep`, {");
    assert.notEqual(text, read(SENDER), "the red case changed the module");
    const { called, problems } = findings(new Map([[abs(SENDER), text]]));
    assert.ok(!called.has("/api/courses/runs/[x]/guide/[x]/save"));
    assert.ok(problems.some((problem) => /guide\/\[x\]\/keep, which is not a route/.test(problem)), JSON.stringify(problems));
  });
});

describe("the frame asks before the page is left, and the tree asks its gate", () => {
  test("the frame holds the way out with the week editor's own parts: the close-tab warning, Back asking first, and the kit's question", () => {
    const frame = read("src/features/courses/weekEditor/pageFrame/PageFrame.tsx");
    assert.match(frame, /window\.addEventListener\("beforeunload", warn\)/);
    assert.match(frame, /import \{ useBackGuard \} from "\.\.\/backGuard";/);
    assert.match(frame, /useBackGuard\(\s*unsaved,/);
    assert.match(frame, /<ConfirmDialog[\s\S]*?title=\{EDITOR_WORDS\.leaveTitle\}/);
    // The kit's dialog is a modal whose own entry on the history Back takes off first.
    assert.match(read("src/components/ui/ConfirmDialog.tsx"), /import Modal from "\.\/Modal";/);
    assert.match(read("src/components/ui/Modal.tsx"), /useHistoryDismiss/);
  });

  test("the tree's layout and its page each ask the course page's gate first", () => {
    assert.match(read(`${TREE}/layout.tsx`), /await requireCoursePageEditor\(runId, page\);/);
    // CHANGED ON PURPOSE: the page opened Start here alone (`openStartHereEditor`); it opens Start here or the Glossary now, through one gate.
    assert.match(read(`${TREE}/page.tsx`), /const opened = await openCoursePageEditor\(runId, page\);/);
    const open = read("src/features/courses/weekEditor/coursePage/open.ts");
    assert.match(open, /if \(actor\.role !== "admin" && \(await intakeLedBy\(db, actor, runId\)\) === null\) redirect\("\/learn"\);/);
    assert.match(open, /export async function openCoursePageEditor[\s\S]*?const \{ db \} = await requireCoursePageEditor\(runId, page\);/);
  });
});
