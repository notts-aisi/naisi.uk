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
});

// ---------------------------------------------------------------------------
// 2. The tabs
// ---------------------------------------------------------------------------

const labels = (tabs) => tabs.map((tab) => tab.label);

describe("2. the tabs", () => {
  test("an intake's bar: Home first, then a tab only once its page opens for an intake and it has something in it", () => {
    const setUp = tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 0, weeks: 6 });
    assert.deepEqual(labels(setUp), ["Home", "Review", "Ready to send", "People", "Weeks", "Application form"]);
    const offered = tabList.intakeTabs({ groupsOpen: true, offerSent: true, groupsOut: false, groups: 0, weeks: 6 });
    assert.deepEqual(labels(offered), ["Home", "Review", "Ready to send", "People", "Groups", "Weeks", "Application form"]);
    // A group already there has something in it before any offer.
    assert.ok(labels(tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 2, weeks: 6 })).includes("Groups"));
    // From the day groups go out the delivery tabs join, each only once its page opens for an intake.
    const out = tabList.intakeTabs({ groupsOpen: true, offerSent: true, groupsOut: true, groups: 5, weeks: 6 });
    for (const segment of ["attendance", "coursework", "messages", "surveys"]) {
      assert.equal(out.some((tab) => tab.segment === segment), hubPages.INTAKE_HUB_PAGES.has(segment), segment);
    }
    for (const tab of out) assert.ok(hubPages.INTAKE_HUB_PAGES.has(tab.segment), `${tab.segment} is drawn for an intake and does not open for one`);
    // No Overview, and no Settings, which does not open for an intake.
    assert.ok(!out.some((tab) => tab.segment === "overview" || tab.segment === "setup"));
    // The page on screen keeps its tab.
    assert.ok(labels(tabList.intakeTabs({ groupsOpen: true, offerSent: false, groupsOut: false, groups: 0, weeks: 6, current: "groups" })).includes("Groups"));
    // A reviewer: Review alone, as today.
    assert.deepEqual(labels(tabList.intakeTabs({ groupsOpen: false, offerSent: true, groupsOut: true, groups: 5, weeks: 6 })), ["Review"]);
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
      assert.match(head.text, /Lead: Tess/, segment);
      assert.match(head.html, new RegExp(`href="${INTAKE_PATH}/home"[^>]*>Home<`), segment);
    }
    ui.segment = "home";
    // The reviewer's head: where the applications stand, and their bar is Review.
    const reviewer = await drawLayout("lloyd");
    assert.ok(!/\bDraft\b/.test(reviewer.text));
    assert.match(reviewer.text, /Rolling applications|Applications closed|Applications open/);
    assert.ok(!reviewer.text.includes("Week 3 of 8"), "the reviewer was told the run's week");
    assert.match(reviewer.html, new RegExp(`href="${INTAKE_PATH}/review"`));
    assert.ok(!reviewer.html.includes(`${INTAKE_PATH}/home`));
  });

  test("Autumn's head and tabs are drawn exactly as before", async () => {
    fresh();
    ui.segment = "overview";
    try {
      const head = await drawLayout("claudia", on(AGI, ROUND));
      assert.match(head.text, /^Programmes · /);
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
    assert.equal(card.lead, "Lead: Tess");
    assert.deepEqual(card.open, { href: `${INTAKE_PATH}/home`, label: "Open" });
    // The other intake has not opened, and nothing has been sent on it.
    const other = cardsOf(await w.draw(CoursesPage, "zach", {}))[0].cards.find((each) => each.intakeId === INTAKE_TWO);
    assert.equal(other.open.href, `${TWO_PATH}/home`);
  });

  test("a reviewer's card opens their queue, with the applications' line and no numbers", async () => {
    fresh();
    const [card] = cardsOf(await w.draw(CoursesPage, "lloyd", {}))[0].cards;
    assert.deepEqual(card.open, { href: `${INTAKE_PATH}/review`, label: "Open" });
    assert.deepEqual(card.numbers, []);
    assert.ok(!card.line.includes("Week"), card.line);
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
