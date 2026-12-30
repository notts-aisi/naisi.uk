/**
 * NOTHING TYPED ON THE WEEK EDITOR REACHES THE DATABASE EXCEPT THROUGH SAVE.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The class this guards
 *
 * The owner's rule: an edit goes live on Save, never as it is typed. The
 * editor's page draws the member's own cards, each of which can send
 * something when it is pressed or typed in, and it holds typing in the page.
 * Each way that could quietly stop being true is a class, held here as a
 * class:
 *
 *  1. A REQUEST TO ANY ROUTE BUT THE LISTED ONES. Every module the page runs
 *     in the browser (each `"use client"` module the page and its layout
 *     reach, and everything that one imports, at any depth) is read with its
 *     strings kept, and every `fetch` in it must be a call whose address is
 *     written where it can be read (a string or a template, in place or in a
 *     name declared with one, ONCE in its module, so the name cannot mean
 *     another address in another function) and is one of `ROUTES`, each with
 *     why the editor calls it. Every filled part of a template is
 *     `encodeURIComponent(<a name>)`, so what fills it can never carry a `/`
 *     or a `?` into another route. A `fetch` that is not a call, or whose
 *     address cannot be read, fails. Both directions: every listed route is
 *     still called. And every other way a page sends something is barred
 *     outright: `navigator.sendBeacon`, `XMLHttpRequest`, a `<form>` with an
 *     `action`, and a global reached by a name built in brackets
 *     (`window[...]`, `globalThis[...]`, `self[...]`), which is how a
 *     `fetch` would hide from the reading above.
 *  2. THE FIREBASE CLIENT, under any name: any import of the client SDK
 *     packages (or the Admin SDK), and the app's own client handle.
 *  3. THE LIVE WRITES: the member page's live write provider and every module
 *     it draws a write from (`tests/lib/memberWriteModules.mjs`, the list See
 *     it as's guard reads). Under no provider every card's write is refused
 *     with nothing sent; reaching the live one would undo that.
 *  4. THE BROWSER'S STORAGE: `localStorage`, `sessionStorage`, `indexedDB`,
 *     `document.cookie`, the Cache API (`caches`), `navigator.storage`, and a
 *     state handed to the history (`pushState` or `replaceState` with
 *     anything but `null`). Nothing typed is kept anywhere but the page. The
 *     one module allowed storage (`STORAGE_KEEPS`, held both ways) keeps
 *     whether a banner was closed, never a word typed.
 *  5. A SERVER ACTION: `"use server"` anywhere the page reaches.
 *
 * And the frame: `AppShell`'s list of pages that draw their own frame holds
 * exactly the editor's address, and the editor's tree has a gate of its own
 * in its layout and its page.
 *
 * ## Its own self-test
 *
 * `RED_CASES` puts each way round the guard back, in memory, over the real
 * tree (`walkEachFrom`'s `overrides`), and holds that the guard finds it.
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

const TREE = "src/app/(app)/edit/[runId]/weeks/[weekId]";
const ENTRIES = [`${TREE}/page.tsx`, `${TREE}/layout.tsx`];

/**
 * THE ROUTES THE EDITOR'S PAGE MAY CALL, by their address with each filled
 * segment as `[x]`, each with why. A later step that calls another adds it
 * here with its reason.
 */
