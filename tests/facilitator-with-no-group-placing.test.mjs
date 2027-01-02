/**
 * PLACING READS THE WEEK OF A FACILITATOR WITH NO GROUP YET, AND NOTHING A
 * STANDING GIVES GOES FURTHER THAN THE FACILITATORS' SIDE (run via `npm test`).
 *
 * THE WORLD is Spring 2027's AGI Strategy intake (Tess leads it, Lloyd
 * reviews it), its run with Group A (Claudia facilitates it). Pia and Quinn
 * are members on nothing, each given a standing as a facilitator on the run
 * as the store keeps one: Pia added by hand, Quinn by an invitation. The
 * shared world's admin persona reads as an admin.
 *
 * Held:
 *
 *  1. The staff reader of when people are free (`readPlacingWeeks`), as an
 *     admin and the intake's lead, lists them beside Group A's facilitator,
 *     with no groups, their week and campuses as it reads anybody's, and
 *     Availability needed for Pia until Pia gives it; a reviewer, a
 *     facilitator, a member and a combined form's programme are answered as
 *     before. A standing that ended, or a co-facilitator's, is not listed.
 *  2. The new-group dialog's "Facilitator" lists them, Pia marked and not
 *     offered while Availability needed; the slot's line about each reads
 *     their week.
 *  3. EVERY READER OF A STANDING, both ways, a reason each: a new reader of
 *     what a standing holds fails here until it says what it gives.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { AGI, CAST, GRID, ROUND, RUN, groupDoc, makeWorld, runDoc, week } from "./lib/handoverWorld.mjs";
import { INTAKE, TERM, applySeed } from "./lib/intakeApplyWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Tue 26 Jan 2027, 10am in London. */
const NOW = new Date("2027-01-26T10:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const made = makeWorld("__facilitatorNoGroupPlacing", [["firebase-admin/firestore", FIRESTORE]]);
const { world, reset, loadTs } = made;

const reader = await loadTs(join("lib", "applications", "intakes", "whenFree", "read.ts"));
const board = await loadTs(join("lib", "applications", "intakes", "placing", "load.ts"));
const slotLoad = await loadTs(join("lib", "applications", "intakes", "placing", "slotLoad.ts"));

for (const [uid, role, name] of [
  ["pia", "member", "Pia Marsh"],
  ["quinn", "member", "Quinn Abel"],
]) {
  CAST[uid] = session(uid, role, false, name);
}

const SPRING = RUN.agiSpring;
const GROUP_A = "agi-spring-2027-group-a__grp00081";
const ADDED = new Date("2027-01-20T10:00:00Z");
const standingPath = (uid) => `courseFacilitating/${SPRING}__standing__${uid}`;

function standing(uid, over = {}) {
  return {
    kind: "standing",
    runId: SPRING,
    termId: TERM,
    intakeId: INTAKE,
    uid,
    role: "facilitator",
    how: "by-hand",
    byUid: "tess",
    at: ADDED,
    availabilityAskedAt: null,
    availabilityAsks: 0,
    endedAt: null,
    endedByUid: "",
    ...over,
  };
}

/** A saved week and campuses, confirmed at `confirmed` (or not). */
function savedWeek(confirmed) {
  const usual = week({ 2: [["17:00", "21:00"]] });
  const base = { grid: { ...GRID }, usualWeek: { ...usual }, weeks: {}, mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] };
  return confirmed ? { ...base, usualConfirmedAt: confirmed.toISOString(), usualConfirmedReading: usual.days.join("") } : base;
}

