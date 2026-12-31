/**
 * EVERY BROWSER STEP'S NAME IS AT MOST 120 CHARACTERS, IN BOTH SUITES.
 *
 * A step that fails keeps what it can under a file name made from its own name
 * (the recorder's capture in scripts/e2e/lib/browser.mjs, and `slugOf` in
 * scripts/e2e/emulators/keepFailedPage.mjs for the emulator suite's other
 * pages): the name lowered, each run of other characters one dash, then a
 * suffix. A file name holds 255 bytes on the file systems the suites run on, so
 * a name whose file name would be longer keeps nothing: the write throws
 * ENAMETOOLONG and the picture, the text or the trace is not there to read.
 * The longest suffix (`.cut-off-writes.txt`) leaves 236 characters for the
 * name. 120 is the house limit, well inside that, and a name that still reads
 * as one line of a log.
 *
 * Read wherever a step's name is held: the emulator suite's `STEPS`
 * (scripts/e2e/emulators/steps.mjs), every `SPEC.steps` of the older suite
 * (scripts/e2e-fixtures/), and every step a spec file of either suite runs:
 * a literal name, a `STEPS.<spec>[n]`, or the name a wrapper of the step
 * function hands on (whose own callers are then read the same way), including
 * a wrapper EXPORTED by a helper module of the suites (scripts/e2e/emulators/,
 * scripts/e2e/lib/) and imported by the spec. A step whose name cannot be read
 * is reported, never skipped: that includes a call to any other imported
 * function whose name says "step" and whose first argument is not an object
 * (a helper this cannot read), and a step called as `x["step"](…)`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { EMULATOR_SPECS_DIR, REPO_ROOT, SPECS_DIR, rel } from "./lib/e2eFiles.mjs";

const LIMIT = 120;
const FIXTURES_DIR = join(REPO_ROOT, "scripts", "e2e-fixtures");
/** The suites' helper modules, whose exported step-naming functions a spec may import. */
const HELPER_DIRS = [join(REPO_ROOT, "scripts", "e2e", "emulators"), join(REPO_ROOT, "scripts", "e2e", "lib")];
const { STEPS } = await import(pathToFileURL(join(REPO_ROOT, "scripts", "e2e", "emulators", "steps.mjs")).href);

/** The function's first parameter's name, when it is a plain name. */
function firstParameter(fn) {
  const first = fn.parameters?.[0];
  return first && ts.isIdentifier(first.name) ? first.name.text : null;
}

/** The name a function is called by: its own, the variable it is assigned to, or the property it is set on. */
function nameOfFunction(fn) {
  if (ts.isFunctionDeclaration(fn) && fn.name) return fn.name.text;
  const parent = fn.parent;
  if (parent && ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) return parent.name.text;
  if (parent && ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(parent.left)) return parent.left.name.text;
  return null;
}

function enclosingFunction(node) {
  for (let up = node.parent; up; up = up.parent) {
    if (ts.isArrowFunction(up) || ts.isFunctionExpression(up) || ts.isFunctionDeclaration(up) || ts.isMethodDeclaration(up)) return up;
  }
  return null;
}

/** The name a call is made by: `f(…)` and `x.f(…)` give `f`; anything else gives null. */
function calledName(callee) {
  return ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : null;
}

/** Whether a node is exported from its module, by its own `export` or by an `export { … }` of its name. */
function exportedNames(sf) {
  const names = new Set();
  for (const statement of sf.statements) {
    const own = ts.canHaveModifiers(statement) && (ts.getModifiers(statement) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (own && ts.isFunctionDeclaration(statement) && statement.name) names.add(statement.name.text);
    if (own && ts.isVariableStatement(statement)) for (const d of statement.declarationList.declarations) if (ts.isIdentifier(d.name)) names.add(d.name.text);
    if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const el of statement.exportClause.elements) names.add((el.propertyName ?? el.name).text);
    }
  }
  return names;
}

/**
 * The functions a helper module exports that name a step: each hands its first parameter to `step(…)` or `.step(…)`
 * as the step's name, so a spec calling one names a step by its first argument.
 */