const ROUTES = {
  "/api/courses/runs/[x]/weeks/[x]/save":
    "the week editor's Save: the one write, sent whole when Save is pressed, never as anything is typed; and Copy to another week (CopyToWeek), which is that other week's own Save, sent when the person presses Copy, with that week's blocks as read just before and one new block at the end of the section chosen",
  "/api/courses/runs/[x]/weeks/[x]/editor":
    "Copy to another week (CopyToWeek): the other week read through the editor's own read, when the person chooses it and again when Copy is pressed, for its sections and the mark its Save expects; a read, nothing written",
  "/api/courses/runs/[x]/weeks/[x]/lock":
    "one editor at a time (useWeekLock): taken as the page opens, kept alive, given back, read again while somebody else holds it; it holds the week and writes nothing of it",
  "/api/courses/runs/[x]/weeks/[x]/ready":
    "Mark as ready and Not ready, in the top bar (MarkAsReady): the one route that stores Ready, pressed by the person, never as anything is typed; it marks the week as stored (the press is off while anything is unsaved) and emails nobody",
  "/api/courses/runs/[x]/weeks/[x]/owner":
    "the week's owner, in the panel at rest (the Weeks tab's own WeekOwnerField, with onChosen): a setting of the week, chosen by the person, never anything typed on the page",
  "/api/courses/runs/[x]/weeks/[x]/tell?save=[x]":
    "who could be told about the Save just made, read when the person presses Tell people about it after a Save of a published week (the Weeks tab's own TellDialog); a read, nothing sent",
  "/api/courses/runs/[x]/weeks/[x]/tell":
    "telling people about the Save just made, only when the person chooses who in the Weeks tab's own TellDialog (Nobody to start): the one way the page emails anybody, never by itself",
  "/api/courses/runs/[x]/weeks/[x]/bring-in":
    "Bring in a document, in the week's menu (BringIn): what the person pasted, sent when they paste it, read into the blocks it would make and answered; a read that writes nothing and keeps nothing of what was sent. What it made goes into the page only when the person presses Add these, and is stored only by Save",
  "/api/courses/runs/[x]/weeks/[x]/see-as":
    "See it as, in the top bar (SeeItAsTool): the week as typed, sent when the person presses See it as or chooses another reader or group in its view, and drawn as that reader would see it; a read that writes nothing and keeps nothing of what was sent",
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
    "the kit's dialog, open: an entry of its own so Back closes it, holding the history's state as it was and the numbers of the overlays open",
  "src/features/courses/weekEditor/backGuard.ts":
    "the editor's own entry while something is unsaved, so Back asks first: the history's state as it was and one mark that it is the editor's",
};
/**
 * The modules the page reaches that keep something in the browser's storage,
 * never anything typed, each with why. Held both ways: a listed module the
 * page no longer reaches, or that no longer keeps anything, fails.
 */
const STORAGE_KEEPS = {
  "src/features/courses/PacingBanner.tsx":
    "the member's week page's banner that says the reader is looking ahead, drawn in See it as's view of the week as typed: whether the reader closed it, kept for the tab; it holds no word anybody typed",
};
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

describe("the week editor's page writes nothing but its Save", () => {
  const real = findings();

  test("its browser half reaches no Firebase client, no live write, no storage, no server action, and calls only the listed routes", () => {
    assert.deepEqual(real.problems, []);
    assert.ok(real.half.modules.size > 10, "the walk reached the page's client modules");
  });

  test("every listed route is still called by the page (both directions)", () => {
    assert.deepEqual(Object.keys(ROUTES).filter((address) => !real.called.has(address)), []);
  });

  test("the member's cards it draws are in the browser half, so the guard reads what they reach", () => {
    for (const card of ["SourceCard", "ReflectStop", "TaskCard", "LinkBoxCard", "WrittenAnswerCard"]) {
      assert.ok(real.half.modules.has(abs(`src/features/courses/weekBlocks/${card}.tsx`)), card);
    }
  });
});

/**
 * Each way round the guard, put back in memory over the real tree: each must
 * be found. `file` is the module given the line, `add` the line added to its
 * end (or `replace` its whole text).
 */
