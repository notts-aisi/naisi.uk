/**
 * WHAT RUNS ON THE SERVER TAKES ONLY COMPONENTS AND TYPES FROM A `"use client"`
 * MODULE, AND NEVER CALLS OR DOTS INTO WHAT IT TAKES.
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
 * module (its imports run in the browser). For every statement of a module on
 * that graph that names a client module (`import … from` and `export … from`
 * alike), two rules:
 *
 *  1. It takes only COMPONENTS and types. A name is a component's when it
 *     starts with a capital and is not all capitals (`RoleButtons`; never
 *     `hasRoleLines`, `useThing` or `PANEL_WORDS`); both the client module's
 *     own name and the name it is given here are judged; a default is judged
 *     by the name it is given AND by the client module's own name for it when
 *     it has one (`export default function Card`, `export default Card;`,
 *     `export { Card as default }`), or, when handed on as `default`, by that
 *     own name alone; all of a module (`* as Parts`, `export *`) is never a
 *     component. A function, a constant or a hook is a finding
 *     WHATEVER the server code then does with it (read only, handed on to
 *     `rows.filter(fn)`, used in a template, destructured, called through `?.`
 *     or `[ ]`): this one rule closes every hole a reader of expressions
 *     leaves.
 *  2. What it takes is never called (`name(`) or dotted into (`name.part`,
 *     `<Name.Part>`), which still catches a component misused.
 *
 * The fix, when it goes red: move the function or the value into a module
 * without the directive, which both sides import
 * (`lib/applications/people/roleActions.ts`'s `hasRoleLines` is the worked
 * example).
 *
 * ## What it cannot see
 *
 * - A thing named like a component that is not one (`export const Labels`,
 *   `export function Format`): rule 1 judges the name, and rule 2 sees only
 *   `Labels.` and `Format(`, not `?.`, `[ ]`, a generic call, a tagged
 *   template, a binding copied into a variable, or one handed to a function
 *   that calls it.
 * - A default its client module gives no name (`export default function
 *   () {}`, `export default class {}`) is read by its keyword (`function`,
 *   `class`), which is not a component's name, so a server module that
 *   imports it is reported until the default is named. One exported as an
 *   expression (`export default memo(Card)`) is read by the expression's
 *   first word (`memo`), so it is reported until it is named first.
 * - The importers of a server module that hands a client name on
 *   (`export { default } from` a client module): the statement that hands it
 *   on is judged, but what its importers do with it is not read. The one such
 *   module today is `src/app/(public)/Reveal.tsx`, which hands on a component
 *   that its one importer renders.
 * - A dynamic `import()` of a client module (only `from` statements are
 *   read), and a package that is a client module (packages are not walked).
 * None is in the tree today but the one module named.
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

/**
 * What a statement naming a client module takes from it, types left out: `{ exported, local }` for each name, where
 * `exported` is the client module's own name for it (`default` for its default, `*` for all of it) and `local` the
 * name this module gives it (for an `export … from`, the name it hands on).
 */
