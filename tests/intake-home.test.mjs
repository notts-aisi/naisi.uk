/**
 * AN INTAKE'S HOME, ITS HEAD AND ITS TABS: where an intake of a per-course
 * term stands (worked out, never stored), the head every page of it shares,
 * the tabs that appear once they have something in them, and the home itself.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Held:
 *
 *  1. Where an intake stands, at every stage, from its dates, its switch and
 *     its run's records: the stage, the milestone line (Rolling only while
 *     applications roll in; a course joined by invitation has no milestones
 *     about applications; in the taught weeks the circle holds the week), the
 *     head's line and the sentence under the line. A pinned clock throughout.
 *  2. The tabs: an intake's bar at each stage, every tab leading to a page
 *     that opens for an intake; a combined form's bar exactly as before.
 *  3. The list of hub pages that open for an intake is the fence's, both ways.
 *  4. The home, the head and the intake's own address in the world of
 *     everybody on a course: who each opens for, what the head says in place
 *     of the term's stored Draft, Needs you, This week, People, and what the
 *     server sends the intake's lead (no address, no count of a check-in, no
 *     name beside one, nothing kept apart). Autumn's head and tabs as before.
 *  5. The Courses page: this term's intakes as cards, each for whoever has a
 *     role on it, asked at the point of use; Autumn's cards as before.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { COURSE, ROUND, AGI, RUN, makePeopleWorld } from "./lib/peopleWorld.mjs";

/** Tue 16 Feb 2027, noon in London: week 3 of Spring's AGI Strategy run, which starts Mon 1 Feb. */
const NOW = new Date("2027-02-16T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const ui = { segment: "home" };
globalThis.__intakeHomeUi = ui;
const w = await makePeopleWorld("__intakeHome", [
  [
    "next/navigation",
    "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export function useRouter() { return { replace() {}, push() {}, refresh() {}, back() {} }; }\n" +
      "export function usePathname() { return '/admin'; }\n" +
      "export function useSelectedLayoutSegment() { return globalThis.__intakeHomeUi.segment; }\n" +
      "export function useSearchParams() { return new URLSearchParams(); }",
  ],
]);
const { world } = w;

const stands = await w.lib("applications", "intakes", "stands.ts");
const tabList = await w.loadTs(join("features", "applications", "editor", "programmeTabList.ts"));
const hubPages = await w.lib("applications", "intakes", "hubPages.ts");
const HUB = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const HomePage = (await w.loadTs(join(HUB, "(tabs)", "home", "page.tsx"))).default;
const IntakeHomeView = (await w.loadTs(join("features", "applications", "intakeHome", "IntakeHome.tsx"))).default;
const Layout = (await w.loadTs(join(HUB, "(tabs)", "layout.tsx"))).default;
const AddressPage = (await w.loadTs(join(HUB, "page.tsx"))).default;
const CoursesPage = (await w.loadTs(join("app", "(app)", "admin", "admissions", "programmes", "page.tsx"))).default;
const decideLib = await w.lib("applications", "intakes", "decide", "store.ts");
const sendLib = await w.lib("applications", "intakes", "decide", "sendOne.ts");
const testLib = await w.lib("applications", "intakes", "decide", "outcomeTest.ts");
const replies = await w.lib("applications", "intakes", "apply", "replyStore.ts");

const at = (iso) => new Date(iso);

// ---------------------------------------------------------------------------
// 1. Where an intake stands, worked out
// ---------------------------------------------------------------------------

/** A course of the suite's own, as its facts stand, with each stage's changes laid over. */
function facts(over = {}, run = {}) {
  return {
    status: "draft",
    joinMode: "form",
    opensAt: at("2027-01-11T09:00:00Z"),
    applyBy: at("2027-01-31T23:59:00Z"),
    resultsBy: "2027-02-05",
    week1: "2027-02-15",
    setUpOn: at("2026-12-14T10:00:00Z"),
    offerSent: false,
    run: {
      startDate: "2027-02-15",
      weekPlan: Array.from({ length: 6 }, (_, i) => ({ kind: "week", weekNumber: i + 1, weekId: `w0${i + 1}` })),
      groupsGoOutOn: "2027-02-10",
      groupsOutAt: null,
      groupCount: 0,
      end: { over: false, lastDateKey: "2027-03-26" },
      completed: false,
      current: { phase: "before", weekNumber: null, breakLabel: null },
      ...run,
    },
    ...over,
  };
}

const keys = (line) => line.map((milestone) => milestone.key);
const states = (line) => Object.fromEntries(line.map((milestone) => [milestone.key, milestone.state]));
const byKey = (line, key) => line.find((milestone) => milestone.key === key);

describe("1. where an intake stands", () => {
  test("setting up: Setting up is now, applications are to come, and there is no Rolling", () => {
    const when = at("2026-12-14T12:00:00Z");
    const f = facts();
    assert.equal(stands.stageOf(f, when), "setting-up");
    const line = stands.milestonesOf(f, when);
    assert.deepEqual(keys(line), ["set-up", "applications-open", "early-deadline", "early-decisions", "groups", "weeks", "certificates"]);
    assert.deepEqual(byKey(line, "set-up"), { key: "set-up", label: "Setting up", when: "Now", state: "now", ring: 1 });
    assert.equal(byKey(line, "applications-open").when, "Mon 11 Jan");
    assert.equal(byKey(line, "groups").label, "Groups out");
    assert.equal(byKey(line, "groups").when, "Wed 10 Feb");
    assert.equal(byKey(line, "weeks").label, "Weeks 1 to 6");
    assert.equal(byKey(line, "weeks").when, "From Mon 15 Feb");
    assert.equal(byKey(line, "certificates").when, "After Fri 26 Mar");
    assert.deepEqual(stands.headLineOf(f, 24, when), ["Setting up", "Not open yet", "24 places"]);
    assert.deepEqual(stands.lineSentenceOf(f, when), { lead: "Setting up.", rest: "Applications open on Mon 11 Jan." });
  });

  test("applications open: Rolling is on the line to come, and the sentence says the counts it is given", () => {
    const when = at("2027-01-20T12:00:00Z");
    const f = facts({ status: "open", offerSent: true });
    assert.equal(stands.stageOf(f, when), "applying");
    const line = stands.milestonesOf(f, when);
    assert.deepEqual(keys(line), ["set-up", "applications-open", "early-deadline", "rolling", "early-decisions", "groups", "weeks", "certificates"]);
    assert.deepEqual(states(line), {
      "set-up": "done",
      "applications-open": "now",
      "early-deadline": "to-come",
      rolling: "to-come",
      "early-decisions": "to-come",
      groups: "to-come",
      weeks: "to-come",
      certificates: "to-come",
    });
    assert.equal(byKey(line, "set-up").when, "Mon 14 Dec");
    assert.equal(byKey(line, "rolling").when, "After Sun 31 Jan");
    assert.deepEqual(stands.headLineOf(f, 24, when), ["Applications open", "Apply by Sun 31 Jan", "24 places"]);
    assert.deepEqual(stands.lineSentenceOf(f, when, { applications: { sent: 17, started: 5 } }), {
      lead: "Applications are open.",
      rest: "17 have been sent so far, and 5 more people have started. The early deadline is Sun 31 Jan, 11:59pm.",
    });
  });

  test("past the deadline and rolling: Rolling is now, and the head counts the places offered", () => {
    const when = at("2027-02-02T12:00:00Z");
    const f = facts({ status: "past-deadline", offerSent: true });
    assert.equal(stands.stageOf(f, when), "rolling");
    const line = stands.milestonesOf(f, when);
    assert.equal(byKey(line, "rolling").state, "now");
    assert.equal(byKey(line, "early-deadline").state, "done");
    assert.equal(byKey(line, "rolling").ring, 4);
    assert.deepEqual(stands.headLineOf(f, 24, when, { held: 3 }), ["Rolling applications", "Early decisions by Fri 5 Feb", "3 of 24 places offered"]);
    assert.deepEqual(stands.lineSentenceOf(f, when, { rounds: { early: 23, later: 4 } }), {
      lead: "The early round is 23 applications.",
      rest: "Decide them by Fri 5 Feb. 4 more have come since the deadline, and are read as places allow.",
    });
  });

  test("once the early decisions are out: Groups is now, Rolling leaves the line, and it says how many are still to place", () => {
    const when = at("2027-02-08T12:00:00Z");
    const f = facts({ status: "past-deadline", offerSent: true }, { groupCount: 3 });
    assert.equal(stands.stageOf(f, when), "placing");
    const line = stands.milestonesOf(f, when, { toPlace: 4 });
    assert.ok(!keys(line).includes("rolling"));
    assert.deepEqual(byKey(line, "groups"), { key: "groups", label: "Groups", when: "Now · 4 to place", state: "now", ring: 5 });
    assert.deepEqual(stands.headLineOf(f, 24, when), ["Placing people in groups", "Groups go out on Wed 10 Feb", "Week 1 starts Mon 15 Feb"]);
    assert.deepEqual(stands.lineSentenceOf(f, when, { placing: { coming: 19, placed: 15 } }), {
      lead: "19 people are coming.",
      rest: "15 are in a group and 4 aren’t yet. Groups go out on Wed 10 Feb.",
    });
  });

  test("groups gone out: the groups are done on the day they went, and the weeks are next", () => {
    const when = at("2027-02-12T12:00:00Z");
    const f = facts({ status: "past-deadline", offerSent: true }, { groupCount: 3, groupsOutAt: at("2027-02-10T10:00:00Z") });
    assert.equal(stands.stageOf(f, when), "groups-out");
    const line = stands.milestonesOf(f, when);
    assert.deepEqual(byKey(line, "groups"), { key: "groups", label: "Groups out", when: "Wed 10 Feb", state: "done", ring: 5 });
    assert.equal(byKey(line, "weeks").state, "now");
    assert.deepEqual(stands.lineSentenceOf(f, when), { lead: "Groups have gone out.", rest: "Week 1 starts on Mon 15 Feb." });
  });

  test("a taught week under way: the circle holds the week, the head says which, and the sentence what is next", () => {
    const when = at("2027-03-02T12:00:00Z");
    const f = facts(
      { status: "past-deadline", offerSent: true },
      { groupCount: 3, groupsOutAt: at("2027-02-10T10:00:00Z"), current: { phase: "running", weekNumber: 3, breakLabel: null } },
    );
    assert.equal(stands.stageOf(f, when), "weeks");
    const line = stands.milestonesOf(f, when);
    assert.deepEqual(byKey(line, "weeks"), { key: "weeks", label: "Weeks 1 to 6", when: "Now · week 3", state: "now", ring: 3 });
    assert.deepEqual(stands.headLineOf(f, 24, when, { takingPart: { people: 21, groups: 3 } }), ["Week 3 of 6", "21 people in 3 groups"]);
    const next = { group: "Group B", at: at("2027-03-02T18:00:00Z") };
    assert.deepEqual(stands.lineSentenceOf(f, when, { thisWeek: { met: 1, of: 3, next } }), {
      lead: "Week 3 is under way.",
      rest: "One of three groups has met, and Group B meets tonight at 6pm. Week 4 opens on Mon 8 Mar.",
    });
  });

  test("after the last session: Certificates is now and every other milestone done", () => {
    const when = at("2027-03-29T12:00:00Z");
    const f = facts({ status: "closed", offerSent: true }, { groupCount: 3, groupsOutAt: at("2027-02-10T10:00:00Z"), end: { over: true, lastDateKey: "2027-03-26" }, current: { phase: "after", weekNumber: null, breakLabel: null } });
    assert.equal(stands.stageOf(f, when), "finished");
    const line = stands.milestonesOf(f, when);
    assert.deepEqual(Object.values(states(line)), ["done", "done", "done", "done", "done", "done", "now"]);
    assert.equal(byKey(line, "weeks").when, "Mon 15 Feb to Fri 26 Mar");
    assert.deepEqual(stands.headLineOf(f, 24, when), ["Finished on Fri 26 Mar"]);
    assert.deepEqual(stands.lineSentenceOf(f, when), { lead: "The course finished on Fri 26 Mar.", rest: "Certificates come next." });
  });

  test("a course joined by invitation has no milestones about applications", () => {
    const when = at("2027-03-02T12:00:00Z");
    const f = facts({ joinMode: "invitation", offerSent: true }, { groupCount: 1, current: { phase: "running", weekNumber: 3, breakLabel: null } });
    const line = stands.milestonesOf(f, when);
    assert.deepEqual(keys(line), ["set-up", "groups", "weeks", "certificates"]);
    assert.deepEqual(byKey(line, "groups"), { key: "groups", label: "Groups", when: "1 group", state: "done", ring: 2 });
    assert.equal(byKey(line, "weeks").state, "now");
    // Before anybody is invited it is still setting up.
    assert.equal(stands.stageOf(facts({ joinMode: "invitation" }, { groupCount: 0 }), at("2027-01-20T12:00:00Z")), "setting-up");
  });

  test("a reviewer's head says where the applications stand and nothing of the run", () => {
    const when = at("2027-02-02T12:00:00Z");
    assert.deepEqual(stands.reviewerHeadLineOf(facts({ status: "past-deadline" }), 24, when), ["Rolling applications", "Early decisions by Fri 5 Feb", "24 places"]);
    assert.deepEqual(stands.reviewerHeadLineOf(facts({ status: "draft" }), null, when), ["Not open yet"]);
  });

  /** What every reader is told of one intake: the staff head, the reviewer's head, the line's applications milestone, the sentence. */
  const toldOf = (f, when) => {
    const line = stands.milestonesOf(f, when);
    return {
      stage: stands.stageOf(f, when),
      head: stands.headLineOf(f, 24, when),
      reviewer: stands.reviewerHeadLineOf(f, 24, when),
      applications: byKey(line, "applications-open"),
      now: line.filter((milestone) => milestone.state === "now").map((milestone) => milestone.label),
      sentence: stands.lineSentenceOf(f, when),
    };
  };

  test("applications switched off before they opened: closed, the same for every reader, and never Setting up", () => {
    const when = at("2026-12-20T12:00:00Z");
    const told = toldOf(facts({ status: "closed" }), when);
    assert.equal(told.stage, "closed");
    assert.deepEqual(told.head, ["Applications closed", "24 places"]);
    assert.deepEqual(told.reviewer, told.head, "the staff head and the reviewer's head agree");
    assert.deepEqual(told.applications, { key: "applications-open", label: "Applications closed", when: "Now", state: "now", ring: 2 });
    assert.deepEqual(told.now, ["Applications closed"], "one milestone is now, and it says what the heads say");
    assert.equal(byKey(stands.milestonesOf(facts({ status: "closed" }), when), "set-up").state, "done");
    assert.deepEqual(told.sentence, { lead: "Applications are closed.", rest: "" });
    // Still to open on its day, and switched on: setting up, as before.
    assert.equal(stands.stageOf(facts({ status: "draft" }), when), "setting-up");
  });

  test("applications switched off after they came in and before any offer: closed, whether or not the early decisions' day has passed", () => {
    for (const iso of ["2027-02-02T12:00:00Z", "2027-02-09T12:00:00Z"]) {
      const when = at(iso);
      const told = toldOf(facts({ status: "closed" }), when);
      assert.equal(told.stage, "closed", iso);
      assert.deepEqual(told.head, ["Applications closed", "24 places"], iso);
      assert.deepEqual(told.reviewer, told.head, iso);
      assert.deepEqual(told.now, ["Applications closed"], iso);
      // The deadline passed by the clock: done, on its own day.
      assert.deepEqual([byKey(stands.milestonesOf(facts({ status: "closed" }), when), "early-deadline").state], ["done"], iso);
      assert.ok(!told.head.includes("Setting up") && !told.head.includes("Rolling applications"), iso);
    }
    // Once a place is sent, it is placing people, as before.
    assert.equal(stands.stageOf(facts({ status: "closed", offerSent: true }), at("2027-02-02T12:00:00Z")), "placing");
  });

  test("a reviewer's line while applications roll in is worked out from the dates alone: it is given no count of the applications", () => {
    const when = at("2027-02-01T12:00:00Z");
    const f = facts({ status: "past-deadline" });
    // The staff head leaves the day out when nobody applied by the deadline; the reviewer's is never told that.
    assert.ok(!stands.headLineOf(f, 24, when, { earlyRound: 0 }).some((part) => part.startsWith("Early decisions by")));
    assert.equal(stands.reviewerHeadLineOf.length, 3, "the facts, the places and the time: nothing counted");
    assert.deepEqual(stands.reviewerHeadLineOf(f, 24, when), ["Rolling applications", "Early decisions by Fri 5 Feb", "24 places"]);
  });

  test("past the deadline with nobody in the early round: it says so, with no day to decide them by", () => {
    const when = at("2027-02-02T12:00:00Z");
    const f = facts({ status: "past-deadline", offerSent: true });
    const said = (early, later) => stands.lineSentenceOf(f, when, { rounds: { early, later } });
    // None: nobody applied by the deadline, and there is nothing to decide by a day.
    assert.deepEqual(said(0, 0), { lead: "Nobody applied in the early round.", rest: "" });
    assert.deepEqual(said(0, 1), { lead: "Nobody applied in the early round.", rest: "1 application has come since the deadline, and is read as places allow." });
    assert.deepEqual(said(0, 4), { lead: "Nobody applied in the early round.", rest: "4 applications have come since the deadline, and are read as places allow." });
    for (const later of [0, 1, 4]) assert.ok(!/0 applications|Decide them by/.test(Object.values(said(0, later)).join(" ")), String(later));
    // The head over every page of the intake agrees: no early round, no day for its decisions; one or more, the day.
    const head = (earlyRound) => stands.headLineOf(f, 24, when, { held: 3, earlyRound });
    assert.deepEqual(head(0), ["Rolling applications", "3 of 24 places offered"]);
    assert.deepEqual(head(1), ["Rolling applications", "Early decisions by Fri 5 Feb", "3 of 24 places offered"]);
    assert.deepEqual(head(23), ["Rolling applications", "Early decisions by Fri 5 Feb", "3 of 24 places offered"]);
    assert.deepEqual(head(null), head(23), "not counted: said as before");
    // One, and several: as before.
    assert.deepEqual(said(1, 0), { lead: "The early round is 1 application.", rest: "Decide them by Fri 5 Feb." });
    assert.deepEqual(said(23, 4), {
      lead: "The early round is 23 applications.",
      rest: "Decide them by Fri 5 Feb. 4 more have come since the deadline, and are read as places allow.",
    });
  });

  test("applications switched closed: what is done comes before what is now, and the sentence counts what is still to decide", () => {
    // Past the deadline (Sun 31 Jan) and the early decisions' day (Fri 5 Feb): both done by the clock, while closed is now.
    const when = at("2027-02-09T12:00:00Z");
    const f = facts({ status: "closed" });
    const line = stands.milestonesOf(f, when);
    assert.deepEqual(
      line.map((milestone) => [milestone.label, milestone.state, milestone.ring]),
      [
        ["Set up", "done", 1],
        ["Early deadline", "done", 2],
        ["Early decisions", "done", 3],
        ["Applications closed", "now", 4],
        ["Groups out", "to-come", 5],
        ["Weeks 1 to 6", "to-come", 6],
        ["Certificates", "to-come", 7],
      ],
    );
    const nowAt = line.findIndex((milestone) => milestone.state === "now");
    assert.ok(line.slice(nowAt + 1).every((milestone) => milestone.state !== "done"), "a done milestone follows the one that is now");
    // Before the deadline: nothing done comes after now, and the line is as it was.
    assert.deepEqual(
      stands.milestonesOf(f, at("2026-12-20T12:00:00Z")).map((milestone) => milestone.key),
      ["set-up", "applications-open", "early-deadline", "early-decisions", "groups", "weeks", "certificates"],
    );
    // Every other stage's line keeps its order: nothing done after now anywhere else.
    for (const [over, run, iso] of [
      [{ status: "open", offerSent: true }, {}, "2027-01-20T12:00:00Z"],
      [{ status: "past-deadline", offerSent: true }, {}, "2027-02-02T12:00:00Z"],
      [{ status: "past-deadline", offerSent: true }, { groupCount: 3 }, "2027-02-08T12:00:00Z"],
    ]) {
      const each = stands.milestonesOf(facts(over, run), at(iso));
      assert.deepEqual(each.map((milestone) => milestone.ring), each.map((_, i) => i + 1), iso);
    }
    // The sentence: how many still wait for a decision, with zero, one and several.
    assert.deepEqual(stands.lineSentenceOf(f, when, { undecided: 0 }), { lead: "Applications are closed.", rest: "" });
    assert.deepEqual(stands.lineSentenceOf(f, when, { undecided: 1 }), { lead: "Applications are closed.", rest: "1 application is still waiting for a decision." });
    assert.deepEqual(stands.lineSentenceOf(f, when, { undecided: 3 }), { lead: "Applications are closed.", rest: "3 applications are still waiting for a decision." });
    assert.deepEqual(stands.lineSentenceOf(f, when), { lead: "Applications are closed.", rest: "" }, "not read: nothing said");
  });

  test("a course joined by invitation, while it is set up, says how people join it, never that it is not open yet", () => {
    const when = at("2027-01-20T12:00:00Z");
    const f = facts({ joinMode: "invitation" }, { groupCount: 0 });
    assert.equal(stands.stageOf(f, when), "setting-up");
    assert.deepEqual(stands.headLineOf(f, 12, when), ["Setting up", "Joined by invitation", "12 places"]);
    assert.ok(!stands.headLineOf(f, 12, when).includes("Not open yet"));
    // A course people apply to keeps its words.
    assert.deepEqual(stands.headLineOf(facts(), 12, at("2026-12-14T12:00:00Z")), ["Setting up", "Not open yet", "12 places"]);
  });

  test("a stored date nobody can read: closed for every reader, never Setting up now with a past opening day", () => {
    // `../view.ts` reads an intake with an unreadable date as closed, and the date itself as none.
    const when = at("2027-01-20T12:00:00Z");
    const told = toldOf(facts({ status: "closed", applyBy: null }), when);
    assert.equal(told.stage, "closed");
    assert.deepEqual(told.head, ["Applications closed", "24 places"]);
    assert.deepEqual(told.reviewer, told.head);
    assert.deepEqual(told.now, ["Applications closed"]);
    assert.notEqual(told.sentence.rest, "Applications open on Mon 11 Jan.");
  });

  test("a cancelled run: no week, no line, and the head says Cancelled", () => {
    const when = at("2027-03-02T12:00:00Z");
    const f = facts(
      { status: "past-deadline", offerSent: true },
      { cancelled: true, groupCount: 3, groupsOutAt: at("2027-02-10T10:00:00Z"), current: { phase: "running", weekNumber: 3, breakLabel: null } },
    );
    assert.equal(stands.stageOf(f, when), "cancelled");
    assert.equal(stands.weekOf(f, when), null);
    assert.deepEqual(stands.milestonesOf(f, when), []);
    assert.deepEqual(stands.headLineOf(f, 24, when, { takingPart: { people: 21, groups: 3 } }), ["Cancelled"]);
    assert.deepEqual(stands.lineSentenceOf(f, when), { lead: "Cancelled.", rest: "" });
  });
});

// ---------------------------------------------------------------------------
// 2. The tabs
// ---------------------------------------------------------------------------

const labels = (tabs) => tabs.map((tab) => tab.label);

describe("2. the tabs", () => {
  test("an intake's bar: Home first, then a tab only once its page opens for an intake and it has something in it", () => {
    // CHANGED ON PURPOSE: an intake's own Settings tab is last, from the day the intake exists.
    // CHANGED ON PURPOSE (December 2026): Review, Ready to send and Application form are one tab, Applications, whose
    // pages (Offers among them) draw their own row of views; it opens Review.
    const setUp = tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 0, weeks: 6 });
    assert.deepEqual(labels(setUp), ["Home", "Applications", "People", "Weeks", "Settings"]);
    const offered = tabList.intakeTabs({ groupsOpen: true, offerSent: true, groupsOut: false, groups: 0, weeks: 6 });
    assert.deepEqual(labels(offered), ["Home", "Applications", "People", "Groups", "Weeks", "Settings"]);
    assert.equal(offered[1].segment, "review", "Applications opens Review");
    // A group already there has something in it before any offer.
    assert.ok(labels(tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 2, weeks: 6 })).includes("Groups"));
    // From the day groups go out the delivery tabs join, each only once its page opens for an intake.
    const out = tabList.intakeTabs({ groupsOpen: true, offerSent: true, groupsOut: true, groups: 5, weeks: 6 });
    // CHANGED ON PURPOSE (December 2026): an intake's Sessions tab takes Attendance's place on its bar; Attendance's
    // address still opens for an intake, and forwards it to Sessions, so it is on the list and never a tab.
    // CHANGED ON PURPOSE (Thu 31 Dec 2026): Feedback is in the place a combined form's Surveys has.
    for (const segment of ["sessions", "coursework", "messages", "feedback"]) {
      assert.equal(out.some((tab) => tab.segment === segment), hubPages.INTAKE_HUB_PAGES.has(segment), segment);
    }
    assert.ok(!out.some((tab) => tab.segment === "attendance"), "an intake's bar draws Attendance");
    for (const tab of out) assert.ok(hubPages.INTAKE_HUB_PAGES.has(tab.segment), `${tab.segment} is drawn for an intake and does not open for one`);
    // Every page of the four opens for an intake now, so all four join on that day, in a combined form's order.
    assert.deepEqual(labels(out), ["Home", "Applications", "People", "Groups", "Weeks", "Sessions", "Coursework", "Messages", "Feedback", "Settings"]);
    assert.ok(!out.some((tab) => tab.segment === "surveys"), "an intake's bar has no Surveys tab");
    // Before that day none of them is drawn, but for the one whose page is on screen.
    assert.ok(!labels(offered).some((label) => ["Sessions", "Attendance", "Coursework", "Messages", "Feedback", "Surveys"].includes(label)));
    for (const current of ["feedback", "surveys"]) {
      // A Surveys page that still opens for an intake (Before, End) is drawn under Feedback.
      assert.deepEqual(
        labels(tabList.intakeTabs({ groupsOpen: true, offerSent: true, groupsOut: false, groups: 2, weeks: 6, current })),
        ["Home", "Applications", "People", "Groups", "Weeks", "Feedback", "Settings"],
        current,
      );
    }
    // No Overview, and not a combined form's Settings: an intake's Settings is its own page.
    assert.ok(!out.some((tab) => tab.segment === "overview" || tab.segment === "setup"));
    assert.equal(out[out.length - 1].segment, "settings");
    // The page on screen keeps its tab.
    assert.ok(labels(tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 0, weeks: 6, current: "groups" })).includes("Groups"));
    // A reviewer: Applications alone, over their own queue.
    assert.deepEqual(labels(tabList.intakeTabs({ groupsOpen: false, offerSent: true, groupsOut: true, groups: 5, weeks: 6 })), ["Applications"]);
    assert.deepEqual(tabList.intakeTabs({ groupsOpen: false, offerSent: true, groupsOut: true, groups: 5, weeks: 6 }).map((tab) => tab.segment), ["review"]);
  });

  test("Applications carries the number it is given, for its deciders and a reviewer alike, and is the current tab on each of its four pages", () => {
    const counted = (tabs) => tabs.find((tab) => tab.label === "Applications")?.count;
    assert.equal(counted(tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 0, weeks: 6, applications: 9 })), 9);
    assert.equal(counted(tabList.intakeTabs({ groupsOpen: false, offerSent: false, groupsOut: false, groups: null, weeks: null, applications: 4 })), 4);
    // No number given: none drawn, never a nought.
    assert.equal(counted(tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 0, weeks: 6, applications: null })), undefined);
    assert.equal(counted(tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 0, weeks: 6 })), undefined);
    for (const page of ["review", "ready", "offers", "form"]) {
      assert.equal(tabList.intakeTabKey(page), "review", page);
      assert.ok(hubPages.INTAKE_HUB_PAGES.has(page), `${page} opens for an intake`);
    }
    for (const page of ["home", "people", "groups", "weeks", "settings", "feedback"]) assert.equal(tabList.intakeTabKey(page), page, page);
    // CHANGED ON PURPOSE (Thu 31 Dec 2026): the Surveys pages that still open for an intake are Feedback's, on either bar.
    assert.equal(tabList.intakeTabKey("surveys"), "feedback");
    assert.equal(tabList.intakeTabKey("surveys", true), "feedback");
    assert.equal(tabList.intakeTabKey(null), null);
    assert.deepEqual([...tabList.APPLICATIONS_PAGES].sort(), ["form", "offers", "ready", "review"]);
    // ADDED (December 2026): a course people join by invitation has no Applications tab, so each page is its own key,
    // and its Ready to send, a tab of its own on that bar, is the current tab on its page.
    for (const page of ["review", "ready", "offers", "form", "home", "people"]) assert.equal(tabList.intakeTabKey(page, true), page, `${page}, joined by invitation`);
    assert.equal(tabList.intakeTabKey(null, true), null);
    const invited = tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 0, weeks: 6, invitation: true });
    assert.ok(invited.some((tab) => tab.segment === tabList.intakeTabKey("ready", true)), "the key of Ready to send names a tab of the invited course's bar");
    assert.ok(!invited.some((tab) => tab.segment === tabList.intakeTabKey("ready", false)), "Applications' key names no tab there");
    // The bar draws its current tab by that key, told whether the course is joined by invitation.
    // CHANGED ON PURPOSE (December 2026): the second argument, so an invited course's Ready to send is drawn current.
    const source = readFileSync(join(REPO_ROOT, "src", "features", "applications", "intakeHome", "IntakeTabs.tsx"), "utf8");
    assert.match(source, /current=\{intakeTabKey\(active, invitation\) \?\? ""\}/);
  });

  test("a course people join by invitation takes no applications: no Review or Application form on its bar, and Ready to send stays, where its invitation email is tested", () => {
    const invited = tabList.intakeTabs({ groupsOpen: true, offerSent: true, groupsOut: true, groups: 1, weeks: 20, invitation: true });
    // CHANGED ON PURPOSE (December 2026): Sessions in Attendance's place, on every intake's bar.
    // CHANGED ON PURPOSE (Thu 31 Dec 2026): Feedback in Surveys' place.
    assert.deepEqual(labels(invited), ["Home", "Ready to send", "People", "Groups", "Weeks", "Sessions", "Coursework", "Messages", "Feedback", "Settings"]);
    // Even with one of those pages on screen.
    assert.ok(!tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 0, weeks: 6, current: "review", invitation: true }).some((tab) => ["review", "offers", "form"].includes(tab.segment)));
    assert.ok(tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 0, weeks: 6, invitation: true }).some((tab) => tab.segment === "ready"));
    // A course people apply to keeps its Applications tab (CHANGED ON PURPOSE, December 2026: one tab over the three).
    assert.deepEqual(labels(tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 0, weeks: 6, invitation: false })).slice(0, 3), ["Home", "Applications", "People"]);
    // A reviewer, whose one tab is Applications, is drawn none on such a course; on a course people apply to, Applications.
    assert.deepEqual(tabList.intakeTabs({ groupsOpen: false, offerSent: false, groupsOut: false, groups: null, weeks: null, invitation: true }), []);
    assert.deepEqual(labels(tabList.intakeTabs({ groupsOpen: false, offerSent: false, groupsOut: false, groups: null, weeks: null, invitation: false })), ["Applications"]);
    // Even given a number, an invited course has no Applications tab.
    assert.ok(!labels(tabList.intakeTabs({ groupsOpen: true, offerSent: true, groupsOut: false, groups: 1, weeks: 6, invitation: true, applications: 3 })).includes("Applications"));
  });

  test("the bar, wider than its row, starts at Home whenever the current tab fits beside it, else just before the current tab", () => {
    // A row 900 wide: People ends at 520, so the bar starts at Home and both are in view.
    assert.equal(tabList.tabRowStart(900, { left: 440, right: 520 }, { left: 300 }), 0);
    // Settings, the last of twelve, ends at 1300: the bar starts at the tab before it.
    assert.equal(tabList.tabRowStart(900, { left: 1220, right: 1300 }, { left: 1120 }), 1120);
    // Home itself, or the first tab past the row with nothing before it.
    assert.equal(tabList.tabRowStart(900, { left: 0, right: 60 }, null), 0);
    assert.equal(tabList.tabRowStart(300, { left: 400, right: 460 }, null), 400);
    // The bar asks it with each place measured from the bar's own start.
    const source = readFileSync(join(REPO_ROOT, "src", "features", "applications", "intakeHome", "IntakeTabs.tsx"), "utf8").replace(/\s+/g, " ");
    assert.match(source, /row\.scrollLeft = tabRowStart\( row\.clientWidth, \{ left: rect\.left - from, right: rect\.right - from \}, before \? \{ left: before\.getBoundingClientRect\(\)\.left - from \} : null, \);/);
  });

  test("a combined form's bar is exactly as it was", () => {
    const lead = tabList.programmeTabs({ applications: 12, people: 8, groups: 3, canEdit: true, groupsOpen: true, weeks: 6 });
    assert.deepEqual(
      lead.map((tab) => [tab.segment, tab.label, tab.count ?? null]),
      [
        ["overview", "Overview", null],
        ["applications", "Applications", 12],
        ["people", "People", 8],
        ["groups", "Groups", 3],
        ["weeks", "Weeks", 6],
        ["attendance", "Attendance", null],
        ["coursework", "Coursework", null],
        ["messages", "Messages", null],
        ["surveys", "Surveys", null],
        ["setup", "Settings", null],
      ],
    );
    assert.deepEqual(labels(tabList.programmeTabs({ applications: 12, groups: 3, canEdit: false, groupsOpen: false })), ["Applications"]);
  });
});

