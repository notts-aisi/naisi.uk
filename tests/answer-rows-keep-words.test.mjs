/**
 * NOTHING A PERSON WROTE IS TAKEN AWAY BECAUSE THE WEEK CHANGED UNDER IT.
 *
 * What a person writes in a week lives in two stores: `courseExerciseResponses`
 * (a written answer, a reflection, a fill-in box, a task, a link box, and the
 * summer's exercise answers) and `courseProgress` (a tick, with its rating
 * and comments). A change to the week itself (a paste, a restore, the Change
 * panel, a group's own copy) never writes those rows. The row's own route
 * does, at the person's next save, against the block AS IT IS THEN: so the
 * place words can be lost to a changed block is a write in one of those
 * routes that deletes a field, deletes the row, or sets the row whole (a set
 * with no merge drops every field it does not name).
 *
 * THE WALK. Every `route.ts` under `src/app/api` that names either store, by
 * its collection name or its id builder (`exerciseResponseId`,
 * `courseProgressId`), read as code (`stripSource`: comments out, strings
 * kept), and in it every such write:
 *  - a document deleted: `tx.delete(`, `transaction.delete(`, `batch.delete(`,
 *    `….delete()` on a reference;
 *  - a field deleted: `FieldValue.delete()`;
 *  - a document set whole: `.set(` on a transaction, a batch or a reference,
 *    with no `merge` and no `mergeFields` in its arguments.
 *
 * Each is listed in `SITES` by its file and its line of code, with why it never
 * takes away words a person wrote under a block that has since changed; where
 * that is a behaviour, the test that holds it is named, and must exist.
 * Checked in both directions: a write found and not listed fails, and a
 * listed one no longer found fails, so a new route, or a changed line in an
 * old one, has to say what it does to people's words.
 *
 * `OPEN` lists a write that DOES take words away when the block changes,
 * known and not yet changed, with why it is still there. It is held the same
 * way: when the line changes, the entry must go.
 *
 * Today's rule for a person's own box, which every "theirs" reason below
 * rests on: a person may empty a box of their own. An emptied box is stored
 * as nothing (its row deleted) unless an earlier version is kept on the row,
 * or the row holds something else they wrote (a task's other part, a sent
 * answer, which cannot be emptied); a block that changed shape keeps the old
 * shape's words as an earlier version first.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { walkRoutes, balancedEnd } from "./lib/routeScan.mjs";
import { assertReadable, stripSource } from "./lib/stripSource.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const API = join(REPO, "src", "app", "api");

/** A route that names either store, by its collection name or its id builder. */
const STORE = /"courseExerciseResponses"|"courseProgress"|\bexerciseResponseId\(|\bcourseProgressId\(/;

const DELETES_DOCUMENT = /\b(?:tx|transaction|batch)\.delete\(|\.delete\(\)/;
const DELETES_FIELD = /FieldValue\.delete\(\)/;
const SET_CALL = /\b(?:tx|transaction|batch|[A-Za-z_$][\w$]*Ref|ref|doc\([^)]*\))\.set\(/g;

const ANSWER_ROUTE = "src/app/api/courses/runs/[runId]/written-answers/[answerId]/route.ts";
const SHAPE_TESTS = "tests/course-written-answer-shape.test.mjs";
const TASK_TESTS = "tests/course-week-task-routes.test.mjs";
const SUMMER = "src/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route.ts";

/** Words a person writes, emptied by themselves in a box that holds one thing: theirs to do. */
const OWN_ONE_FIELD = "the person emptied their own box, which holds one thing; the route answers 404 for a box the week no longer holds, so a changed block never reaches this write";

/**
 * Every write that can take words away, in every route that writes either
 * store: `[file, kind, code, why, heldBy?]`. `code` is the line as code
 * (comments out, trimmed); `heldBy` is `[test file, the test's title]`.
 */
const SITES = [
  [
    ANSWER_ROUTE,
    "deletes document",
    "tx.delete(ref);",
    "the person emptied their own answer and nothing is kept on the row; words in a shape the block no longer asks for are kept as an earlier version first (`shape`), so the row is never deleted while it holds them",
    [SHAPE_TESTS, "emptying the new box after the switch keeps the row and the words"],
  ],
  [
    ANSWER_ROUTE,
    "deletes field",
    "if (otherGoes) emptied[otherField] = FieldValue.delete();",
    "the other shape's field goes only once nothing in it is lost: its words kept as an earlier version by this write, or none",
    [SHAPE_TESTS, "emptying the new box after the switch keeps the row and the words"],
  ],
  [
    ANSWER_ROUTE,
    "deletes field",
    "if (otherGoes) write.text = FieldValue.delete();",
    "the one box's words go only once they are kept as an earlier version by this write (`shape`), or when it holds none",
    [SHAPE_TESTS, "one box to labelled boxes by a paste: the next keystroke in a new box keeps the one box's words"],
  ],
  [
    ANSWER_ROUTE,
    "deletes field",
    "if (otherGoes) write.boxes = FieldValue.delete();",
    "the labelled boxes' words go only once they are kept as an earlier version by this write (`shape`), or when they hold none",
    [SHAPE_TESTS, "labelled boxes to one box by a paste: the next keystroke in the one box keeps every box's words"],
  ],
  ["src/app/api/courses/runs/[runId]/reflections/[promptId]/route.ts", "deletes document", "tx.delete(ref);", OWN_ONE_FIELD],
  [
    "src/app/api/courses/runs/[runId]/reflections/[promptId]/route.ts",
    "sets whole",
    "tx.set(ref, {",
    "a reflection holds one thing, its words, and the write names them with the earlier versions and the first-written stamp the row carries",
  ],
  ["src/app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts", "deletes document", "tx.delete(ref);", OWN_ONE_FIELD],
  [
    "src/app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts",
    "sets whole",
    "tx.set(ref, {",
    "a fill-in box holds one thing, its words, and the write names them with the earlier versions and the first-written stamp the row carries",
  ],
  ["src/app/api/courses/runs/[runId]/link-boxes/[boxId]/route.ts", "deletes document", "tx.delete(ref);", OWN_ONE_FIELD],
  [
    "src/app/api/courses/runs/[runId]/link-boxes/[boxId]/route.ts",
    "sets whole",
    "tx.set(ref, {",
    "a link box holds one thing, its link, and the write names it with the first-written stamp the row carries",
  ],
  [
    "src/app/api/courses/runs/[runId]/tasks/[taskId]/route.ts",
    "deletes document",
    "tx.delete(ref);",
    "only when both parts are empty and it was never finished: a part the task no longer asks for keeps its stored words, and counts",
    [TASK_TESTS, "a link and a short answer, then a short answer alone: the answer still saves and finishes; the link saved before stays as it was"],
  ],
  [
    "src/app/api/courses/runs/[runId]/tasks/[taskId]/route.ts",
    "sets whole",
    "tx.set(ref, {",
    "the write names both parts, a part the task no longer asks for as it was stored, with when it was finished and first written",
    [TASK_TESTS, "a short answer, then a link alone: the link saves and finishes; the answer saved before stays as it was"],
  ],
  [
    "src/app/api/courses/runs/[runId]/tasks/[taskId]/finish/route.ts",
    "sets whole",
    "tx.set(ref, {",
    "made only where no row exists (a task finished by a tick alone), so there is nothing on it to drop",
  ],
  [
    "src/app/api/courses/runs/[runId]/ticks/[itemId]/route.ts",
    "sets whole",
    "tx.set(",
    "a tick's write carries the rating, the comment and the private note through exactly as stored (`buildProgressWrite`)",
  ],
  [
    SUMMER,
    "deletes field",
    "write.text = text ? text : FieldValue.delete();",
    "a text exercise's own answer, emptied by the person: theirs to do",
  ],
  [
    SUMMER,
    "deletes field",
    "write.linkUrl = linkUrl ? linkUrl : FieldValue.delete();",
    "a link exercise's own link, emptied by the person: theirs to do",
  ],
  [
    "src/app/api/courses/exercise-responses/[responseId]/review/route.ts",
    "deletes field",
    "? { reviewerComment: reviewerComment ? reviewerComment : FieldValue.delete() }",
    "the reviewer's own comment on a summer answer, cleared by them; nothing the person wrote",
  ],
  [
    "src/app/api/courses/progress/[progressId]/moderate/route.ts",
    "deletes field",
    ": { moderatedByUid: FieldValue.delete(), moderatedAt: FieldValue.delete() },",
    "an admin's hiding of a comment lifted: the stamp goes, the comment itself is never written here",
  ],
  [
    "src/app/api/courses/runs/[runId]/apply-template/route.ts",
    "deletes document",
    "tx.delete(ref);",
    "a run's own week documents a template replaces; nobody's row is written",
  ],
  [
    "src/app/api/courses/runs/[runId]/apply-template/route.ts",
    "sets whole",
    "tx.set(write.ref, write.data);",
    "a run's own week documents a template writes; nobody's row is written",
  ],
  [
    "src/app/api/courses/runs/[runId]/normalise-weeks/route.ts",
    "deletes document",
    "batch.delete(weeksCol.doc(move.from));",
    "a week document moved to the number it belongs at; nobody's row is written",
  ],
  [
    "src/app/api/courses/runs/[runId]/normalise-weeks/route.ts",
    "sets whole",
    "batch.set(weeksCol.doc(move.to), {",
    "a week document moved to the number it belongs at; nobody's row is written",
  ],
];

/**
 * Writes that DO take words away when the block changes, still here, with why.
 * `[file, kind, code, why]`.
 */
const OPEN = [
  [
    SUMMER,
    "deletes field",
    "write.linkUrl = FieldValue.delete();",
    "a summer exercise switched from a link to a text answer in the older week editor: the person's next save deletes the link. The route says this is on purpose (its header: the other type's field is deleted on every write, so a stale answer of the wrong kind is never left behind) and its wire promises one field per type; weeks written before blocks are left for their own change",
  ],
  [
    SUMMER,
    "deletes field",
    "write.text = FieldValue.delete();",
    "a summer exercise switched from a text to a link answer in the older week editor: the person's next save deletes the words. On purpose by the route's own header, as above; left for its own change",
  ],
];

/** `path` relative to the repository, with forward slashes. */
const rel = (path) => relative(REPO, path).split("\\").join("/");

/** Every write in `code` that can take words away: `{ kind, code }`, one per line and kind. */
function writesIn(code) {
  const out = [];
  const lines = code.split("\n");
  for (const line of lines) {
    const text = line.trim();
    if (!text) continue;
    if (DELETES_DOCUMENT.test(text) && !DELETES_FIELD.test(text)) out.push({ kind: "deletes document", code: text });
    if (DELETES_FIELD.test(text)) out.push({ kind: "deletes field", code: text });
  }
  for (const match of code.matchAll(SET_CALL)) {
    const open = match.index + match[0].length - 1;
    const end = balancedEnd(code, open);
    const call = end < 0 ? code.slice(match.index) : code.slice(match.index, end + 1);
    if (/\bmerge\s*:\s*true\b|\bmergeFields\b/.test(call)) continue;
    const lineStart = code.lastIndexOf("\n", match.index) + 1;
    const lineEnd = code.indexOf("\n", match.index);
    out.push({ kind: "sets whole", code: code.slice(lineStart, lineEnd < 0 ? undefined : lineEnd).trim() });
  }
  return out;
}

/** Every route that writes either store, and every write in it that can take words away. */
function found() {
  const routes = [];
  for (const path of walkRoutes(API)) {
    const source = readFileSync(path, "utf8");
    const code = stripSource(source, { keepStrings: true });
    assertReadable(source, code, rel(path), assert);
    if (!STORE.test(code)) continue;
    routes.push({ file: rel(path), writes: writesIn(code) });
  }
  return routes;
}

const key = (file, kind, code) => `${file} · ${kind} · ${code}`;

/** A multiset of keys, as counts. */
function counted(keys) {
  const out = new Map();
  for (const each of keys) out.set(each, (out.get(each) ?? 0) + 1);
  return out;
}

describe("nothing a person wrote is taken away because the week changed under it", () => {
  const routes = found();

  test("the walk finds the routes that write a person's week, and reads each as code", () => {
    const files = routes.map((route) => route.file);
    for (const expected of [
      ANSWER_ROUTE,
      "src/app/api/courses/runs/[runId]/reflections/[promptId]/route.ts",
      "src/app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts",
      "src/app/api/courses/runs/[runId]/link-boxes/[boxId]/route.ts",
      "src/app/api/courses/runs/[runId]/tasks/[taskId]/route.ts",
      "src/app/api/courses/runs/[runId]/ticks/[itemId]/route.ts",
      SUMMER,
    ]) {
      assert.ok(files.includes(expected), `the walk no longer finds ${expected}`);
    }
  });

  test("every write that can take words away is listed with why, and every listed one is still there", () => {
    const listed = [...SITES, ...OPEN].map(([file, kind, code]) => key(file, kind, code));
    const seen = routes.flatMap((route) => route.writes.map((write) => key(route.file, write.kind, write.code)));
    const want = counted(listed);
    const have = counted(seen);
    const unlisted = [...have].filter(([each, n]) => (want.get(each) ?? 0) < n).map(([each]) => each);
    const gone = [...want].filter(([each, n]) => (have.get(each) ?? 0) < n).map(([each]) => each);
    assert.deepEqual(unlisted, [], `writes that can take a person's words away, not listed in SITES with why:\n${unlisted.join("\n")}`);
    assert.deepEqual(gone, [], `listed writes no longer found (take the entry out, or list the line as it is now):\n${gone.join("\n")}`);
  });

  test("each reason says something, and each test it names exists", () => {
    for (const [file, kind, code, why, heldBy] of [...SITES, ...OPEN]) {
      assert.ok(typeof why === "string" && why.length >= 30, `${key(file, kind, code)}: give a reason`);
      if (!heldBy) continue;
      const [testFile, title] = heldBy;
      const source = readFileSync(join(REPO, testFile), "utf8");
      assert.ok(source.includes(`test(${JSON.stringify(title)}`), `${key(file, kind, code)}: ${testFile} has no test called ${JSON.stringify(title)}`);
    }
  });

  test("the walk sees each kind of write: a fault in the reading cannot pass as nothing to list", () => {
    const sample = [
      "tx.delete(ref);",
      "await ref.delete();",
      "write.text = FieldValue.delete();",
      "tx.set(ref, {\n  a: 1,\n});",
      "tx.set(ref, { a: 1 }, { merge: true });",
      "batch.set(weeksCol.doc(id), { a: 1 }, { mergeFields: ['a'] });",
    ].join("\n");
    assert.deepEqual(
      writesIn(sample).map((write) => [write.kind, write.code]),
      [
        ["deletes document", "tx.delete(ref);"],
        ["deletes document", "await ref.delete();"],
        ["deletes field", "write.text = FieldValue.delete();"],
        ["sets whole", "tx.set(ref, {"],
      ],
    );
  });
});
