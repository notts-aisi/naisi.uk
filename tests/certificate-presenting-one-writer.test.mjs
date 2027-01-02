/**
 * A PERSON'S PRESENTING RECORD HAS ONE WRITER A FIELD, AND ITS LINE OF WHY
 * GOES NOWHERE (`src/lib/courses/certificateRule/presenting.ts` and
 * `presentingWrite.ts`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The line of why is one line, in the person's own words, of why they cannot
 * present in person at the occasion: it may hold a reason about health. It is
 * read by the person, the course's standing leads and admins, and deleted
 * when the course closes, or at once when they go back to the first way or
 * presenting is switched off. So, by walking every file under `src`:
 *
 *  1. EACH FIELD OF THE RECORD HAS ITS WRITERS, read from the writers' own
 *     code (every object a transaction sets or updates): a registry of field
 *     to writers, with a reason each, checked both ways, with a red case.
 *  2. WHO TOUCHES THE RECORD: every file that names its kind or builds its
 *     id is in a registry with a reason, both ways; the writers are called
 *     from nowhere yet (no route and no page), both ways; and `whyHeld`, the
 *     mark a line is kept by, is named in the record's two files alone.
 *  3. THE LINE OF WHY IS NAMED IN NO EMAIL, LOG, AUDIT, EXPORT OR FUNDER'S
 *     MODULE: every file that imports the record's modules is in a registry
 *     with a reason, none of them is one of those, and none of those names
 *     the record, its kind, its id or `whyHeld`.
 *
 * Each with a red case.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const HOME = "lib/courses/certificateRule/";
const RECORD = `${HOME}presenting.ts`;
const WRITERS = `${HOME}presentingWrite.ts`;
const FILES = new Map([...walkSource(SRC)].map((file) => [relative(SRC, file).split(sep).join("/"), readFileSync(file, "utf8")]));

/** Each way a found set and a registry differ, in words. */
function differences(found, registry, what) {
  const problems = [];
  for (const path of found) if (!(path in registry)) problems.push(`${path} ${what} and is not in the registry`);
  for (const path of Object.keys(registry)) if (!found.includes(path)) problems.push(`${path} is in the registry and no longer ${what}`);
  for (const [path, why] of Object.entries(registry)) if (typeof why !== "string" || why.trim().length < 30) problems.push(`${path} has no reason`);
  return problems;
}

// ---------------------------------------------------------------------------
// 1. Each field has its writers
// ---------------------------------------------------------------------------

/**
 * Every field each top-level function of a module writes: the keys of each
 * object a transaction or a batch sets or updates (`tx.set(ref, { … })`,
 * `tx.update(ref, { … })`), as `field -> [functions]`, sorted.
 */
function fieldWriters(text) {
  const source = ts.createSourceFile("module.ts", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out = {};
  const visit = (node, fn) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ["set", "update"].includes(node.expression.name.text) &&
      ts.isIdentifier(node.expression.expression) &&
      ["tx", "batch"].includes(node.expression.expression.text)
    ) {
      const data = node.arguments[1];
      if (data && ts.isObjectLiteralExpression(data)) {
        for (const property of data.properties) {
          const name = property.name && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) ? property.name.text : `(unread: ${property.getText(source)})`;
          (out[name] ??= new Set()).add(fn);
        }
      } else if (data) {
        (out[`(unread: ${data.getText(source)})`] ??= new Set()).add(fn);
      }
    }
    ts.forEachChild(node, (child) => visit(child, fn));
  };
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) visit(statement, statement.name.text);
    else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) visit(declaration, declaration.name.getText(source));
    }
  }
  return Object.fromEntries(Object.entries(out).map(([field, fns]) => [field, [...fns].sort()]));
}

/** Each field of the record, the functions that write it, and why. Checked both ways. */
const FIELD_WRITERS = {
  kind: { by: ["writePresentedIn", "writePresentingChoiceIn"], why: "either writer may make the record, so each stamps its kind" },
  runId: { by: ["writePresentedIn", "writePresentingChoiceIn"], why: "either writer may make the record, so each stores its run, a part of its id" },
  uid: { by: ["writePresentedIn", "writePresentingChoiceIn"], why: "either writer may make the record, so each stores the person, whom the account deletion finds it by" },
  chose: { by: ["writePresentingChoiceIn"], why: "the way the person said they would present: theirs alone to say" },
  choseAt: { by: ["writePresentingChoiceIn"], why: "when the person said it, stamped by the same write" },
  why: { by: ["readLinesOfWhyIn", "writePresentingChoiceIn"], why: "the person's own line, written by their choice; deleted by their going back to the first way or by the deleter" },
  whyHeld: { by: ["readLinesOfWhyIn", "writePresentingChoiceIn"], why: "the mark that a line is kept, written with the line and cleared with it" },
  presented: { by: ["writePresentedIn"], why: "the way a lead or an admin recorded that the person presented, or null after an undo" },
  presentedAt: { by: ["writePresentedIn"], why: "when it was recorded, stamped by the same write" },
  byUid: { by: ["writePresentedIn"], why: "who recorded it, top-level so the account deletion clears it by one equality" },
};