// ---------------------------------------------------------------------------
// 3. The pages that open for an intake are the fence's
// ---------------------------------------------------------------------------

describe("3. the hub pages that open for an intake", () => {
  test("every hub page the fence says serves an intake is listed, and nothing else", () => {
    const fence = readFileSync(join(REPO_ROOT, "tests", "admissions-form-fence.test.mjs"), "utf8");
    const start = fence.indexOf("const ROUND_SURFACES = {");
    const body = fence.slice(start, fence.indexOf("\n};", start));
    const prefix = "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/";
    const serves = [];
    for (const match of body.matchAll(/\n {2}"([^"]+)": \{\n {4}kind: "[^"]+",\n {4}perCourse: "([^"]+)"/g)) {
      const [, key, claim] = match;
      if (!key.startsWith(prefix) || key.endsWith("layout.tsx") || claim !== "serves") continue;
      serves.push(key.slice(prefix.length).replace(/^\(tabs\)\//, ""));
    }
    assert.ok(serves.length >= 10, `only ${serves.length} pages found: the fence is not being read`);
    assert.deepEqual([...hubPages.INTAKE_HUB_PAGES].sort(), serves.sort());
  });

  test("a combined form opens every page, an intake only those", () => {
    assert.equal(hubPages.hubPageOpens(false, "groups/times"), true);
    assert.equal(hubPages.hubPageOpens(true, "groups/times"), false);
    assert.equal(hubPages.hubPageOpens(true, "groups/sessions"), true);
  });
});

