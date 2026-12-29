/**
 * NOTHING A PERSON WROTE IS TAKEN AWAY BECAUSE THE WEEK CHANGED UNDER IT.
 *
 * What a person writes in a week lives in two stores: `courseExerciseResponses`
 * (a written answer, a reflection, a fill-in box, a task, a link box, and the
 * older exercises' answers) and `courseProgress` (a tick, with its rating and
 * comments). A change to the week itself (a paste, a restore, the Change
 * panel, a group's own copy) never writes those rows. The row's own route
 * does, at the person's next save, against the block AS IT IS THEN: so the
 * place words can be lost to a changed block is a write in a route, or in a
 * helper a route writes through.
 *
 * THE WALK.
 *  - Routes: every `route.ts` under `src/app/api` that names either store, by
 *    its collection name or its id builder (`exerciseResponseId`,
 *    `courseProgressId`), read as code (`stripSource`: comments out, strings
 *    kept). In it, EVERY call of `.set(`, `.update(`, `.create(`, `.delete(`
 *    or `.recursiveDelete(` on any receiver, merged or not, and every
 *    `FieldValue.delete()`, is listed in `ROUTE_CALLS` by its file and its
 *    line of code, with what it is and why it never takes away words a
 *    person wrote under a block that has since changed; where that is a
 *    behaviour, the test that holds it is named, and must exist. A call on a
 *    `Map` or a `Set` in memory is listed too, as one.
 *  - Helpers: every other file under `src` that names either store, and
 *    every file a walked route imports, is read the same way; each that
 *    writes Firestore (a call whose receiver or first argument is a document
 *    reference, a `recursiveDelete`, a browser `setDoc`, `updateDoc`,
 *    `deleteDoc` or `addDoc`, or a field delete) is listed in `HELPERS` with
 *    how many such writes it holds and why. That names the two deliberate
 *    deletions of the stores' rows (an account's, a course's) and the one
 *    browser writer of the ticks store, `src/features/courses/progressMutations.ts`
 *    (`firestore.rules`, `match /courseProgress`: create and update only
 *    through `progressShapeOk()`, the caller's own row with its fields held
 *    to their shape; delete an admin's alone). A helper imported by a helper
 *    is not walked: a route that writes either store through one names the
 *    store itself, and is walked.
 *  - A call the reader cannot place (a call split from its name across a
 *    line, or named by a string, `tx["set"](`) is REPORTED, never passed.
 *
 * Checked in both directions: a call found and not listed fails, and a listed
 * one no longer found fails, so a new route, or a changed line in an old one,
 * has to say what it does to people's words.
 *
 * Today's rule for a person's own box, which every "theirs" reason below
 * rests on: a person may empty a box of their own. An emptied box is stored
 * as nothing (its row deleted) unless an earlier version is kept on the row,
 * the row holds something else they wrote (a task's other part, a sent
 * answer, which cannot be emptied), or words sit where the block no longer
 * asks for them, which a save keeps as an earlier version before it takes
 * them off.
 *
 * THE STAGING LINE. Routes and test files that are not on the live branch
 * are named in `STAGING_LINE` and nowhere else: a cut of this file for the
 * live branch empties that one constant's two lists and changes nothing
 * more.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { walkRoutes, balancedEnd } from "./lib/routeScan.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { assertReadable, stripSource } from "./lib/stripSource.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO, "src");
const API = join(SRC, "app", "api");

/** A file that names either store, by its collection name or its id builder. */
const STORE = /"courseExerciseResponses"|"courseProgress"|\bexerciseResponseId\(|\bcourseProgressId\(/;

const ANSWER_ROUTE = "src/app/api/courses/runs/[runId]/written-answers/[answerId]/route.ts";
const SUMMER = "src/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route.ts";
const SHAPE_TESTS = "tests/course-written-answer-shape.test.mjs";

/** Words a person writes, emptied by themselves in a box that holds one thing: theirs to do. */
const OWN_ONE_FIELD = "the person emptied their own box, which holds one thing; the route answers 404 for a box the week no longer holds, so a changed block never reaches this write";
/** A call on a `Map` or a `Set` built in the route, in memory: nothing is written. */
const IN_MEMORY = "a Map or a Set in memory, built for the answer; nothing is written";

/**
 * EVERYTHING HERE THAT IS ONLY ON THE STAGING LINE: the link box and task
 * routes, and the task suite that holds one of their reasons. A cut for the
 * live branch empties both lists, and nothing else in this file changes.
 */
const STAGING_LINE = {
  routes: ["src/app/api/courses/runs/[runId]/link-boxes/[boxId]/route.ts", "src/app/api/courses/runs/[runId]/tasks/[taskId]/route.ts"],
  calls: [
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
      ["tests/course-week-task-routes.test.mjs", "a link and a short answer, then a short answer alone: the answer still saves and finishes; the link saved before stays as it was"],
    ],
    [
      "src/app/api/courses/runs/[runId]/tasks/[taskId]/route.ts",
      "sets whole",
      "tx.set(ref, {",
      "the write names both parts, a part the task no longer asks for as it was stored, with when it was finished and first written",
      ["tests/course-week-task-routes.test.mjs", "a short answer, then a link alone: the link saves and finishes; the answer saved before stays as it was"],
    ],
    [
      "src/app/api/courses/runs/[runId]/tasks/[taskId]/finish/route.ts",
      "updates",
      "tx.update(ref, first ? { sentAt: at } : { firstSentAt: at, sentAt: at });",
      "stamps when the task was finished; names no words",
    ],
    [
      "src/app/api/courses/runs/[runId]/tasks/[taskId]/finish/route.ts",
      "sets whole",
      "tx.set(ref, {",
      "made only where no row exists (a task finished by a tick alone), so there is nothing on it to drop",
    ],
  ],
};

/**
 * Every call in every walked route: `[file, kind, code, why, heldBy?]`. `code`
 * is the line as code (comments out, trimmed); `heldBy` is `[test file, the
 * test's title]`.
 */
const ROUTE_CALLS = [
  // The written answer's own route.
  [
    ANSWER_ROUTE,
    "deletes document",
    "tx.delete(ref);",
    "the person emptied their own answer, nothing is kept on the row and no words sit where the block no longer asks: words elsewhere are kept as an earlier version first, so the row is never deleted while it holds them",
    [SHAPE_TESTS, "a box dropped from labelled boxes: emptying every box they can see as their first act keeps the row, the dropped box's words, and shows them"],
  ],
  [
    ANSWER_ROUTE,
    "deletes field",
    "if (emptiedIds.length > 0) emptied.boxes = Object.fromEntries(emptiedIds.map((boxId) => [boxId, FieldValue.delete()]));",
    "box by box, never an empty map: the person's own boxes they emptied, and a box the block no longer has only once its words are kept by this write's version, or it holds none",
    [SHAPE_TESTS, "a box dropped from labelled boxes: emptying every box they can see as their first act keeps the row, the dropped box's words, and shows them"],
  ],
  [
    ANSWER_ROUTE,
    "deletes field",
    "if (boxes && textGoes) emptied.text = FieldValue.delete();",
    "the one box's words go only once this write's version holds them, or it holds none",
    [SHAPE_TESTS, "emptying the new box after the switch keeps the row and the words"],
  ],
  [
    ANSWER_ROUTE,
    "deletes field",
    "if (!boxes && boxesGo) emptied.boxes = FieldValue.delete();",
    "the labelled boxes go only once this write's version holds every word in them, or they hold none",
    [SHAPE_TESTS, "labelled boxes to one box, emptied as the first act: the row stays, every box's words are kept and shown"],
  ],
  [
    ANSWER_ROUTE,
    "sets merged",
    "tx.set(ref, emptied, { merge: true });",
    "the emptied write: the count, the versions, and the places above, each one by name; no empty map, so nothing stored is overwritten that the write has not kept",
    [SHAPE_TESTS, "a box dropped from labelled boxes: emptying every box they can see as their first act keeps the row, the dropped box's words, and shows them"],
  ],
  [
    ANSWER_ROUTE,
    "deletes field",
    "write.boxes = { ...boxes, ...Object.fromEntries(goneIds.map((boxId) => [boxId, FieldValue.delete()])) };",
    "the boxes they wrote in, by id, and each box the block no longer has only once this write's version holds its words, or it holds none",
    [SHAPE_TESTS, "labelled boxes, one box, and labelled boxes again from the original Markdown: asked at each paste, every word kept, shown, and kept when the new boxes are emptied"],
  ],
  [
    ANSWER_ROUTE,
    "deletes field",
    "if (textGoes) write.text = FieldValue.delete();",
    "the one box's words go only once this write's version holds them, or it holds none",
    [SHAPE_TESTS, "one box to labelled boxes by a paste: the next keystroke in a new box keeps the one box's words"],
  ],
  [
    ANSWER_ROUTE,
    "deletes field",
    "if (boxesGo) write.boxes = FieldValue.delete();",
    "the labelled boxes go only once this write's version holds every word in them, or they hold none",
    [SHAPE_TESTS, "labelled boxes to one box by a paste: the next keystroke in the one box keeps every box's words"],
  ],
  [
    ANSWER_ROUTE,
    "sets merged",
    "tx.set(ref, write, { merge: true });",
    "names its fields: the words where the block asks, the versions, and the places above by name",
    [SHAPE_TESTS, "labelled boxes, one box, and labelled boxes again from the original Markdown: asked at each paste, every word kept, shown, and kept when the new boxes are emptied"],
  ],
  [
    "src/app/api/courses/runs/[runId]/written-answers/[answerId]/send/route.ts",
    "updates",
    "tx.update(ref, first ? { firstSentAt: at, submittedAt: at, sentAt: at } : { sentAt: at });",
    "stamps when the answer was sent; names none of the person's words",
  ],
  [
    "src/app/api/courses/runs/[runId]/weeks/[weekId]/submit/route.ts",
    "sets merged",
    "tx.set(",
    "the week's own record of a submit, not a person's answer row",
  ],
  [
    "src/app/api/courses/runs/[runId]/weeks/[weekId]/submit/route.ts",
    "updates",
    "tx.update(answerRefs[index], first ? { firstSentAt: at, submittedAt: at, sentAt: at } : { sentAt: at });",
    "stamps a send of each written answer; names no words",
  ],
  // Reflections and fill-in boxes: one place each.
  ["src/app/api/courses/runs/[runId]/reflections/[promptId]/route.ts", "deletes document", "tx.delete(ref);", OWN_ONE_FIELD],
  [
    "src/app/api/courses/runs/[runId]/reflections/[promptId]/route.ts",
    "sets merged",
    "tx.set(",
    "an emptied reflection that keeps its row for its earlier versions: its own words emptied by its writer, with the versions",
  ],
  [
    "src/app/api/courses/runs/[runId]/reflections/[promptId]/route.ts",
    "sets whole",
    "tx.set(ref, {",
    "a reflection holds one thing, its words, and the write names them with the earlier versions and the first-written stamp the row carries",
  ],
  ["src/app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts", "deletes document", "tx.delete(ref);", OWN_ONE_FIELD],
  [
    "src/app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts",
    "sets merged",
    "tx.set(",
    "an emptied fill-in box that keeps its row for its earlier versions: its own words emptied by its writer, with the versions",
  ],
  [
    "src/app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts",
    "sets whole",
    "tx.set(ref, {",
    "a fill-in box holds one thing, its words, and the write names them with the earlier versions and the first-written stamp the row carries",
  ],
  [
    "src/app/api/courses/runs/[runId]/ticks/[itemId]/route.ts",
    "sets whole",
    "tx.set(",
    "a tick's write carries the rating, the comment and the private note through exactly as stored (`buildProgressWrite`)",
  ],
  // The older exercises.
  [
    SUMMER,
    "deletes field",
    "write.text = text ? text : FieldValue.delete();",
    "a text exercise's own answer, emptied by the person: theirs to do. A link left from when the exercise asked for one is not touched",
    [SHAPE_TESTS, "an older exercise switched from a text to a link answer: the next save keeps the text on the row, and every reader sends only the link"],
  ],
  [
    SUMMER,
    "deletes field",
    "write.linkUrl = linkUrl ? linkUrl : FieldValue.delete();",
    "a link exercise's own link, emptied by the person: theirs to do. Words left from when the exercise asked for them are not touched",
    [SHAPE_TESTS, "an older exercise switched from a link to a text answer: the next save keeps the link on the row, and every reader sends only the text"],
  ],
  [
    SUMMER,
    "sets merged",
    "tx.set(ref, write, { merge: true });",
    "names only the kind of answer the exercise asks for; the other kind stays on the row as it is",
    [SHAPE_TESTS, "an older exercise switched from a text to a link answer: the next save keeps the text on the row, and every reader sends only the link"],
  ],
  [
    "src/app/api/courses/exercise-responses/[responseId]/review/route.ts",
    "updates",
    "await ref.update({",
    "a reviewer's verdict and comment on an older exercise's answer; names none of the person's words",
  ],
  [
    "src/app/api/courses/exercise-responses/[responseId]/review/route.ts",
    "deletes field",
    "? { reviewerComment: reviewerComment ? reviewerComment : FieldValue.delete() }",
    "the reviewer's own comment, cleared by them; nothing the person wrote",
  ],
  // Staff writes that name the stores but write other things.
  [
    "src/app/api/courses/progress/[progressId]/moderate/route.ts",
    "updates",
    "await ref.update(",
    "an admin hides or shows a comment: only the hiding stamp is written",
  ],
  [
    "src/app/api/courses/progress/[progressId]/moderate/route.ts",
    "deletes field",
    ": { moderatedByUid: FieldValue.delete(), moderatedAt: FieldValue.delete() },",
    "an admin's hiding of a comment lifted: who hid it goes, the comment itself is never written here",
  ],
  [
    "src/app/api/courses/progress/[progressId]/moderate/route.ts",
    "deletes field",
    ": { moderatedByUid: FieldValue.delete(), moderatedAt: FieldValue.delete() },",
    "an admin's hiding of a comment lifted: when it was hidden goes, the comment itself is never written here",
  ],
  ["src/app/api/courses/runs/[runId]/apply-template/route.ts", "sets whole", "tx.set(write.ref, write.data);", "a run's own week documents a template writes; nobody's row is written"],
  ["src/app/api/courses/runs/[runId]/apply-template/route.ts", "deletes document", "tx.delete(ref);", "a run's own week documents a template replaces; nobody's row is written"],
  ["src/app/api/courses/runs/[runId]/apply-template/route.ts", "updates", "tx.update(runRef, {", "the run's own record of the template applied; nobody's row is written"],
  ["src/app/api/courses/runs/[runId]/normalise-weeks/route.ts", "sets whole", "batch.set(weeksCol.doc(move.to), {", "a week document moved to the number it belongs at; nobody's row is written"],
  ["src/app/api/courses/runs/[runId]/normalise-weeks/route.ts", "deletes document", "batch.delete(weeksCol.doc(move.from));", "a week document moved to the number it belongs at; nobody's row is written"],
  ["src/app/api/courses/runs/[runId]/normalise-weeks/route.ts", "updates", "batch.update(weeksCol.doc(restamp.weekId), {", "a week document's number restamped; nobody's row is written"],
  ["src/app/api/courses/runs/[runId]/normalise-weeks/route.ts", "updates", "batch.update(runRef, {", "the run's own week plan; nobody's row is written"],
  ["src/app/api/courses/[courseId]/templates/route.ts", "creates", "firstBatch.create(templateRef, {", "a new template of the course; nobody's row is written"],
  ["src/app/api/courses/[courseId]/templates/route.ts", "creates", "firstBatch.create(write.ref, write.data);", "a new template's weeks; nobody's row is written"],
  ["src/app/api/courses/[courseId]/templates/route.ts", "creates", "batch.create(write.ref, write.data);", "a new template's weeks; nobody's row is written"],
  ["src/app/api/courses/groups/[groupId]/weeks/[weekId]/route.ts", "updates", "tx.update(forkRef, {", "a group's own copy of a week; nobody's row is written"],
  // Maps and Sets in memory.
  ["src/app/api/courses/groups/[groupId]/exercises/route.ts", "in memory", "if (doc.exists) nameByUid.set(doc.id, displayNameOf(doc.data() ?? {}));", IN_MEMORY],
  ["src/app/api/courses/groups/[groupId]/exercises/route.ts", "in memory", "for (const uid of memberUids) byUid.set(uid, []);", IN_MEMORY],
  ["src/app/api/courses/runs/[runId]/apply-template/route.ts", "in memory", 'if (entry.kind === "week") planNumbers.set(entry.weekId, entry.weekNumber);', IN_MEMORY],
  ["src/app/api/courses/runs/[runId]/comments/route.ts", "in memory", "if (doc.exists) nameByUid.set(doc.id, displayNameOf(doc.data() ?? {}));", IN_MEMORY],
  ["src/app/api/courses/runs/[runId]/my-exercises/route.ts", "in memory", "nameByUid.set(doc.id, displayNameOf(doc.data() ?? {}));", IN_MEMORY],
  ["src/app/api/courses/runs/[runId]/my-exercises/route.ts", "in memory", "firstNameByUid.set(doc.id, firstNameOfUser(doc.data() ?? {}) || displayNameOf(doc.data() ?? {}));", IN_MEMORY],
  ["src/app/api/courses/runs/[runId]/overview/route.ts", "in memory", "answers.set(`${data.weekId}::${data.exerciseId}`, readWrittenAnswer(data));", IN_MEMORY],
  ["src/app/api/courses/runs/[runId]/overview/route.ts", "in memory", "if (doc.exists) nameByUid.set(doc.id, displayNameOf(doc.data() ?? {}));", IN_MEMORY],
  ["src/app/api/courses/runs/[runId]/overview/route.ts", "in memory", "ownRegisters.set(entry.key, snap.data() ?? {});", IN_MEMORY],
];

/**
 * Every helper that writes Firestore and names either store, or that a
 * walked route imports: `[file, writes, why]`, `writes` the number of
 * Firestore writes the walk counts in it.
 */
const HELPERS = [
  [
    "src/lib/firestore/accountDeletion.ts",
    78,
    "deletes an account's rows in every store, the two stores included, when the account itself is deleted: deliberate, and never because a week changed",
  ],
  [
    "src/lib/firestore/courseDeletion.ts",
    22,
    "deletes a course's rows in every store, the two stores included, when the course is destroyed: deliberate, and never because a week changed",
  ],
  [
    "src/features/courses/progressMutations.ts",
    1,
    "the browser's one write of the ticks store: a member's own rating and comments, the tick carried through as stored; bounded by `firestore.rules` (create and update only through `progressShapeOk()`, delete an admin's alone)",
  ],
  ["src/lib/courses/feedback/access.ts", 1, "the week's own record of the version feedback was about (`courseWeekWork`); no answer row"],
  ["src/lib/courses/weekWork/firstRead.ts", 2, "when a facilitator first read a person's work; no answer row"],
  ["src/lib/courses/weekWork/own.ts", 1, "a row of the work log for each save, send and emptying (`courseWorkLog`); no answer row"],
  ["src/lib/courses/weeksTab/fill.ts", 2, "a run's own week documents and its record of the template a copy came from; no answer row"],
  ["src/lib/legal/courseworkUseStamp.ts", 2, "the account's own stamp of when it agreed to its coursework being used (`users`); no answer row"],
];

/** `path` relative to the repository, with forward slashes. */
const rel = (path) => relative(REPO, path).split("\\").join("/");

/** A receiver or a first argument that is a document reference: a name that says so, or a `doc(` or `…Ref(` that builds one. */
function isReference(expr) {
  return /^(?:[\w$.?]*\.)?(?:ref|[\w$]*Refs?)(?:\[[^\]]*\])?$/.test(expr) || /\bdoc\(|\b[\w$]*Ref\(/.test(expr);
}

/** The expression a call is made on: read back from its dot over names, dots and whole brackets. */
function receiverBefore(code, dot) {
  let at = dot;
  while (at > 0) {
    const c = code[at - 1];
    if (c === ")" || c === "]") {
      const open = c === ")" ? "(" : "[";
      let depth = 0;
      let i = at - 1;
      for (; i >= 0; i -= 1) {
        if (code[i] === c) depth += 1;
        else if (code[i] === open && --depth === 0) break;
      }
      if (i < 0) break;
      at = i;
    } else if (/[\w$.?]/.test(c)) at -= 1;
    else break;
  }
  return code.slice(at, dot);
}

/** What one call is: a Firestore write of some kind, a Map or Set in memory, or null for `FieldValue.delete()`. */
function kindOf(code, at, name) {
  const receiver = receiverBefore(code, at - 1);
  if (/(?:^|\.)FieldValue$/.test(receiver)) return null;
  const open = at + name.length;
  const end = balancedEnd(code, open);
  const args = end < 0 ? code.slice(open + 1) : code.slice(open + 1, end);
  const first = args.split(/,(?![^({[]*[)}\]])/)[0]?.trim() ?? "";
  const toReference = isReference(receiver.replace(/\?$/, "")) || isReference(first);
  if (name === "recursiveDelete") return "deletes tree";
  if (!toReference) return "in memory";
  if (name === "delete") return "deletes document";
  if (name === "update") return "updates";
  if (name === "create") return "creates";
  return /\bmerge\s*:\s*true\b|\bmergeFields\b/.test(args) ? "sets merged" : "sets whole";
}

/** Every call in `code` that can write, one per call: `{ kind, code }`, `code` its line, trimmed. */
function callsIn(code) {
  const out = [];
  const lineOf = (at) => {
    const start = code.lastIndexOf("\n", at) + 1;
    const end = code.indexOf("\n", at);
    return code.slice(start, end < 0 ? undefined : end).trim();
  };
  for (const match of code.matchAll(/\.(set|update|create|delete|recursiveDelete)\(/g)) {
    const kind = kindOf(code, match.index + 1, match[1]);
    if (kind) out.push({ kind, code: lineOf(match.index) });
  }
  for (const match of code.matchAll(/\b(setDoc|updateDoc|deleteDoc|addDoc)\(/g)) out.push({ kind: "browser write", code: lineOf(match.index) });
  for (const match of code.matchAll(/FieldValue\.delete\(\)|\bdeleteField\(\)/g)) out.push({ kind: "deletes field", code: lineOf(match.index) });
  // A field delete inside a `.set(` names that call's line too: both are listed, the call and the delete.
  return out;
}

/** Calls the reader cannot place: a call split from its name across a line, or named by a string. */
function unplaceable(code) {
  return [
    ...[...code.matchAll(/\.(?:set|update|create|delete|recursiveDelete)\s*\n\s*\(/g)].map((match) => match[0].trim()),
    ...[...code.matchAll(/\[\s*"(?:set|update|create|delete|recursiveDelete)"\s*\]\s*\(/g)].map((match) => match[0].trim()),
  ];
}

const WRITES = new Set(["deletes document", "deletes field", "deletes tree", "updates", "creates", "sets merged", "sets whole", "browser write"]);

/** A file as code, checked readable. */
function codeOf(path) {
  const source = readFileSync(path, "utf8");
  const code = stripSource(source, { keepStrings: true });
  assertReadable(source, code, rel(path), assert);
  return code;
}

/** The files a route imports from `src`, as paths that exist. */
function importsOf(path, code) {
  const out = [];
  for (const [, spec] of code.matchAll(/from\s+"(@\/[^"]+|\.{1,2}\/[^"]+)"/g)) {
    const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : join(dirname(path), spec);
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) {
      if (existsSync(candidate) && /\.tsx?$/.test(candidate)) {
        out.push(candidate);
        break;
      }
    }
  }
  return out;
}

/** The walk: each route that names either store with its calls, and each helper with its count of writes. */
function walk() {
  const routes = [];
  const helpers = new Map();
  const unread = [];
  const routeFiles = new Set();
  for (const path of walkRoutes(API)) {
    const code = codeOf(path);
    if (!STORE.test(code)) continue;
    routeFiles.add(path);
    routes.push({ file: rel(path), calls: callsIn(code) });
    unread.push(...unplaceable(code).map((call) => `${rel(path)}: ${call}`));
    for (const imported of importsOf(path, code)) helpers.set(imported, null);
  }
  for (const path of walkSource(SRC)) {
    if (routeFiles.has(path) || path.endsWith("route.ts")) continue;
    const code = codeOf(path);
    if (STORE.test(code)) helpers.set(path, code);
  }
  const counted = [];
  for (const [path, known] of helpers) {
    if (routeFiles.has(path)) continue;
    const code = known ?? codeOf(path);
    const writes = callsIn(code).filter((call) => WRITES.has(call.kind)).length;
    unread.push(...unplaceable(code).map((call) => `${rel(path)}: ${call}`));
    if (writes > 0) counted.push({ file: rel(path), writes });
  }
  return { routes, helpers: counted, unread };
}

const key = (file, kind, code) => `${file} · ${kind} · ${code}`;

/** A multiset of keys, as counts. */
function counted(keys) {
  const out = new Map();
  for (const each of keys) out.set(each, (out.get(each) ?? 0) + 1);
  return out;
}

describe("nothing a person wrote is taken away because the week changed under it", () => {
  const found = walk();
  const listed = [...ROUTE_CALLS, ...STAGING_LINE.calls];

  test("the walk finds the routes that write a person's week, and reads each as code", () => {
    const files = found.routes.map((route) => route.file);
    for (const expected of [
      ANSWER_ROUTE,
      "src/app/api/courses/runs/[runId]/reflections/[promptId]/route.ts",
      "src/app/api/courses/runs/[runId]/fill-in-boxes/[boxId]/route.ts",
      "src/app/api/courses/runs/[runId]/ticks/[itemId]/route.ts",
      SUMMER,
      ...STAGING_LINE.routes,
    ]) {
      assert.ok(files.includes(expected), `the walk no longer finds ${expected}`);
    }
  });

  test("every call in a walked route is listed with what it is and why, and every listed one is still there", () => {
    const want = counted(listed.map(([file, kind, code]) => key(file, kind, code)));
    const have = counted(found.routes.flatMap((route) => route.calls.map((call) => key(route.file, call.kind, call.code))));
    const unlisted = [...have].filter(([each, n]) => (want.get(each) ?? 0) < n).map(([each]) => each);
    const gone = [...want].filter(([each, n]) => (have.get(each) ?? 0) < n).map(([each]) => each);
    assert.deepEqual(unlisted, [], `calls in a route that writes a person's week, not listed in ROUTE_CALLS with what they are and why:\n${unlisted.join("\n")}`);
    assert.deepEqual(gone, [], `listed calls no longer found (take the entry out, or list the line as it is now):\n${gone.join("\n")}`);
  });

  test("every helper that writes Firestore and names either store, or that a walked route imports, is listed with its count of writes", () => {
    const want = new Map(HELPERS.map(([file, writes]) => [file, writes]));
    const have = new Map(found.helpers.map((helper) => [helper.file, helper.writes]));
    const wrong = [...have].filter(([file, writes]) => want.get(file) !== writes).map(([file, writes]) => `${file}: ${writes} writes, listed as ${want.get(file) ?? "nothing"}`);
    const gone = [...want].filter(([file]) => !have.has(file)).map(([file, writes]) => `${file}: listed with ${writes} writes, found writing nothing`);
    assert.deepEqual(wrong, [], `helpers not listed in HELPERS as they are:\n${wrong.join("\n")}`);
    assert.deepEqual(gone, [], `listed helpers no longer writing:\n${gone.join("\n")}`);
  });

  test("a call the reader cannot place is reported, never passed", () => {
    assert.deepEqual(found.unread, [], `calls the reader cannot place: write them as a call on one line, by name:\n${found.unread.join("\n")}`);
  });

  test("each reason says something, and each test it names exists", () => {
    for (const [file, kind, code, why, heldBy] of listed) {
      assert.ok(typeof why === "string" && why.length >= 30, `${key(file, kind, code)}: give a reason`);
      if (!heldBy) continue;
      const [testFile, title] = heldBy;
      const source = readFileSync(join(REPO, testFile), "utf8");
      assert.ok(source.includes(`test(${JSON.stringify(title)}`), `${key(file, kind, code)}: ${testFile} has no test called ${JSON.stringify(title)}`);
    }
    for (const [file, , why] of HELPERS) assert.ok(why.length >= 30, `${file}: give a reason`);
  });

  test("the reader sees each form of write, on any receiver, merged or not: none can pass as nothing to list", () => {
    const sample = [
      "tx.delete(ref);",
      "t.delete(ref);",
      "txn.delete(answerRef);",
      "writer.delete(ref);",
      "await ref.delete();",
      "await db.recursiveDelete(ref);",
      "write.text = FieldValue.delete();",
      "tx.set(ref, {\n  a: 1,\n});",
      "t.set(ref, { a: 1 });",
      "tx.create(ref, { a: 1 });",
      "tx.update(ref, { text: \"\", boxes: {} });",
      "tx.set(ref, { boxes: {} }, { merge: true });",
      "tx.set(ref, { text: \"\" }, { merge: true });",
      "batch.set(weeksCol.doc(id), { a: 1 }, { mergeFields: ['a'] });",
      'await db.collection("courseExerciseResponses").doc(exerciseResponseId(runId, uid, weekId, id)).set({ a: 1 });',
      "await setDoc(ref, { a: 1 });",
      "byUid.set(uid, []);",
    ].join("\n");
    assert.deepEqual(
      callsIn(sample).map((call) => call.kind).sort(),
      [
        "deletes document",
        "deletes document",
        "deletes document",
        "deletes document",
        "deletes document",
        "deletes tree",
        "sets whole",
        "sets whole",
        "creates",
        "updates",
        "sets merged",
        "sets merged",
        "sets merged",
        "sets whole",
        "in memory",
        "browser write",
        "deletes field",
      ].sort(),
      "each form found once",
    );
    assert.deepEqual(unplaceable('tx.set\n(ref, {});\ntx["delete"](ref);'), [".set\n(", '["delete"]('], "a call the reader cannot place is named");
  });
});
