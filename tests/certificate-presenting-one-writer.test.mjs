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
 *     code (every object set, updated or created through any receiver, in a
 *     function, a variable or a class's method): a registry of field to
 *     writers, with a reason each, checked both ways, with a red case. And
 *     every function elsewhere under `src` that names the record's
 *     collection and writes a field of the record's: one that stamps another
 *     kind in the same object is in a registry of the collection's other
 *     kinds, and one that does not (the account's deletion clearing
 *     `byUid`) is named beside that field, both ways. A write such a function
 *     makes that the scan cannot read (data in a variable, a spread, a call)
 *     is reported, and each is in a registry with a reason, both ways; a
 *     Map's `set` is no write.
 *  2. WHO TOUCHES THE RECORD: every file that names its kind or builds its
 *     id (by `presentingId` or by hand, `…__presenting`) is in a registry
 *     with a reason, both ways; the writers are called from nowhere yet (no
 *     route and no page), both ways; and `whyHeld`, the mark a line is kept
 *     by, is named in the record's two files alone.
 *  3. THE LINE OF WHY IS NAMED IN NO EMAIL, LOG, AUDIT, EXPORT OR FUNDER'S
 *     MODULE: every file that imports the record's modules is in a registry
 *     with a reason, none of them is one of those, and none of those names
 *     the record, its kind, its id or `whyHeld`.
 *  4. THE LINE OF WHY IS READ BY THE ONE NORMALISER: in every file that
 *     imports the record's modules, touches the record or names its
 *     collection, each function that reads a field called `why` (`x.why`,
 *     `x?.why`, `x["why"]`, or `{ why }` destructured) is in a registry with
 *     a reason, both ways: the normaliser of the stored line, and the write
 *     path's three (the person's body, its writer, the deleter).
 *  5. NO SCRIPT REACHES THE RECORD: no file under `scripts/` names the
 *     record, imports its modules, or reads a field called `why` in a file
 *     that names its collection.
 *
 * Each with a red case.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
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

/** A file's code with its strings kept (`stripSource`), read once per text. */
const STRIPPED = new Map();
const codeOf = (text) => {
  if (!STRIPPED.has(text)) STRIPPED.set(text, stripSource(text, { keepStrings: true }));
  return STRIPPED.get(text);
};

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

/** A module's syntax tree. */
const parse = (text, path = "module.ts") => ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

/** Each top-level unit of a module and its name: a function, a variable, a class's member, or "(top level)" for any other statement. */
function unitsOf(source) {
  const out = [];
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) out.push([statement.name.text, statement]);
    else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) out.push([declaration.name.getText(source), declaration]);
    } else if (ts.isClassDeclaration(statement)) {
      for (const member of statement.members) out.push([`${statement.name?.text ?? "(class)"}.${member.name?.getText(source) ?? "(member)"}`, member]);
    } else out.push(["(top level)", statement]);
  }
  return out;
}

/**
 * The data of a write, through any receiver: `x.set(ref, data)`,
 * `x.update(ref, data)`, `x.create(ref, data)` for a transaction or a batch of
 * any name, and `ref.set(data)`, `ref.update(data)`, `ref.create(data)` for a
 * document's own write (an object first is the data). Null for a call that is
 * not one.
 */
function writeData(node) {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || !["set", "update", "create"].includes(node.expression.name.text)) return null;
  const [first, second] = node.arguments;
  if (!first) return null;
  return ts.isObjectLiteralExpression(first) || !second ? first : second;
}

/** The keys of a written object, or the one `(unread: …)` the scan cannot read. */
function keysOf(data, source) {
  if (!ts.isObjectLiteralExpression(data)) return [`(unread: ${data.getText(source)})`];
  return data.properties.map((property) => (property.name && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) ? property.name.text : `(unread: ${property.getText(source)})`));
}

/**
 * Every field each top-level unit of a module writes: the keys of each object
 * it sets, updates or creates through any receiver (`writeData`), as
 * `field -> [units]`, sorted.
 */
