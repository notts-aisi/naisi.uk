/**
 * EVERY STORE A RUN'S WEEKS KEEP ROWS IN IS IN THE WEEK EDITOR'S SAVE TABLE.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The rule this guards
 *
 * A Save from the week editor asks first whenever anything a person made in
 * the week would no longer be shown to them where it was
 * (`src/lib/courses/weekEdit/stillShown.ts`, `lostOnSave`). It can only ask
 * about rows it reads. `SAVE_STORES` there names every store a run's weeks
 * keep rows in: `read: true` for those keyed on ids inside a week, which the
 * Save reads for its question (`readSaveWork` in `counts.ts`), and
 * `read: false`, with why, for those a Save can never stop being shown. The
 * class of failure is a new store keyed on a week's ids (a pick, a mark, a
 * note on a block) that the Save never reads, so it takes the block out, or
 * moves what the store is keyed by, and asks nothing.
 *
 * ## How it is held
 *
 * A store is found three ways, and every one found must be in the table:
 *
 *  1. THE WEEK PLAN'S LISTS (`WORK_COLLECTIONS` and `RECORD_COLLECTIONS` in
 *     `src/lib/courses/weekPlanEdit/kept.ts`): every store whose rows name a
 *     week, which `tests/course-week-plan.test.mjs` holds complete across
 *     `src/lib`.
 *  2. EVERY STORE MODULE that names a week and an id inside one: a file in
 *     `src` that declares a collection (`export const X_COLLECTION = "…"`, or
 *     a module under `src/lib/firestore` headed by its path, `` `name/{…}` ``)
 *     and whose code (comments apart) says `weekId` or `weekNumber` and one
 *     of the ids inside a week (`itemId`, `exerciseId`, `blockId`, `packId`,
 *     `caseId`, `promptId`, `boxId`, `answerId`, `materialId`).
 *  3. EVERY ID BUILDER taking an id inside a week (`export function xId(…,
 *     itemId)`): what every writer of such a row builds its address with.
 *     Each is listed below with the store it addresses, or why it addresses
 *     none.
 *
 * Both ways: an entry of the table that none of the three finds is stale and
 * fails too, and so does an id builder listed here that is gone. Every entry
 * carries its reason. And the stores marked `read: true` are exactly the
 * stores `readSaveWork` reads, each by one equality on the run, and folds
 * (`HeldRows`, by the store's name).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const inSrc = (file) => relative(SRC, file).split(sep).join("/");
const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });

const { SAVE_STORES } = await loadTs(join("lib", "courses", "weekEdit", "stillShown.ts"));
const kept = await loadTs(join("lib", "courses", "weekPlanEdit", "kept.ts"));

const ID_INSIDE_A_WEEK = /\b(?:itemId|exerciseId|blockId|packId|caseId|promptId|boxId|answerId|materialId)\b/;
const A_WEEK = /\bweekId\b|\bweekNumber\b/;

const FILES = [...walkSource(SRC)].filter((file) => /\.tsx?$/.test(file));
const codeOf = (file) => stripSource(readFileSync(file, "utf8"), { keepStrings: true });

/**
 * The id builders that take an id inside a week, and the store each builds
 * an address in. `null`: it addresses no store, with why.
 */
const BUILDERS = {
  courseProgressId: "courseProgress",
  exerciseResponseId: "courseExerciseResponses",
  packCaseRecordId: "coursePacksAndCases",
  courseMaterialNoteId: "courseMaterialNotes",
  pairRecordId: "coursePairs",
  legacyCardId: {
    store: null,
    why: "the id of a card a page draws for feedback given before pieces of feedback existed: no row is stored by it",
  },
};

