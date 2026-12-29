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
 * vote or a note on a block) that the Save never reads, so it takes the block
 * out, or moves what the store is keyed by, and asks nothing.
 *
 * ## How it is held
 *
 * AN ID A WEEK MINTS is named after any kind of thing the week model gives a
 * fresh id (`ID_PREFIX` in `src/lib/courses/weekBlocks/model.ts`: a block's,
 * a source's, a prompt's, a pack's, a case's, a box's, a task's, …), so a
 * kind added to the model is covered at once, or after one of the older
 * general names (`itemId`, `blockId`, `exerciseId`, `materialId`,
 * `answerId`): `sourceId`, `packId`, `checkItemId`, `answerBoxId`. A store is
 * found four ways, with or without a week field, and every one found must be
 * in the table:
 *
 *  1. THE WEEK PLAN'S LISTS (`WORK_COLLECTIONS` and `RECORD_COLLECTIONS` in
 *     `src/lib/courses/weekPlanEdit/kept.ts`): every store whose rows name a
 *     week, which `tests/course-week-plan.test.mjs` holds complete.
 *  2. EVERY STORE MODULE naming an id a week mints: a file in `src` that
 *     declares a collection (`export const X_COLLECTION = "…"`, or a module
 *     under `src/lib/firestore` headed by its path, `` `name/{…}` ``) and
 *     whose code (comments apart) names such an id.
 *  3. EVERY ADDRESS OR QUERY built from one: wherever in `src` a collection
 *     (named by a literal or a constant) is followed by `.doc(…)` or
 *     `.where(…)` naming such an id, so a store addressed only by a literal,
 *     with no module of its own, is found too.
 *  4. EVERY ID BUILDER taking one (`export function xId(…, sourceId)`): what
 *     every writer of such a row builds its address with. Each is listed
 *     below with the store it addresses, or why it addresses none.
 *
 * Both ways: an entry of the table that none of the four finds is stale and
 * fails too, and so does an id builder listed here that is gone. Every entry
 * carries its reason. The finding itself is a function of the files, and one
 * test feeds it a made-up store keyed on a source's id with no week field,
 * once as a module and once addressed only by a literal, to prove it finds
 * both. And the stores marked `read: true` are exactly the stores
 * `readSaveWork` reads, each by one equality on the run, and folds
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
const { ID_PREFIX } = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const kept = await loadTs(join("lib", "courses", "weekPlanEdit", "kept.ts"));

/** Every name an id a week mints goes by: each kind the model mints a fresh id for, and the older general names. */
const MINTED = [...Object.keys(ID_PREFIX), "item", "block", "exercise", "material", "answer"];
const ID_A_WEEK_MINTS = new RegExp(`\\b(?:${MINTED.join("|")})Id\\b`);

/** Every source file of `src`, as the finder reads it: its path under `src` and its text. */
const FILES = [...walkSource(SRC)].filter((file) => /\.tsx?$/.test(file)).map((file) => ({ path: inSrc(file), raw: readFileSync(file, "utf8") }));

/** The collections a file declares: by an exported constant, or, under `lib/firestore`, by the path its header begins with. */
function declaredIn({ path, raw }) {
  const names = [...raw.matchAll(/export const [A-Z_]+_COLLECTION = "([A-Za-z]+)"/g)].map((m) => m[1]);
  const head = path.startsWith("lib/firestore/") ? /^\/\*\*\s*\n \* `([A-Za-z]+)\/\{/m.exec(raw) : null;
  if (head && !names.includes(head[1])) names.push(head[1]);
  return names;
}

/**
 * Every store the files keep rows in keyed on an id a week mints, with how it
 * was found (ways 2 and 3 above), whatever else it names.
 */
function storesKeyedOnAWeeksIds(files) {
  const constants = new Map();
  for (const { raw } of files) for (const [, constant, name] of raw.matchAll(/export const ([A-Z_]+_COLLECTION) = "([A-Za-z]+)"/g)) constants.set(constant, name);
  const found = new Map();
  const add = (name, how) => found.set(name, [...(found.get(name) ?? []), how]);
  for (const file of files) {
    const code = stripSource(file.raw, { keepStrings: true });
    const declared = declaredIn(file);
    if (declared.length > 0 && ID_A_WEEK_MINTS.test(code)) for (const name of declared) add(name, `the module ${file.path}`);
    const chains = /\.collection\(\s*(?:["'`]([A-Za-z]+)["'`]|([A-Z_]+_COLLECTION))\s*\)((?:\s*\.(?:doc|where)\((?:[^()]|\([^()]*\))*\))+)/g;
    for (const match of code.matchAll(chains)) {
      const name = match[1] ?? constants.get(match[2]);
      if (name && ID_A_WEEK_MINTS.test(match[3])) add(name, `an address or query in ${file.path}`);
    }
  }
  return found;
}

/** Every exported id builder whose parameters take an id a week mints, by its name and file. */
function idBuilders(files) {
  const found = new Map();
  for (const { path, raw } of files) {
    const code = stripSource(raw);
    for (const match of code.matchAll(/export function (\w+Id)\(([^)]*)\)\s*:\s*string/g)) {
      if (ID_A_WEEK_MINTS.test(match[2])) found.set(match[1], path);
    }
  }
  return found;
}