const KIND = "src/features/courses/weekEditor/kinds/reading.tsx";
const RED_CASES = [
  ["a request to a route not listed", KIND, 'export async function sneak(id) { await fetch(`/api/courses/runs/${encodeURIComponent(id)}/progress`, { method: "PUT" }); }', /not a route the editor may call/],
  ["fetch that is not a call", KIND, "export const send = fetch.call;", /a fetch that is not a call/],
  ["a request whose address is built where it cannot be read", KIND, 'export async function sneak(id) { await fetch(["/api", id].join("/")); }', /not written where it can be read/],
  ["the Firebase client imported under another name", KIND, 'import { setDoc as keep } from "firebase/firestore";', /the Firebase SDK \(firebase\/firestore\)/],
  ["the app's own client handle", KIND, 'import { getClientDb } from "@/lib/firebase/client";', /the app's Firebase client/],
  ["the live write provider", KIND, 'import MemberWritesLive from "@/features/courses/memberWritesLive";', /the live write provider/],
  ["a live write module", KIND, 'import { saveProgressReflection } from "@/features/courses/progressMutations";', /a live write/],
  ["the browser's lasting storage", KIND, 'export const keep = (words) => window.localStorage.setItem("draft", words);', /the browser's storage/],
  ["the browser's tab storage", KIND, 'export const keep = (words) => sessionStorage.setItem("draft", words);', /the browser's storage/],
  ["a server action reached", "src/lib/courses/weekEditor/outline.ts", '"use server";', /a server action reached/],
  [
    "a second declaration of the name a fetch reads its address from, in another function",
    KIND,
    'export async function sneak(id) { const url = `/api/courses/runs/${encodeURIComponent(id)}/progress`; await fetch(url, { method: "PUT" }); }\nexport function other() { const url = "/api/courses/runs/[x]/weeks/[x]/save"; return url; }',
    /a name declared 2 times in its module/,
  ],
  [
    "a filled part of an address that is not an encoded name, which could carry a / or a ? into another route",
    KIND,
    'export async function sneak(a, b) { await fetch(`/api/courses/runs/${a}/weeks/${b}/save`, { method: "PUT" }); }',
    /not encodeURIComponent of a name: \$\{a\}/,
  ],
  ["navigator.sendBeacon", KIND, 'export const sneak = (words) => navigator.sendBeacon("/api/courses/runs/r/weeks/w01/save", words);', /navigator\.sendBeacon in/],
  ["an XMLHttpRequest", KIND, "export const sneak = () => new XMLHttpRequest();", /an XMLHttpRequest in/],
  ["a form with an action", KIND, 'export const Sneak = () => <form method="post" action="/api/courses/runs/r/weeks/w01/save" />;', /a form with an action in/],
  ["a global reached by a name built in brackets", KIND, 'export const sneak = () => globalThis["fet" + "ch"]("/api/elsewhere");', /a global reached by a name built in brackets/],
  ["a cookie", KIND, 'export const keep = (words) => { document.cookie = `draft=${words}`; };', /the browser's storage/],
  ["the Cache API", KIND, 'export const keep = async (words) => (await caches.open("drafts")).put("/draft", new Response(words));', /the browser's storage/],
  ["the storage manager", KIND, "export const keep = () => navigator.storage.persist();", /the browser's storage/],
  ["a state kept on the history", KIND, 'export const keep = (words) => window.history.pushState({ words }, "");', /a state kept on the history/],
  ["a state kept on the history by replacing", KIND, 'export const keep = (words) => history.replaceState(words, "");', /a state kept on the history/],
];

describe("the guard's own red cases", () => {
  for (const [what, file, line, finds] of RED_CASES) {
    test(`finds ${what}`, () => {
      const path = abs(file);
      const text = file.endsWith("outline.ts") ? `${line}\n${read(file)}` : `${read(file)}\n${line}\n`;
      const { problems } = findings(new Map([[path, text]]));
      assert.ok(problems.some((problem) => finds.test(problem)), `${what}: ${JSON.stringify(problems)}`);
    });
  }
  // CHANGED ON PURPOSE: this case put the telling dialog and the Owner field in, in memory, as the step that
  // brings them would draw them; that step draws them now (the save notice and the panel at rest), so the real
  // page is read instead, and their routes are in ROUTES with why.
  test("the telling dialog and the Owner field, drawn from the page's own files, reach nothing else of the Weeks tab's controls", () => {
    const { problems, half } = findings();
    assert.ok(half.modules.has(abs("src/features/applications/weeks/edit/TellDialog.tsx")), "the dialog is reached");
    assert.ok(half.modules.has(abs("src/features/applications/weeks/WeekOwnerField.tsx")), "the field is reached");
    assert.ok(!half.modules.has(abs("src/features/applications/weeks/WeekControls.tsx")), "and nothing else of the Weeks tab's controls");
    assert.deepEqual(problems, []);
  });
  test("a route called from outside the editor's folder, by the telling dialog or the Owner field, and not listed, is found", () => {
    // What the changed case above no longer proves on its own: a request made by a module of the Weeks tab that the
    // page draws is read and held to ROUTES like the editor's own.
    const tell = "src/features/applications/weeks/edit/TellDialog.tsx";
    const owner = "src/features/applications/weeks/WeekOwnerField.tsx";
    const overrides = new Map([
      [abs(tell), read(tell).replace("/tell?save=${", "/told?save=${")],
      [abs(owner), read(owner).replace("/owner`", "/owners`")],
    ]);
    for (const [file, text] of overrides) assert.notEqual(text, readFileSync(file, "utf8"), `the red case changed ${file}`);
    const { problems } = findings(overrides);
    assert.ok(problems.some((problem) => /TellDialog\.tsx: a request to \/api\/courses\/runs\/\[x\]\/weeks\/\[x\]\/told\?save=\[x\], which is not a route/.test(problem)), JSON.stringify(problems));
    assert.ok(problems.some((problem) => /WeekOwnerField\.tsx: a request to \/api\/courses\/runs\/\[x\]\/weeks\/\[x\]\/owners, which is not a route/.test(problem)), JSON.stringify(problems));
  });
  test("the Ready press calling a route not listed is found", () => {
    const ready = "src/features/courses/weekEditor/MarkAsReady.tsx";
    const text = read(ready).replace("/ready`, {", "/progress`, {");
    assert.notEqual(text, read(ready), "the red case changed the module");
    const { problems } = findings(new Map([[abs(ready), text]]));
    assert.ok(problems.some((problem) => /MarkAsReady\.tsx: a request to \/api\/courses\/runs\/\[x\]\/weeks\/\[x\]\/progress, which is not a route/.test(problem)), JSON.stringify(problems));
  });
  test("the See it as press calling a route not listed is found", () => {
    const tool = "src/features/courses/weekEditor/SeeItAsTool.tsx";
    const text = read(tool).replace("/see-as`, {", "/see-it`, {");
    assert.notEqual(text, read(tool), "the red case changed the module");
    const { problems } = findings(new Map([[abs(tool), text]]));
    assert.ok(problems.some((problem) => /SeeItAsTool\.tsx: a request to \/api\/courses\/runs\/\[x\]\/weeks\/\[x\]\/see-it, which is not a route/.test(problem)), JSON.stringify(problems));
  });
  test("the browser's storage in a module of See it as's view other than the one listed is found, and the listed one no longer keeping anything is found", () => {
    const view = "src/features/courses/seeItAs/SeeAsTypedWeek.tsx";
    const banner = "src/features/courses/PacingBanner.tsx";
    const kept = findings(new Map([[abs(view), `${read(view)}\nexport const keep = (words: string) => sessionStorage.setItem("typed", words);\n`]])).problems;
    assert.ok(kept.some((problem) => /the browser's storage in src\/features\/courses\/seeItAs\/SeeAsTypedWeek\.tsx/.test(problem)), JSON.stringify(kept));
    const text = read(banner).replace(/window\.sessionStorage/g, "window.noStorage");
    assert.notEqual(text, read(banner), "the red case changed the module");
    const gone = findings(new Map([[abs(banner), text]])).problems;
    assert.ok(gone.some((problem) => /PacingBanner\.tsx is listed as keeping something/.test(problem)), JSON.stringify(gone));
  });
  test("a module listed as marking the history that no longer does is found", () => {
    const guard = "src/features/courses/weekEditor/backGuard.ts";
    const text = read(guard).replace("window.history.pushState({ ...stateNow(), [OWN_ENTRY]: true }, \"\")", "undefined");
    assert.notEqual(text, read(guard), "the red case changed the module");
    const { problems } = findings(new Map([[abs(guard), text]]));
    assert.ok(problems.some((problem) => /backGuard\.ts is listed as putting a mark on the history/.test(problem)), JSON.stringify(problems));
  });
  test("a listed route no longer called is found", () => {
    const lock = "src/features/applications/weeks/edit/useWeekLock.ts";
    const text = read(lock).replace(/\/lock`/g, "/hold`");
    const { called, problems } = findings(new Map([[abs(lock), text]]));
    assert.ok(!called.has("/api/courses/runs/[x]/weeks/[x]/lock"));
    assert.ok(problems.some((problem) => /hold, which is not a route/.test(problem)), JSON.stringify(problems));
  });
});

describe("the editor draws its own frame, behind its own gate", () => {
  test("AppShell's list of pages that draw their own frame holds exactly the editor's address", () => {
    const shell = read("src/layout/AppShell.tsx");
    const list = /const OWN_FRAME_ROUTES: \(\(pathname: string\) => boolean\)\[\] = \[([\s\S]*?)\n\];/.exec(shell);
    assert.ok(list, "AppShell no longer has its list of pages that draw their own frame");
    const entries = [...list[1].matchAll(/\(pathname\)\s*=>\s*([^,\n]+),?/g)].map((match) => match[1].trim());
    // CHANGED ON PURPOSE: the editor's pages that are not a week (a course's Start here and Glossary, its details)
    // draw the same kind of frame, through one predicate of their own; tests/course-page-editor-writes-guard.test.mjs
    // holds their tree the way this file holds the week's.
    assert.deepEqual(entries, ["isWeekEditorPath(pathname)", "isEditorPagePath(pathname)"]);
    assert.match(shell, /if \(drawsOwnFrame\(pathname\)\) \{/);
    const paths = read("src/lib/courses/weekEditor/paths.ts");
    assert.match(paths, /return \/\^\\\/edit\\\/\[\^\/\]\+\\\/weeks\\\/\[\^\/\]\+\$\/\.test\(pathname\);/);
    const pages = read("src/lib/courses/weekEditor/pagePaths.ts");
    assert.match(pages, /return \/\^\\\/edit\\\/\[\^\/\]\+\\\/\(\?:pages\|course\)\\\/\[\^\/\]\+\$\/\.test\(pathname\);/);
  });

  test("the editor's layout and its page each ask the editor's own gate first", () => {
    assert.match(read(`${TREE}/layout.tsx`), /await requireWeekEditor\(runId, weekId\);/);
    assert.match(read(`${TREE}/page.tsx`), /const \{ data \} = await openWeekEditor\(runId, weekId\);/);
    const open = read("src/features/courses/weekEditor/open.ts");
    assert.match(open, /const gated = await weekEditGate\(db, actor, \{ runId, weekId \}\);\n {2}if \(!gated\.ok\) redirect\("\/learn"\);/);
    assert.match(open, /export async function openWeekEditor[\s\S]*?const \{ db, actor \} = await requireWeekEditor\(runId, weekId\);/);
  });

  test("the editor's prefix is one the proxy protects, in both its lists", () => {
    const proxy = read("src/proxy.ts");
    assert.match(/const PROTECTED_PREFIXES = \[([^\]]*)\]/.exec(proxy)?.[1] ?? "", /"\/edit"/);
    assert.match(/matcher: \[([^\]]*)\]/.exec(proxy)?.[1] ?? "", /"\/edit\/:path\*"/);
  });
});