// ---------------------------------------------------------------------------
// 4. The home, the head and the intake's own address, in a world
// ---------------------------------------------------------------------------

const SPRING = RUN.agiSpring;
const SPRING_A = "agi-spring-2027-group-a__grp00021";
const SPRING_B = "agi-spring-2027-group-b__grp00022";
const INTAKE_PATH = `/admin/admissions/forms/${TERM}/programmes/${INTAKE}`;

/** Words kept apart from every page here, planted where each kind of thing is kept. */
const NEVER = {
  answer: "An answer about strategy only the deciders read.",
  score: "A reviewer's note only the deciders read.",
  conduct: "A conduct note only admins may read.",
  access: "A seat by the door, please, near the lift.",
  checkIn: "A check-in comment nobody but admins may tie to a name.",
  checkInAnswer: "A check-in answer read by admins as a count alone.",
};

const extra = {
  rahul: session("rahul", "member", false, "Rahul Mehta"),
  sofia: session("sofia", "member", false, "Sofia Rossi"),
  hugo: session("hugo", "committee", false, "Hugo Brandt"),
  nadia: session("nadia", "committee", true, "Nadia Hassan"),
};
for (const [uid, who] of Object.entries(extra)) CAST[uid] = CAST[uid] ?? who;
const nameOf = (uid) => CAST[uid].displayName;

