/**
 * THE OLDER COURSE EDITOR'S LOCKS, while it is retired (run via `npm test`).
 *
 *   PATCH /api/courses/runs/[runId]/weeks/[weekId]/published   { published: false }
 *   POST  /api/courses/runs/[runId]/clone-weeks                { fromRunId, overwrite }
 *
 * ## What this guards
 *
 *  1. UNPUBLISHING A WEEK. The route is the only way a published week is
 *     taken back (firestore.rules refuses the browser write, held by
 *     scripts/rules-tests/tests/course-older-editor-locks.test.mjs). Who: an
 *     admin, a course approver, the course drafter who wrote the run, its
 *     track leads and the lead of the programme that names it; a member, a
 *     facilitator, a reviewer and a drafter who did not write the run get
 *     the same 403 and nothing is written. What it refuses, with the owner's
 *     sentence and no count of people: a week anybody has ticked or written
 *     in, and a week a live group's session for has passed (an archived
 *     group's does not count). That is the whole rule: week 1 open early to
 *     everybody holding a place, with nobody started, is taken back as any
 *     week. A refusal writes nothing.
 *  2. COPYING WEEKS IN FROM ANOTHER RUN WITH REPLACE. Who may copy is decided
 *     before either run is answered for: one 403 for everybody with no right
 *     on the target, whether or not either run is there. Refused once anybody
 *     has started the run, in its transaction, with the board's sentence,
 *     and nothing is written; refused, with the unpublish route's sentence,
 *     when it would unpublish a published week a live group has met for;
 *     copying into weeks the run does not have is never refused for it; a
 *     replace on a run nobody has started goes on.
 *  3. THE QUESTION BEFORE A STATUS MOVE. A paragraph for every move the
 *     run editor's select offers, each ending "It can’t be moved back.",
 *     the Completed one in the owner's words, and the buttons naming the
 *     status kept and the status moved to.
 *  4. THE OLDER GROUP CARD on a run a programme names sends no room, link or
 *     campus, and has no Archived switch; New group is the sentence and Open
 *     Times.
 *
 * Real: the routes, the libraries under them, the store's transactions.
 * Faked: the session, the Admin SDK handle, the view-as guard and the clock.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CAST, GROUP, RUN, makeGroupWorld } from "./lib/groupPublishedWorld.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Sat 24 Oct 2026, 1pm in London: before the AGI run's first session (Mon 26 Oct, 6pm). */
const BEFORE_THE_START = new Date("2026-10-24T12:00:00Z");
/** Mon 2 Nov 2026, 8pm: the Monday group's week 2 session (6pm to 7:30pm) has ended. */
const AFTER_MONDAY_WEEK_TWO = new Date("2026-11-02T20:00:00Z");

mock.timers.enable({ apis: ["Date"], now: BEFORE_THE_START });

const made = await makeGroupWorld("__olderEditorLocks");
const { world, loadTs, reset, call } = made;
const unpublish = await loadTs(join("app", "api", "courses", "runs", "[runId]", "weeks", "[weekId]", "published", "route.ts"));
const clone = await loadTs(join("app", "api", "courses", "runs", "[runId]", "clone-weeks", "route.ts"));
const words = await loadTs(join("lib", "courses", "olderEditor", "words.ts"));
const { ALLOWED_TRANSITIONS } = await loadTs(join("lib", "courses", "runStatus.ts"));

const PERMISSIONS = CAST.zach.permissions;
// A course approver and a course drafter, who reach the older editor on a permission alone.
CAST.approver = { ...CAST.nobody, uid: "approver", displayName: "Ada Approver", permissions: { ...PERMISSIONS, approveCourse: true } };
CAST.drafter = { ...CAST.nobody, uid: "drafter", displayName: "Dan Drafter", permissions: { ...PERMISSIONS, draftCourse: true } };

const weekPath = (weekId, runId = RUN.agi) => `courseRuns/${runId}/weeks/${weekId}`;
const WEEK_TWO = {
  weekNumber: 2,
  title: "Week 2",
  summary: "",
  materials: [],
  exercises: [],
  checklist: [],
  questions: [],
  published: true,
};
const snapshot = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
const press = (who, { weekId = "w02", body = { published: false }, viewAs = false } = {}) =>
  call(who, unpublish.PATCH, { runId: RUN.agi, weekId }, { body, viewAs });