function fresh(over = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15" });
  base[`courseGroups/${GROUP_A}`] = groupDoc({ runId: SPRING, name: "Group A", facilitatorUids: ["claudia"], capacity: null, memberCount: 0 });
  for (const uid of ["pia", "quinn"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[standingPath("pia")] = standing("pia");
  base[standingPath("quinn")] = standing("quinn", { how: "invitation" });
  base["availability/quinn"] = savedWeek(new Date("2027-01-10T10:00:00Z"));
  reset({ ...base, ...over });
  mock.timers.setTime(NOW.getTime());
}

const read = (who, termId = TERM, intakeId = INTAKE) => reader.readPlacingWeeks(world.db, who ? CAST[who] : null, termId, intakeId, NOW);
const facilitatorsOf = async (who) => {
  const outcome = await read(who);
  assert.equal(outcome.status, "ok", who);
  return outcome.reading.facilitators;
};

// ---------------------------------------------------------------------------
// 1. The reader
// ---------------------------------------------------------------------------

describe("1. the staff reader of when people are free lists them beside the groups' facilitators", () => {
  test("as an admin and the lead: no groups, their week and campuses, Availability needed for the one added by hand", async () => {
    fresh();
    for (const who of ["zach", "tess"]) {
      const listed = await facilitatorsOf(who);
      assert.deepEqual(listed.map((each) => each.uid).sort(), ["claudia", "pia", "quinn"], who);
      const pia = listed.find((each) => each.uid === "pia");
      const quinn = listed.find((each) => each.uid === "quinn");
      const claudia = listed.find((each) => each.uid === "claudia");
      assert.deepEqual([pia.groupIds, pia.standing, pia.availabilityNeeded], [[], "holds", true], who);
      assert.equal(pia.campuses.mainCampus, null, "Pia has given nothing");
      assert.deepEqual([quinn.groupIds, quinn.availabilityNeeded, quinn.campuses.mainCampus], [[], undefined, "jubilee"], who);
      assert.ok(quinn.week, "the week is read as anybody's is");
      assert.equal("availabilityNeeded" in claudia, false, "a group's facilitator with no standing reads as before");
      assert.ok(pia.name.includes("Pia"), pia.name);
    }
  });

  test("once Pia gives a week and a main campus after being added, Pia is no longer marked", async () => {
    fresh({ "availability/pia": savedWeek(new Date("2027-01-22T10:00:00Z")) });
    const pia = (await facilitatorsOf("tess")).find((each) => each.uid === "pia");
    assert.equal(pia.availabilityNeeded, undefined);
    assert.equal(pia.campuses.mainCampus, "jubilee");
    // A confirmation made before Pia was added never counts.
    fresh({ "availability/pia": savedWeek(new Date("2027-01-02T10:00:00Z")) });
    assert.equal((await facilitatorsOf("tess")).find((each) => each.uid === "pia").availabilityNeeded, true);
  });

  test("an ended standing, a co-facilitator's, and somebody already on a group are not listed twice or at all", async () => {
    fresh({
      [standingPath("pia")]: standing("pia", { endedAt: new Date("2027-01-21T10:00:00Z"), endedByUid: "tess" }),
      [standingPath("quinn")]: standing("quinn", { role: "co-facilitator" }),
      [standingPath("claudia")]: standing("claudia", { how: "invitation" }),
    });
    assert.deepEqual((await facilitatorsOf("zach")).map((each) => each.uid), ["claudia"]);
  });

  test("who may read it is unchanged: a reviewer, a facilitator, a member, signed out, a combined form's programme", async () => {
    fresh();
    assert.deepEqual(await read("lloyd"), { status: "not-yours" });
    for (const who of ["claudia", "pia", "nadia", null]) assert.deepEqual(await read(who), { status: "none" }, String(who));
    assert.deepEqual(await read("zach", ROUND, AGI), { status: "none" });
  });
});

// ---------------------------------------------------------------------------
// 2. The new-group dialog
// ---------------------------------------------------------------------------

describe("2. the new-group dialog's Facilitator", () => {
  test("lists them, the one whose availability is needed marked and not offered", async () => {
    fresh();
    const outcome = await board.loadPlacingBoard(world.db, CAST.tess, TERM, INTAKE, "all", NOW);
    assert.equal(outcome.status, "ok");
    const listed = outcome.view.start.facilitators;
    assert.deepEqual(listed.map((each) => each.uid).sort(), ["claudia", "pia", "quinn"]);
    assert.equal(listed.find((each) => each.uid === "pia").availabilityNeeded, true);
    assert.equal(listed.find((each) => each.uid === "quinn").availabilityNeeded, undefined);
    assert.deepEqual(Object.keys(listed.find((each) => each.uid === "claudia")).sort(), ["name", "uid"], "a group's facilitator reads as before");
    const dialog = readFileSync(join(ROOT, "src", "features", "applications", "groups", "StartGroupDialog.tsx"), "utf8");
    assert.match(dialog, /<option key=\{each\.uid\} value=\{each\.uid\} disabled=\{each\.availabilityNeeded === true\}>/);
    assert.match(dialog, /\{each\.availabilityNeeded \? `\$\{each\.name\} · \$\{NEEDS_AVAILABILITY_FIRST\}` : each\.name\}/);
  });

  test("the slot's line about each reads their week as it reads a group's facilitator's", async () => {
    fresh();
    const asked = slotLoad.parseSlotQuery(new URLSearchParams({ day: "2", from: "18:00", minutes: "90", campus: "jubilee", with: "" }));
    const outcome = await slotLoad.loadStartSlot(world.db, CAST.tess, TERM, INTAKE, asked, NOW);
    assert.equal(outcome.status, "ok");
    const line = (uid) => outcome.slot.facilitators.find((each) => each.uid === uid)?.line;
    assert.equal(line("pia"), "They haven’t said when they’re free.");
    assert.match(line("quinn"), /^Free for all of it\. Main campus /);
  });
});

// ---------------------------------------------------------------------------
// 3. Every reader of a standing
// ---------------------------------------------------------------------------

/**
 * Every file that reads what a standing holds, beside its store, and what it
 * gives the person holding it or the staff reading it. A standing opens the
 * facilitators' side and nothing a group gives: a new reader is listed here
 * with what it shows, so one that widens it is a decision written down.
 */
const READS_A_STANDING = {
  "src/lib/courses/facilitating/noGroup.ts":
    "the one reader of a person's OWN standings (one equality on their uid), held to the role, the end, the account's bar and the menu's rule for the run, for the three doors below and nothing else",
  "src/lib/courses/facilitatorGuide/access.ts":
    "the guide's fourth door: a standing on a run of the course that counts for the menu admits to its facilitator guide as `standing`, with no groups, so its pages draw no register, group or person",
  "src/lib/courses/facilitatingMenuRead.ts":
    "the menu's Facilitator guide and the short list of guides: the course's id and title alone, for a course with no group of theirs",
  "src/lib/courses/facilitating/noGroupCards.ts":
    "their Home's card for a course with no group: the course's name, whether their own availability is needed, their own free page, the guide and the run's training with every standing lead's first name",
  "src/lib/applications/intakes/whenFree/read.ts":
    "placing's reader, behind its own gate (an admin or the intake's lead): the run's standings, so a facilitator with no group is listed with their week and campuses, and Availability needed for one added by hand",
  "src/lib/applications/intakes/apply/freePage.ts":
    "the person's own page for when they are free, which a standing on the run opens to them with no place: their own week and campuses, nothing of anybody else",
  "src/app/api/courses/runs/[runId]/facilitators/route.ts":
    "the staff's Facilitators view, for an admin and the intake's lead: the facilitators with no group yet, how and when each was added, and whether their availability is needed",
  "src/lib/courses/facilitating/add.ts":
    "adding a facilitator by hand and asking for their availability, for an admin and the intake's lead: the standing read before it is written, and claimed before the email goes",
  "src/lib/courses/facilitating/addEmail.ts":
    "the email asking for their availability: the claim before it goes and its release when it did not, through the store",
  "src/lib/courses/facilitating/naming.ts":
    "before a facilitator is named on a group of an intake's run: whether their availability is needed, so the route refuses them",
  "src/lib/courses/facilitating/invite.ts":
    "inviting somebody to facilitate, for an admin or a lead of the intake: the invited person's standing on the run, read by id inside the invitation's transaction only to refuse somebody whose standing holds, before anything is written or emailed; it gives nothing",
  "src/lib/courses/facilitating/invitationAnswer.ts":
    "the person's own yes to an invitation to facilitate: their own standing on the invitation's run, read by id inside the yes's transaction, so a standing (`how: \"invitation\"`) is written only when none of theirs holds; it opens the facilitators' side through the doors above and nothing of a group",
  "src/lib/courses/facilitating/applicationDecide.ts":
    "deciding an application to facilitate and sending its email again, for an admin or a lead of the intake: the applicant's standing on the run, read by id inside each transaction, to refuse somebody whose standing holds and, on Facilitator, to write one (`how: \"application\"`); it gives nothing of a group",
  "src/lib/courses/facilitating/applicationRead.ts":
    "the staff reader of applications to facilitate, for a decider alone (an admin or a lead of the intake; nobody for a reviewer): the run's standings that hold, as a set of uids, so an application from somebody who already facilitates is not to decide and its No is not offered again; no field of a standing is shown",
  "src/lib/courses/facilitating/applyPage.ts":
    "the applicant's own page of their sent application to facilitate: their own standing on the run, read by id while the application is undecided and the course takes answers, only so the page does not say it waits for a decision when they already facilitate; nothing of the standing is shown",
  "src/lib/courses/facilitating/coFacilitatorAnswer.ts":
    "the person's own answer to an offer to co-facilitate: their own standing on the offer's run, read by id inside the answer's transaction, so on yes a co-facilitator's standing (`how: \"application\"`) is written only when none of theirs holds; it opens the facilitators' side through the doors above and nothing of a group",
  "src/lib/courses/facilitating/coFacilitatorPutBack.ts":
    "putting a co-facilitator back to a participant and the Co-facilitators list, for an admin or a lead of the intake: the person's standing read by id inside the put back's transaction, to refuse one that is a facilitator's or has ended and to end it, and the run's standings that hold with the co-facilitator's role, listed by name; nothing of a group is read or shown",
};

// A call of the store's readers, or the standing's kind itself: a file that
// queries the collection on its own and tells a standing by its kind is a
// reader too. (Strings are blanked by `stripSource`, so the kind is matched by
// its constant, never by its value.)
const READS =
  /\b(?:readStanding|readStandingsOfRun|readStandingsOf|heldStandingsOf|standsOnCourse|standingRef|standingFor|normaliseStanding|claimAvailabilityAsk|releaseAvailabilityAsk)\(|\bSTANDING_KIND\b/;
const STORE = new Set(["src/lib/courses/facilitating/standing.ts", "src/lib/courses/facilitating/standingStore.ts"]);

describe("3. every reader of a standing", () => {
  test("is listed with what it gives, both ways", () => {
    const found = [];
    for (const file of walkSource(join(ROOT, "src"))) {
      const path = relative(ROOT, file).split(sep).join("/");
      if (STORE.has(path)) continue;
      if (READS.test(stripSource(readFileSync(file, "utf8")))) found.push(path);
    }
    assert.deepEqual(found.sort(), Object.keys(READS_A_STANDING).sort(), "a file reads a standing and is not listed, or a listed file no longer reads one");
    for (const [file, why] of Object.entries(READS_A_STANDING)) assert.ok(why.length > 60, `${file}: a reason, not a placeholder`);
  });

  test("the scan sees a reader: a call in code, never one in a comment", () => {
    assert.equal(READS.test(stripSource("const held = await heldStandingsOf(db, user);")), true);
    assert.equal(READS.test(stripSource("// heldStandingsOf(db, user) is asked elsewhere")), false);
    // A file that reads the collection itself and keeps what is of the standing's kind.
    assert.equal(READS.test(stripSource('const mine = docs.filter((doc) => doc.data().kind === STANDING_KIND);')), true);
    assert.equal(READS.test(stripSource("// STANDING_KIND names the kind")), false);
    assert.equal(READS.test(stripSource('const kind = "standing";')), false, "a string is blanked, never matched");
  });
});