const KINDS = ["accept", "lets-talk", "another-course", "invitation", "not-this-time", "reversal", "second-place"];
function tested(intakeId) {
  const emailTests = {};
  for (const kind of KINDS) emailTests[kind] = { byUid: "zach", at: at("2027-01-20T10:00:00Z"), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  return { termId: TERM, intakeId, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null, createdAt: at("2026-12-21T10:00:00Z") };
}

function sentApp(uid, over = {}) {
  return {
    termId: TERM,
    intakeId: INTAKE,
    courseId: null,
    uid,
    email: `${uid}@example.com`,
    displayName: nameOf(uid),
    via: "form",
    stage: "sent",
    answers: { [`${INTAKE}-own`]: { why: NEVER.answer } },
    sharedSnapshot: null,
    sentAt: at("2027-01-20T10:00:00Z"),
    afterDeadline: false,
    createdAt: at("2027-01-18T10:00:00Z"),
    updatedAt: at("2027-01-20T10:00:00Z"),
    ...over,
  };
}

const seat = (uid, groupId, over = {}) => ({
  runId: SPRING,
  courseId: COURSE.agi,
  uid,
  groupId,
  status: "active",
  role: "learner",
  selfEnrolled: false,
  applicationId: null,
  joinedWeekNumber: 1,
  allocatedEmailAt: at("2027-01-30T18:00:00Z"),
  attendance: {},
  createdAt: at("2027-01-30T18:00:00Z"),
  updatedAt: at("2027-01-30T18:00:00Z"),
  ...over,
});

/**
 * Spring 2027 in week 3: AGI Strategy (Tess leads, Lloyd reviews) has sent
 * places to Amara, Dev and Bea through the product's own writers; Amara and
 * Dev said they are coming and sit in Group A (Mondays 6pm, Rahul) and Group
 * B (Wednesdays 6pm, Sofia); Bea is coming and in no group. Monday's register
 * for Group A was never finished.
 */
async function makeSpring() {
  const seed = applySeed({
    intake: { opensAt: at("2027-01-04T09:00:00Z"), applyBy: at("2027-01-24T23:59:00Z"), resultsBy: "2027-01-29", week1: "2027-02-01", applications: "open", places: 24 },
  });
  seed[settingsPath(INTAKE)] = tested(INTAKE);
  seed[`courseRuns/${SPRING}`] = runDoc({
    label: "Spring 2027",
    status: "running",
    startDate: "2027-02-01",
    weekPlan: Array.from({ length: 8 }, (_, i) => ({ kind: "week", weekNumber: i + 1, weekId: `w0${i + 1}` })),
    allocationPublishedAt: at("2027-01-30T18:00:00Z"),
    // The day the intake said its groups go out: the places sent the day before promise it.
    groupsGoOutOn: "2027-01-30",
  });
  for (const [uid, who] of Object.entries(extra)) seed[`users/${uid}`] = userDoc(who);
  seed[`courseGroups/${SPRING_A}`] = groupDoc({ runId: SPRING, name: "Group A", facilitatorUids: ["rahul"], capacity: 10, session: { weekday: 1, startTimeLocal: "18:00", durationMinutes: 120, location: "Room A1", meetingUrl: null, notes: "" } });
  seed[`courseGroups/${SPRING_B}`] = groupDoc({ runId: SPRING, name: "Group B", facilitatorUids: ["sofia"], capacity: 10, session: { weekday: 3, startTimeLocal: "18:00", durationMinutes: 120, location: "Room B8", meetingUrl: null, notes: "" } });
  for (const uid of ["amara", "dev", "bea"]) seed[appPath(uid, INTAKE)] = sentApp(uid);
  seed[appPath("tariq", INTAKE)] = sentApp("tariq", { afterDeadline: true });
  seed[`intakeReviews/${TERM}__${INTAKE}__amara__lloyd`] = { termId: TERM, intakeId: INTAKE, applicantUid: "amara", reviewerUid: "lloyd", notes: NEVER.score, scores: { q: 9 } };
  seed[`admissionApplicationPrivate/${TERM}__amara`] = { roundId: TERM, uid: "amara", accessRequirements: NEVER.access };
  seed["memberConductFlags/amara"] = { uid: "amara", reason: NEVER.conduct, setByUid: "zach", setAt: at("2027-01-01T10:00:00Z") };
  w.reset(seed);
  world.db.poke("users/nadia", { admissionsReviewer: true });
  w.at(at("2027-01-28T10:00:00Z"));
  const ACCEPT = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };
  for (const uid of ["amara", "dev", "bea"]) {
    const decided = await decideLib.changeDecision(world.db, w.sessionOf("tess"), TERM, INTAKE, uid, ACCEPT, at("2027-01-28T10:00:00Z"));
    assert.equal(decided?.ok, true, `decide ${uid}: ${JSON.stringify(decided)}`);
    const sent = await sendLib.sendDecision(world.db, w.sessionOf("tess"), TERM, INTAKE, uid, { message: "" }, at("2027-01-29T10:00:00Z"));
    assert.equal(sent?.ok, true, `send ${uid}: ${JSON.stringify(sent)}`);
    await replies.recordIntakeReply(world.db, { uid, displayName: nameOf(uid) }, TERM, INTAKE, "coming", "", at("2027-01-30T10:00:00Z"));
  }
  world.db.seed(`courseEnrolments/${SPRING}__amara`, seat("amara", SPRING_A));
  world.db.seed(`courseEnrolments/${SPRING}__dev`, seat("dev", SPRING_B));
  return Object.fromEntries(world.db.paths().map((path) => [path.replace(/\/auto-(\d+)$/, "/made-$1"), structuredClone(world.db.read(path))]));
}

const SPRING_SEED = await makeSpring();

function fresh() {
  w.reset(structuredClone(SPRING_SEED));
  w.at(NOW);
  world.mail.length = 0;
}

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
const on = (programmeId = INTAKE, roundId = TERM) => ({ roundId, programmeId });
const drawHome = (who, params = on()) => w.draw(HomePage, who, params);
const drawLayout = (who, params = on()) => w.draw(({ params: p }) => Layout({ children: null, params: p }), who, params);

/** Every address in a piece of text, once each. */
const addressesIn = (text) => [...new Set([...text.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)].map((match) => match[0]))].sort();

/** Every string in a value, however deep. */
function stringsIn(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const item of value) stringsIn(item, out);
  else if (value && typeof value === "object") for (const item of Object.values(value)) stringsIn(item, out);
  return out;
}

/** The home's view, read off the element the page returns: what leaves the server for the page. */
const homeOf = (drawn) => drawn.element?.props?.home ?? null;

const homeLib = await w.lib("applications", "intakes", "home", "load.ts");
const personLib = await w.lib("courses", "personPage", "load.ts");
const answerLib = await w.lib("surveys", "answer.ts");
const surveyRepo = await w.lib("surveys", "repo.ts");
const checkInIds = await w.lib("surveys", "checkIns", "ids.ts");
const checkInTemplate = await w.lib("surveys", "checkIns", "template.ts");
const surveyToken = await w.lib("surveys", "token.ts");
const surveyDocs = await w.lib("firestore", "surveys.ts");
const courseDocs = await w.lib("firestore", "courses.ts");

/**
 * Group A's week 3 check-in, opened after its session on Mon 15 Feb and
 * answered by Amara with a comment. The check-in and Amara's row are written
 * in the shape the opening writer writes them (`openCheckIn`), because that
 * writer answers "no programme" for an intake's run: it reads the combined
 * form alone. The answer goes through the product's own writer
 * (`recordAnswer`), which keeps it beside her row.
 */
async function answeredCheckIn() {
  const sessionKey = courseDocs.sessionKey(3, 1);
  const surveyId = checkInIds.checkInSurveyId(SPRING, SPRING_A, sessionKey);
  const opened = at("2027-02-15T20:05:00Z");
  world.db.seed(`${surveyDocs.SURVEYS_COLLECTION}/${surveyId}`, {
    kind: "checkIn",
    privacy: "confidential",
    name: "AGI Strategy, Group A, week 3",
    title: "Week 3 check-in",
    intro: "Group A, Mon 15 Feb, 6pm.",
    items: checkInTemplate.checkInItems({ parts: [], hasReading: false }),
    minutes: checkInTemplate.CHECK_IN_MINUTES,
    audience: { kind: "checkIn", roundId: TERM, programmeId: INTAKE, groupId: SPRING_A, sessionKey, weekNumber: 3 },
    programmeName: "AGI Strategy",
    programmeKind: "fellowship",
    runId: SPRING,
    pairOf: null,
    strand: null,
    checkIn: { groupName: "Group A", startsAt: at("2027-02-15T18:00:00Z"), endsAt: at("2027-02-15T20:00:00Z") },
    closesAt: at("2027-02-16T23:00:00Z"),
    closedAt: null,
    namesOffOn: "2027-06-30",
    namesOffAt: null,
    firstSentAt: opened,
    presses: [{ id: "first-press", kind: "first", at: opened, count: 1, byUid: "rahul" }],
    reached: 0,
    tests: { survey: null, reminder: null },
    testToken: null,
    createdByUid: "rahul",
    createdAt: opened,
    updatedAt: opened,
  });
  const respondent = { kind: "account", uid: "amara" };
  world.db.seed(`${surveyDocs.SURVEY_PEOPLE_COLLECTION}/${surveyDocs.surveyPersonId(surveyId, respondent)}`, {
    surveyId,
    roundId: TERM,
    respondent,
    token: surveyToken.mintSurveyToken(),
    pressId: "first-press",
    sentAt: opened,
    delivery: null,
    remindedAt: null,
    reminders: 0,
    answered: false,
  });
  const survey = await surveyRepo.readSurvey(world.db, surveyId);
  const person = await surveyRepo.readPerson(world.db, surveyId, respondent);
  assert.ok(surveyDocs.isCheckIn(survey) && person, "the check-in and Amara's row read as the product reads them");
  const answered = await answerLib.recordAnswer(world.db, {
    survey,
    person,
    raw: {
      q_ci_useful: { type: "rating", value: 4 },
      q_ci_most: { type: "text", text: NEVER.checkInAnswer },
      q_ci_better: { type: "text", text: NEVER.checkIn },
      q_ci_unclear: { type: "choices", optionIds: ["o_ci_nothing"] },
      q_ci_confident: { type: "rating", value: 3 },
    },
    via: "link",
    now: NOW,
  });
  assert.deepEqual(answered, { ok: true });
}