function seedStaff() {
  for (const uid of ["approver", "drafter"]) {
    world.db.seed(`users/${uid}`, { uid, email: `${uid}@example.com`, displayName: CAST[uid].displayName, role: "member" });
  }
  world.db.seed(weekPath("w02"), { ...WEEK_TWO });
}

beforeEach(() => {
  mock.timers.setTime(BEFORE_THE_START.getTime());
  reset();
  seedStaff();
});

describe("1. unpublishing a week", () => {
  test("signed out is 401, a view-as session is refused first, and a body that does not unpublish is 400", async () => {
    const before = snapshot();
    assert.equal((await press(null)).status, 401);
    assert.deepEqual([(await press("zach", { viewAs: true })).status], [403]);
    for (const body of [{}, { published: true }, { published: "false" }, null]) {
      const answer = await press("zach", { body });
      assert.equal(answer.status, 400, JSON.stringify(body));
    }
    assert.equal(snapshot(), before);
  });

  test("a member, a facilitator, a reviewer and a drafter who did not write the run get the same 403, and nothing is written", async () => {
    const before = snapshot();
    for (const who of ["amara", "tess", "lloyd", "nobody", "drafter"]) {
      const answer = await press(who);
      assert.equal(answer.status, 403, who);
      assert.match(answer.body.error, /^Only an admin, a course approver, the run’s author, its track leads or the programme’s lead/);
    }
    assert.equal(snapshot(), before);
  });

  test("each of the people who may take a week back does, and only `published` and who did it are written", async () => {
    for (const who of ["zach", "approver", "yusuf", "claudia", "drafter"]) {
      reset();
      seedStaff();
      if (who === "drafter") world.db.poke(`courseRuns/${RUN.agi}`, { authorUid: "drafter" });
      const answer = await press(who);
      assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
      assert.deepEqual(answer.body, { ok: true, week: { weekId: "w02", weekNumber: 2, published: false } });
      const stored = world.db.read(weekPath("w02"));
      assert.equal(stored.published, false, who);
      assert.equal(stored.updatedByUid, who);
      assert.equal(stored.title, "Week 2", "nothing else changes");
    }
  });

  test("a week somebody has written in stays published, in the owner's words, and nothing is written", async () => {
    // groupSeed holds two answers to week 1's exercise.
    world.db.poke(weekPath("w01"), { ready: false });
    const before = snapshot();
    const answer = await press("zach", { weekId: "w01" });
    assert.deepEqual(
      [answer.status, answer.body.error, answer.body.inUse],
      [409, "People have started week 1, so it stays published. Change its blocks instead: each save is kept in its history.", "work"],
    );
    assert.equal(snapshot(), before);
    assert.equal(world.db.read(weekPath("w01")).published, true);
  });

  test("a week somebody has ticked in stays published", async () => {
    world.db.seed(`courseProgress/${RUN.agi}__dev__m1`, {
      runId: RUN.agi,
      uid: "dev",
      weekNumber: 2,
      itemKind: "material",
      itemId: "m1",
      completed: true,
      hasPublicComment: false,
    });
    const answer = await press("claudia");
    assert.deepEqual([answer.status, answer.body.inUse], [409, "work"]);
    assert.equal(answer.body.error, words.weekStaysPublishedWords(2));
    assert.equal(world.db.read(weekPath("w02")).published, true);
  });

  test("a week whose session has passed for a live group stays published; an archived group's session does not count", async () => {
    mock.timers.setTime(AFTER_MONDAY_WEEK_TWO.getTime());
    const met = await press("zach");
    assert.deepEqual([met.status, met.body.inUse, met.body.error], [409, "met", words.weekStaysPublishedWords(2)]);
    assert.equal(world.db.read(weekPath("w02")).published, true);
    // The Monday group archived, the Thursday group's week 2 (Thu 5 Nov) still to come.
    world.db.poke(`courseGroups/${GROUP.monday}`, { archived: true });
    const archived = await press("zach");
    assert.equal(archived.status, 200, JSON.stringify(archived.body));
    assert.equal(world.db.read(weekPath("w02")).published, false);
  });

  test("week 1 open early to everybody holding a place, which nobody has started and no group has met for, is taken back as any week", async () => {
    for (const path of world.db.paths()) if (path.startsWith("courseExerciseResponses/")) world.db.seed(path, { runId: "elsewhere", weekId: "w09", uid: "x" });
    // Published and marked ready on a run a programme names: open early.
    world.db.poke(weekPath("w01"), { ready: true });
    const answer = await press("claudia", { weekId: "w01" });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(answer.body, { ok: true, week: { weekId: "w01", weekNumber: 1, published: false } });
    assert.equal(world.db.read(weekPath("w01")).published, false);
  });

  test("a week already unpublished is left as it is, and an address that is not a week is 404", async () => {
    world.db.poke(weekPath("w02"), { published: false, updatedByUid: "earlier" });
    const again = await press("zach");
    assert.equal(again.status, 200);
    assert.equal(world.db.read(weekPath("w02")).updatedByUid, "earlier", "nothing is written twice");
    assert.equal((await press("zach", { weekId: "w99" })).status, 404);
    assert.equal((await press("zach", { weekId: "w05" })).status, 404, "a week with no page");
  });
});

