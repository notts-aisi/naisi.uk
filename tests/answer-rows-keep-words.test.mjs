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
 * WHAT IS A CALL. Code is read with `stripSource` (comments out, strings
 * kept). A call is a write name (`set`, `update`, `create`, `delete`,
 * `recursiveDelete`) called on the spot: after a dot with any spacing, a line
 * break included (`tx.delete (ref)`, `tx\n  .delete(ref)`), as an optional call
 * (`tx.delete?.(ref)`), or named in brackets in any quote (`tx["delete"](ref)`,
 * `tx['delete'](ref)`, a template). Its kind comes from the name, and for a
 * `set` from whether it merges; never from what its receiver or its argument
 * is called. Beside them: a browser `setDoc`, `updateDoc`, `deleteDoc` or
 * `addDoc`, and a field delete (`FieldValue.delete()`, under any name
 * `FieldValue` is imported or kept as, or the browser's `deleteField()`).
 *  - "In memory" is one thing only: a call whose receiver is a bare name that
 *    every declaration in the file makes a `new Map` or a `new Set`. Anything
 *    else is counted as the write its name says, whatever it really is (a hash's
 *    `update`, a URL's query, a Map handed in), and its reason says what it is.
 *  - A write name or the field delete reached and NOT called on the spot
 *    (`tx.delete.bind(tx)`, `const drop = FieldValue.delete`, `tx["set"]`) is
 *    REPORTED, never passed: a property that only shares the name is listed
 *    in `NOT_CALLS` with what it is.
 *  - Not seen, said here so nobody relies on it: a write name taken out by
 *    destructuring (`const { delete: drop } = tx`), and a parameter that shares
 *    its name with a Map declared in the same file.
 *
 * THE WALK.
 *  - Routes: every `route.ts` under `src/app/api` that names either store, by
 *    its collection name or its id builder (`exerciseResponseId`,
 *    `courseProgressId`). EVERY call in it is listed in `ROUTE_CALLS` by its
 *    file, its kind and its line of code, with why it never takes away words
 *    a person wrote under a block that has since changed; where that is a
 *    behaviour, the test that holds it is named, and must exist.
 *  - Helpers: every other file under `src` that names either store, every
 *    file a walked route imports, and every file a helper imports in turn
 *    (type-only imports aside), read the same way. Each that holds a call
 *    that is not in memory is listed in `HELPERS` with how many of each kind
 *    it holds and why. That names the two deliberate deletions of the
 *    stores' rows (an account's, a course's) and the one browser writer of
 *    the ticks store, `src/features/courses/progressMutations.ts`
 *    (`firestore.rules`, `match /courseProgress`: create and update only
 *    through `progressShapeOk()`, the caller's own row with its fields held
 *    to their shape; delete an admin's alone).
 *
 * Checked in both directions: a call, a helper or a kind found and not
 * listed fails, and one listed and no longer found fails, so a new route, a
 * changed line in an old one, or a helper whose writes change in number or
 * in kind has to say what it does to people's words.
 *
 * Today's rule for a person's own box, which every "theirs" reason below
 * rests on: a person may empty a box of their own. An emptied box is stored
 * as nothing (its row deleted) unless an earlier version is kept on the row,
 * the row holds something else they wrote (a task's other part, a sent
 * answer, which cannot be emptied), or words sit where the block no longer
 * asks for them, which a save keeps as an earlier version before it takes
 * them off.
 *
 * THE STAGING LINE. Routes, calls, helpers and test files that are not on the
 * live branch, or that differ there, are named in `STAGING_LINE` and nowhere
 * else: a cut of this file for the live branch replaces that one constant's
 * contents and changes nothing more.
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
/** A call on a `Map` or a `Set` the route declares, in memory: nothing is written. */
const IN_MEMORY = "a Map or a Set the route declares, in memory, built for the answer; nothing is written";

/** Helpers' calls by a write name that write nothing, counted as the rule is. */
const MAPS = "Maps and Sets handed in by the caller or held in a record this file builds, filled in memory while reading; nothing is written";
const HASH = "a hash's `update`, in memory; nothing is written";
const URL_QUERY = "a URL's query built in memory (`URLSearchParams.set`); nothing is written";
const COOKIES = "the request's cookies, set or cleared on the answer the route sends; nothing is written to Firestore";
/** The two deliberate deletions. */
const ACCOUNT_DELETION =
  "deletes or clears an account's rows in every store, the two stores included, when the account itself is deleted: deliberate, and never because a week changed";
const COURSE_DELETION =
  "deletes a course's rows in every store, the two stores included, and its files in Storage, with its own audit record, when the course is destroyed: deliberate, and never because a week changed";

/**
 * EVERYTHING HERE THAT IS ONLY ON THE STAGING LINE, OR DIFFERS THERE: the link
 * box and task routes and the task suite that holds one of their reasons;
 * the helpers only the staging line has or reaches (an intake's decisions and
 * offers); and the helpers whose writes differ in number between the lines
 * (the two deletions, the two week readers, the record of openings). A cut
 * for the live branch replaces this constant's contents with what is true
 * there, and nothing else in this file changes.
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
    ["src/app/api/courses/runs/[runId]/work-read/route.ts", "in memory", "out.set(id, version);", IN_MEMORY],
    ["src/app/api/courses/runs/[runId]/work-read/route.ts", "in memory", "out.set(id, kind);", IN_MEMORY],
    ["src/app/api/courses/runs/[runId]/work-read/route.ts", "in memory", 'const stale = (id: string) => notSaved.set(id, { id, why: "stale", error: READ_MARK_STALE });', IN_MEMORY],
    ["src/app/api/courses/runs/[runId]/work-read/route.ts", "in memory", "if (refusal) notSaved.set(id, refusal);", IN_MEMORY],
    ["src/app/api/courses/runs/[runId]/work-read/route.ts", "in memory", "pointing.set(id, kind ? { kind, role: gate.byRole } : null);", IN_MEMORY],
    ["src/app/api/courses/runs/[runId]/work-read/route.ts", "in memory", "if (entry) ownNow.set(id, entry.kind);", IN_MEMORY],
    ["src/app/api/courses/runs/[runId]/work-read/route.ts", "in memory", "else ownNow.delete(id);", IN_MEMORY],
    [
      "src/app/api/courses/runs/[runId]/work-read/route.ts",
      "sets merged",
      "tx.set(ref, { runId, uid: asked.uid, weekId: asked.weekId, weekNumber: asked.weekNumber, ...readChanges, ...pointOutChanges }, { merge: true });",
      "the team's read marks and point-outs on the person's week record (`courseWeekWork`), each by its own key; no answer row is written or read for its words",
    ],
    [
      "src/app/api/courses/runs/[runId]/asked-again/route.ts",
      "sets merged",
      "tx.set(",
      "an ask for a piece again and the team's mark of read on the person's week record (`courseWeekWork`), each by its own key; the answer row is read for the piece's facts and never written",
    ],
    [
      "src/app/api/courses/runs/[runId]/asked-again/route.ts",
      "sets whole",
      "tx.set(",
      "the one reminder's record of an ask (`courseNudges`), made once under an id of its own; no answer row",
    ],
  ],
  helpers: [
    // CHANGED ON PURPOSE: a session report in two parts whose writer's account goes is moved to an automatic id by a
    // create and a delete of its own, beside the eight questions' (one more of each); and a member of staff named in
    // staff's lines on such a report is made nobody there by an update of its own (one more update); and part one of
    // such a report its writer never sent goes with the writer's account by a delete of its own (one more delete).
    // And on a register of a course an intake names, how late the person whose account goes arrived (`lateBy`) and the note on their line (`lineNotes`) are each taken off by an update deleting that field (two more updates, two more field deletes).
    // And on a register, when the group's facilitators were emailed that the person whose account goes said they can't make a session (`missedEmailed`) is taken off by an update deleting that field (one more update, one more field delete).
    // And the reminders of the pieces of the person whose account goes that were asked for again (`courseNudges`) are deleted by a batch delete of their own (one more delete).
    // And on a term's form, the person whose account goes comes off an intake's co-leads (`coLeadUids`), the first co-lead who stands moving up when they were its lead, inside the one update of that form that clears their other roles there (no more calls of any kind).
    // And a claim the person whose account goes held on the email of a decision on an application to facilitate (`sending`, in `courseFacilitating`) is let go by an update of its own (one more update).
    // And the person's own counter of changes to their sessions on each run they hold a place on (`courseNudges`, `emailrate__visitperson__<run>__<uid>`) goes in the batch that deletes their places (one more delete).
    // And a co-facilitator's standing the person whose account goes ended, putting them back to a participant (`endedByUid`, in `courseFacilitating`), is cleared of them by an update of its own (one more update).
    ["src/lib/firestore/accountDeletion.ts", { "deletes document": 32, updates: 44, "deletes tree": 1, creates: 2, "deletes field": 16 }, ACCOUNT_DELETION],
    ["src/lib/firestore/courseDeletion.ts", { "deletes document": 9, updates: 11, "deletes tree": 1, "sets whole": 1, creates: 1 }, COURSE_DELETION],
    ["src/lib/courses/weekWork/readers.ts", { "sets whole": 7 }, MAPS],
    ["src/lib/courses/facilitatorWeek/readers.ts", { "sets whole": 13 }, MAPS],
    ["src/lib/firestore/recordOpenings.ts", { creates: 6 }, "a record of each opening of a person's record (`RECORD_OPENINGS_COLLECTION`), only ever added; no answer row"],
    ["src/lib/applications/intakes/accountApproval.ts", { updates: 1, "deletes field": 2 }, "an account approved when its holder takes a place an intake offered (`users`); no answer row"],
    ["src/lib/applications/intakes/apply/answerFit.ts", { "sets whole": 2 }, MAPS],
    ["src/lib/applications/intakes/everybody/load.ts", { "sets whole": 1 }, MAPS],
    ["src/lib/applications/intakes/everybody/model.ts", { "sets whole": 1 }, MAPS],
    ["src/lib/courses/weekEdit/stillShown.ts", { "sets whole": 2 }, MAPS],
    ["src/lib/applications/intakes/confirmationTest.ts", { updates: 1 }, HASH],
    [
      "src/lib/applications/intakes/decide/assess.ts",
      { updates: 2, "sets merged": 2, "deletes field": 2 },
      "an intake decision's assessment and its claim, on the decision record; one `update` by name is a hash's, in memory; no answer row",
    ],
    ["src/lib/applications/intakes/decide/emailMarker.ts", { updates: 5, "deletes field": 2 }, "an email's claim and outcome, on the intake record its caller hands in; no answer row"],
    [
      "src/lib/applications/intakes/decide/handOver.ts",
      { updates: 4, creates: 3 },
      "a place handed over to a course: its application row, the course record's status and the audit entry; no answer row",
    ],
    ["src/lib/applications/intakes/decide/invite.ts", { "sets whole": 1, creates: 1, updates: 1 }, "an invitation's intake application, and the course record's status; no answer row"],
    ["src/lib/applications/intakes/decide/offerGroup.ts", { updates: 1 }, "the group a chase of an offer said, kept on the decision's send entry; no answer row"],
    ["src/lib/applications/intakes/decide/outcomeTest.ts", { updates: 1 }, HASH],
    ["src/lib/applications/intakes/decide/sendOne.ts", { "sets merged": 1, updates: 2 }, "a decision's send, marked on the decision and on the application; no answer row"],
    ["src/lib/applications/roles.ts", { updates: 3 }, "an account's reviewer flag (`users`) and a term's form record; no answer row"],
    // Reached since the facilitator guide's gate asks a person's own standing (its fourth door, through `facilitating/noGroup.ts`).
    // And a co-facilitator's standing is ended when they are put back to a participant (`endStandingIn`: one more update).
    [
      "src/lib/courses/facilitating/standingStore.ts",
      { creates: 1, "sets whole": 1, updates: 3 },
      "a facilitator's standing on a run (`courseFacilitating`): created, replaced whole once it has ended, ended when a co-facilitator is put back to a participant, and the email asking for their availability claimed and taken back; no answer row",
    ],
    [
      "src/lib/courses/coursework/readMarks.ts",
      { "deletes field": 3 },
      "a read mark, a point-out on a piece, or a writer's whole point-outs taken off the person's week record (`courseWeekWork`) by its own key, in a patch its caller merges; no answer row",
    ],
    ["src/lib/courses/coursework/grid.ts", { "sets whole": 3 }, URL_QUERY],
    [
      "src/lib/courses/feedback/send.ts",
      { "deletes document": 1, "sets whole": 3, updates: 3 },
      "the feedback emails' batch, reached now from an intake's Coursework grid, which reads only its card: the press's lock, its own record of each test and send (`courseFeedbackSends`) and each piece's claim and outcome (`courseFeedback`); no answer row",
    ],
    [
      "src/lib/scheduler/jobs/askedAgainReminders.ts",
      { "sets merged": 1, updates: 5 },
      "the one reminder of a piece asked for again: its record's claim, why it was skipped and when it went (`courseNudges`), and the ask's `remindedAt` on the person's week record (`courseWeekWork`) by the piece's own key; the answer row is read for its facts and never written",
    ],
    ["src/lib/courses/coursework/byQuestionLoad.ts", { "sets whole": 4 }, URL_QUERY],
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
    [SHAPE_TESTS, "a link, text saved, and a link again: the link is in the box they type in, and their first keystroke edits it rather than replacing it"],
  ],
  [
    SUMMER,
    "deletes field",
    "write.linkUrl = linkUrl ? linkUrl : FieldValue.delete();",
    "a link exercise's own link, emptied by the person: theirs to do. Words left from when the exercise asked for them are not touched",
    [SHAPE_TESTS, "text, a link saved, and text again: the text is in the box they type in, and their first keystroke edits it rather than replacing it"],
  ],
  [
    SUMMER,
    "sets merged",
    "tx.set(ref, write, { merge: true });",
    "names only the kind of answer the exercise asks for; the other kind stays on the row as it is, and its writer finds it again in the box after a switch back",
    [SHAPE_TESTS, "text, a link saved, and text again: the text is in the box they type in, and their first keystroke edits it rather than replacing it"],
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
 * Every helper that holds a call that is not in memory: `[file, kinds, why]`,
 * `kinds` how many calls of each kind the walk counts in it. Those only on
 * the staging line, or that differ there, are in `STAGING_LINE.helpers`.
 */
const HELPERS = [
  [
    "src/features/courses/progressMutations.ts",
    { "browser write": 1 },
    "the browser's one write of the ticks store: a member's own rating and comments, the tick carried through as stored; bounded by `firestore.rules` (create and update only through `progressShapeOk()`, delete an admin's alone)",
  ],
  ["src/lib/ai/claude.ts", { creates: 1 }, "a request to the model's API (`messages.create`); nothing is written to Firestore"],
  ["src/lib/applications/handover/run.ts", { updates: 2, creates: 1 }, "a term's form record, stamped as handed over, and a new draft course record it makes; no answer row"],
  ["src/lib/courses/calendarLink.ts", { "sets whole": 1, "deletes document": 1 }, "a person's private calendar link (`calendarLinks`), made and taken back; no answer row"],
  [
    "src/lib/courses/cantMakeIt/seat.ts",
    { "sets merged": 3, updates: 1, "deletes field": 3 },
    "a person's word that they cannot make a session, on that session's register (`courseAttendance`, under their uid) and on their place (`courseEnrolments`), and on an intake's course when the group's facilitators were emailed about it (`missedEmailed`, under their uid); no answer row",
  ],
  ["src/lib/courses/coursework/input.ts", { updates: 1 }, HASH],
  ["src/lib/courses/coursework/model.ts", { "sets whole": 3 }, URL_QUERY],
  ["src/lib/courses/coursework/question.ts", { "sets whole": 6 }, URL_QUERY],
  ["src/lib/courses/excused/ask.ts", { creates: 1 }, "a person's request to be excused (`COURSE_REQUESTS_COLLECTION`); no answer row"],
  [
    "src/lib/courses/excused/decide.ts",
    { updates: 5, "sets merged": 2 },
    "a request to be excused, decided (`COURSE_REQUESTS_COLLECTION`), and the session's register it changes (`courseAttendance`, under the person's uid); no answer row",
  ],
  ["src/lib/courses/facilitatorGuide/store.ts", { "sets whole": 1 }, "a course's guide for its facilitators (`COURSE_FACILITATOR_GUIDE_COLLECTION`); no answer row"],
  ["src/lib/courses/feedback/access.ts", { "sets merged": 1 }, "the week's own record of the version feedback was about (`courseWeekWork`); no answer row"],
  ["src/lib/courses/groupWeekWork/load.ts", { "sets whole": 1 }, MAPS],
  [
    "src/lib/courses/joiningOnline/gone.ts",
    { "sets merged": 1, "deletes field": 3 },
    "a person's word about joining a session online, taken off that session's register (`courseAttendance`, under their uid) when they leave; no answer row",
  ],
  [
    "src/lib/courses/joiningOnline/seat.ts",
    { "sets merged": 4, "deletes field": 3 },
    "a person's word that they will join a session online, on that session's register (`courseAttendance`, under their uid); no answer row",
  ],
  [
    "src/lib/courses/nextWeekEmail.ts",
    { "sets whole": 1, creates: 2, updates: 2 },
    "the next week email's markers (`courseNudges`): a resend's record on the group's marker, written once by a force over the claim and once inside the transaction that compares the claim with what a Resend was offered over; the one `set` by name is a Map held in the plan this file builds, in memory; no answer row",
  ],
  [
    "src/lib/courses/registerCorrection/line.ts",
    { "sets merged": 2, "sets whole": 2, "deletes field": 6 },
    "a register line corrected by staff (`courseAttendance`, under the person's uid) and the audit entry of it (`COURSE_AUDIT_COLLECTION`); no answer row",
  ],
  ["src/lib/courses/teams/told.ts", { updates: 1 }, HASH],
  ["src/lib/courses/weekBlocks/markdownRead.ts", { "sets whole": 5 }, "a Map of the reader's rules held on the reader (`this.rules`), in memory; nothing is written"],
  ["src/lib/courses/weekEdit/counts.ts", { "sets whole": 1 }, "a Map handed in, filled in memory to count who wrote where; nothing is written"],
  ["src/lib/courses/weekReview/store.ts", { "sets whole": 1 }, "a week's review by staff (`COURSE_WEEK_REVIEWS_COLLECTION`); no answer row"],
  [
    "src/lib/courses/weekWork/firstRead.ts",
    { "sets whole": 2, creates: 1, "sets merged": 1 },
    "when a facilitator first read a person's work (`courseWeekWork`, merged) and the one record of since when that is kept (`config`, made once); the two other `set`s by name are a WeakMap and a Map in memory; no answer row",
  ],
  ["src/lib/courses/weekWork/own.ts", { "sets whole": 1 }, "a row of the work log for each save, send and emptying (`courseWorkLog`); no answer row"],
  ["src/lib/courses/weeksTab/fill.ts", { "sets whole": 1, updates: 1 }, "a run's own week documents and its record of the template a copy came from; no answer row"],
  ["src/lib/email/courseFacilitatorEmails.ts", { "sets whole": 1 }, "the email throttle's record (`THROTTLE_COLLECTION`); no answer row"],
  ["src/lib/email/noticeCaps.ts", { "sets whole": 1 }, "the notice cap's record (`THROTTLE_COLLECTION`); no answer row"],
  ["src/lib/events/checkIns.ts", { updates: 2, "sets whole": 1, "deletes document": 2 }, "an event's check-in records and the event's stamp of its door opening; no answer row"],
  ["src/lib/events/ics.ts", { "sets whole": 4 }, URL_QUERY],
  ["src/lib/events/invitationRecords.ts", { "deletes document": 3 }, "an event's invitation and audience records, deleted with the event; no answer row"],
  ["src/lib/firebase/impersonation.ts", { "sets whole": 1, "deletes document": 1 }, COOKIES],
  ["src/lib/firebase/session.ts", { "sets whole": 1, "deletes document": 2 }, COOKIES],
  ["src/lib/firestore/checkInWeeks.ts", { creates: 1 }, "a week's check-in record, made once (`CHECK_IN_WEEKS_COLLECTION`); no answer row"],
  ["src/lib/firestore/courseLookedAt.ts", { "sets merged": 1, "deletes document": 1 }, "when a member of staff last looked at each view of a course's Feedback tab (`COURSE_LOOKED_AT_COLLECTION`), and its deletion with their account; no answer row"],
  ["src/lib/firestore/emailSends.ts", { updates: 1 }, "the log of emails sent (`emailSends`); no answer row"],
  ["src/lib/firestore/memberRecords.ts", { "sets merged": 1, "sets whole": 1 }, "a member's record and its entry for each application (`MEMBER_RECORDS_COLLECTION`); no answer row"],
  ["src/lib/firestore/subscriptions.ts", { "sets whole": 2, "deletes document": 1, updates: 5, "deletes field": 1 }, "mailing list subscriptions and their history; no answer row"],
  ["src/lib/firestore/suppression.ts", { "sets merged": 1 }, "the list of addresses not to email (`suppressedEmails`); no answer row"],
  ["src/lib/kairos/choice.ts", { "deletes document": 1 }, "a person's Kairos choice (`KAIROS_CHOICES_COLLECTION`), deleted with the account and never written; no answer row"],
  ["src/lib/legal/courseworkUseStamp.ts", { updates: 2 }, "the account's own stamp of when it agreed to its coursework being used (`users`); no answer row"],
  [
    "src/lib/memberNotes/store.ts",
    { "sets whole": 2, updates: 1, "deletes document": 1, "deletes field": 1 },
    "notes staff write about a member (`MEMBER_NOTES_COLLECTION`), written, edited and deleted by staff; no answer row",
  ],
  ["src/lib/ratings/store.ts", { "deletes document": 2, "sets whole": 2 }, "ratings between people on a course and their sheet (`RATINGS_COLLECTION`); no answer row"],
  ["src/lib/scheduler/jobs/registerReminders.ts", { "sets whole": 1 }, "a Map held in the job's state, in memory; nothing is written by that call"],
  ["src/lib/scheduler/markers.ts", { creates: 2, "sets merged": 6 }, "the scheduler's markers (`SCHEDULER_MARKERS_COLLECTION`); no answer row"],
  ["src/lib/surveys/namesOff.ts", { updates: 3, "deletes document": 2 }, "a survey's answers and people, names taken off once it closes, and the survey's stamp of that; no answer row"],
];

/** A write name reached and not called that is not a write: `[file, code, why]`, by its line of code. */
const NOT_CALLS = [
  [
    "src/lib/courses/facilitatingEmail.ts",
    "(about.set ? `${about.set}, or ${fix} in Email designs, then publish again.` : `${capitalise(fix)} in Email designs, then publish again.`),",
    "`about.set` is a field of a plain record (what to set, in words); no write is named",
  ],
  [
    "src/lib/courses/facilitatingEmail.ts",
    "(about.set ? `${about.set}, or ${fix} in Email designs, then publish again.` : `${capitalise(fix)} in Email designs, then publish again.`),",
    "the same field, read again inside the sentence it makes; no write is named",
  ],
];

/** `path` relative to the repository, with forward slashes. */
const rel = (path) => relative(REPO, path).split("\\").join("/");

const NAMES = "set|update|create|delete|recursiveDelete";
/** A write name called on the spot: after a dot with any spacing, or in brackets in any quote, then an optional call. */
const CALL = new RegExp(String.raw`(?:\.\s*(${NAMES})|\[\s*(["'\x60])(${NAMES})\2\s*\])\s*(?:\?\.\s*)?\(`, "g");
/** The same names reached and not called on the spot. */
const NOT_CALLED = new RegExp(String.raw`(?:\.\s*(?:${NAMES})\b|\[\s*(["'\x60])(?:${NAMES})\1\s*\])(?!\s*(?:\?\.\s*)?\()`, "g");

/** The line `at` sits on, trimmed. */
function lineAt(code, at) {
  const start = code.lastIndexOf("\n", at) + 1;
  const end = code.indexOf("\n", at);
  return code.slice(start, end < 0 ? undefined : end).trim();
}

/** The expression a call is made on: read back from `end` over names, dots, `?`, `!` and whole brackets. */
function receiverBefore(code, end) {
  let at = end;
  while (at > 0 && /[\s?!]/.test(code[at - 1])) at -= 1;
  const stop = at;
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
    } else if (/[\w$.?!]/.test(c)) at -= 1;
    else break;
  }
  return code.slice(at, stop).replace(/[?!]+$/, "");
}

/** Every name `FieldValue` goes by in `code`: itself, an import's alias, or a name it is kept as. */
function fieldValueNames(code) {
  const names = ["FieldValue"];
  for (const [, alias] of code.matchAll(/\bFieldValue\s+as\s+([\w$]+)/g)) names.push(alias);
  for (const [, alias] of code.matchAll(/\b(?:const|let|var)\s+([\w$]+)\s*=\s*(?:[\w$.]*\.)?FieldValue\s*;/g)) names.push(alias);
  return names;
}

/**
 * Each bare name declared in `code`, with where and whether that declaration
 * makes a `new Map` or a `new Set`: a call on a name is in memory only when
 * the declaration of that name nearest above the call is one.
 */
function declarationsIn(code) {
  const out = new Map();
  for (const match of code.matchAll(/\b(?:const|let|var)\s+([\w$]+)\b([^;\n]*)/g)) {
    const memory = /^\s*(?::.*?)?=\s*new\s+(?:Map|Set)\s*[<(]/.test(match[2]);
    out.set(match[1], [...(out.get(match[1]) ?? []), { at: match.index, memory }]);
  }
  return out;
}

/** Whether `name`, called at `at`, is a Map or a Set in memory: its nearest declaration above says so. */
function inMemory(declarations, name, at) {
  const above = (declarations.get(name) ?? []).filter((each) => each.at < at);
  return above.length > 0 && above[above.length - 1].memory;
}

/** Every call in `code` that can write, in the order they stand: `{ kind, code }`, `code` its line, trimmed. */
function callsIn(code) {
  const out = [];
  const fieldValues = fieldValueNames(code);
  const declarations = declarationsIn(code);
  for (const match of code.matchAll(CALL)) {
    const name = match[1] ?? match[3];
    const receiver = receiverBefore(code, match.index);
    // A field delete: counted once, below.
    if (name === "delete" && fieldValues.some((each) => receiver === each || receiver.endsWith(`.${each}`))) continue;
    const open = match.index + match[0].length - 1;
    const end = balancedEnd(code, open);
    const args = end < 0 ? code.slice(open + 1) : code.slice(open + 1, end);
    let kind;
    if (inMemory(declarations, receiver, match.index)) kind = "in memory";
    else if (name === "recursiveDelete") kind = "deletes tree";
    else if (name === "delete") kind = "deletes document";
    else if (name === "update") kind = "updates";
    else if (name === "create") kind = "creates";
    else kind = /\bmerge\s*:\s*true\b|\bmergeFields\b/.test(args) ? "sets merged" : "sets whole";
    out.push({ at: match.index, kind, code: lineAt(code, match.index) });
  }
  for (const match of code.matchAll(/\b(?:setDoc|updateDoc|deleteDoc|addDoc)\s*\(/g)) out.push({ at: match.index, kind: "browser write", code: lineAt(code, match.index) });
  const fieldDelete = new RegExp(String.raw`\b(?:${fieldValues.join("|")})\s*\.\s*delete\s*(?:\?\.\s*)?\(|\bdeleteField\s*\(`, "g");
  for (const match of code.matchAll(fieldDelete)) out.push({ at: match.index, kind: "deletes field", code: lineAt(code, match.index) });
  return out.sort((a, b) => a.at - b.at).map(({ kind, code: line }) => ({ kind, code: line }));
}

/** A write name, or the field delete, reached and not called on the spot: each by its line. */
function notCalled(code) {
  return [...code.matchAll(NOT_CALLED)].map((match) => lineAt(code, match.index));
}

/** A file as code, checked readable. */
function codeOf(path) {
  const source = readFileSync(path, "utf8");
  const code = stripSource(source, { keepStrings: true });
  assertReadable(source, code, rel(path), assert);
  return code;
}

/** The files under `src` a file imports, type-only imports aside; and the specifiers it could not find. */
function importsOf(path, code) {
  const found = [];
  const missing = [];
  const typeOnly = new Set();
  for (const match of code.matchAll(/\b(?:import|export)\s+type\s[^;]*?from\s+"([^"]+)"/g)) typeOnly.add(match.index + match[0].length - match[1].length - 1);
  for (const match of code.matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*)"(@\/[^"]+|\.{1,2}\/[^"]+)"/g)) {
    if (typeOnly.has(match.index + match[0].length - match[1].length - 1)) continue;
    const spec = match[1];
    const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : join(dirname(path), spec);
    const file = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((each) => existsSync(each) && /\.tsx?$/.test(each));
    if (file) found.push(file);
    else if (!/\.(?:css|json|svg|png)$/.test(spec)) missing.push(`${rel(path)}: ${spec}`);
  }
  return { found, missing };
}

/**
 * The walk: each route that names either store with its calls; and each
 * helper (a file that names either store, a file a walked route imports, or
 * one a helper imports in turn) with its kinds of call that are not in memory.
 */
function walk() {
  const routes = [];
  const unread = [];
  const missing = [];
  const routeFiles = new Set();
  const direct = new Set();
  const queue = [];
  for (const path of walkRoutes(API)) {
    const code = codeOf(path);
    if (!STORE.test(code)) continue;
    routeFiles.add(path);
    routes.push({ file: rel(path), calls: callsIn(code) });
    unread.push(...notCalled(code).map((line) => ({ file: rel(path), code: line })));
    const imports = importsOf(path, code);
    missing.push(...imports.missing);
    for (const each of imports.found) direct.add(each);
    queue.push(...imports.found);
  }
  for (const path of walkSource(SRC)) {
    if (routeFiles.has(path) || path.endsWith("route.ts")) continue;
    if (STORE.test(codeOf(path))) {
      direct.add(path);
      queue.push(path);
    }
  }
  const seen = new Set();
  const helpers = [];
  while (queue.length > 0) {
    const path = queue.shift();
    if (seen.has(path) || routeFiles.has(path)) continue;
    seen.add(path);
    const code = codeOf(path);
    const imports = importsOf(path, code);
    missing.push(...imports.missing);
    queue.push(...imports.found);
    unread.push(...notCalled(code).map((line) => ({ file: rel(path), code: line })));
    const kinds = {};
    for (const call of callsIn(code)) if (call.kind !== "in memory") kinds[call.kind] = (kinds[call.kind] ?? 0) + 1;
    if (Object.keys(kinds).length > 0) helpers.push({ file: rel(path), kinds });
  }
  return { routes, helpers, unread, missing, direct: new Set([...direct].map(rel)) };
}

const key = (file, kind, code) => `${file} · ${kind} · ${code}`;

/** A multiset of keys, as counts. */
function counted(keys) {
  const out = new Map();
  for (const each of keys) out.set(each, (out.get(each) ?? 0) + 1);
  return out;
}

/** The keys of `have` beyond `want`, and of `want` beyond `have`. */
function differences(want, have) {
  const beyond = (a, b) => [...a].filter(([each, n]) => (b.get(each) ?? 0) < n).map(([each]) => each);
  return { unlisted: beyond(have, want), gone: beyond(want, have) };
}

/** Kinds and their counts, as one comparable line. */
const kindsLine = (kinds) =>
  Object.entries(kinds)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([kind, n]) => `${kind} ${n}`)
    .join(", ");