/** Every store module that names a week and an id inside one, by the collection it declares. */
function storeModules() {
  const found = new Map();
  for (const file of FILES) {
    const raw = readFileSync(file, "utf8");
    const code = codeOf(file);
    if (!ID_INSIDE_A_WEEK.test(code) || !A_WEEK.test(code)) continue;
    for (const [, name] of raw.matchAll(/export const [A-Z_]+_COLLECTION = "([A-Za-z]+)"/g)) found.set(name, inSrc(file));
    if (inSrc(file).startsWith("lib/firestore/")) {
      const head = /^\/\*\*\s*\n \* `([A-Za-z]+)\/\{/m.exec(raw);
      if (head && !found.has(head[1])) found.set(head[1], inSrc(file));
    }
  }
  return found;
}

/** Every exported id builder in `src` whose parameters take an id inside a week, by its name and file. */
function idBuilders() {
  const found = new Map();
  for (const file of FILES) {
    const code = stripSource(readFileSync(file, "utf8"));
    for (const match of code.matchAll(/export function (\w+Id)\(([^)]*)\)\s*:\s*string/g)) {
      if (ID_INSIDE_A_WEEK.test(match[2])) found.set(match[1], inSrc(file));
    }
  }
  return found;
}

/** The store a module declares at its head or by a constant, for an id builder's file. */
function storesDeclaredIn(file) {
  const raw = readFileSync(join(SRC, file), "utf8");
  const names = [...raw.matchAll(/export const [A-Z_]+_COLLECTION = "([A-Za-z]+)"/g)].map((m) => m[1]);
  const head = /^\/\*\*\s*\n \* `([A-Za-z]+)\/\{/m.exec(raw);
  if (head) names.push(head[1]);
  return names;
}

test("every store a run's weeks keep rows in is in the Save's table, in both directions, each with its reason", () => {
  const weekPlan = new Set([...kept.WORK_COLLECTIONS, ...kept.RECORD_COLLECTIONS].map(([collection]) => collection));
  const modules = storeModules();
  const builders = new Set(
    Object.values(BUILDERS)
      .map((entry) => (typeof entry === "string" ? entry : entry.store))
      .filter(Boolean),
  );
  const found = new Set([...weekPlan, ...modules.keys(), ...builders]);
  const table = new Set(Object.keys(SAVE_STORES));
  const missing = [...found].filter((name) => !table.has(name)).sort();
  assert.deepEqual(
    missing,
    [],
    "a store keyed on a week is not in SAVE_STORES (src/lib/courses/weekEdit/stillShown.ts): say whether the week editor's Save reads it for its question, and how a page finds its rows again",
  );
  const stale = [...table].filter((name) => !found.has(name)).sort();
  assert.deepEqual(stale, [], "SAVE_STORES names a store nothing finds any more");
  for (const [name, entry] of Object.entries(SAVE_STORES)) {
    assert.equal(typeof entry.read, "boolean", name);
    assert.ok(typeof entry.why === "string" && entry.why.length > 60, `${name} needs its reason`);
  }
});

test("every id builder taking an id inside a week is listed with the store it addresses, in both directions", () => {
  const found = idBuilders();
  assert.deepEqual([...found.keys()].sort(), Object.keys(BUILDERS).sort(), "an id builder takes an id inside a week and is not listed here");
  for (const [name, entry] of Object.entries(BUILDERS)) {
    const file = found.get(name);
    if (typeof entry === "string") {
      assert.ok(storesDeclaredIn(file).includes(entry), `${name} sits in ${file}, which does not declare ${entry}`);
      assert.equal(SAVE_STORES[entry]?.read, true, `${entry}'s rows are keyed on an id inside a week, so the Save reads them`);
    } else {
      assert.equal(entry.store, null);
      assert.ok(entry.why.length > 40, `${name} needs its reason`);
      assert.deepEqual(storesDeclaredIn(file), [], `${name} sits in ${file}, which declares a store`);
    }
  }
});

test("the stores the table marks as read are exactly the ones the Save reads, each by one equality on the run", () => {
  const read = Object.entries(SAVE_STORES)
    .filter(([, entry]) => entry.read)
    .map(([name]) => name)
    .sort();
  const counts = codeOf(join(SRC, "lib", "courses", "weekEdit", "counts.ts"));
  // The rows' own type names the same stores, so a store read is a store folded.
  const rowsType = /export type HeldRows = \{([^}]*)\}/.exec(counts);
  assert.ok(rowsType, "HeldRows is not where this guard reads it");
  assert.deepEqual([...rowsType[1].matchAll(/(\w+): readonly Row\[\];/g)].map((m) => m[1]).sort(), read, "HeldRows and the table disagree");
  const start = counts.indexOf("export async function readSaveWork(");
  const end = counts.indexOf("\n}\n", start);
  assert.ok(start > 0 && end > start, "readSaveWork is not where this guard reads it");
  const body = counts.slice(start, end);
  // Each store, by its literal name or by the constant its module exports.
  const constants = new Map();
  for (const file of FILES) {
    for (const [, constant, name] of readFileSync(file, "utf8").matchAll(/export const ([A-Z_]+_COLLECTION) = "([A-Za-z]+)"/g)) constants.set(constant, name);
  }
  const addressed = new Set();
  for (const [, literal] of body.matchAll(/\.collection\(\s*"([A-Za-z]+)"\s*\)\.where\("runId", "==", runId\)/g)) addressed.add(literal);
  for (const [, constant] of body.matchAll(/\.collection\(\s*([A-Z_]+_COLLECTION)\s*\)\.where\("runId", "==", runId\)/g)) addressed.add(constants.get(constant));
  assert.deepEqual([...addressed].sort(), read, "readSaveWork does not read every store the table marks as read, by one equality on the run");
  // And each is folded: the rows go to `heldWorkOf` under the store's own name.
  for (const name of read) assert.match(body, new RegExp(`\\b${name}: rowsOf\\(`), `${name} is read and never folded`);
});
