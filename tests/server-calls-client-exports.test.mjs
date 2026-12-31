/**
 * NOTHING THAT RUNS ON THE SERVER CALLS, OR DOTS INTO, WHAT A `"use client"`
 * MODULE EXPORTS.
 *
 * ## The bug this exists for
 *
 * A server component may import from a client module, and what it gets is a
 * client REFERENCE, not the code: it can render a component it imports
 * (`<RoleButtons … />`) and hand a name on, but calling an exported function
 * (`hasRoleLines(roles, uid)`) or reading a property of an exported object
 * throws while the page renders ("Attempted to call hasRoleLines() from the
 * server but hasRoleLines is on the client"). Nothing before a real build
 * running a real request sees it: the type checker is happy, lint is happy,
 * the unit tests load the module through a loader that ignores the directive
 * and so call the real function, and `next build` compiles it. An intake's
 * person panel shipped that way, and every press of a name on People drew
 * "Something went wrong" for a lead and an admin; the emulator browser
 * journey found it.
 *
 * ## What this does
 *
 * It walks the SERVER graph: every file under `src/app` that is not a client
 * module (pages, layouts, routes and the rest), and `src/proxy.ts`, then
 * every module they reach through value imports, stopping at each client
 * module (its imports run in the browser). For every value import of a
 * client module by a module on that graph, each name it binds may be
 * rendered or handed on, and is never called (`name(`) or dotted into
 * (`name.part`, `<Name.Part>`). The fix, when it goes red: move the function
 * or the value into a module without the directive, which both sides import
 * (`lib/applications/people/roleActions.ts`'s `hasRoleLines` is the worked
 * example).
 *
 * ## What it cannot see
 *
 * A name re-exported by a server module from a client module and called by
 * its importer, a binding renamed through a variable before it is called, and
 * a call written inside a string. Each would need a reader of the code, not
 * of its text; none is in the tree today.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { FROM_STATEMENT, SRC, isClientModule, repoPath, resolveSpecifier, stripComments } from "./lib/clientGraph.mjs";

const NOT_CODE = /\.(css|scss|sass|json|png|jpe?g|svg|webp|gif|avif|woff2?|md|txt|ico)$/i;

function sourcesUnder(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourcesUnder(full, out);
    else if (/\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

/** The names a value import binds, in its own file: a default, each named one not marked `type`, a namespace. */
export function bindingsOf(statement) {
  const head = /^\s*import\s+(?!type\s)([\s\S]*?)\s*\bfrom\s*["']/.exec(statement);
  if (!head) return [];
  let clause = head[1].trim();
  const names = [];
  const braces = /\{([\s\S]*?)\}/.exec(clause);
  if (braces) {
    for (const part of braces[1].split(",")) {
      const each = part.trim();
      if (!each || /^type\s/.test(each)) continue;
      const renamed = /\bas\s+([A-Za-z_$][\w$]*)$/.exec(each);
      names.push(renamed ? renamed[1] : each);
    }
    clause = clause.replace(braces[0], "");
  }
  for (const piece of clause.split(",").map((each) => each.trim()).filter(Boolean)) {
    const namespace = /^\*\s+as\s+([A-Za-z_$][\w$]*)$/.exec(piece);
    names.push(namespace ? namespace[1] : piece);
  }
  return names;
}

/** Where a module's code (its import statements taken out) calls or dots into one of `names`. */
export function misusesOf(code, names) {
  const found = [];
  for (const name of names) {
    const use = new RegExp(`(?<![\\w$.])${name.replace(/\$/g, "\\$")}\\s*(\\(|\\.(?!\\.))`, "g");
    for (const match of code.matchAll(use)) found.push(`${name}${match[1] === "(" ? "(…)" : ".…"}`);
  }
  return [...new Set(found)];
}

/** Every value import of a client module made by a module the server runs, and how each binding is used. */
function walkServerGraph() {
  const files = sourcesUnder(SRC);
  const sources = new Map(files.map((file) => [file, readFileSync(file, "utf8")]));
  const client = new Set(files.filter((file) => isClientModule(sources.get(file))));
  const entries = files.filter((file) => (file.startsWith(join(SRC, "app")) || file === join(SRC, "proxy.ts")) && !client.has(file));
  const seen = new Set(entries);
  const queue = [...entries];
  const imports = [];
  const unresolved = [];
  while (queue.length > 0) {
    const file = queue.shift();
    const stripped = stripComments(sources.get(file));
    const statements = [...stripped.matchAll(FROM_STATEMENT)];
    let code = stripped;
    for (const [, statement] of statements) code = code.replace(statement, "");
    for (const [, statement, specifier] of statements) {
      if (!specifier.startsWith(".") && !specifier.startsWith("@/")) continue;
      if (NOT_CODE.test(specifier)) continue;
      const target = resolveSpecifier(specifier, file);
      if (!target || !sources.has(target)) {
        unresolved.push(`${repoPath(file)} -> ${specifier}`);
        continue;
      }
      if (client.has(target)) {
        const names = bindingsOf(statement);
        if (names.length > 0) imports.push({ file, target, names, misuses: misusesOf(code, names) });
        continue;
      }
      if (/^\s*import\s+type\s/.test(statement)) continue;
      if (seen.has(target)) continue;
      seen.add(target);
      queue.push(target);
    }
  }
  return { entries, serverModules: seen, imports, unresolved: [...new Set(unresolved)] };
}

const walked = walkServerGraph();

test("the walk finds the server tree and the client modules it imports", () => {
  // Far below today's counts; only here to catch a walk that found nothing.
  assert.ok(walked.entries.length > 100, `${walked.entries.length} server files under src/app`);
  assert.ok(walked.serverModules.size > 300, `${walked.serverModules.size} modules on the server graph`);
  assert.ok(walked.imports.length > 100, `${walked.imports.length} imports of a client module by a server module`);
  assert.deepEqual(walked.unresolved, [], "a server module imports something the walk cannot place");
});

test("no module the server runs calls or dots into a name a client module exports", () => {
  const wrong = walked.imports
    .filter((each) => each.misuses.length > 0)
    .map((each) => `${repoPath(each.file)} uses ${each.misuses.join(", ")} from ${repoPath(each.target)}, a "use client" module`);
  assert.deepEqual(
    wrong,
    [],
    "A server component may render what a client module exports and hand it on, never call it or read into it: move the function or the value into a module without the directive.",
  );
});

test("red: the reader sees a call and a dot, and passes a component rendered or handed on", () => {
  const statement = 'import { RoleButtons, hasRoleLines, type RoleAction } from "@/features/applications/people/RoleActions";';
  assert.deepEqual(bindingsOf(statement), ["RoleButtons", "hasRoleLines"]);
  assert.deepEqual(bindingsOf('import Panel, { WORDS as W } from "./Panel";'), ["W", "Panel"]);
  assert.deepEqual(bindingsOf('import * as Parts from "./Parts";'), ["Parts"]);
  assert.deepEqual(bindingsOf('import type { Shape } from "./Parts";'), []);
  // The shape that shipped: a server component asking a client module's function while it draws.
  const shipped = "const roleButtons = roles && hasRoleLines(roles, panel.uid) ? <RoleButtons roles={roles} /> : null;";
  assert.deepEqual(misusesOf(shipped, ["RoleButtons", "hasRoleLines"]), ["hasRoleLines(…)"]);
  assert.deepEqual(misusesOf("const label = W.title; return <Parts.Head />;", ["W", "Parts"]), ["W.…", "Parts.…"]);
  // Rendered, handed on as a prop, or a property of the same name on another object: all fine.
  assert.deepEqual(misusesOf("return <Panel icon={Icon} more={other.hasRoleLines(x)} {...rest} />;", ["Panel", "Icon", "hasRoleLines"]), []);
});