describe("2. copying weeks in from another run with Replace", () => {
  const copy = (who, overwrite) => call(who, clone.POST, { runId: RUN.agi }, { body: { fromRunId: RUN.agiSpring, overwrite } });
  function seedSource() {
    world.db.seed(weekPath("w01", RUN.agiSpring), { ...WEEK_TWO, weekNumber: 1, title: "Spring week 1" });
    world.db.seed(weekPath("w02", RUN.agiSpring), { ...WEEK_TWO, title: "Spring week 2" });
    world.db.seed(weekPath("w03", RUN.agiSpring), { ...WEEK_TWO, weekNumber: 3, title: "Spring week 3" });
  }

  test("refused once anybody has started the run, in the board's words, and nothing is written", async () => {
    seedSource();
    const before = snapshot();
    const answer = await copy("zach", true);
    assert.deepEqual(
      [answer.status, answer.body.error],
      [409, "People have started this run, so copying in can’t replace its weeks. Copy into empty weeks only."],
    );
    assert.equal(answer.body.error, words.COPY_CANT_REPLACE);
    assert.equal(snapshot(), before);
  });

  test("copying into the weeks the run does not have goes on, whoever has started", async () => {
    seedSource();
    const answer = await copy("zach", false);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual([answer.body.created, answer.body.skipped], [1, 2]);
    assert.equal(world.db.read(weekPath("w03")).title, "Spring week 3");
    assert.equal(world.db.read(weekPath("w01")).title, "Week 1", "the started week is left as it was");
  });

  test("a replace on a run nobody has started goes on, as before", async () => {
    seedSource();
    for (const path of world.db.paths()) if (path.startsWith("courseExerciseResponses/")) world.db.seed(path, { runId: "elsewhere", weekId: "w09", uid: "x" });
    const answer = await copy("zach", true);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(world.db.read(weekPath("w01")).title, "Spring week 1");
    assert.equal(world.db.read(weekPath("w02")).title, "Spring week 2");
  });

  // Who may copy is decided before either run is read for anything else:
  // somebody with no right on the target is given one answer whether the
  // target, or the run copied from, is there or not.
  test("everybody with no right on the target gets the one 403, whether or not either run is there, and nothing is written", async () => {
    seedSource();
    const before = snapshot();
    const NO_SUCH = "agi-strategy-gone__run00099";
    for (const who of ["amara", "dev", "tess", "lloyd", "nobody", "drafter"]) {
      const answers = [
        await call(who, clone.POST, { runId: RUN.agi }, { body: { fromRunId: RUN.agiSpring, overwrite: true } }),
        await call(who, clone.POST, { runId: NO_SUCH }, { body: { fromRunId: RUN.agiSpring, overwrite: true } }),
        await call(who, clone.POST, { runId: RUN.agi }, { body: { fromRunId: NO_SUCH, overwrite: false } }),
        await call(who, clone.POST, { runId: NO_SUCH }, { body: { fromRunId: "agi-strategy-gone__run00098", overwrite: false } }),
      ];
      assert.deepEqual(answers.map((answer) => [answer.status, answer.body]), Array(4).fill([403, { error: "Forbidden" }]), who);
    }
    assert.equal(snapshot(), before);
    // The run's track lead, the programme's lead, an approver and an admin are
    // told the run they copy from is not there; an approver and an admin, the
    // run they copy into too.
    for (const who of ["yusuf", "claudia", "approver", "zach"]) {
      const answer = await call(who, clone.POST, { runId: RUN.agi }, { body: { fromRunId: NO_SUCH, overwrite: false } });
      assert.deepEqual([answer.status, answer.body.error], [404, "The run you're copying from no longer exists."], who);
    }
    for (const who of ["approver", "zach"]) {
      assert.equal((await call(who, clone.POST, { runId: NO_SUCH }, { body: { fromRunId: RUN.agiSpring } })).status, 404, who);
    }
    assert.equal(snapshot(), before);
  });

  // A Replace never takes back a published week a live group has met for:
  // the unpublish route's own judgement, asked in the copy's transaction.
  describe("a published week a live group has met for", () => {
    const nobodyStarted = () => {
      for (const path of world.db.paths()) if (path.startsWith("courseExerciseResponses/")) world.db.seed(path, { runId: "elsewhere", weekId: "w09", uid: "x" });
    };

    test("is not unpublished by a Replace: refused with the unpublish route's sentence, for everybody who may copy, and nothing is written", async () => {
      seedSource();
      nobodyStarted();
      world.db.poke(weekPath("w02", RUN.agiSpring), { published: false });
      mock.timers.setTime(AFTER_MONDAY_WEEK_TWO.getTime());
      const before = snapshot();
      for (const who of ["zach", "approver", "yusuf", "claudia"]) {
        const answer = await copy(who, true);
        assert.deepEqual([answer.status, answer.body], [409, { error: words.weekStaysPublishedWords(2), inUse: "met" }], who);
      }
      assert.equal(snapshot(), before);
      assert.equal(world.db.read(weekPath("w02")).published, true);
    });

    test("a week that stays published, a week not published, and a week nobody has met for yet copy as before", async () => {
      seedSource();
      nobodyStarted();
      mock.timers.setTime(AFTER_MONDAY_WEEK_TWO.getTime());
      // The source's week 2 is published: the run's stays published, replaced.
      const stays = await copy("zach", true);
      assert.equal(stays.status, 200, JSON.stringify(stays.body));
      assert.equal(world.db.read(weekPath("w02")).title, "Spring week 2");
      assert.equal(world.db.read(weekPath("w02")).published, true);

      // The run's week 2 not published: the copy carries the source's state across.
      reset();
      seedStaff();
      seedSource();
      nobodyStarted();
      world.db.poke(weekPath("w02"), { published: false });
      world.db.poke(weekPath("w02", RUN.agiSpring), { published: false });
      const unpublished = await copy("zach", true);
      assert.equal(unpublished.status, 200, JSON.stringify(unpublished.body));
      assert.equal(world.db.read(weekPath("w02")).title, "Spring week 2");

      // Before the Monday group's week 2 has ended, the week may still be taken back.
      reset();
      seedStaff();
      seedSource();
      nobodyStarted();
      world.db.poke(weekPath("w03", RUN.agiSpring), { published: false });
      world.db.poke(weekPath("w02", RUN.agiSpring), { published: false });
      mock.timers.setTime(BEFORE_THE_START.getTime());
      const early = await copy("claudia", true);
      assert.equal(early.status, 200, JSON.stringify(early.body));
      assert.equal(world.db.read(weekPath("w02")).published, false);
    });

    test("an archived group's session does not count, as on the unpublish route", async () => {
      seedSource();
      nobodyStarted();
      world.db.poke(weekPath("w02", RUN.agiSpring), { published: false });
      mock.timers.setTime(AFTER_MONDAY_WEEK_TWO.getTime());
      world.db.poke(`courseGroups/${GROUP.monday}`, { archived: true });
      const answer = await copy("zach", true);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.equal(world.db.read(weekPath("w02")).published, false);
    });
  });

  test("a replace that would replace nothing is not refused for people having started", async () => {
    // The source holds only a week the run does not have, so nothing anybody started is touched.
    world.db.seed(weekPath("w03", RUN.agiSpring), { ...WEEK_TWO, weekNumber: 3, title: "Spring week 3" });
    const answer = await copy("zach", true);
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(world.db.read(weekPath("w03")).title, "Spring week 3");
    assert.equal(world.db.read(weekPath("w01")).title, "Week 1");
  });
});