function fieldWriters(text) {
  const source = parse(text);
  const out = {};
  for (const [unit, node] of unitsOf(source)) {
    const visit = (child) => {
      const data = writeData(child);
      if (data) for (const key of keysOf(data, source)) (out[key] ??= new Set()).add(unit);
      ts.forEachChild(child, visit);
    };
    visit(node);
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
  byUid: {
    by: ["writePresentedIn"],
    why: "who recorded it, top-level so the account deletion clears it by one equality",
    elsewhere: {
      "lib/firestore/accountDeletion.ts#clearCourseFinishing":
        "the account's deletion writes byUid too: null on every document of the collection that account recorded, a presenting record among them, keeping the way recorded",
    },
  },
};

/**
 * Functions elsewhere that name the record's collection and write a field of
 * the same name as one of the record's, on a document of ANOTHER kind: each
 * stamps that kind in the same object. Checked both ways.
 */
const OTHER_KINDS = {
  "lib/applications/handover/finishingAct.ts#setFinishRule": "the combined form's rule, stamped kind \"rule\": its kind and its run",
  "lib/applications/handover/finishingAct.ts#decideFinished": "a lead's decision about who finished, stamped kind \"person\": its kind, run, person and who decided",
  "lib/courses/certificateRule/write.ts#writeIntakeRuleIn": "an intake's certificate rule, stamped kind INTAKE_RULE_KIND: its kind (the rest is spread from the one builder)",
};

/**
 * Writes the scan cannot read (data held in a variable, spread in or made by
 * a call), by functions that name the record's collection, in objects that
 * stamp no other kind: each function, exactly what it writes that way, and
 * why none of it is a field of the record. Checked both ways.
 */
const UNREAD_WRITES = {
  "lib/firestore/courseDeletion.ts#destroyRunCascade": {
    writes: ["(unread: ...PASS_LEASE_RELEASED)", "(unread: ...auditIncrements(totals))", "(unread: PASS_LEASE_RELEASED)"],
    why: "the destroy's own record of the destroy (courseDeletions): its counts and the lease it holds, never a document of this collection or a field of the record",
  },
};

/** Whether a unit's own code names the record's collection. */
const namesCollection = (text) => /\bFINISHING_COLLECTION\b|["'`]courseFinishing["'`]/.test(codeOf(text));

/** The names a unit declares as a Map or a WeakMap (`const rows = new Map()`): their `set` keeps a value and writes nothing. */
function mapsIn(node) {
  const out = new Set();
  const visit = (child) => {
    if (ts.isVariableDeclaration(child) && ts.isIdentifier(child.name) && child.initializer && ts.isNewExpression(child.initializer) && /^(Weak)?Map$/.test(child.initializer.expression.getText())) out.add(child.name.text);
    ts.forEachChild(child, visit);
  };
  visit(node);
  return out;
}

/**
 * Every write of a field of the record's, by a unit that names its collection,
 * in the files given (the record's writers left out): `{ "path#unit": { fields,
 * stamps, unread } }`, where `stamps` is the kind each such object stamps, or
 * null, and `unread` is each write the scan cannot read in an object that
 * stamps no other kind, reported rather than skipped.
 */
function collectionWrites(files) {
  const out = {};
  for (const [path, text] of files) {
    if (path === WRITERS || !/\.(ts|tsx)$/.test(path)) continue;
    const source = parse(text, path);
    for (const [unit, node] of unitsOf(source)) {
      if (!namesCollection(node.getText(source))) continue;
      const maps = mapsIn(node);
      const visit = (child) => {
        const data = writeData(child);
        const onMap = data && ts.isIdentifier(child.expression.expression) && maps.has(child.expression.expression.text);
        if (data && !onMap) {
          const all = keysOf(data, source);
          const keys = all.filter((key) => key in FIELD_WRITERS);
          const kind = ts.isObjectLiteralExpression(data) ? data.properties.find((property) => property.name?.getText(source) === "kind") : undefined;
          const stamp = kind && ts.isPropertyAssignment(kind) ? kind.initializer.getText(source) : null;
          const unread = stamp !== null && !/PRESENTING_KIND|intake-presenting/.test(stamp) ? [] : all.filter((key) => key.startsWith("(unread: "));
          if (keys.length > 0 || unread.length > 0) {
            const entry = (out[`${path}#${unit}`] ??= { fields: new Set(), stamps: [], unread: new Set() });
            for (const key of unread) entry.unread.add(key);
            if (keys.length > 0) {
              for (const key of keys) entry.fields.add(key);
              entry.stamps.push(stamp);
            }
          }
        }
        ts.forEachChild(child, visit);
      };
      visit(node);
    }
  }
  return out;
}

/** What is wrong between the collection's other writers and the two registries, in words. */
function elsewhereProblems(writes) {
  const problems = [];
  const named = new Map();
  for (const [field, { elsewhere = {} }] of Object.entries(FIELD_WRITERS)) {
    for (const [where, why] of Object.entries(elsewhere)) {
      (named.get(where) ?? named.set(where, new Set()).get(where)).add(field);
      if (typeof why !== "string" || why.trim().length < 30) problems.push(`${where} writes ${field} with no reason`);
    }
  }
  for (const [where, { unread }] of Object.entries(writes)) {
    for (const key of [...unread].sort()) if (!UNREAD_WRITES[where]?.writes.includes(key)) problems.push(`${where} writes ${key}, which the scan cannot read, and is not in the registry of unread writes`);
  }
  for (const [where, { writes: listed, why }] of Object.entries(UNREAD_WRITES)) {
    for (const key of listed) if (!writes[where]?.unread.has(key)) problems.push(`${where} is in the registry of unread writes for ${key} and no longer writes it`);
    if (typeof why !== "string" || why.trim().length < 30) problems.push(`${where} has no reason`);
  }
  for (const [where, { fields, stamps }] of Object.entries(writes)) {
    if (stamps.length === 0) continue;
    const another = stamps.every((stamp) => stamp !== null && !/PRESENTING_KIND|intake-presenting/.test(stamp));
    if (another) {
      if (!(where in OTHER_KINDS)) problems.push(`${where} writes ${[...fields].sort().join(", ")} on another kind and is not in the registry of other kinds`);
      continue;
    }
    for (const field of [...fields].sort()) if (!named.get(where)?.has(field)) problems.push(`${where} writes ${field} and is not named beside it`);
  }
  for (const [where, fields] of named) {
    for (const field of fields) if (!writes[where]?.fields.has(field)) problems.push(`${where} is named beside ${field} and no longer writes it`);
  }
  for (const [where, why] of Object.entries(OTHER_KINDS)) {
    if (!(where in writes)) problems.push(`${where} is in the registry of other kinds and no longer writes into the collection`);
    if (typeof why !== "string" || why.trim().length < 30) problems.push(`${where} has no reason`);
  }
  return problems;
}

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

  test("red: a write through a receiver of another name, a document's own write, and a class's method, are found", () => {
    const stray = `${FILES.get(WRITERS)}
export async function renamed(transaction, ref) { transaction.set(ref, { presented: "recorded" }, { merge: true }); }
export const viaRef = async (ref) => { await ref.update({ byUid: "somebody" }); };
class Recorder { save(ref) { return ref.set({ chose: "recorded" }, { merge: true }); } }`;
    const problems = fieldProblems(fieldWriters(stray), FIELD_WRITERS);
    assert.ok(problems.includes("presented is written by renamed, writePresentedIn, and the registry says writePresentedIn"), problems.join("\n"));
    assert.ok(problems.includes("byUid is written by viaRef, writePresentedIn, and the registry says writePresentedIn"), problems.join("\n"));
    assert.ok(problems.includes("chose is written by Recorder.save, writePresentingChoiceIn, and the registry says writePresentingChoiceIn"), problems.join("\n"));
  });

  test("the tree: every function elsewhere that names the collection and writes a field of the record's is registered, both ways", () => {
    const writes = collectionWrites(FILES);
    assert.deepEqual(elsewhereProblems(writes), []);
    assert.deepEqual([...writes["lib/firestore/accountDeletion.ts#clearCourseFinishing"].fields], ["byUid"], "the account's deletion writes byUid, and no other field of the record");
  });

  test("red: the account's deletion left unnamed, a new writer of the record's field, and one stamping the record's own kind, are found", () => {
    const writes = collectionWrites(FILES);
    const saved = FIELD_WRITERS.byUid.elsewhere;
    try {
      FIELD_WRITERS.byUid.elsewhere = {};
      assert.deepEqual(elsewhereProblems(writes), ["lib/firestore/accountDeletion.ts#clearCourseFinishing writes byUid and is not named beside it"]);
    } finally {
      FIELD_WRITERS.byUid.elsewhere = saved;
    }
    const stray = new Map([
      ["lib/courses/somewhere/tidy.ts", 'export async function tidy(db) { const rows = db.collection(FINISHING_COLLECTION); for (const doc of (await rows.get()).docs) await doc.ref.update({ presented: null }); }'],
      ["lib/courses/somewhere/mint.ts", 'export async function mint(db, id) { await db.collection("courseFinishing").doc(id).set({ kind: PRESENTING_KIND, chose: "recorded" }); }'],
      ["lib/courses/somewhere/rule.ts", 'export async function rule(db, id) { await db.collection(FINISHING_COLLECTION).doc(id).set({ kind: "rule", runId: id }); }'],
    ]);
    assert.deepEqual(elsewhereProblems({ ...writes, ...collectionWrites(stray) }).sort(), [
      "lib/courses/somewhere/mint.ts#mint writes chose and is not named beside it",
      "lib/courses/somewhere/mint.ts#mint writes kind and is not named beside it",
      "lib/courses/somewhere/rule.ts#rule writes kind, runId on another kind and is not in the registry of other kinds",
      "lib/courses/somewhere/tidy.ts#tidy writes presented and is not named beside it",
    ]);
    const without = { ...writes };
    delete without["lib/firestore/accountDeletion.ts#clearCourseFinishing"];
    assert.deepEqual(elsewhereProblems(without), ["lib/firestore/accountDeletion.ts#clearCourseFinishing is named beside byUid and no longer writes it"]);
  });

  test("red: a write the scan cannot read, by a function that names the collection, is reported, even beside the record's own kind; a Map's set is not; a registered one gone is found", () => {
    const writes = collectionWrites(FILES);
    const stray = new Map([
      ["lib/courses/somewhere/patch.ts", "export async function patch(tx, db, id, change) { tx.update(db.collection(FINISHING_COLLECTION).doc(id), change); }"],
      ["lib/courses/somewhere/spread.ts", 'export async function spread(db, id, more) { await db.collection("courseFinishing").doc(id).set({ ...more, at: 1 }); }'],
      ["lib/courses/somewhere/minted.ts", "export async function minted(db, id, rest) { await db.collection(FINISHING_COLLECTION).doc(id).set({ kind: PRESENTING_KIND, ...rest }); }"],
      ["lib/courses/somewhere/keep.ts", "export async function keep(db) { const rows = new Map(); for (const doc of (await db.collection(FINISHING_COLLECTION).get()).docs) rows.set(doc.id, doc.data()); return rows; }"],
    ]);
    assert.deepEqual(elsewhereProblems({ ...writes, ...collectionWrites(stray) }).sort(), [
      "lib/courses/somewhere/minted.ts#minted writes (unread: ...rest), which the scan cannot read, and is not in the registry of unread writes",
      "lib/courses/somewhere/minted.ts#minted writes kind and is not named beside it",
      "lib/courses/somewhere/patch.ts#patch writes (unread: change), which the scan cannot read, and is not in the registry of unread writes",
      "lib/courses/somewhere/spread.ts#spread writes (unread: ...more), which the scan cannot read, and is not in the registry of unread writes",
    ]);
    const without = { ...writes };
    delete without["lib/firestore/courseDeletion.ts#destroyRunCascade"];
    assert.deepEqual(elsewhereProblems(without).sort(), UNREAD_WRITES["lib/firestore/courseDeletion.ts#destroyRunCascade"].writes.map((key) => `lib/firestore/courseDeletion.ts#destroyRunCascade is in the registry of unread writes for ${key} and no longer writes it`).sort());
  });
});

