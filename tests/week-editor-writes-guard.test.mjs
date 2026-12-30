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
 *     name declared with one) and is one of `ROUTES`, each with why the
 *     editor calls it. A `fetch` that is not a call, or whose address cannot
 *     be read, fails. Both directions: every listed route is still called.
 *  2. THE FIREBASE CLIENT, under any name: any import of the client SDK
 *     packages (or the Admin SDK), and the app's own client handle.
 *  3. THE LIVE WRITES: the member page's live write provider and every module
 *     it draws a write from (`tests/lib/memberWriteModules.mjs`, the list See
 *     it as's guard reads). Under no provider every card's write is refused
 *     with nothing sent; reaching the live one would undo that.
 *  4. THE BROWSER'S STORAGE: `localStorage`, `sessionStorage`, `indexedDB`.
 *     Nothing typed is kept anywhere but the page.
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
  "/api/courses/runs/[x]/weeks/[x]/save": "the week editor's Save: the one write, sent whole when Save is pressed, never as anything is typed",
  "/api/courses/runs/[x]/weeks/[x]/lock":
    "one editor at a time (useWeekLock): taken as the page opens, kept alive, given back, read again while somebody else holds it; it holds the week and writes nothing of it",
};

/** Packages no module in the browser may import, under any name: the Firebase client and the Admin SDK. */
const SENDING_PACKAGES = /^(?:@?firebase|firebase-admin)(?:\/|$)/;
/** The app's own handle on the Firebase client. */
const CLIENT_HANDLE = "src/lib/firebase/client.ts";
const STORAGE = /\b(?:localStorage|sessionStorage|indexedDB)\b/;
const USE_SERVER = /["']use server["']/;

/** An address as written: a string, or a template with each filled part as `[x]`. Null when it is neither. */
function addressText(expression) {
  const text = expression.trim();
  const quoted = /^(["'])([^"'`]*)\1$/.exec(text);
  if (quoted) return quoted[2];
  if (/^`[^`]*`$/.test(text)) return text.slice(1, -1).replace(/\$\{[^}]*\}/g, "[x]");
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
      const declared = new RegExp(`\\b(?:const|let)\\s+${name}\\s*=\\s*(\`[^\`]*\`|"[^"]*"|'[^']*')`).exec(code);
      if (declared) address = addressText(declared[1]);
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
  for (const [specifier, chain] of half.packages) {
    if (SENDING_PACKAGES.test(specifier)) problems.push(`the Firebase SDK (${specifier}): ${chainWords(chain)}`);
  }
  const barred = new Map([[abs(CLIENT_HANDLE), "the app's Firebase client"], [abs(LIVE_PROVIDER), "the live write provider"]]);
  for (const [file, why] of Object.entries(WRITE_MODULES)) barred.set(abs(file), `a live write (${why})`);
  for (const [file, chain] of half.modules) {
    const source = half.sources.get(file) ?? "";
    if (barred.has(file)) problems.push(`${barred.get(file)}: ${chainWords(chain)}`);
    const code = stripComments(source);
    if (STORAGE.test(code)) problems.push(`the browser's storage in ${repoPath(file)}`);
    for (const found of fetchesIn(source)) {
      if (found.problem) problems.push(`${repoPath(file)}: ${found.problem}`);
      else if (!Object.hasOwn(ROUTES, found.address)) problems.push(`${repoPath(file)}: a request to ${found.address}, which is not a route the editor may call`);
      else called.add(found.address);
    }
  }
  for (const file of half.everything) {
    if (USE_SERVER.test(stripComments(half.sources.get(file) ?? readFileSync(file, "utf8")))) problems.push(`a server action reached: ${repoPath(file)}`);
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
  ["a request to a route not listed", KIND, 'export async function sneak(id) { await fetch(`/api/courses/runs/${id}/progress`, { method: "PUT" }); }', /not a route the editor may call/],
  ["fetch that is not a call", KIND, "export const send = fetch.call;", /a fetch that is not a call/],
  ["a request whose address is built where it cannot be read", KIND, 'export async function sneak(id) { await fetch(["/api", id].join("/")); }', /not written where it can be read/],
  ["the Firebase client imported under another name", KIND, 'import { setDoc as keep } from "firebase/firestore";', /the Firebase SDK \(firebase\/firestore\)/],
  ["the app's own client handle", KIND, 'import { getClientDb } from "@/lib/firebase/client";', /the app's Firebase client/],
  ["the live write provider", KIND, 'import MemberWritesLive from "@/features/courses/memberWritesLive";', /the live write provider/],
  ["a live write module", KIND, 'import { saveProgressReflection } from "@/features/courses/progressMutations";', /a live write/],
  ["the browser's lasting storage", KIND, 'export const keep = (words) => window.localStorage.setItem("draft", words);', /the browser's storage/],
  ["the browser's tab storage", KIND, 'export const keep = (words) => sessionStorage.setItem("draft", words);', /the browser's storage/],
  ["a server action reached", "src/lib/courses/weekEditor/outline.ts", '"use server";', /a server action reached/],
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
    assert.deepEqual(entries, ["isWeekEditorPath(pathname)"]);
    assert.match(shell, /if \(drawsOwnFrame\(pathname\)\) \{/);
    const paths = read("src/lib/courses/weekEditor/paths.ts");
    assert.match(paths, /return \/\^\\\/edit\\\/\[\^\/\]\+\\\/weeks\\\/\[\^\/\]\+\$\/\.test\(pathname\);/);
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