describe("nothing a person wrote is taken away because the week changed under it", () => {
  const found = walk();
  const listed = [...ROUTE_CALLS, ...STAGING_LINE.calls];
  const helpers = [...HELPERS, ...STAGING_LINE.helpers];

  test("the walk finds the routes that write a person's week, reads each as code, and finds every file it follows", () => {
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
    assert.deepEqual(found.missing, [], `imports the walk could not follow to a file:\n${found.missing.join("\n")}`);
  });

  test("every call in a walked route is listed with what it is and why, and every listed one is still there", () => {
    const want = counted(listed.map(([file, kind, code]) => key(file, kind, code)));
    const have = counted(found.routes.flatMap((route) => route.calls.map((call) => key(route.file, call.kind, call.code))));
    const { unlisted, gone } = differences(want, have);
    assert.deepEqual(unlisted, [], `calls in a route that writes a person's week, not listed in ROUTE_CALLS with what they are and why:\n${unlisted.join("\n")}`);
    assert.deepEqual(gone, [], `listed calls no longer found (take the entry out, or list the line as it is now):\n${gone.join("\n")}`);
  });

  test("every helper with a call that is not in memory is listed with how many of each kind, and every listed one still holds them", () => {
    const want = new Map(helpers.map(([file, kinds]) => [file, kindsLine(kinds)]));
    const have = new Map(found.helpers.map((helper) => [helper.file, kindsLine(helper.kinds)]));
    const wrong = [...have].filter(([file, kinds]) => want.get(file) !== kinds).map(([file, kinds]) => `${file}: ${kinds}; listed as ${want.get(file) ?? "nothing"}`);
    const gone = [...want].filter(([file]) => !have.has(file)).map(([file, kinds]) => `${file}: listed with ${kinds}, found with no call that writes`);
    assert.deepEqual(wrong, [], `helpers not listed in HELPERS (or STAGING_LINE.helpers) as they are:\n${wrong.join("\n")}`);
    assert.deepEqual(gone, [], `listed helpers no longer found or no longer writing:\n${gone.join("\n")}`);
    assert.equal(new Set(helpers.map(([file]) => file)).size, helpers.length, "a helper is listed once");
  });

  test("a helper imported only by another helper is walked, and its calls counted", () => {
    const through = "src/lib/courses/calendarLink.ts";
    assert.ok(!found.direct.has(through), `${through} is now imported by a walked route or names a store: choose another file reached only through a helper`);
    assert.ok(
      found.helpers.some((helper) => helper.file === through),
      `${through}, reached only through another helper, was not walked`,
    );
  });

  test("a write name reached and not called on the spot is reported, unless it is listed as no write", () => {
    const want = counted(NOT_CALLS.map(([file, code]) => `${file} · ${code}`));
    const have = counted(found.unread.map((each) => `${each.file} · ${each.code}`));
    const { unlisted, gone } = differences(want, have);
    assert.deepEqual(unlisted, [], `a write name reached and not called (call it on the spot, by name, or list what it is in NOT_CALLS):\n${unlisted.join("\n")}`);
    assert.deepEqual(gone, [], `listed in NOT_CALLS and no longer found:\n${gone.join("\n")}`);
  });

  test("each reason says something, and each test it names exists", () => {
    for (const [file, kind, code, why, heldBy] of listed) {
      assert.ok(typeof why === "string" && why.length >= 30, `${key(file, kind, code)}: give a reason`);
      if (!heldBy) continue;
      const [testFile, title] = heldBy;
      const source = readFileSync(join(REPO, testFile), "utf8");
      assert.ok(source.includes(`test(${JSON.stringify(title)}`), `${key(file, kind, code)}: ${testFile} has no test called ${JSON.stringify(title)}`);
    }
    for (const [file, , why] of [...helpers, ...NOT_CALLS]) assert.ok(why.length >= 30, `${file}: give a reason`);
  });

  test("the reader sees each form of write, on any receiver and under any spacing, quote or name, and says which line each is on", () => {
    const sample = [
      'import { FieldValue as FV } from "firebase-admin/firestore";',
      "const byUid = new Map<string, string[]>();",
      "const seen = new Set<string>();",
      "tx.delete(ref);",
      "t.delete(ref);",
      "txn.delete(answerRef);",
      "writer.delete(ref);",
      "await ref.delete();",
      "await row.delete();",
      "tx.delete(target);",
      "tx.delete(refs[i]);",
      "tx.delete(responseRef!);",
      "tx.delete(ref as DocumentReference);",
      "tx.delete(responseDoc(db, id));",
      "tx.delete (ref);",
      "tx['delete'](ref);",
      "tx[`delete`](ref);",
      'tx["delete"](ref);',
      "tx.delete?.(ref);",
      "tx",
      "  .delete(ref);",
      "tx.set",
      "(ref, { a: 1 });",
      "answers.doc(id).delete();",
      "await db.recursiveDelete(ref);",
      "write.text = FieldValue.delete();",
      "write.text = FV.delete();",
      "tx.set(ref, {",
      "  a: 1,",
      "});",
      "t.set(ref, { a: 1 });",
      "tx.create(ref, { a: 1 });",
      'tx.update(ref, { text: "", boxes: {} });',
      "tx.set(ref, { boxes: {} }, { merge: true });",
      "tx.set(row, { boxes: {} }, { merge: true });",
      'tx.set(ref, { text: "" }, { merge: true });',
      "batch.set(weeksCol.doc(id), { a: 1 }, { mergeFields: ['a'] });",
      'await db.collection("courseExerciseResponses").doc(exerciseResponseId(runId, uid, weekId, id)).set({ a: 1 });',
      "await setDoc(ref, { a: 1 });",
      "byUid.set(uid, []);",
      "seen.delete(uid);",
      "handedIn.set(uid, []);",
    ].join("\n");
    assert.deepEqual(
      callsIn(sample).map((call) => [call.kind, call.code]),
      [
        ["deletes document", "tx.delete(ref);"],
        ["deletes document", "t.delete(ref);"],
        ["deletes document", "txn.delete(answerRef);"],
        ["deletes document", "writer.delete(ref);"],
        ["deletes document", "await ref.delete();"],
        ["deletes document", "await row.delete();"],
        ["deletes document", "tx.delete(target);"],
        ["deletes document", "tx.delete(refs[i]);"],
        ["deletes document", "tx.delete(responseRef!);"],
        ["deletes document", "tx.delete(ref as DocumentReference);"],
        ["deletes document", "tx.delete(responseDoc(db, id));"],
        ["deletes document", "tx.delete (ref);"],
        ["deletes document", "tx['delete'](ref);"],
        ["deletes document", "tx[`delete`](ref);"],
        ["deletes document", 'tx["delete"](ref);'],
        ["deletes document", "tx.delete?.(ref);"],
        ["deletes document", ".delete(ref);"],
        ["sets whole", "tx.set"],
        ["deletes document", "answers.doc(id).delete();"],
        ["deletes tree", "await db.recursiveDelete(ref);"],
        ["deletes field", "write.text = FieldValue.delete();"],
        ["deletes field", "write.text = FV.delete();"],
        ["sets whole", "tx.set(ref, {"],
        ["sets whole", "t.set(ref, { a: 1 });"],
        ["creates", "tx.create(ref, { a: 1 });"],
        ["updates", 'tx.update(ref, { text: "", boxes: {} });'],
        ["sets merged", "tx.set(ref, { boxes: {} }, { merge: true });"],
        ["sets merged", "tx.set(row, { boxes: {} }, { merge: true });"],
        ["sets merged", 'tx.set(ref, { text: "" }, { merge: true });'],
        ["sets merged", "batch.set(weeksCol.doc(id), { a: 1 }, { mergeFields: ['a'] });"],
        ["sets whole", 'await db.collection("courseExerciseResponses").doc(exerciseResponseId(runId, uid, weekId, id)).set({ a: 1 });'],
        ["browser write", "await setDoc(ref, { a: 1 });"],
        ["in memory", "byUid.set(uid, []);"],
        ["in memory", "seen.delete(uid);"],
        ["sets whole", "handedIn.set(uid, []);"],
      ],
      "each form found once, as its kind, on its line",
    );
  });

  test("a name is in memory only where its nearest declaration above the call is a new Map or Set, and a write name not called on the spot is reported", () => {
    const shadowed = [
      "const rows = new Map();",
      "rows.set(a, b);",
      "function drop(db) {",
      '  const rows = db.doc("x");',
      "  rows.delete();",
      "}",
      "later.set(a, b);",
      "const later = new Map();",
    ].join("\n");
    assert.deepEqual(
      callsIn(shadowed).map((call) => [call.kind, call.code]),
      [
        ["in memory", "rows.set(a, b);"],
        ["deletes document", "rows.delete();"],
        ["sets whole", "later.set(a, b);"],
      ],
      "the same name declared again as something else is not in memory there, and a name not yet declared is counted",
    );
    const reached = [
      "const remove = tx.delete.bind(tx);",
      "const drop = FieldValue.delete;",
      'const write = tx["set"];',
      "const store = tx[`update`];",
      "tx.set.call(tx, ref, {});",
      "const settings = row.settings;",
      "tx.updatedAt = now;",
    ].join("\n");
    assert.deepEqual(
      notCalled(reached),
      ["const remove = tx.delete.bind(tx);", "const drop = FieldValue.delete;", 'const write = tx["set"];', "const store = tx[`update`];", "tx.set.call(tx, ref, {});"],
      "each reached and not called is named; a longer name that starts with one is not",
    );
  });
});