function stepHelpersIn(source, file) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const wrappers = new Set();
  const visit = (node) => {
    if (ts.isCallExpression(node) && calledName(node.expression) === "step" && node.arguments.length > 0 && ts.isIdentifier(node.arguments[0])) {
      const fn = enclosingFunction(node);
      const name = fn && firstParameter(fn) === node.arguments[0].text ? nameOfFunction(fn) : null;
      if (name) wrappers.add(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  const exported = exportedNames(sf);
  return new Set([...wrappers].filter((name) => exported.has(name)));
}

/**
 * Every step one spec file runs: `names` (each with its line) and `unread` (a step whose name is none of the forms
 * this reads). `steps` is the emulator registry a `STEPS.<spec>[n]` is resolved against; `helpers` maps a helper
 * module's absolute path to the step-naming functions it exports (`stepHelpersIn`).
 */
function stepNamesIn(source, file, steps, helpers = new Map()) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const callees = new Set(["step"]);
  /** Every name this file imports, to the module it comes from. */
  const imported = new Map();
  for (const statement of sf.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) || !statement.importClause) continue;
    const from = statement.moduleSpecifier.text;
    const path = from.startsWith(".") ? resolve(dirname(file), from) : from;
    const clause = statement.importClause;
    if (clause.name) imported.set(clause.name.text, from);
    const bindings = clause.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) imported.set(bindings.name.text, from);
    if (bindings && ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) {
        imported.set(el.name.text, from);
        if (helpers.get(path)?.has((el.propertyName ?? el.name).text)) callees.add(el.name.text);
      }
    }
  }
  let grew = true;
  let names = [];
  let unread = [];
  // Until no new wrapper is found: a wrapper's callers are steps too.
  while (grew) {
    grew = false;
    names = [];
    unread = [];
    const visit = (node) => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        const called = calledName(callee);
        const lineOf = () => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
        const owner = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) ? callee.expression.text : null;
        if (ts.isElementAccessExpression(callee) && /step/i.test(callee.argumentExpression.getText(sf))) {
          // `recorder["step"](…)`: a step by a spelling this does not read.
          unread.push({ line: lineOf(), text: `${callee.getText(sf).slice(0, 60)}(…)` });
        } else if (called && !callees.has(called) && /step/i.test(called) && imported.has(owner) && node.arguments.length > 0 && !ts.isObjectLiteralExpression(node.arguments[0])) {
          // A function from another module whose name says it runs a step, and that this cannot read as one.
          unread.push({ line: lineOf(), text: `${called}(…), imported from ${imported.get(owner)},` });
        }
        if (called && callees.has(called) && node.arguments.length > 0) {
          const arg = node.arguments[0];
          const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) {
            names.push({ name: arg.text, line });
          } else if (
            ts.isElementAccessExpression(arg) &&
            ts.isPropertyAccessExpression(arg.expression) &&
            ts.isIdentifier(arg.expression.expression) &&
            arg.expression.expression.text === "STEPS" &&
            ts.isNumericLiteral(arg.argumentExpression) &&
            typeof steps?.[arg.expression.name.text]?.[Number(arg.argumentExpression.text)] === "string"
          ) {
            names.push({ name: steps[arg.expression.name.text][Number(arg.argumentExpression.text)], line });
          } else {
            const fn = ts.isIdentifier(arg) ? enclosingFunction(node) : null;
            const wrapper = fn && firstParameter(fn) === arg.text ? nameOfFunction(fn) : null;
            if (wrapper) {
              if (!callees.has(wrapper)) {
                callees.add(wrapper);
                grew = true;
              }
            } else {
              unread.push({ line, text: arg.getText(sf).slice(0, 80) });
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return { names, unread };
}

/** Each name over the limit, as one line that names where it is held and its length. */
function overLimit(entries) {
  return entries.filter((e) => e.name.length > LIMIT).map((e) => `${e.where}: "${e.name}" is ${e.name.length} characters`);
}

function specFiles(dir) {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".spec.mjs"))
    .map((name) => join(dir, name));
}