// ---------------------------------------------------------------------------
// 2. Who touches the record
// ---------------------------------------------------------------------------

/** Whether a file's code names the record's kind, or builds its id: by `presentingId`, or by hand with the id's end in a string (`…__presenting`). */
const touchesRecord = (source) => {
  const code = codeOf(source);
  return /\bPRESENTING_KIND\b|\bpresentingId\(|["'`]intake-presenting["'`]|__presenting\b/.test(code);
};

/** Whether a file imports the record's writers. */
const importsWriters = (path, source) => {
  const code = codeOf(source);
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
    const naming = [...FILES].filter(([, source]) => /\bwhyHeld\b/.test(codeOf(source))).map(([path]) => path).sort();
    assert.deepEqual(naming, [RECORD, WRITERS].sort());
  });

  test("red: a route writing the record, and a file naming its kind, are found", () => {
    assert.equal(touchesRecord('tx.set(db.collection("courseFinishing").doc(`${runId}__${uid}__presenting`), { kind: "intake-presenting" });'), true);
    assert.equal(touchesRecord('db.collection("courseFinishing").doc(`${runId}__${uid}__presenting`).update({ presented: null });'), true, "an id built by hand, with no kind named");
    assert.equal(touchesRecord('const id = runId + "__" + uid + "__presenting";'), true, "an id joined by hand");
    assert.equal(touchesRecord("// presentingId( in a comment\nconst a = 1;"), false);
    assert.equal(touchesRecord("// an id ending __presenting, in a comment\nconst a = 1;"), false);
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
  const code = codeOf(source);
  return path.startsWith(HOME) ? /from\s+["']\.\/presenting(?:Write)?["']/.test(code) : /from\s+["'][^"']*certificateRule\/presenting(?:Write)?["']/.test(code);
};

/** Whether a file names the record in its code: its kind, its id, its normaliser or the mark a line is kept by. */
const namesRecord = (source) => touchesRecord(source) || /\bnormalizePresenting\b|\bwhyHeld\b|\breadLinesOfWhyIn\b/.test(codeOf(source));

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

// ---------------------------------------------------------------------------
// 4. The line of why is read by the one normaliser
// ---------------------------------------------------------------------------

/** Each unit of a module that reads a field called `why`: `x.why`, `x?.why`, `x["why"]`, or `{ why }` (or `{ why: alias }`) destructured. */
function whyReaders(text, path = "module.ts") {
  const source = parse(text, path);
  const out = new Set();
  for (const [unit, node] of unitsOf(source)) {
    const visit = (child) => {
      const reads =
        (ts.isPropertyAccessExpression(child) && child.name.text === "why" && !(ts.isBinaryExpression(child.parent) && child.parent.left === child && child.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken)) ||
        (ts.isElementAccessExpression(child) && ts.isStringLiteralLike(child.argumentExpression) && child.argumentExpression.text === "why") ||
        (ts.isBindingElement(child) && ts.isObjectBindingPattern(child.parent) && (child.propertyName ?? child.name).getText(source) === "why");
      if (reads) out.add(unit);
      ts.forEachChild(child, visit);
    };
    visit(node);
  }
  return [...out].sort();
}

/** Whether a file is read for the line: it imports the record's modules, touches the record, or names its collection. */
const inReach = (path, source) => path === RECORD || path === WRITERS || importsRecord(path, source) || touchesRecord(source) || namesCollection(source);

/** Each unit that reads a field called `why` in those files, and why it may. Checked both ways. */
const READS_WHY = {
  [`${RECORD}#normalizePresenting`]: "THE ONE NORMALISER of the stored line: read only beside a way that asks for one, through the cleaner",
  [`${RECORD}#parsePresentingChoice`]: "the person's own body, cleaned and checked before it is written: never a stored line",
  [`${WRITERS}#writePresentingChoiceIn`]: "takes the parsed line to write it, and answers the ways alone",
  [`${WRITERS}#readLinesOfWhyIn`]: "reads whether a record keeps a line, only to empty it; answers a count, never the line",
};

/** Every unit that reads `why` in the files given, as `path#unit`, sorted. */
const whyReadsIn = (files) => [...files].filter(([path, source]) => /\.(ts|tsx)$/.test(path) && inReach(path, source)).flatMap(([path, source]) => whyReaders(source, path).map((unit) => `${path}#${unit}`)).sort();

describe("4. the line of why is read by the one normaliser", () => {
  test("the tree: every reader of a field called why, in every file that reaches the record, is registered, both ways", () => {
    const reach = [...FILES].filter(([path, source]) => inReach(path, source)).length;
    assert.ok(reach >= 8, `only ${reach} files reach the record: the scan no longer finds them`);
    assert.deepEqual(differences(whyReadsIn(FILES), READS_WHY, "reads a field called why"), []);
  });

  test("red: a loader handing the line on, one destructuring it, one reading it by key, and a page reading it off a record, are found", () => {
    const stray = new Map([
      ["lib/courses/somewhere/load.ts", 'import { normalizePresenting } from "@/lib/courses/certificateRule/presenting";\nexport function load(id, data) { return normalizePresenting(id, data)?.why ?? ""; }'],
      ["lib/courses/somewhere/take.ts", 'import type { PresentingRecord } from "@/lib/courses/certificateRule/presenting";\nexport const take = (record: PresentingRecord) => { const { why } = record; return why; };'],
      ["lib/courses/somewhere/raw.ts", 'export async function raw(db, id) { const snap = await db.collection(FINISHING_COLLECTION).doc(id).get(); return snap.data()["why"]; }'],
      ["features/somewhere/Line.tsx", 'import type { PresentingRecord } from "@/lib/courses/certificateRule/presenting";\nexport function Line({ record }: { record: PresentingRecord }) { return <p>{record?.why}</p>; }'],
      ["lib/elsewhere/unrelated.ts", "export const unrelated = (result) => result.why;"],
    ]);
    assert.deepEqual(differences(whyReadsIn(new Map([...FILES, ...stray])), READS_WHY, "reads a field called why").sort(), [
      "features/somewhere/Line.tsx#Line reads a field called why and is not in the registry",
      "lib/courses/somewhere/load.ts#load reads a field called why and is not in the registry",
      "lib/courses/somewhere/raw.ts#raw reads a field called why and is not in the registry",
      "lib/courses/somewhere/take.ts#take reads a field called why and is not in the registry",
    ]);
    const gone = { ...READS_WHY, [`${RECORD}#gone`]: "a reader that no longer reads the line, for the red case" };
    assert.deepEqual(differences(whyReadsIn(FILES), gone, "reads a field called why"), [`${RECORD}#gone is in the registry and no longer reads a field called why`]);
  });
});

// ---------------------------------------------------------------------------
// 5. No script reaches the record
// ---------------------------------------------------------------------------

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts");

/** Every script under `scripts/`, the packages installed there left out. */
function* walkScripts(dir) {
  for (const entry of readdirSync(dir).sort()) {
    if (entry === "node_modules") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walkScripts(full);
    else if (/\.(mjs|cjs|js|ts)$/.test(entry)) yield full;
  }
}

/** Each script that reaches the record: it names the record, imports its modules, or reads a field called why in a file that names its collection. */
const scriptsReaching = (files) =>
  [...files]
    .filter(([path, source]) => /presenting|whyHeld|courseFinishing|FINISHING_COLLECTION/.test(source) && (namesRecord(source) || importsRecord(path, source) || (namesCollection(source) && whyReaders(source, path).length > 0)))
    .map(([path]) => path)
    .sort();

describe("5. no script reaches the record", () => {
  const scripts = new Map([...walkScripts(SCRIPTS)].map((file) => [relative(SCRIPTS, file).split(sep).join("/"), readFileSync(file, "utf8")]));

  test("the tree: no script names the record, imports its modules, or reads a line of why off its collection", () => {
    const naming = [...scripts.values()].filter((source) => /courseFinishing|FINISHING_COLLECTION/.test(source) && namesCollection(source)).length;
    assert.ok(naming >= 1, "no script names the collection: the walk no longer finds the scripts");
    assert.deepEqual(scriptsReaching(scripts), []);
  });

  test("red: a fixture writing a record by its id, and a script printing the line off the collection, are found; another why is not", () => {
    const stray = new Map([
      ["e2e-fixtures/presenters.mjs", "export async function seed(db, run, uid) { await db.doc(`courseFinishing/${run}__${uid}__presenting`).set({ chose: \"live-call\" }); }"],
      ["export-lines.mjs", 'const snap = await db.collection("courseFinishing").get();\nfor (const doc of snap.docs) console.log(doc.data().why);'],
      ["elsewhere.mjs", "export const reason = (result) => result.why;"],
    ]);
    assert.deepEqual(scriptsReaching(new Map([...scripts, ...stray])), ["e2e-fixtures/presenters.mjs", "export-lines.mjs"]);
  });
});