/** Spring's plan with a week off after week 3: Mon 22 Feb to Sun 28 Feb. */
const PLAN_WITH_BREAK = [
  ...[1, 2, 3].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })),
  { kind: "break", label: "Reading week" },
  ...[4, 5, 6, 7, 8].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}` })),
];
/** Wed 24 Feb 2027, noon in London: inside the week off. */
const IN_THE_BREAK = at("2027-02-24T12:00:00Z");
/** Mon 1 Mar 2027, noon in London: the Monday after it, week 4. */
const MONDAY_AFTER = at("2027-03-01T12:00:00Z");
/** Tue 30 Mar 2027, 1pm in London (summer time): week 8, the last taught week. */
const LAST_WEEK = at("2027-03-30T12:00:00Z");

describe("4. the home, the head and the intake's own address", () => {
  test("the home opens for an admin and the intake's lead; its reviewer is sent to Review; everybody else as today; nothing is written", async () => {
    fresh();
    const before = everything();
    for (const who of ["zach", "tess"]) {
      const home = await drawHome(who);
      assert.equal(home.to, null, who);
      assert.match(home.text, /Needs you/, who);
      assert.match(home.text, /People/, who);
    }
    assert.equal((await drawHome("lloyd")).to, `${INTAKE_PATH}/review`, "the intake's reviewer lands on their queue");
    for (const who of ["nadia", "claudia"]) assert.match((await drawHome(who)).text, /There is no programme here/, who);
    for (const who of ["rahul", "sofia", "amara", "yusuf", "hugo", "nobody", null]) {
      const drawn = await drawHome(who);
      assert.ok(drawn.to === "/dashboard" || drawn.to === "/login", `${who}: ${drawn.to} ${drawn.text.slice(0, 80)}`);
      assert.ok(!drawn.text.includes("Amara Okafor"), `${who}: a name was drawn`);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("a view-as session, even one viewing the lead, is shown no programme", async () => {
    fresh();
    world.viewAs = true;
    try {
      const drawn = await drawHome("tess");
      assert.match(drawn.text, /There is no programme here/);
      assert.ok(!drawn.text.includes("Amara Okafor"));
    } finally {
      world.viewAs = false;
    }
  });

  test("a programme on a combined form has no home: it is sent to its own address", async () => {
    fresh();
    assert.equal((await drawHome("claudia", on(AGI, ROUND))).to, `/admin/admissions/forms/${ROUND}/programmes/${AGI}`);
  });

  test("the intake's own address lands its admin and lead on the home, never on a page that says there is no programme", async () => {
    fresh();
    for (const who of ["zach", "tess"]) assert.equal((await w.draw(AddressPage, who, on())).to, `${INTAKE_PATH}/home`, who);
    assert.equal((await w.draw(AddressPage, "lloyd", on())).to, `${INTAKE_PATH}/review`);
  });

  test("week 3: the line, Needs you, This week and People, from the run's own records", async () => {
    fresh();
    const home = homeOf(await drawHome("tess"));
    assert.equal(home.stage, "weeks");
    const weeks = home.milestones.find((milestone) => milestone.key === "weeks");
    assert.deepEqual([weeks.label, weeks.when, weeks.state, weeks.ring], ["Weeks 1 to 8", "Now · week 3", "now", 3]);
    assert.ok(!home.milestones.some((milestone) => milestone.key === "rolling"), "Rolling leaves the line once the early decisions are out");
    assert.equal(home.sentence.lead, "Week 3 is under way.");
    assert.equal(home.sentence.rest, "One of two groups has met, and Group B meets tomorrow at 6pm. Week 4 opens on Mon 22 Feb.");
    // No register of the run was ever finished: each past session's is a line, a group's by its weeks, in the
    // register's own word for finishing (the scheduler's switch is off in this world, so "pushed").
    const registers = home.needsYou.filter((line) => line.key.startsWith("register-"));
    assert.deepEqual(registers.map((line) => line.title), [
      "Group A’s register for Mon 1 Feb isn’t pushed",
      "Group A’s register for Mon 8 Feb isn’t pushed",
      "Group A’s register for Mon 15 Feb isn’t pushed",
      "Group B’s register for Wed 3 Feb isn’t pushed",
      "Group B’s register for Wed 10 Feb isn’t pushed",
    ]);
    assert.deepEqual(registers[2].action, { href: `${INTAKE_PATH}/groups/${SPRING_A}?take=3`, label: "Open the register" });
    assert.equal(registers[2].detail, "0 of 1 line set.");
    // Bea is coming and in no group.
    const toPlace = home.needsYou.find((line) => line.key === "to-place");
    assert.equal(toPlace.title, "1 person isn’t in a group yet");
    // This week: a row a group, in the order they meet, no check-in column for the lead.
    assert.deepEqual(home.thisWeek.rows.map((row) => [row.group, row.when, row.room, row.register.label, row.checkIn, row.report]), [
      ["Group A", "Mon 15 Feb, 6pm", "Room A1", "0 of 1 set", null, "not-yet"],
      ["Group B", "Wed 17 Feb, 6pm", "Room B8", "Tomorrow", null, null],
    ]);
    assert.equal(home.thisWeek.showsCheckIn, false);
    // People: counts by role and the first rows, with the pills' tones.
    assert.equal(home.people.href, `${INTAKE_PATH}/people`);
    const tess = home.people.rows.find((row) => row.uid === "tess");
    assert.deepEqual(tess.pills, [{ label: "Lead", tone: "accent" }]);
    const amara = home.people.rows.find((row) => row.uid === "amara");
    assert.deepEqual([amara.group, amara.pills], ["Group A", [{ label: "Participant", tone: "neutral" }]]);
    const bea = home.people.rows.find((row) => row.uid === "bea");
    assert.deepEqual([bea.group, bea.pills.map((pill) => pill.label)], ["Not placed", ["Participant", "Coming"]]);
    assert.equal(home.groups, null, "the groups card is for the weeks before week 1");
  });

  test("People: somebody put on the course by hand, in no group yet, is \"Not asked\" in the People tab's words, never \"Coming\"", async () => {
    fresh();
    // Ana Silva: a learner's seat on the run in no group, and nothing on file (no offer, no invitation, no application).
    world.db.seed("users/ana", userDoc(session("ana", "member", false, "Ana Silva")));
    world.db.seed(`courseEnrolments/${SPRING}__ana`, seat("ana", null, { allocatedEmailAt: null }));
    const words = await w.lib("applications", "people", "words.ts");
    for (const who of ["zach", "tess"]) {
      const home = homeOf(await drawHome(who));
      const ana = home.people.rows.find((row) => row.uid === "ana");
      assert.ok(ana, `${who}: Ana is among the People card's first rows`);
      assert.deepEqual([ana.group, ana.pills], ["Not placed", [{ label: "Participant", tone: "neutral" }, { label: words.NOT_ASKED, tone: "neutral" }]], who);
      assert.equal(words.NOT_ASKED, "Not asked");
      // Nobody else's pill moved (Bea, who said they are coming, keeps Coming: the week 3 test above).
      assert.ok(!home.people.rows.some((row) => row.uid !== "ana" && row.pills.some((pill) => pill.label === words.NOT_ASKED)), who);
    }
  });

  test("an admin's This week carries the check-in column; the lead's carries no count of one", async () => {
    fresh();
    const admin = homeOf(await drawHome("zach"));
    assert.equal(admin.thisWeek.showsCheckIn, true);
    const lead = homeOf(await drawHome("tess"));
    assert.equal(lead.thisWeek.showsCheckIn, false);
    assert.ok(lead.thisWeek.rows.every((row) => row.checkIn === null));
  });

  test("what the server sends the intake's lead: no address, nothing kept apart, no name beside a check-in", async () => {
    fresh();
    const drawn = await drawHome("tess");
    for (const [kind, words] of Object.entries(NEVER)) {
      assert.ok(!drawn.html.includes(words), `the page carries the ${kind}`);
      assert.ok(!JSON.stringify(stringsIn(homeOf(drawn))).includes(words), `the view carries the ${kind}`);
    }
    assert.deepEqual(addressesIn(drawn.html), []);
    assert.deepEqual(addressesIn(JSON.stringify(stringsIn(homeOf(drawn)))), []);
    assert.ok(!/answered/.test(drawn.text), "a check-in's count reached the lead");
  });

  test("the head says where the intake stands in place of the term's stored Draft, on every page of it", async () => {
    fresh();
    for (const segment of ["home", "weeks", "groups"]) {
      ui.segment = segment;
      const head = await drawLayout("tess");
      assert.ok(!/\bDraft\b/.test(head.text), `${segment}: ${head.text.slice(0, 200)}`);
      assert.match(head.text, /Week 3 of 8 · 2 people in 2 groups/, segment);
      assert.match(head.text, /^Courses › AGI Strategy Fellowship AGI Strategy Fellowship Spring 2027 intake/, segment);
      // CHANGED ON PURPOSE: the whole name, as the People card and every other page of the hub name the lead.
      assert.match(head.text, /Lead: Tess Okoro\b/, segment);
      assert.match(head.html, new RegExp(`href="${INTAKE_PATH}/home"[^>]*>Home<`), segment);
    }
    ui.segment = "home";
    // The head names the lead as the People card does, for every reader the head is drawn for.
    const tessRow = homeOf(await drawHome("zach")).people.rows.find((row) => row.uid === "tess");
    assert.equal(tessRow.name, "Tess Okoro");
    for (const who of ["zach", "tess", "lloyd"]) assert.ok((await drawLayout(who)).text.includes(`Lead: ${tessRow.name}`), who);
    // The reviewer's head: where the applications stand, and their bar is Review.
    const reviewer = await drawLayout("lloyd");
    assert.ok(!/\bDraft\b/.test(reviewer.text));
    assert.match(reviewer.text, /Rolling applications|Applications closed|Applications open/);
    assert.ok(!reviewer.text.includes("Week 3 of 8"), "the reviewer was told the run's week");
    assert.match(reviewer.html, new RegExp(`href="${INTAKE_PATH}/review"`));
    assert.ok(!reviewer.html.includes(`${INTAKE_PATH}/home`));
  });

  test("Needs you with nothing in it is one quiet line, the kit's own, never a block", async () => {
    fresh();
    // The term's other intake names no run, so nothing of a run needs anybody.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.runId`]: null });
    const drawn = await drawHome("zach", on(INTAKE_TWO));
    assert.deepEqual(homeOf(drawn).needsYou, []);
    const needs = drawn.html.slice(drawn.html.indexOf('id="needs-you"'), drawn.html.indexOf('id="people"'));
    assert.ok(
      needs.includes('<div class="root line"><p class="lineText">Nothing needs you. Registers left unfinished, weeks not ready and requests to decide show here.</p></div>'),
      needs,
    );
    assert.ok(!/class="root card"|class="root"/.test(needs), "an empty Needs you is drawn as a block");
    // With something in it, the list as before.
    const busy = await drawHome("tess");
    assert.ok(homeOf(busy).needsYou.length > 0);
    assert.ok(!busy.html.includes("Nothing needs you"));
  });

  test("Needs you puts the most pressing first: past due, then waiting, then a decision", () => {
    const line = (key, tone) => ({ key, tone, title: key, detail: null, action: { href: "/", label: key } });
    const ordered = homeLib.mostPressingFirst([line("requests", "accent"), line("to-place", "warning"), line("register-1", "danger"), line("week-4", "warning"), line("register-2", "danger")]);
    assert.deepEqual(ordered.map((each) => each.key), ["register-1", "register-2", "to-place", "week-4", "requests"]);
  });

  test("People: only somebody with a place links to their page; staff are named in plain text, and every link opens", async () => {
    fresh();
    for (const who of ["zach", "tess"]) {
      const drawn = await drawHome(who);
      const { rows } = homeOf(drawn).people;
      const linked = rows.filter((row) => row.href !== null).map((row) => row.uid);
      const plain = rows.filter((row) => row.href === null).map((row) => row.uid);
      assert.ok(linked.includes("amara") && linked.includes("bea"), `${who}: ${linked}`);
      assert.ok(plain.includes("tess"), `${who}: the lead's own row is plain`);
      for (const row of rows) {
        const page = await personLib.loadTeamPersonPage(world.db, w.sessionOf(who), TERM, INTAKE, row.uid, NOW);
        // A link only where the person's page shows them; no link where it would say there is nobody to show.
        assert.equal(page.status === "ok", row.href !== null, `${who} → ${row.uid}: ${page.status}`);
        if (row.href) assert.equal(row.href, `${INTAKE_PATH}/people/${row.uid}`);
      }
      assert.doesNotMatch(drawn.html, new RegExp(`href="${INTAKE_PATH}/people/tess"`), who);
      assert.match(drawn.html, new RegExp(`href="${INTAKE_PATH}/people/amara"`), who);
    }
  });

  test("People: the card's rows and its counts are one list, Everybody, with the site's admins among its rows", async () => {
    // The world: Tess leads, Lloyd reviews, Rahul and Sofia facilitate, Amara, Dev and Bea are coming, and Zach is the
    // site's admin, named on nothing of the course. Eight in all: the card draws seven, and the eighth is Zach.
    fresh();
    for (const who of ["zach", "tess"]) {
      const drawn = await drawHome(who);
      const card = homeOf(drawn).people;
      const everybody = card.filters.find((filter) => filter.key === "everybody").count;
      assert.equal(card.total, everybody, `${who}: the card's total is not its Everybody count`);
      assert.equal(card.total, 8, who);
      assert.equal(card.rows.length, 7, who);
      assert.equal(card.href, `${INTAKE_PATH}/people`, `${who}: there are more people than the card draws, so See everybody is drawn`);
      assert.match(drawn.text, /Showing 7 of 8 See everybody/, who);
    }
    // Whoever the card counts, it lists: every row of Everybody, the admin among them, with the word the card's count
    // uses, and nobody it does not count.
    const { view } = await w.lib("applications", "intakes", "everybody", "load.ts").then((lib) => lib.loadEverybodyOnIntake(world.db, w.sessionOf("zach"), TERM, INTAKE, NOW));
    const rows = homeLib.everybodyRowsOf(view, INTAKE_PATH);
    assert.equal(rows.length, view.counts.everybody);
    const zach = rows.find((row) => row.uid === "zach");
    assert.deepEqual([zach.pills, zach.group, zach.href], [[{ label: "Admin", tone: "accent" }], "None", null]);
    assert.equal(rows.at(-1).uid, "zach", "an admin named on nothing of the course comes after everybody who is");
  });

  test("People: an admin with no role is a row, and See everybody is drawn only when there are more people than the card shows", async () => {
    const role = (kind) => ({ kind, from: "term", standing: "holds" });
    const person = (uid, name, kinds, filters, isAdmin = false) => ({ uid, name, email: null, isAdmin, roles: kinds.map(role), filters });
    const counts = (over) => ({ everybody: 0, participants: 0, facilitators: 0, reviewers: 0, leads: 0, admins: 0, offered: 0, coming: 0, left: 0, "gave-back": 0, ...over });
    const view = (people, admins, over) => ({ termId: TERM, intakeId: INTAKE, termKind: "per-course", courseName: "AGI Strategy", reader: "admin", runId: null, people, admins, counts: counts(over) });
    // A lead, two reviewers and the site's admin, one of the reviewers an admin too, who is listed once.
    const lead = person("lena", "Lena Marsh", ["lead"], ["everybody", "leads"]);
    const rowan = person("rowan", "Rowan Thorne", ["reviewer"], ["everybody", "reviewers"]);
    const both = person("sabi", "Sabi Oaks", ["reviewer"], ["everybody", "reviewers", "admins"], true);
    // Somebody who gave a place back is listed under their own filter, never Everybody, and a lapsed role under none.
    const gone = { ...person("gus", "Gus Gone", [], ["gave-back"]), roles: [] };
    const lapsed = { ...person("lou", "Lou Lapsed", [], []), roles: [{ kind: "reviewer", from: "term", standing: "lapsed" }] };
    const card = homeLib.peopleCardOf(
      view([lead, rowan, both, gone, lapsed], [{ uid: "ada", name: "Ada Quill", email: null }, { uid: "sabi", name: "Sabi Oaks", email: null }], {
        everybody: 4,
        reviewers: 2,
        leads: 1,
        admins: 2,
        "gave-back": 1,
      }),
      INTAKE_PATH,
    );
    assert.deepEqual(card.rows.map((row) => [row.name, row.pills.map((pill) => pill.label).join(" ")]), [
      ["Lena Marsh", "Lead"],
      ["Rowan Thorne", "Reviewer"],
      ["Sabi Oaks", "Admin Reviewer"],
      ["Ada Quill", "Admin"],
    ]);
    assert.equal(card.total, 4);
    assert.equal(card.filters.find((filter) => filter.key === "everybody").count, card.rows.length, "the card counts somebody it does not list");
    assert.equal(card.filters.find((filter) => filter.key === "admins").count, 2);
    assert.equal(card.href, null, "every person is shown: See everybody leads nowhere new");
    // Drawn: "Showing 4 of 4", the admin's row, and no See everybody.
    fresh();
    const home = homeOf(await drawHome("zach"));
    const drawn = await w.draw(() => IntakeHomeView({ home: { ...home, people: card } }), "zach", on());
    assert.match(drawn.text, /Ada Quill Admin None/);
    assert.match(drawn.text, /Showing 4 of 4/);
    assert.ok(!drawn.text.includes("See everybody"), "See everybody is drawn with nobody more to see");
    // One more person than the card draws: the eighth is not drawn, and See everybody is.
    const many = Array.from({ length: 7 }, (_, at) => person(`p${at}`, `Person ${at}`, ["reviewer"], ["everybody", "reviewers"]));
    const more = homeLib.peopleCardOf(view(many, [{ uid: "ada", name: "Ada Quill", email: null }], { everybody: 8, reviewers: 7, admins: 1 }), INTAKE_PATH);
    assert.deepEqual([more.total, more.rows.length, more.href], [8, homeLib.PEOPLE_ROWS, `${INTAKE_PATH}/people`]);
    assert.ok(!more.rows.some((row) => row.uid === "ada"));
  });

  test("a check-in with answers and a comment: an admin is sent each group's count, the lead no count, no answer and no comment", async () => {
    fresh();
    await answeredCheckIn();
    const admin = homeOf(await drawHome("zach"));
    const adminRow = admin.thisWeek.rows.find((row) => row.group === "Group A");
    assert.equal(adminRow.checkIn, "1 of 1", "the admin is sent Group A's count");
    const adminHtml = (await drawHome("zach")).html;
    assert.match(adminHtml, /1 of 1 answered/);
    for (const words of [NEVER.checkIn, NEVER.checkInAnswer]) {
      assert.ok(!adminHtml.includes(words) && !JSON.stringify(stringsIn(admin)).includes(words), "an answer reached the admin's home");
    }
    const drawn = await drawHome("tess");
    const lead = homeOf(drawn);
    assert.equal(lead.thisWeek.showsCheckIn, false);
    assert.ok(lead.thisWeek.rows.every((row) => row.checkIn === null), "a group's count reached the lead");
    assert.ok(!/answered/.test(drawn.text), "a check-in's count reached the lead's page");
    for (const words of [NEVER.checkIn, NEVER.checkInAnswer]) {
      assert.ok(!drawn.html.includes(words), "an answer or the comment reached the lead's page");
      assert.ok(!JSON.stringify(stringsIn(lead)).includes(words), "an answer or the comment reached the lead's view");
    }
  });

  test("in a week off: no session rows, nothing about a session, and the day the next week starts; the head and the line say the same week", async () => {
    fresh();
    world.db.poke(`courseRuns/${SPRING}`, { weekPlan: PLAN_WITH_BREAK });
    w.at(IN_THE_BREAK);
    try {
      for (const who of ["zach", "tess"]) {
        const drawn = await drawHome(who);
        const home = homeOf(drawn);
        assert.equal(home.stage, "weeks", who);
        assert.deepEqual(
          [home.thisWeek.weekNumber, home.thisWeek.title, home.thisWeek.rows, home.thisWeek.nextWeek],
          [null, "Reading week", [], "Week 4 starts on Mon 1 Mar."],
          who,
        );
        assert.match(drawn.text, /No sessions this week Week 4 starts on Mon 1 Mar\./, who);
        assert.equal(home.milestones.find((milestone) => milestone.key === "weeks").when, "Now · Reading week", who);
        assert.equal(home.sentence.lead, "Reading week this week.", who);
        assert.ok(!home.needsYou.some((line) => line.key.startsWith("register-") && line.title.includes("22 Feb")), who);
        const head = await drawLayout(who);
        assert.match(head.text, /Reading week · 2 people in 2 groups/, who);
        assert.doesNotMatch(head.text, /Week \d+ of 8/, who);
      }
      // A course's card says the same week, and no number that reads as a week.
      const [card] = cardsOf(await w.draw(CoursesPage, "tess", {}))[0].cards;
      assert.equal(card.line, "Reading week · 2 people in 2 groups");
      assert.deepEqual(card.numbers[0], { value: "8", label: "weeks" });
    } finally {
      w.at(NOW);
    }
  });

  test("on the Monday after a week off, and in the last taught week, This week is that week's, as the head and the line say", async () => {
    fresh();
    world.db.poke(`courseRuns/${SPRING}`, { weekPlan: PLAN_WITH_BREAK });
    try {
      w.at(MONDAY_AFTER);
      let home = homeOf(await drawHome("tess"));
      assert.equal(home.thisWeek.weekNumber, 4);
      assert.match(home.thisWeek.title, /^Week 4\b/);
      assert.deepEqual(home.thisWeek.rows.map((row) => [row.group, row.when, row.register.label]), [
        ["Group A", "Mon 1 Mar, 6pm", "Tonight"],
        ["Group B", "Wed 3 Mar, 6pm", "In 2 days"],
      ]);
      const weeks = home.milestones.find((milestone) => milestone.key === "weeks");
      assert.deepEqual([weeks.when, weeks.ring], ["Now · week 4", 4]);
      assert.match((await drawLayout("tess")).text, /Week 4 of 8 · 2 people in 2 groups/);

      w.at(LAST_WEEK);
      home = homeOf(await drawHome("tess"));
      assert.equal(home.thisWeek.weekNumber, 8);
      assert.deepEqual(home.thisWeek.rows.map((row) => [row.group, row.when]), [
        ["Group A", "Mon 29 Mar, 6pm"],
        ["Group B", "Wed 31 Mar, 6pm"],
      ]);
      assert.equal(home.thisWeek.nextWeek, null, "no taught week is ahead");
      assert.equal(home.milestones.find((milestone) => milestone.key === "weeks").when, "Now · week 8");
      assert.match((await drawLayout("tess")).text, /Week 8 of 8 · 2 people in 2 groups/);
    } finally {
      w.at(NOW);
    }
  });

  test("applications switched off with nothing sent: the admin's head, the reviewer's head, the line and the card all say closed", async () => {
    for (const [why, patch] of [
      ["switched off", { [`programmes.${INTAKE_TWO}.applications`]: "closed" }],
      ["a stored date nobody can read", { [`programmes.${INTAKE_TWO}.applyBy`]: "not a date", [`programmes.${INTAKE_TWO}.opensAt`]: at("2027-01-04T09:00:00Z") }],
    ]) {
      fresh();
      // The other intake names no run here, so nothing of a run decides where it stands.
      world.db.poke(`admissionRounds/${TERM}`, { ...patch, [`programmes.${INTAKE_TWO}.reviewerUids`]: ["lloyd"], [`programmes.${INTAKE_TWO}.runId`]: null });
      const admin = await drawLayout("zach", on(INTAKE_TWO));
      assert.match(admin.text, /Applications closed · 24 places/, why);
      assert.doesNotMatch(admin.text, /Setting up|Not open yet/, why);
      assert.match((await drawLayout("lloyd", on(INTAKE_TWO))).text, /Applications closed · 24 places/, `${why}: the reviewer`);
      const home = homeOf(await drawHome("zach", on(INTAKE_TWO)));
      assert.equal(home.stage, "closed", why);
      assert.deepEqual(home.milestones.filter((milestone) => milestone.state === "now").map((milestone) => [milestone.label, milestone.when]), [["Applications closed", "Now"]], why);
      assert.equal(home.sentence.lead, "Applications are closed.", why);
      const card = cardsOf(await w.draw(CoursesPage, "zach", {}))[0].cards.find((each) => each.intakeId === INTAKE_TWO);
      assert.equal(card.line, "Applications closed · 24 places", why);
    }
  });

  test("rolling with nobody in the early round: the head gives no day for early decisions, and gives it once one came", async () => {
    fresh();
    // The term's other intake: its deadline passed on Wed 10 Feb, its early decisions due Thu 25 Feb, no run.
    world.db.poke(`admissionRounds/${TERM}`, {
      [`programmes.${INTAKE_TWO}.runId`]: null,
      [`programmes.${INTAKE_TWO}.applications`]: "open",
      [`programmes.${INTAKE_TWO}.applyBy`]: at("2027-02-10T23:59:00Z"),
      [`programmes.${INTAKE_TWO}.resultsBy`]: "2027-02-25",
    });
    const headOf = async () => (await drawLayout("zach", on(INTAKE_TWO))).text;
    assert.equal(homeOf(await drawHome("zach", on(INTAKE_TWO))).stage, "rolling");
    let head = await headOf();
    assert.match(head, /Rolling applications/);
    assert.ok(!head.includes("Early decisions by"), head.slice(0, 300));
    assert.equal(homeOf(await drawHome("zach", on(INTAKE_TWO))).sentence.lead, "Nobody applied in the early round.");
    // One application sent by the deadline: the day is given again.
    world.db.seed(appPath("amara", INTAKE_TWO), sentApp("amara", { intakeId: INTAKE_TWO, answers: {} }));
    head = await headOf();
    assert.match(head, /Rolling applications · Early decisions by Thu 25 Feb/);
    // One that came after it alone does not make an early round.
    world.db.seed(appPath("amara", INTAKE_TWO), sentApp("amara", { intakeId: INTAKE_TWO, answers: {}, afterDeadline: true }));
    assert.ok(!(await headOf()).includes("Early decisions by"));
    assert.equal(world.mail.length, 0);
  });

  test("rolling: a reviewer's head and Courses card say the day early decisions are due by, whether or not anybody applied by the deadline", async () => {
    // A reviewer given a batch reads only the applications in it, so their head never tells them whether anybody
    // else applied by the deadline: it says what it said before anybody applied, as their Courses card does.
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, {
      [`programmes.${INTAKE_TWO}.runId`]: null,
      [`programmes.${INTAKE_TWO}.applications`]: "open",
      [`programmes.${INTAKE_TWO}.applyBy`]: at("2027-02-10T23:59:00Z"),
      [`programmes.${INTAKE_TWO}.resultsBy`]: "2027-02-25",
      [`programmes.${INTAKE_TWO}.reviewerUids`]: ["lloyd"],
    });
    const reviewerCard = async () => cardsOf(await w.draw(CoursesPage, "lloyd", {}))[0].cards.find((each) => each.intakeId === INTAKE_TWO);
    const reviewerHead = async () => (await drawLayout("lloyd", on(INTAKE_TWO))).text;
    const staffHead = async () => (await drawLayout("zach", on(INTAKE_TWO))).text;
    // Nobody applied by the deadline: the staff head leaves the day out; the reviewer's says it.
    assert.ok(!(await staffHead()).includes("Early decisions by"));
    assert.equal((await reviewerCard()).line, "Rolling applications · Early decisions by Thu 25 Feb");
    assert.match(await reviewerHead(), /Rolling applications · Early decisions by Thu 25 Feb/);
    // One sent by the deadline: both say it, and the reviewer's reads as it did.
    world.db.seed(appPath("amara", INTAKE_TWO), sentApp("amara", { intakeId: INTAKE_TWO, answers: {} }));
    assert.match(await staffHead(), /Rolling applications · Early decisions by Thu 25 Feb/);
    assert.equal((await reviewerCard()).line, "Rolling applications · Early decisions by Thu 25 Feb");
    assert.match(await reviewerHead(), /Rolling applications · Early decisions by Thu 25 Feb/);
    assert.equal(world.mail.length, 0);
  });

  test("applications switched off with some still to decide: the sentence says how many, the Review tab's own number", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.applications`]: "closed", [`programmes.${INTAKE_TWO}.reviewerUids`]: ["lloyd"], [`programmes.${INTAKE_TWO}.runId`]: null });
    const closedHome = async () => homeOf(await drawHome("zach", on(INTAKE_TWO)));
    assert.deepEqual((await closedHome()).sentence, { lead: "Applications are closed.", rest: "" }, "none sent, none to decide");
    for (const [uid, rest] of [
      ["amara", "1 application is still waiting for a decision."],
      ["dev", "2 applications are still waiting for a decision."],
    ]) {
      world.db.seed(appPath(uid, INTAKE_TWO), sentApp(uid, { intakeId: INTAKE_TWO, answers: {} }));
      const home = await closedHome();
      assert.equal(home.stage, "closed");
      assert.deepEqual(home.sentence, { lead: "Applications are closed.", rest }, uid);
    }
    // The number is the one the Review tab and the menu's "Review N" count for the same reader.
    const review = await w.lib("applications", "intakes", "review", "read.ts");
    assert.equal(await review.readIntakeWaiting(world.db, w.sessionOf("zach"), TERM, INTAKE_TWO), 2);
    assert.equal(world.mail.length, 0);
  });

  test("a cancelled run shows no week, no register and nothing from its registers, and says it is cancelled", async () => {
    fresh();
    world.db.poke(`courseRuns/${SPRING}`, { status: "cancelled" });
    for (const who of ["zach", "tess"]) {
      const home = homeOf(await drawHome(who));
      assert.equal(home.stage, "cancelled", who);
      assert.equal(home.thisWeek, null, who);
      assert.deepEqual(home.milestones, [], who);
      assert.deepEqual(home.sentence, { lead: "Cancelled.", rest: "" }, who);
      assert.deepEqual(home.needsYou.filter((line) => /^(register-|week-|to-place)/.test(line.key)), [], who);
      const head = await drawLayout(who);
      assert.match(head.text, /Spring 2027 intake Cancelled · /, who);
      assert.doesNotMatch(head.text, /Week \d+ of/, who);
    }
    const [card] = cardsOf(await w.draw(CoursesPage, "tess", {}))[0].cards;
    assert.equal(card.line, "Cancelled");
    assert.ok(!card.numbers.some((number) => /register/.test(number.label)), JSON.stringify(card.numbers));
  });

  test("Autumn's head and tabs are drawn exactly as before", async () => {
    fresh();
    ui.segment = "overview";
    try {
      const head = await drawLayout("claudia", on(AGI, ROUND));
      // The crumb names the Courses page, as every crumb back to it does; the rest of the head is Autumn's own.
      assert.match(head.text, /^Courses · Autumn 2026 /);
      assert.ok(!head.text.includes("intake"), head.text.slice(0, 200));
      for (const label of ["Overview", "Applications", "People", "Groups", "Weeks", "Attendance", "Coursework", "Messages", "Surveys", "Settings"]) {
        assert.match(head.html, new RegExp(`>${label}<`), label);
      }
    } finally {
      ui.segment = "home";
    }
  });
});

// ---------------------------------------------------------------------------
// 5. The Courses page
// ---------------------------------------------------------------------------

const TWO_PATH = `/admin/admissions/forms/${TERM}/programmes/${INTAKE_TWO}`;
const cardsOf = (drawn) => {
  const visit = (node) => {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = visit(child);
        if (found) return found;
      }
      return null;
    }
    if (Array.isArray(node.props?.terms) && node.props.terms.every((term) => Array.isArray(term.cards))) return node.props.terms;
    return visit(node.props?.children);
  };
  return visit(drawn.element) ?? [];
};
const cardNames = (drawn) => cardsOf(drawn).flatMap((term) => term.cards.map((card) => card.intakeId));

describe("5. the Courses page", () => {
  test("the page is called Courses, and lists this term's intakes for whoever has a role on one", async () => {
    fresh();
    const before = everything();
    const admin = await w.draw(CoursesPage, "zach", {});
    assert.match(admin.text, /^Courses /);
    assert.deepEqual(cardNames(admin).sort(), [INTAKE, INTAKE_TWO].sort());
    assert.deepEqual(cardNames(await w.draw(CoursesPage, "tess", {})), [INTAKE], "the lead, their own");
    assert.deepEqual(cardNames(await w.draw(CoursesPage, "nadia", {})), [INTAKE_TWO], "the lead of the term's other intake, theirs");
    assert.deepEqual(cardNames(await w.draw(CoursesPage, "claudia", {})), [], "Autumn's lead, none of Spring's");
    for (const who of ["rahul", "amara", "yusuf", "nobody", null]) {
      const drawn = await w.draw(CoursesPage, who, {});
      assert.ok(drawn.to === "/dashboard" || drawn.to === "/login", `${who}: ${drawn.to}`);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("a card says where the intake stands, three numbers for the stage, who leads it, and opens its home", async () => {
    fresh();
    const [spring] = cardsOf(await w.draw(CoursesPage, "tess", {}));
    assert.equal(spring.label, "Spring 2027");
    const [card] = spring.cards;
    assert.equal(card.line, "Week 3 of 8 · 2 people in 2 groups");
    assert.deepEqual(card.numbers, [
      { value: "3", label: "of 8 weeks" },
      { value: "5", label: "registers to finish" },
      { value: "2", label: "taking part" },
    ]);
    // CHANGED ON PURPOSE: the lead by the name staff see for them everywhere else on the hub, the whole name, as the head says it.
    assert.equal(card.lead, "Lead: Tess Okoro");
    assert.deepEqual(card.open, { href: `${INTAKE_PATH}/home`, label: "Open" });
    // The other intake has not opened, and nothing has been sent on it.
    const other = cardsOf(await w.draw(CoursesPage, "zach", {}))[0].cards.find((each) => each.intakeId === INTAKE_TWO);
    assert.equal(other.open.href, `${TWO_PATH}/home`);
  });

  test("a course people join by invitation sends its reviewer nowhere: no card, and its address and home show no programme", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.reviewerUids`]: ["lloyd"] });
    const reviewerCards = async () => cardsOf(await w.draw(CoursesPage, "lloyd", {})).flatMap((term) => term.cards.map((card) => card.intakeId));
    // A course people apply to: its reviewer's card opens their queue, and its address and home send them there.
    assert.ok((await reviewerCards()).includes(INTAKE_TWO), "a reviewer's card on a course people apply to");
    assert.equal((await w.draw(AddressPage, "lloyd", on(INTAKE_TWO))).to, `${TWO_PATH}/review`);
    assert.equal((await drawHome("lloyd", on(INTAKE_TWO))).to, `${TWO_PATH}/review`);
    // Made a course people join by invitation: it has no Review, so nothing sends them to one.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation" });
    assert.ok(!(await reviewerCards()).includes(INTAKE_TWO), "a card that opens nothing of theirs");
    assert.ok((await reviewerCards()).includes(INTAKE), "the course they review, people applying to it, keeps its card");
    for (const drawn of [await w.draw(AddressPage, "lloyd", on(INTAKE_TWO)), await drawHome("lloyd", on(INTAKE_TWO))]) {
      assert.equal(drawn.to, null);
      assert.match(drawn.text, /There is no programme here/);
    }
    // Its admin and its lead land on its home as before; the course people apply to still sends its reviewer to Review.
    for (const who of ["zach", "nadia"]) assert.equal((await w.draw(AddressPage, who, on(INTAKE_TWO))).to, `${TWO_PATH}/home`, who);
    assert.equal((await w.draw(AddressPage, "lloyd", on(INTAKE))).to, `${INTAKE_PATH}/review`);
  });

  test("a reviewer's card opens their queue, with the applications' line and no numbers", async () => {
    fresh();
    const [card] = cardsOf(await w.draw(CoursesPage, "lloyd", {}))[0].cards;
    assert.deepEqual(card.open, { href: `${INTAKE_PATH}/review`, label: "Open" });
    assert.deepEqual(card.numbers, []);
    assert.ok(!card.line.includes("Week"), card.line);
  });

  test("a course joined by invitation, while it is set up: its card says how people join it and counts no reviewers", async () => {
    fresh();
    const other = async () => cardsOf(await w.draw(CoursesPage, "zach", {}))[0].cards.find((each) => each.intakeId === INTAKE_TWO);
    // The other intake, a course people apply to, while it is set up (its applications to open on a day to come): its
    // places, weeks and reviewers.
    world.db.poke(`admissionRounds/${TERM}`, {
      [`programmes.${INTAKE_TWO}.runId`]: null,
      [`programmes.${INTAKE_TWO}.applications`]: "draft",
      [`programmes.${INTAKE_TWO}.opensAt`]: at("2027-03-01T09:00:00Z"),
      [`programmes.${INTAKE_TWO}.applyBy`]: at("2027-03-20T23:59:00Z"),
      [`programmes.${INTAKE_TWO}.reviewerUids`]: ["lloyd"],
    });
    const applied = await other();
    assert.match(applied.line, /^Setting up · Not open yet/);
    assert.deepEqual(applied.numbers.map((number) => number.label.replace(/s$/, "")), ["place", "week", "reviewer"]);
    // Its reviewer's bar is Review.
    const reviewerBar = async () => (await drawLayout("lloyd", on(INTAKE_TWO))).html;
    assert.match(await reviewerBar(), /aria-label="Sections"/);
    assert.match(await reviewerBar(), new RegExp(`href="[^"]*/programmes/${INTAKE_TWO}/review"`));
    // Made a course people join by invitation, with nobody invited: how people join it, and no count of reviewers.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation" });
    // Its reviewer is drawn no bar at all: Review, their one tab, is not this course's.
    assert.doesNotMatch(await reviewerBar(), /aria-label="Sections"/);
    assert.doesNotMatch(await reviewerBar(), new RegExp(`href="[^"]*/programmes/${INTAKE_TWO}/review"`));
    const card = await other();
    assert.match(card.line, /^Setting up · Joined by invitation/);
    assert.deepEqual(card.numbers.map((number) => number.label.replace(/s$/, "")), ["place", "week"]);
    // Its home's head says the same.
    const head = await drawLayout("zach", on(INTAKE_TWO));
    assert.match(head.text, /Setting up · Joined by invitation/);
    // Its bar draws no Review, Offers or Application form, and each of those addresses, typed in, answers as a page
    // that is not for this course does, for an admin and its lead; the course people apply to keeps all three.
    for (const segment of ["review", "offers", "form"]) assert.doesNotMatch(head.html, new RegExp(`href="[^"]*/programmes/${INTAKE_TWO}/${segment}"`), segment);
    const HUB_TABS = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)");
    // ADDED (December 2026): Offers, the Applications tab's fourth page, answers the same.
    for (const segment of ["review", "offers", "form"]) {
      const Page = (await w.loadTs(join(HUB_TABS, segment, "page.tsx"))).default;
      for (const who of ["zach", "nadia"]) {
        const drawn = await w.draw(Page, who, on(INTAKE_TWO));
        assert.match(drawn.text, /There is no programme here/, `${segment}, ${who}`);
      }
      assert.doesNotMatch((await w.draw(Page, "zach", on(INTAKE))).text, /There is no programme here/, `${segment} on the course people apply to`);
    }
    // Ready to send stays, on its bar and at its address: the email that invites somebody to this course is tested there.
    assert.match(head.html, new RegExp(`href="[^"]*/programmes/${INTAKE_TWO}/ready"`));
    const Ready = (await w.loadTs(join(HUB_TABS, "ready", "page.tsx"))).default;
    for (const who of ["zach", "nadia"]) {
      assert.doesNotMatch((await w.draw(Ready, who, on(INTAKE_TWO))).text, /There is no programme here/, `ready, ${who}`);
    }
    // ADDED (December 2026): it is that course's one page about applications. For an admin and its lead it draws no row
    // of views, and nothing on it leads to a Review, Offers or Questions the course does not have. Its reviewer, whom
    // the other pages send to a Review it does not have, is told there is no programme here, as Review tells everybody.
    const toApplications = new RegExp(`href="[^"]*/programmes/${INTAKE_TWO}/(review|offers|form)["?#]`);
    for (const who of ["zach", "nadia"]) {
      const drawn = await w.draw(Ready, who, on(INTAKE_TWO));
      assert.match(drawn.text, /Ready to send · /, who);
      assert.doesNotMatch(drawn.html, /aria-label="Views"/, `${who}: a row of views`);
      assert.doesNotMatch(drawn.html, toApplications, `${who}: a way to a page this course does not have`);
      assert.doesNotMatch(drawn.text, /Go to Review/, who);
    }
    const reviewerReady = await w.draw(Ready, "lloyd", on(INTAKE_TWO));
    assert.match(reviewerReady.text, /There is no programme here/);
    assert.doesNotMatch(reviewerReady.html, toApplications);
    assert.doesNotMatch(reviewerReady.text, /Go to Review/);
    // The course people apply to keeps its row of views, and its reviewer's way to Review.
    assert.match((await w.draw(Ready, "zach", on(INTAKE))).html, /aria-label="Views"/);
    assert.match((await w.draw(Ready, "lloyd", on(INTAKE))).text, /Go to Review/);
    // On the bar, Ready to send is the tab on screen on its page, and the only one; on the course people apply to,
    // Applications is. Its reviewer is drawn no bar there either.
    const sections = (html) => /<nav[^>]*aria-label="Sections"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
    ui.segment = "ready";
    try {
      for (const who of ["zach", "nadia"]) {
        const bar = sections((await drawLayout(who, on(INTAKE_TWO))).html);
        assert.match(bar, new RegExp(`<a href="[^"]*/programmes/${INTAKE_TWO}/ready"[^>]*aria-current="page"[^>]*>Ready to send<`), who);
        assert.equal((bar.match(/aria-current=/g) ?? []).length, 1, who);
      }
      assert.match(sections((await drawLayout("zach", on(INTAKE))).html), new RegExp(`<a href="[^"]*/programmes/${INTAKE}/review"[^>]*aria-current="page"[^>]*>Applications`));
      assert.doesNotMatch((await drawLayout("lloyd", on(INTAKE_TWO))).html, /aria-label="Sections"/);
    } finally {
      ui.segment = "home";
    }
  });

  test("the term's heading under the Terms by course card has the room every term's heading has, from a token", async () => {
    fresh();
    const drawn = await w.draw(CoursesPage, "zach", {});
    assert.match(drawn.html, /<section class="card termsByCourse" aria-label="Terms by course">/);
    const css = readFileSync(join(REPO_ROOT, "src", "features", "applications", "editor", "ProgrammesList.module.css"), "utf8");
    const rule = (selector) => css.slice(css.indexOf(`\n${selector} {`)).split("}")[0];
    // The same room a term's section leaves under itself, the token and no number of its own.
    assert.match(rule(".termsByCourse"), /margin-bottom: var\(--space-8\);/);
    assert.match(rule(".term"), /margin-bottom: var\(--space-8\);/);
    // The intakes' own term section, which follows the card, leaves the same.
    const cards = readFileSync(join(REPO_ROOT, "src", "features", "applications", "intakeHome", "IntakeCards.module.css"), "utf8");
    assert.match(cards.slice(cards.indexOf("\n.term {")).split("}")[0], /margin-bottom: var\(--space-8\);/);
  });

  test("the page's opening line is written for what the reader does there, an intake's reviewer included", async () => {
    fresh();
    const lede = async (who) => {
      const drawn = await w.draw(CoursesPage, who, {});
      const words = drawn.text.slice("Courses ".length);
      return ["Every course of a term", "The courses you lead or review.", "The courses you lead.", "The courses you review."].find((start) => words.startsWith(start)) ?? null;
    };
    // Lloyd reviews Spring's intake (and AGI Strategy on Autumn's form): the reviewer's line.
    assert.equal(await lede("lloyd"), "The courses you review.");
    assert.ok((await w.draw(CoursesPage, "lloyd", {})).text.includes("The courses you review. Open one to read its applications."));
    // Who reads the line, decided from both lists: a reviewer of an intake alone, with nothing on a combined form.
    const { coursesReaderOf } = await w.lib("applications", "intakes", "home", "courses.ts");
    const term = (...roles) => [{ id: TERM, label: "Spring 2027", cards: roles.map((role) => ({ role })) }];
    assert.equal(coursesReaderOf("none", term("reviewer"), false), "reviewer");
    assert.equal(coursesReaderOf("none", term("lead"), false), "lead");
    assert.equal(coursesReaderOf("reviewer", term("lead"), false), "both");
    assert.equal(coursesReaderOf("none", term("admin"), true), "admin");
    assert.equal(coursesReaderOf("none", [], true), "none", "nothing listed, nothing said");
    assert.equal(coursesReaderOf("lead", [], false), "lead", "a combined form's reader is told as before");
  });

  test("a view-as session is given no intake's card", async () => {
    fresh();
    world.viewAs = true;
    try {
      assert.deepEqual(cardNames(await w.draw(CoursesPage, "tess", {})), []);
    } finally {
      world.viewAs = false;
    }
  });

  test("nothing on a card carries an address or anything kept apart", async () => {
    fresh();
    const drawn = await w.draw(CoursesPage, "tess", {});
    assert.deepEqual(addressesIn(drawn.html), []);
    for (const [kind, words] of Object.entries(NEVER)) assert.ok(!drawn.html.includes(words), kind);
  });
});