/** What is wrong between the fields a module writes and the registry, in words. */
function fieldProblems(written, registry) {
  const problems = [];
  for (const [field, fns] of Object.entries(written)) {
    if (!(field in registry)) problems.push(`${field} is written by ${fns.join(", ")} and is not in the registry`);
    else if (JSON.stringify(fns) !== JSON.stringify(registry[field].by)) problems.push(`${field} is written by ${fns.join(", ")}, and the registry says ${registry[field].by.join(", ")}`);
  }
  for (const field of Object.keys(registry)) if (!(field in written)) problems.push(`${field} is in the registry and nothing writes it`);
  for (const [field, { why }] of Object.entries(registry)) if (typeof why !== "string" || why.trim().length < 30) problems.push(`${field} has no reason`);
  return problems;
}

describe("1. each field of the record has its writers", () => {
  test("the writers' own code", () => {
    assert.deepEqual(fieldProblems(fieldWriters(FILES.get(WRITERS)), FIELD_WRITERS), []);
  });

  test("the record's normaliser reads no field the registry does not hold", () => {
    const body = FILES.get(RECORD).slice(FILES.get(RECORD).indexOf("export function normalizePresenting("));
    const read = [...new Set([...stripSource(body.slice(0, body.indexOf("\n}\n"))).matchAll(/\bdata\.(\w+)/g)].map((m) => m[1]))];
    assert.deepEqual(read.filter((field) => !(field in FIELD_WRITERS)), []);
  });

  test("red: a second writer of a field, a field nobody registered, and a write the scan cannot read, are found", () => {
    const stray = `${FILES.get(WRITERS)}
export async function stray(tx, ref) { tx.update(ref, { presented: "recorded", note: "x" }); }
export async function opaque(tx, ref, patch) { tx.set(ref, patch); }`;
    const problems = fieldProblems(fieldWriters(stray), FIELD_WRITERS);
    assert.ok(problems.includes("presented is written by stray, writePresentedIn, and the registry says writePresentedIn"), problems.join("\n"));
    assert.ok(problems.includes("note is written by stray and is not in the registry"));
    assert.ok(problems.includes("(unread: patch) is written by opaque and is not in the registry"));
    const gone = { ...FIELD_WRITERS, reason: { by: ["nobody"], why: "a field that nothing writes any more, for the red case" } };
    assert.ok(fieldProblems(fieldWriters(FILES.get(WRITERS)), gone).includes("reason is in the registry and nothing writes it"));
  });
});

// ---------------------------------------------------------------------------
// 2. Who touches the record
// ---------------------------------------------------------------------------