/**
 * The id builders that take an id a week mints, and the store each builds an
 * address in. `store: null`: it addresses no store, with why.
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

test("every store a run's weeks keep rows in is in the Save's table, in both directions, each with its reason", () => {
  const weekPlan = new Set([...kept.WORK_COLLECTIONS, ...kept.RECORD_COLLECTIONS].map(([collection]) => collection));
  const keyed = storesKeyedOnAWeeksIds(FILES);
  const builders = new Set(
    Object.values(BUILDERS)
      .map((entry) => (typeof entry === "string" ? entry : entry.store))
      .filter(Boolean),
  );
  const found = new Set([...weekPlan, ...keyed.keys(), ...builders]);
  const table = new Set(Object.keys(SAVE_STORES));
  const missing = [...found].filter((name) => !table.has(name)).sort();
  assert.deepEqual(
    missing,
    [],
    "a store keyed on a week, or on an id a week mints, is not in SAVE_STORES (src/lib/courses/weekEdit/stillShown.ts): say whether the week editor's Save reads it for its question, and how a page finds its rows again",
  );
  const stale = [...table].filter((name) => !found.has(name)).sort();
  assert.deepEqual(stale, [], "SAVE_STORES names a store nothing finds any more");
  for (const [name, entry] of Object.entries(SAVE_STORES)) {
    assert.equal(typeof entry.read, "boolean", name);
    assert.ok(typeof entry.why === "string" && entry.why.length > 60, `${name} needs its reason`);
  }
});

test("a store keyed on a source's id with no week field is found, as a module of its own and addressed only by a literal", () => {
  // Made up for this test, in the shape the review tried: a vote per person per source, keyed on run, person and source.
  const asModule = {
    path: "lib/firestore/courseSourceVotes.ts",
    raw:
      "/**\n * `courseSourceVotes/{runId}__{uid}__{sourceId}`: one person's vote on one source.\n */\n" +
      'export const COURSE_SOURCE_VOTES_COLLECTION = "courseSourceVotes";\n' +
      "export function courseSourceVoteId(runId: string, uid: string, sourceId: string): string {\n  return `${runId}__${uid}__${sourceId}`;\n}\n",
  };
  const asLiteral = {
    path: "app/api/courses/runs/[runId]/votes/[sourceId]/route.ts",
    raw:
      "export async function PUT() {\n" +
      '  await db.collection("courseSourceMarks").doc(`${runId}__${actor.uid}__${sourceId}`).set({ runId, uid: actor.uid, sourceId, vote: 1 });\n' +
      "}\n",
  };
  const keyed = storesKeyedOnAWeeksIds([...FILES, asModule, asLiteral]);
  assert.ok(keyed.has("courseSourceVotes"), "a module keyed on a source's id with no week field is missed");
  assert.ok(keyed.has("courseSourceMarks"), "a store addressed only by a literal, keyed on a source's id, is missed");
  assert.ok(!Object.hasOwn(SAVE_STORES, "courseSourceVotes") && !Object.hasOwn(SAVE_STORES, "courseSourceMarks"), "the made-up stores are in the table");
  assert.equal(idBuilders([asModule]).get("courseSourceVoteId"), asModule.path, "its id builder is missed");
  // And every kind of id the model mints is a name the finder knows.
  for (const kind of ["source", "prompt", "pack", "case", "box", "answerBox", "task", "linkBox", "checkItem", "part"]) {
    assert.ok(ID_A_WEEK_MINTS.test(`${kind}Id`), kind);
  }
});

test("every id builder taking an id a week mints is listed with the store it addresses, in both directions", () => {
  const found = idBuilders(FILES);
  assert.deepEqual([...found.keys()].sort(), Object.keys(BUILDERS).sort(), "an id builder takes an id a week mints and is not listed here");
  for (const [name, entry] of Object.entries(BUILDERS)) {
    const path = found.get(name);
    const file = FILES.find((each) => each.path === path);
    if (typeof entry === "string") {
      assert.ok(declaredIn(file).includes(entry), `${name} sits in ${path}, which does not declare ${entry}`);
      assert.equal(SAVE_STORES[entry]?.read, true, `${entry}'s rows are keyed on an id inside a week, so the Save reads them`);
    } else {
      assert.equal(entry.store, null);
      assert.ok(entry.why.length > 40, `${name} needs its reason`);
      assert.deepEqual(declaredIn(file), [], `${name} sits in ${path}, which declares a store`);
    }
  }
});

test("the stores the table marks as read are exactly the ones the Save reads, each by one equality on the run", () => {
  const read = Object.entries(SAVE_STORES)
    .filter(([, entry]) => entry.read)
    .map(([name]) => name)
    .sort();
  const counts = stripSource(readFileSync(join(SRC, "lib", "courses", "weekEdit", "counts.ts"), "utf8"), { keepStrings: true });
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
  for (const { raw } of FILES) {
    for (const [, constant, name] of raw.matchAll(/export const ([A-Z_]+_COLLECTION) = "([A-Za-z]+)"/g)) constants.set(constant, name);
  }
  const addressed = new Set();
  for (const [, literal] of body.matchAll(/\.collection\(\s*"([A-Za-z]+)"\s*\)\.where\("runId", "==", runId\)/g)) addressed.add(literal);
  for (const [, constant] of body.matchAll(/\.collection\(\s*([A-Z_]+_COLLECTION)\s*\)\.where\("runId", "==", runId\)/g)) addressed.add(constants.get(constant));
  assert.deepEqual([...addressed].sort(), read, "readSaveWork does not read every store the table marks as read, by one equality on the run");
  // And each is folded: the rows go to `heldWorkOf` under the store's own name.
  for (const name of read) assert.match(body, new RegExp(`\\b${name}: rowsOf\\(`), `${name} is read and never folded`);
});