test("the reader of a spec file finds a literal, a registry entry and a wrapper's callers, in the file or a helper module, and reports what it cannot read (red case)", () => {
  const source = [
    'const step = (name, fn) => recorder.step(name, fn);',
    'async function asLead(title, fn) { await step(title, fn); }',
    `await step("${"a".repeat(LIMIT + 1)}", async () => {});`,
    "await step(STEPS.demo[0], async () => {});",
    `await asLead("${"b".repeat(LIMIT)}", async () => {});`,
    "await step(`made ${'of'} parts`, async () => {});",
    "await step(STEPS.demo[7], async () => {});",
    "await step(someName, async () => {});",
    'const words = `step(s) are only words here`;',
    'import { stepAs } from "./made-up-helpers.mjs";',
    'import { stepLater } from "./elsewhere.mjs";',
    'import { createStepRecorder } from "./made-up-helpers.mjs";',
    `await stepAs("${"d".repeat(LIMIT + 2)}", async () => {});`,
    'await stepLater("a step a helper of another module names", async () => {});',
    'await recorder["step"]("a step by another spelling", async () => {});',
    "const recorder = createStepRecorder({ t, page });",
  ].join("\n");
  // A made-up helper module that exports one function naming a step and one that does not.
  const helper = [
    "export async function stepAs(name, fn) { return recorder.step(name, fn); }",
    "export function createStepRecorder(options) { return options; }",
    "async function notExported(title, fn) { return recorder.step(title, fn); }",
  ].join("\n");
  const helpers = new Map([[resolve("made-up-helpers.mjs"), stepHelpersIn(helper, "made-up-helpers.mjs")]]);
  assert.deepEqual([...helpers.values()].map((set) => [...set]), [["stepAs"]], "an exported wrapper is read, an unexported one is not");
  const { names, unread } = stepNamesIn(source, resolve("demo.spec.mjs"), { demo: ["c".repeat(LIMIT + 5)] }, helpers);
  assert.deepEqual(
    names.map((n) => [n.name.length, n.line]),
    [
      [LIMIT + 1, 3],
      [LIMIT + 5, 4],
      [LIMIT, 5],
      [LIMIT + 2, 13],
    ],
    "a literal, a registry entry, a wrapper in the file and a wrapper imported from a helper module are each read",
  );
  assert.deepEqual(
    unread.map((u) => [u.line, u.text]),
    [
      [6, "`made ${'of'} parts`"],
      [7, "STEPS.demo[7]"],
      [8, "someName"],
      [14, "stepLater(…), imported from ./elsewhere.mjs,"],
      [15, 'recorder["step"](…)'],
    ],
    "a template with parts, an index the registry lacks, a name from nowhere, a helper this cannot read and another spelling are each reported",
  );
  const over = overLimit(names.map((n) => ({ ...n, where: `demo.spec.mjs:${n.line}` })));
  assert.deepEqual(over, [
    `demo.spec.mjs:3: "${"a".repeat(LIMIT + 1)}" is ${LIMIT + 1} characters`,
    `demo.spec.mjs:4: "${"c".repeat(LIMIT + 5)}" is ${LIMIT + 5} characters`,
    `demo.spec.mjs:13: "${"d".repeat(LIMIT + 2)}" is ${LIMIT + 2} characters`,
  ]);
});

test(`every step name of both browser suites is at most ${LIMIT} characters, and every step's name can be read`, async () => {
  const entries = [];
  for (const [spec, list] of Object.entries(STEPS)) {
    list.forEach((name, at) => entries.push({ name, where: `scripts/e2e/emulators/steps.mjs STEPS.${spec}[${at}]` }));
  }
  const fixtures = readdirSync(FIXTURES_DIR).filter((name) => name.endsWith(".mjs") && name !== "core.mjs");
  assert.ok(fixtures.length > 0, "no fixture module was found");
  const unread = [];
  for (const name of fixtures) {
    const mod = await import(pathToFileURL(join(FIXTURES_DIR, name)).href);
    const list = mod.SPEC?.steps;
    if (!Array.isArray(list) || list.some((step) => typeof step !== "string")) {
      unread.push(`scripts/e2e-fixtures/${name}: SPEC.steps is not a list of names`);
      continue;
    }
    list.forEach((step, at) => entries.push({ name: step, where: `scripts/e2e-fixtures/${name} SPEC.steps[${at}]` }));
  }
  const files = [...specFiles(SPECS_DIR), ...specFiles(EMULATOR_SPECS_DIR)];
  assert.ok(files.length > 0, "no spec file was found");
  let calls = 0;
  const helpers = new Map();
  for (const dir of HELPER_DIRS) {
    for (const name of readdirSync(dir).filter((entry) => entry.endsWith(".mjs"))) {
      const path = join(dir, name);
      helpers.set(path, stepHelpersIn(readFileSync(path, "utf8"), path));
    }
  }
  assert.ok(helpers.size > 0, "no helper module was found");
  for (const file of files) {
    const found = stepNamesIn(readFileSync(file, "utf8"), file, STEPS, helpers);
    calls += found.names.length;
    for (const n of found.names) entries.push({ name: n.name, where: `${rel(file)}:${n.line}` });
    for (const u of found.unread) unread.push(`${rel(file)}:${u.line}: a step named by ${u.text} cannot be read`);
  }
  assert.ok(calls > 0, "no spec file runs a step this reader can see");
  assert.deepEqual(unread, [], "a step whose name this cannot read is reported, not skipped");
  assert.deepEqual(overLimit(entries), [], `a step's name is ${LIMIT} characters at most: shorten it everywhere it is held`);
});