export function takenFromClient(statement) {
  const flat = statement.replace(/\s+/g, " ").trim();
  if (/^(?:import|export) type\s/.test(flat)) return [];
  const head = /^(import|export)\s+(.*?)\s*\bfrom\s*["']/.exec(flat);
  if (!head) return [];
  const [, verb] = head;
  let clause = head[2].trim();
  const taken = [];
  const braces = /\{(.*?)\}/.exec(clause);
  if (braces) {
    for (const part of braces[1].split(",")) {
      const each = part.trim();
      if (!each || /^type\s/.test(each)) continue;
      const [exported, local = exported] = each.split(/\s+as\s+/);
      taken.push({ exported, local });
    }
    clause = clause.replace(braces[0], "");
  }
  for (const piece of clause.split(",").map((each) => each.trim()).filter(Boolean)) {
    const all = /^\*(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(piece);
    if (all) taken.push({ exported: "*", local: all[1] ?? "*" });
    else if (verb === "import") taken.push({ exported: "default", local: piece });
  }
  return taken;
}

/** Whether a name is a component's: a capital first letter, and not all capitals (a constant's shape). */
export function isComponentName(name) {
  return /^[A-Z]/.test(name) && /[a-z]/.test(name);
}

/** The name a module gives its default export (`export default function Reveal`, `export default Reveal`, `export { Reveal as default }`), or null. */
export function defaultExportNameOf(code) {
  const direct = /\bexport\s+default\s+(?:async\s+)?(?:function\s*\*?\s*(?=[A-Za-z_$])|class\s+)?([A-Za-z_$][\w$]*)/.exec(code);
  if (direct) return direct[1];
  const listed = /\bexport\s*\{[^}]*?\b([A-Za-z_$][\w$]*)\s+as\s+default\b/.exec(code);
  return listed ? listed[1] : null;
}

/**
 * Each name of `taken` that is not a component's: both the client module's name and the name given here are judged;
 * a default by the name it is given and by the client module's own (`defaultName`, null when it has none), or, handed
 * on as `default`, by that own name alone; all of a module is never a component.
 */
export function notComponentsOf(taken, defaultName) {
  const found = [];
  for (const { exported, local } of taken) {
    if (exported === "*") {
      found.push(local === "*" ? "export * (every name)" : `* as ${local} (every name)`);
      continue;
    }
    const judged =
      exported !== "default" ? [exported, local === "default" ? exported : local] : local === "default" ? [defaultName] : [local, ...(defaultName === null ? [] : [defaultName])];
    if (judged.some((name) => !name || !isComponentName(name))) found.push(exported === local ? exported : exported === "default" ? local : `${exported} as ${local}`);
  }
  return [...new Set(found)];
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

/** Every statement naming a client module made by a module the server runs: what it takes, and how each binding is used. */
function walkServerGraph() {
  const files = sourcesUnder(SRC);
  const sources = new Map(files.map((file) => [file, readFileSync(file, "utf8")]));
  const client = new Set(files.filter((file) => isClientModule(sources.get(file))));
  const defaults = new Map();
  const defaultOf = (target) => {
    if (!defaults.has(target)) defaults.set(target, defaultExportNameOf(stripComments(sources.get(target))));
    return defaults.get(target);
  };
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
        const taken = takenFromClient(statement);
        if (names.length > 0 || taken.length > 0) {
          imports.push({ file, target, names, misuses: misusesOf(code, names), notComponents: notComponentsOf(taken, taken.some((t) => t.exported === "default") ? defaultOf(target) : null) });
        }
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

test("the walk reaches the person panel's import of the role actions, the case that shipped, and the one module that hands a client default on", () => {
  const row = (file, target) =>
    walked.imports.filter((each) => repoPath(each.file) === file && repoPath(each.target) === target).map(({ names, misuses, notComponents }) => ({ names, misuses, notComponents }));
  assert.deepEqual(row("src/features/courses/personPage/PersonPanel.tsx", "src/features/applications/people/RoleActions.tsx"), [{ names: ["RoleButtons"], misuses: [], notComponents: [] }]);
  // `export { default } from` binds nothing here, and is judged by the client module's own name for its default.
  assert.deepEqual(row("src/app/(public)/Reveal.tsx", "src/components/motion/Reveal.tsx"), [{ names: [], misuses: [], notComponents: [] }]);
});

test("a module the server runs takes only components and types from a client module", () => {
  const wrong = walked.imports
    .filter((each) => each.notComponents.length > 0)
    .map((each) => `${repoPath(each.file)} takes ${each.notComponents.join(", ")} from ${repoPath(each.target)}, a "use client" module`);
  assert.deepEqual(
    wrong,
    [],
    "A server module may take only components (a capital first letter, not all capitals) and types from a client module: move the function, the constant or the hook into a module without the directive, which both sides import.",
  );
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

test("red: only components and types are taken, whatever the code does with the rest", () => {
  const judged = (statement, defaultName = null) => notComponentsOf(takenFromClient(statement), defaultName);
  // A constant imported and only read, never called or dotted into: rule 2 sees nothing, rule 1 refuses it.
  const constant = 'import { PANEL_WORDS } from "./Panel";';
  assert.deepEqual(misusesOf("const heading = `${PANEL_WORDS}`;", bindingsOf(constant)), []);
  assert.deepEqual(judged(constant), ["PANEL_WORDS"]);
  // A function imported and handed on to code that calls it.
  const handedOn = 'import { isShown } from "./Rows";';
  assert.deepEqual(misusesOf("const shown = rows.filter(isShown);", bindingsOf(handedOn)), []);
  assert.deepEqual(judged(handedOn), ["isShown"]);
  // A hook, and a function given a component's name here: the client module's own name is judged too.
  assert.deepEqual(judged('import { useRows, hasRoleLines as HasRoleLines } from "./Rows";'), ["useRows", "hasRoleLines as HasRoleLines"]);
  // Types are taken freely, in either spelling, beside a component.
  assert.deepEqual(judged('import type { Shape, ROW_SHAPE } from "./Parts";'), []);
  assert.deepEqual(judged('import { type rowShape, Panel } from "./Parts";'), []);
  assert.deepEqual(judged('export type { Shape } from "./Parts";'), []);
  // A component, by default or by name; one renamed into a lower-case name is not drawn as a component.
  assert.deepEqual(judged('import Panel, { RoleButtons } from "./Panel";'), []);
  assert.deepEqual(judged('import { Panel as panel } from "./Panel";'), ["Panel as panel"]);
  assert.deepEqual(judged('import panel from "./Panel";'), ["panel"]);
  // An imported default is judged by the client module's own name for it too: a hook given a component's name here is
  // refused; a default with no name of its own is judged by the name given here alone.
  assert.deepEqual(judged('import Words from "./Words";', "useWords"), ["Words"]);
  assert.deepEqual(judged('import Words, { Panel } from "./Words";', "Words"), []);
  assert.deepEqual(judged('import Words from "./Words";', null), []);
  assert.deepEqual(judged('export { default as Words } from "./Words";', "wordsOf"), ["Words"]);
  // All of a module, imported or handed on, is never a component.
  assert.deepEqual(judged('import * as Parts from "./Parts";'), ["* as Parts (every name)"]);
  assert.deepEqual(judged('export * from "./Parts";'), ["export * (every name)"]);
  // Handed on: by its own name, and a default by the client module's own name for it.
  assert.deepEqual(judged('export { Panel, rowsOf } from "./Panel";'), ["rowsOf"]);
  assert.deepEqual(judged('export { default } from "./Reveal";', "Reveal"), []);
  assert.deepEqual(judged('export { default } from "./Reveal";', "makeReveal"), ["default"]);
  assert.deepEqual(judged('export { default } from "./Reveal";', null), ["default"]);
  assert.deepEqual(judged('export { default as Reveal } from "./Reveal";'), []);
  // The client module's own name for its default, in the three spellings, and none for an expression.
  assert.equal(defaultExportNameOf("export default function Reveal({ children }) {}"), "Reveal");
  assert.equal(defaultExportNameOf("export default async function Page() {}"), "Page");
  assert.equal(defaultExportNameOf("function Reveal() {}\nexport default Reveal;"), "Reveal");
  assert.equal(defaultExportNameOf("function Reveal() {}\nexport { Reveal as default };"), "Reveal");
  assert.ok(!isComponentName(defaultExportNameOf("export default function () {}") ?? ""));
  assert.ok(isComponentName("RoleButtons") && !isComponentName("ROLE") && !isComponentName("W") && !isComponentName("roleButtons"));
});