/** Whether a file's code names the record's kind, or builds its id. */
const touchesRecord = (source) => {
  const code = stripSource(source, { keepStrings: true });
  return /\bPRESENTING_KIND\b|\bpresentingId\(|["'`]intake-presenting["'`]/.test(code);
};

/** Whether a file imports the record's writers. */
const importsWriters = (path, source) => {
  const code = stripSource(source, { keepStrings: true });
  return path.startsWith(HOME) ? /from\s+["']\.\/presentingWrite["']/.test(code) : /from\s+["'][^"']*certificateRule\/presentingWrite["']/.test(code);
};

const TOUCHES_RECORD = {
  [RECORD]: "the record's model: its kind, its id and its normaliser",
  [WRITERS]: "the writers of the record and the deleter of lines of why, the only code that writes it",
  [`${HOME}read.ts`]: "the readers of where people stand read the records, by the run or by address, and hand on the way chosen and recorded alone",
};

/** Who calls the writers, and why. Checked both ways: nobody yet (no route, no page). */
const CALLS_WRITERS = {};

describe("2. who touches the record", () => {
  test("the tree: every file that names the record's kind or builds its id", () => {
    const touching = [...FILES].filter(([, source]) => touchesRecord(source)).map(([path]) => path).sort();
    assert.deepEqual(differences(touching, TOUCHES_RECORD, "touches the record"), []);
  });

  test("the tree: the writers are called from nowhere yet", () => {
    const calling = [...FILES].filter(([path, source]) => path !== WRITERS && importsWriters(path, source)).map(([path]) => path).sort();
    assert.deepEqual(differences(calling, CALLS_WRITERS, "calls the record's writers"), []);
  });

  test("the tree: the mark a line is kept by is named in the record's two files alone", () => {
    const naming = [...FILES].filter(([, source]) => /\bwhyHeld\b/.test(stripSource(source, { keepStrings: true }))).map(([path]) => path).sort();
    assert.deepEqual(naming, [RECORD, WRITERS].sort());
  });

  test("red: a route writing the record, and a file naming its kind, are found", () => {
    assert.equal(touchesRecord('tx.set(db.collection("courseFinishing").doc(`${runId}__${uid}__presenting`), { kind: "intake-presenting" });'), true);
    assert.equal(touchesRecord("// presentingId( in a comment\nconst a = 1;"), false);
    assert.equal(importsWriters("app/api/somewhere/route.ts", 'import { writePresentedIn } from "@/lib/courses/certificateRule/presentingWrite";'), true);
    assert.deepEqual(differences(["app/api/somewhere/route.ts"], CALLS_WRITERS, "calls the record's writers"), ["app/api/somewhere/route.ts calls the record's writers and is not in the registry"]);
  });
});

// ---------------------------------------------------------------------------
// 3. The line of why goes nowhere
// ---------------------------------------------------------------------------

/** The kinds of module a line of why must never reach: emails, logs, audits, exports, the funder's file, push, outside models, Slack. */
const OUTLETS = [
  /^emails\//,
  /^lib\/email\//,
  /^lib\/logging\//,
  /^lib\/push\//,
  /^lib\/ai\//,
  /kairos/i,
  /audit/i,
  /export/i,
  /csv/i,
  /worklog/i,
  /emailSends/,
  /slack/i,
];
const isOutlet = (path) => OUTLETS.some((pattern) => pattern.test(path));

/** Whether a file imports the record's model or its writers. */
const importsRecord = (path, source) => {
  const code = stripSource(source, { keepStrings: true });
  return path.startsWith(HOME) ? /from\s+["']\.\/presenting(?:Write)?["']/.test(code) : /from\s+["'][^"']*certificateRule\/presenting(?:Write)?["']/.test(code);
};

/** Whether a file names the record in its code: its kind, its id, its normaliser or the mark a line is kept by. */
const namesRecord = (source) => touchesRecord(source) || /\bnormalizePresenting\b|\bwhyHeld\b|\breadLinesOfWhyIn\b/.test(stripSource(source, { keepStrings: true }));

const IMPORTS_RECORD = {
  [WRITERS]: "the writers, which import the record's model",
  [`${HOME}read.ts`]: "the readers, which read the records and hand the standing the way chosen and recorded, never the line",
  [`${HOME}standing.ts`]: "where somebody stands: the type of a way, and nothing of the record",
  [`${HOME}words.ts`]: "the words: the type of a way, for the ways' words, and nothing of the record",
};

describe("3. the line of why is named in no email, log, audit, export or funder's module", () => {
  test("the tree: every importer of the record's modules is registered, both ways, and none is such a module", () => {
    const importing = [...FILES].filter(([path, source]) => path !== RECORD && importsRecord(path, source)).map(([path]) => path).sort();
    assert.deepEqual(differences(importing, IMPORTS_RECORD, "imports the record's modules"), []);
    assert.deepEqual(Object.keys(IMPORTS_RECORD).filter(isOutlet), []);
  });

  test("the tree: no email, log, audit, export or funder's module names the record", () => {
    const outlets = [...FILES].filter(([path]) => isOutlet(path));
    assert.ok(outlets.length > 20, `only ${outlets.length} such modules were found: the patterns no longer match the tree`);
    assert.deepEqual(outlets.filter(([path, source]) => importsRecord(path, source) || namesRecord(source)).map(([path]) => path), []);
  });

  test("red: an email naming the line's mark, and an export importing the record, are found", () => {
    assert.equal(isOutlet("lib/email/presentingEmail.ts"), true);
    assert.equal(isOutlet("lib/kairos/file.ts"), true);
    assert.equal(isOutlet("lib/firestore/courseAudit.ts"), true);
    assert.equal(isOutlet("lib/courses/certificateRule/read.ts"), false);
    assert.equal(namesRecord("const lines = records.filter((r) => r.whyHeld);"), true);
    assert.equal(importsRecord("lib/surveys/exportTable.ts", 'import { normalizePresenting } from "@/lib/courses/certificateRule/presenting";'), true);
    assert.equal(importsRecord("lib/applications/status/x.ts", 'import { a } from "./presenting";'), false, "another module of the same name is not this one");
  });
});