describe("3. the question before a status move", () => {
  test("every move the select offers has its paragraph, and each says it can't be moved back", () => {
    for (const [from, tos] of Object.entries(ALLOWED_TRANSITIONS)) {
      for (const to of tos.filter((each) => each !== "cancelled")) {
        for (const [mode, named] of [["admissions", false], ["admissions", true], ["open", false]]) {
          const said = words.statusQuestionBody(from, to, mode, named);
          assert.ok(said, `${from} to ${to} (${mode}${named ? ", named" : ""})`);
          assert.match(said, / It can’t be moved back\.$/);
          assert.doesNotMatch(said, /[\u2013\u2014]/, "no dashes");
        }
      }
    }
    assert.equal(words.statusQuestionBody("running", "draft", "admissions", true), null);
  });

  test("on a run a programme names, no sentence speaks of the run's own application form, which takes no application at any status", () => {
    assert.equal(
      words.statusQuestionBody("draft", "applications-open", "admissions", true),
      "Members can see it, its groups join each facilitator’s My programmes, the weekly emails and reminders start, and people can be handed over to it. It can’t be moved back.",
    );
    assert.equal(
      words.statusQuestionBody("applications-open", "applications-closed", "admissions", true),
      "The weekly emails and reminders go on. It can’t be moved back.",
    );
    assert.equal(
      words.statusQuestionBody("applications-open", "running", "admissions", true),
      "The weekly emails and reminders go on, and the run moves up each member’s list of programmes, with any other running ones. It can’t be moved back.",
    );
    // Straight to Running from draft, the step the first hand-over takes too.
    assert.equal(
      words.statusQuestionBody("draft", "running", "admissions", true),
      "Members can see it, its groups join each facilitator’s My programmes, the weekly emails and reminders start, and the run moves up each member’s list of programmes, with any other running ones. It can’t be moved back.",
    );
    assert.match(words.statusQuestionBody("draft", "running", "open", false), /reminders start, sign-ups open on the dates set below, and the run moves up/);
    // A run with its own form that skips Applications open never takes an application through it.
    assert.match(words.statusQuestionBody("draft", "running", "admissions", false), /reminders start, its own application form never opens, and the run moves up/);
    for (const [from, to] of [["draft", "applications-open"], ["draft", "running"], ["applications-open", "applications-closed"], ["applications-open", "running"], ["applications-closed", "running"]]) {
      assert.doesNotMatch(words.statusQuestionBody(from, to, "admissions", true), /application form|sign-ups/, `${from} to ${to}`);
    }
    // On a run no programme names, its own form is what the move opens and closes.
    assert.match(words.statusQuestionBody("draft", "applications-open", "admissions", false), /its own application form opens on the dates set below\./);
    assert.match(words.statusQuestionBody("applications-open", "applications-closed", "admissions", false), /^Its own application form stops taking applications\./);
    assert.doesNotMatch(words.statusQuestionBody("applications-closed", "running", "admissions", true), /to the top/);
  });

  test("the Completed question is the owner's, word for word", () => {
    assert.equal(words.statusQuestionTitle("AGI Strategy", "Autumn 2026", "completed"), "Move AGI Strategy, Autumn 2026 to Completed?");
    assert.equal(
      words.statusQuestionBody("running", "completed", "admissions", true),
      "The weekly emails and reminders stop, its groups leave each facilitator’s My programmes, and nobody more can be handed over or moved. It can’t be moved back.",
    );
    assert.equal(words.NOBODY_IS_EMAILED, "Nobody is emailed.");
    assert.equal(words.keepStatusWords("running"), "Keep it Running");
    assert.equal(words.moveStatusWords("completed"), "Move it to Completed");
  });

  test("the run editor's select asks first: a pick opens the question, and only its answer calls the route", () => {
    const editor = readFileSync(join(REPO_ROOT, "src", "features", "courses", "RunEditor.tsx"), "utf8");
    assert.match(editor, /onChange=\{\(next\) => pickStatus\(next as CourseRunStatus\)\}/);
    assert.match(editor, /onClick=\{\(\) => void changeStatus\(askingStatus\)\}/);
    assert.equal([...editor.matchAll(/setRunStatus\(/g)].length, 1, "one call of the status route");
    assert.match(editor, /statusQuestionBody\(run\.status, askingStatus, run\.enrolMode, groupPagesAt !== null\)/, "the question knows whether a programme names the run");
  });
});

describe("4. the older group card and New group on a run a programme names", () => {
  const card = readFileSync(join(REPO_ROOT, "src", "features", "courses", "GroupEditor.tsx"), "utf8");
  const runEditor = readFileSync(join(REPO_ROOT, "src", "features", "courses", "RunEditor.tsx"), "utf8");

  test("the room, the link and the campus are sent only when the card may change them and they changed", () => {
    assert.match(card, /const roomEditable = groupPageHref === null && isAdmin;/);
    assert.match(card, /const roomChanged = roomEditable && nextLocation !== group\.session\.location;/);
    assert.match(card, /const linkChanged = roomEditable && nextMeetingUrl !== group\.session\.meetingUrl;/);
    assert.match(card, /const campusChanged = roomEditable && campus !== group\.campus;/);
    assert.match(card, /\.\.\.\(campusChanged \? \{ campus \} : \{\}\)/);
    assert.doesNotMatch(card, /\n\s+campus,\n\s+\},\n\s+enrolMode/, "the card sends the campus whatever");
  });

  test("the campus is the four cards every group campus is chosen from, with the line that it emails nobody, only where the card may change it", () => {
    assert.match(card, /import \{ GroupCampusChoice \} from "\.\/CampusChoice";/);
    assert.match(card, /\{roomEditable \? \(\n\s+<>\n\s+<GroupCampusChoice\n/);
    assert.doesNotMatch(card, /GROUP_CAMPUSES|CAMPUS_LABEL/, "no list of its own: the shared control holds the order and the names");
    const choice = readFileSync(join(REPO_ROOT, "src", "features", "courses", "CampusChoice.tsx"), "utf8");
    assert.match(choice, /columns=\{2\}\n\s+note=\{GROUP_CAMPUS_LINE\}/);
  });

  test("the name and the capacity follow the room: sent only when the card may change them and they changed", () => {
    // Fields for an admin on a run no programme names, exactly as the room; words everywhere else.
    assert.match(card, /const nameAndPlacesEditable = roomEditable;/);
    assert.match(card, /const nameChanged = nameAndPlacesEditable && trimmedName !== group\.name;/);
    assert.match(card, /const capacityChanged = nameAndPlacesEditable && nextCapacity !== group\.capacity;/);
    assert.match(card, /\.\.\.\(nameChanged \? \{ name: trimmedName \} : \{\}\)/);
    assert.match(card, /\.\.\.\(capacityChanged \? \{ capacity: nextCapacity \} : \{\}\)/);
    assert.doesNotMatch(card, /\n\s+name: trimmedName,\n\s+capacity: nextCapacity,/, "the card sends the name and the capacity whatever");
    // As words: "Change it on Group C's page" on a run a programme names, the room's sentence for anybody else elsewhere.
    assert.match(card, /\{nameAndPlacesEditable \? \(\n\s+<div className=\{styles\.twoCol\}>/);
    assert.equal((card.match(/changeOnGroupPageWords\(groupName\)/g) ?? []).length, 5, "the time, the room, the link, the name and the capacity");
    assert.equal((card.match(/ONLY_AN_ADMIN_HERE/g) ?? []).length, 5, "imported once, and under the room, the link, the name and the capacity");
    assert.equal(words.ONLY_AN_ADMIN_HERE, "Only an admin can change these here.");
  });

  test("the Archived switch is the board's sentence and link where a group page exists", () => {
    assert.equal(words.archiveOnGroupPageWords("Group C"), "Archive and restore are on Group C’s page.");
    assert.equal(words.openGroupPageWords("Group C"), "Open Group C’s page");
    assert.match(card, /\{groupPageHref \? \(\n\s+<p className=\{styles\.readOnlyHint\}>\n\s+\{archiveOnGroupPageWords\(groupName\)\}/);
  });

  test("New group is the board's sentence and Open Times on a run a programme names", () => {
    assert.equal(words.ADD_GROUPS_ON_TIMES, "Add groups on the programme’s Times view, which checks the name and the length.");
    assert.equal(words.OPEN_TIMES, "Open Times");
    assert.match(runEditor, /\{!groupPagesAt && \(\n\s+<Button/);
    assert.match(runEditor, /\{creatingGroup && !groupPagesAt && \(/);
    assert.match(runEditor, /\/groups\/times`\}>\{OPEN_TIMES\}<\/Link>/);
  });

  test("the line at the top says the editor is being retired", () => {
    assert.equal(
      words.RETIRING_LINE,
      "This editor is being retired. Groups, weeks and the run’s settings are on each programme’s own pages now.",
    );
    assert.equal(words.openProgrammeWords("AGI Strategy"), "Open AGI Strategy");
  });
});
