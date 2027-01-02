/**
 * GIVING SOMEBODY A PLACE ON AN INTAKE BY HAND (run via `npm test`).
 *
 *   POST /api/admissions/forms/[roundId]/programmes/[programmeId]/people/add
 *   GET  …/people/find
 *   POST …/people/join-link
 *
 * THE WORLD is Spring 2027's AGI Strategy intake (Tess leads it, Lloyd
 * reviews it), its run a week before week 1 with Group A (Mondays at 6pm,
 * Rahul) and Group B (Wednesdays at 6pm, Jubilee, Sofia), its groups due to
 * go out on Fri 5 Feb. Amara holds a place and sits in Group A; Bea has sent
 * an application; Dev holds a place on Alignment Research, Nadia's course
 * beside it; Ines, Cora and Pat (whose account waits for approval, their
 * university address confirmed) have accounts and nothing on the course;
 * Wen's account waits with the address unconfirmed and Rex's was turned
 * down. Zach is an admin. Every press goes through the real routes and
 * writers; the mail door records what it is handed and sends nothing.
 *
 * Held:
 *
 *  1. The place, as the lead and as an admin: the record (`via: "hand"`, who
 *     gave it, a place with no message, never sent), the run's row, its count
 *     and one log line, a seat only with a group; nobody emailed without
 *     "Add and email".
 *  2. Every reader of `via`: never in Review or its counts; counted against
 *     the places, as coming; People's row ("Coming" with nobody asked, the
 *     outline mark, the words where the link would be); the list's mark with
 *     who gave it and the day; the Offers view; email by stage; the person's
 *     own page, their list and their Home line (the place, never news on an
 *     application); the answers their page takes. NEVER AN OFFER WAITING FOR
 *     AN ANSWER: one table holds every reader of that question to one rule,
 *     a walk of the tree fails on a reader nobody has classified, and with
 *     and without a group, past any day to reply by, a place given by hand is
 *     under no Needs you, reached by no Remind everyone, and refused by
 *     Remind, Give more time and Withdraw, as the lead and as an admin.
 *  3. The email, exactly, in each form, and its button; the seat it names
 *     the group of stamped told only once it went, left untold when it did
 *     not (the sentence the lead reads says when the groups are published,
 *     which only an admin does), a refusal and a throw known to hand nothing
 *     over among them (a reply code of 550, a connection never made, a stop
 *     before the message, a throw while the email is built), and, when its
 *     mail call threw in any other way, said to be an email nobody can vouch
 *     for, never sent again, its seat stamped told so the next publish does
 *     not tell them twice.
 *  4. Who may, and every refusal, each writing nothing.
 *  5. The warnings, each a question with its yes; two presses at once. A
 *     group reaches its size through the people who hold a place in it (a
 *     place given by hand among them), never its facilitator who holds none.
 *  6. An admin's marker: asked last, for anybody who is not an admin.
 *  7. Finding an account, as every reader; each card's line is what the add
 *     will do, and the add refuses each in the same words (a waiting account
 *     whose university email is not confirmed, and a facilitator of a group
 *     on the course, in the add's own sentences).
 *  8. The link to join first.
 *  9. Taken off and put back; the placing board and When people are free.
 * 10. The dialog's words and its presses; every yes remembered; a combined
 *     form's programme.
 * 11. The page that asks when they are free: it opens with nothing on file,
 *     saves a week and campuses from blank, is the button of "Ask N people",
 *     and closes once they say "I can't make it". "Ask N people" has two
 *     versions, chosen by whether the person has times on file, never by how
 *     they came by their place, and the page's title asks the same question;
 *     the test sends and covers both, and one of the first alone no longer
 *     counts.
 * 12. The intake's home: never "started", never an offer sent, so the stage
 *     of a course people apply to does not move; a course people join by
 *     invitation moves on to placing, as an invitation sent moves it; the
 *     tabs offer Groups once a place is given, drawn.
 * 13. Each email's test to yourself for the intake first, by the mechanism
 *     every intake email is tested by: refused before, the test's own words,
 *     recorded for that intake and kind only, then allowed; "Add without
 *     emailing" needs none.
 * 14. The course's apply page: while a place given by hand, an accepted offer
 *     or an accepted invitation holds, one card (the place in its email's
 *     words and "See your place"), whatever the course takes; given back,
 *     ended, or left with the seat that held it (left through the course's
 *     own leave, or finished), a course not taking applications answers as
 *     for anybody with none, and one taking them as before; a place with no
 *     seat yet still holds; signed out and a stranger exactly as before.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@react-email/render";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, groupDoc, runDoc, week } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { AGI, ROUND, RUN, RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { makePeopleWorld } from "./lib/peopleWorld.mjs";
import { textOf } from "./lib/facilitatorPagesWorld.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { resolveImport, scanModule, walkSource } from "./lib/functionScan.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Mon 1 Feb 2027, noon in London: a week before week 1, four days before the groups go out. */
const NOW = new Date("2027-02-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });
process.env.NEXT_PUBLIC_APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://naisi.invalid";
const SITE = process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");

const w = await makePeopleWorld("__addByHand", [
  ["@/hooks/useHydrated", "export function useHydrated() { return true; }"],
  [
    "next/navigation",
    "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export function useRouter() { return { replace() {}, push() {}, refresh() {}, back() {} }; }\n" +
      "export function usePathname() { return '/admin'; }\n" +
      "export function useSelectedLayoutSegment() { return 'people'; }\n" +
      "export function useSearchParams() { return new URLSearchParams(); }",
  ],
  // Each test starts the limiter afresh: the suite presses far more than one person would.
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__addByHandHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world } = w;

const HUB = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const PeoplePage = (await w.loadTs(join(HUB, "(tabs)", "people", "page.tsx"))).default;
const OwnPage = (await w.loadTs(join("app", "(public)", "applications", "[roundId]", "[intakeId]", "page.tsx"))).default;
const FreePage = (await w.loadTs(join("app", "(public)", "applications", "[roundId]", "[intakeId]", "free", "page.tsx"))).default;
const ListPage = (await w.loadTs(join("app", "(public)", "applications", "page.tsx"))).default;
const YourApplications = (await w.loadTs(join("features", "applications", "home", "YourApplications.tsx"))).default;
const R = {
  add: await w.formRoute("programmes", "[programmeId]", "people", "add"),
  find: await w.formRoute("programmes", "[programmeId]", "people", "find"),
  link: await w.formRoute("programmes", "[programmeId]", "people", "join-link"),
  reply: await w.formRoute("intakes", "[intakeId]", "application", "reply"),
  remove: await w.courseRoute("runs", "[runId]", "enrolments", "[uid]", "remove"),
  enrol: await w.courseRoute("runs", "[runId]", "enrol"),
  allocate: await w.courseRoute("runs", "[runId]", "allocate"),
  askTest: await w.formRoute("programmes", "[programmeId]", "when-free", "ask", "test"),
  ask: await w.formRoute("programmes", "[programmeId]", "when-free", "ask"),
  usualRight: await w.loadTs(join("app", "api", "availability", "usual", "right", "route.ts")),
  test: await w.formRoute("programmes", "[programmeId]", "people", "test"),
  remind: await w.formRoute("programmes", "[programmeId]", "decide", "remind"),
  moreTime: await w.formRoute("programmes", "[programmeId]", "decide", "more-time"),
  withdraw: await w.formRoute("programmes", "[programmeId]", "decide", "withdraw"),
};
const words = await w.lib("applications", "intakes", "byHand", "words.ts");
const findLib = await w.lib("applications", "intakes", "byHand", "find.ts");
const normalise = await w.lib("applications", "intakes", "apply", "normalise.ts");
const applyModel = await w.lib("applications", "intakes", "apply", "model.ts");
const reviewWorld = await w.lib("applications", "intakes", "review", "world.ts");
const reviewRead = await w.lib("applications", "intakes", "review", "read.ts");
const places = await w.lib("applications", "intakes", "decide", "places.ts");
const offersLib = await w.lib("applications", "intakes", "decide", "offers.ts");
const everybodyLib = await w.lib("applications", "intakes", "everybody", "load.ts");
const stageGroups = await w.lib("applications", "intakes", "stageEmail", "groups.ts");
const mine = await w.lib("applications", "intakes", "apply", "mine.ts");
const replyRules = await w.lib("applications", "intakes", "apply", "replyRules.ts");
const adminFirstWords = await w.lib("applications", "intakes", "decide", "adminFirstWords.ts");
const whenFree = await w.lib("applications", "intakes", "whenFree", "read.ts");
const whenFreeView = await w.lib("applications", "intakes", "whenFree", "view.ts");
const placingLoad = await w.lib("applications", "intakes", "placing", "load.ts");
const placingWords = await w.lib("applications", "intakes", "placing", "words.ts");
const peopleWords = await w.lib("applications", "people", "words.ts");
const rowMenu = await w.lib("applications", "people", "rowMenu.ts");
const freePageLib = await w.lib("applications", "intakes", "apply", "freePage.ts");
const freeWords = await w.loadTs(join("features", "applications", "applyIntake", "freeWords.ts"));
const applyWords = await w.loadTs(join("features", "applications", "applyIntake", "words.ts"));
const homeLib = await w.lib("applications", "intakes", "home", "load.ts");
const standingLib = await w.lib("applications", "intakes", "home", "standing.ts");
const enrolmentsLib = await w.lib("firestore", "courseEnrolments.ts");
const emailTestLib = await w.lib("applications", "intakes", "byHand", "emailTest.ts");
const decideModel = await w.lib("applications", "intakes", "decide", "model.ts");
const placingLib = await w.lib("applications", "intakes", "apply", "placing.ts");
const outcomeLib = await w.lib("applications", "intakes", "apply", "outcome.ts");
const everybodyModel = await w.lib("applications", "intakes", "everybody", "model.ts");
const offerStands = await w.lib("applications", "intakes", "decide", "offerStands.ts");
const chaseLib = await w.lib("applications", "intakes", "decide", "chase.ts");
const coFacilitatorPlace = await w.lib("courses", "facilitating", "coFacilitatorPlace.ts");
const chaseRead = await w.lib("applications", "intakes", "decide", "chaseRead.ts");
const chaseWords = await w.lib("applications", "intakes", "decide", "chaseWords.ts");
const decideStore = await w.lib("applications", "intakes", "decide", "store.ts");
const decideSend = await w.lib("applications", "intakes", "decide", "sendOne.ts");
const outcomeTest = await w.lib("applications", "intakes", "decide", "outcomeTest.ts");
const decideWords = await w.lib("applications", "intakes", "decide", "words.ts");
const TabsLayout = (await w.loadTs(join(HUB, "(tabs)", "layout.tsx"))).default;
const askEmailLib = await w.lib("applications", "intakes", "whenFree", "askEmail.ts");
const askTestLib = await w.lib("applications", "intakes", "whenFree", "askTest.ts");
const timesLib = await w.lib("applications", "intakes", "apply", "timesOnFile.ts");
const byHandEmail = await w.lib("applications", "intakes", "byHand", "email.ts");
const whenFreeWords = await w.lib("applications", "intakes", "whenFree", "words.ts");
const applyView = await w.lib("applications", "intakes", "apply", "view.ts");
const placeCardLib = await w.lib("applications", "intakes", "apply", "placeCard.ts");
const ApplyPage = (await w.loadTs(join("app", "(public)", "apply", "[roundId]", "[intakeId]", "page.tsx"))).default;

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const SPRING = RUN.agiSpring;
const GROUP_A = "agi-spring-2027-group-a__grp00011";
const GROUP_B = "agi-spring-2027-group-b__grp00012";
const TWO_GROUP = "alignment-spring-2027-group-a__grp00021";
const GROUPS_DAY = "2027-02-05";
const at = (iso) => new Date(iso);

for (const [uid, role, name] of [
  ["rahul", "member", "Rahul Mehta"],
  ["sofia", "member", "Sofia Rossi"],
  ["cora", "member", "Cora Hale"],
  ["pat", "pending", "Pat Nolan"],
]) {
  CAST[uid] = CAST[uid] ?? session(uid, role, false, name);
}
CAST.nadia ??= session("nadia", "committee", true, "Nadia Hassan");
CAST.rex ??= session("rex", "rejected", false, "Rex Lamb");

const sentApp = (uid, intakeId = INTAKE, extra = {}) => ({
  termId: TERM, intakeId, uid, courseId: null, email: `${uid}@example.com`, displayName: CAST[uid].displayName, via: "form",
  stage: "sent", answers: {}, sharedSnapshot: null, sentAt: at("2027-01-20T10:00:00Z"), afterDeadline: false,
  createdAt: at("2027-01-18T10:00:00Z"), updatedAt: at("2027-01-20T10:00:00Z"), ...extra,
});
const PLACE = { outcome: "accept", sentAt: at("2027-01-29T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null };
const heldPlace = (uid, intakeId = INTAKE) => sentApp(uid, intakeId, { result: PLACE, reply: { answer: "coming", at: at("2027-01-30T10:00:00Z"), reason: "" } });
const seat = (uid, groupId, runId = SPRING, over = {}) => ({
  runId, courseId: runId === SPRING ? "agi-strategy__c0urse01" : "alignment-research__c0urse04", uid, groupId, status: "active", role: "learner",
  selfEnrolled: false, applicationId: null, joinedWeekNumber: 1, allocatedEmailAt: at("2027-01-31T18:00:00Z"), attendance: {},
  createdAt: at("2027-01-31T18:00:00Z"), updatedAt: at("2027-01-31T18:00:00Z"), ...over,
});

function seed() {
  const base = applySeed({ intake: { places: 24, week1: "2027-02-08" } });
  base[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].week1 = "2027-02-08";
  base[`courseRuns/${SPRING}`] = runDoc({
    label: "Spring 2027", status: "applications-open", startDate: "2027-02-08", groupsGoOutOn: GROUPS_DAY,
    weekPlan: Array.from({ length: 8 }, (_, i) => ({ kind: "week", weekNumber: i + 1, weekId: `w0${i + 1}` })),
  });
  base[`courseRuns/${RUN_TWO}`] = { ...base[`courseRuns/${RUN_TWO}`], status: "applications-open", groupsGoOutOn: GROUPS_DAY };
  base[`courseGroups/${GROUP_A}`] = groupDoc({ runId: SPRING, name: "Group A", facilitatorUids: ["rahul"], capacity: 12, memberCount: 1 });
  base[`courseGroups/${GROUP_B}`] = groupDoc({
    runId: SPRING, name: "Group B", facilitatorUids: ["sofia"], capacity: 12, memberCount: 0, campus: "jubilee",
    session: { weekday: 3, startTimeLocal: "18:00", durationMinutes: 120, location: "Room B12", meetingUrl: null, notes: "" },
  });
  base[`courseGroups/${TWO_GROUP}`] = groupDoc({
    runId: RUN_TWO, courseId: "alignment-research__c0urse04", name: "Group one", facilitatorUids: ["nadia"], capacity: 12, memberCount: 1,
    session: { weekday: 3, startTimeLocal: "18:00", durationMinutes: 90, location: "Room C3", meetingUrl: null, notes: "" },
  });
  for (const uid of ["rahul", "sofia", "cora", "pat", "nadia", "rex", "amara", "dev"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base["users/pat"].profile.uniEmailVerifiedAt = at("2027-01-10T10:00:00Z");
  base[appPath("amara")] = heldPlace("amara");
  base[`courseApplications/${SPRING}__amara`] = { runId: SPRING, courseId: "agi-strategy__c0urse01", uid: "amara", displayName: "Amara Okafor", status: "accepted", fromForm: { roundId: TERM, programmeId: INTAKE } };
  base[`courseEnrolments/${SPRING}__amara`] = seat("amara", GROUP_A);
  base[appPath("bea")] = sentApp("bea");
  base[appPath("dev", INTAKE_TWO)] = heldPlace("dev", INTAKE_TWO);
  // Both emails tested for this intake, as worded now, so every press below may email (section 13 holds the test).
  const settings = base[settingsPath(INTAKE)];
  base[settingsPath(INTAKE)] = { ...settings, emailTests: { ...(settings.emailTests ?? {}), "added-by-hand": tested("added"), "join-link": tested("join-link") } };
  return base;
}

/**
 * Omar holds a place on the course and sits in Group B, as Amara does in
 * Group A: a participant there, so Group B holds 1. Sofia facilitates Group B
 * holding no place in it, and is never counted against its size.
 */
function omarInGroupB() {
  world.db.seed("users/omar", userDoc(CAST.omar));
  world.db.seed(appPath("omar"), heldPlace("omar"));
  world.db.seed(rowPath("omar"), { runId: SPRING, courseId: "agi-strategy__c0urse01", uid: "omar", displayName: "Omar Haddad", status: "accepted", fromForm: { roundId: TERM, programmeId: INTAKE } });
  world.db.seed(seatPath("omar"), seat("omar", GROUP_B));
  world.db.poke(`courseGroups/${GROUP_B}`, { memberCount: 1 });
}

/** A test on record of one of the two emails, as worded now. */
function tested(email, byUid = "tess") {
  return { byUid, at: at("2027-01-25T10:00:00Z"), wording: emailTestLib.byHandFingerprint(email), to: "me" };
}

function fresh() {
  globalThis.__addByHandHits?.clear();
  w.reset(seed());
  w.at(NOW);
  world.mail.length = 0;
}

const P = (intakeId = INTAKE, roundId = TERM) => ({ roundId, programmeId: intakeId });
const press = (who, body, options = {}) => w.call(who, R.add.POST, options.params ?? P(), { body, viewAs: options.viewAs ?? false });
const later = (uid, email = false, extra = {}) => ({ uid, groupId: null, email, ...extra });
const read = (path) => world.db.read(path);
const everything = () => w.everything();
const seatPath = (uid, runId = SPRING) => `courseEnrolments/${runId}__${uid}`;
const rowPath = (uid, runId = SPRING) => `courseApplications/${runId}__${uid}`;
const as = (uid) => w.sessionOf(uid);
const handOvers = () => world.db.paths().filter((path) => path.startsWith("courseAudit/")).map(read).filter((row) => row.kind === "run-hand-over");

/** An email as its reader reads it, from its heading on. */
async function emailText(sent) {
  const said = textOf(await render(sent.react));
  return said.slice(said.indexOf(sent.subject, 1));
}

// ---------------------------------------------------------------------------
// 1. The place
// ---------------------------------------------------------------------------

describe("1. the place, as the lead and as an admin", () => {
  for (const who of ["tess", "zach"]) {
    test(`${who}: Place later, without emailing: the record, the run's row, its count and one log line; no seat; nobody emailed`, async () => {
      fresh();
      const before = read(`courseRuns/${SPRING}`).applicationCounts.accepted;
      const done = await press(who, later("ines"));
      assert.equal(done.status, 200, JSON.stringify(done.body));
      assert.deepEqual(done.body, { ok: true, emailed: false, said: "Added Ines. Nobody was emailed." });
      const record = read(appPath("ines"));
      assert.deepEqual(
        { ...record, createdAt: undefined, updatedAt: undefined, result: { ...record.result, sentAt: record.result.sentAt.toISOString() } },
        {
          termId: TERM, intakeId: INTAKE, courseId: record.courseId, uid: "ines", email: "ines@example.com", displayName: "Ines Carvalho",
          via: "hand", stage: "started", answers: {}, sharedSnapshot: null, sentAt: null, afterDeadline: false, addedByUid: who,
          result: { outcome: "accept", sentAt: NOW.toISOString(), message: "", bookingLink: null, suggestedIntake: null, groupsBy: GROUPS_DAY },
          reply: null, createdAt: undefined, updatedAt: undefined,
        },
      );
      const application = normalise.normaliseIntakeApplication(appPath("ines").split("/")[1], record);
      assert.deepEqual([application.via, application.addedByUid, applyModel.isReviewable(application)], ["hand", who, false]);
      assert.deepEqual(
        { ...read(rowPath("ines")), createdAt: undefined, updatedAt: undefined },
        { runId: SPRING, courseId: read(`courseRuns/${SPRING}`).courseId, uid: "ines", displayName: "Ines Carvalho", status: "accepted", fromForm: { roundId: TERM, programmeId: INTAKE }, createdAt: undefined, updatedAt: undefined },
      );
      assert.equal(read(`courseRuns/${SPRING}`).applicationCounts.accepted, before + 1);
      assert.equal(handOvers().filter((row) => row.subjectUid === "ines").length, 1);
      assert.equal(read(seatPath("ines")), undefined, "no seat without a group");
      assert.equal(world.mail.length, 0);
    });
  }

  test("with a group: the seat the allocate route's first placement writes, not told before the groups go out, and the group's count", async () => {
    fresh();
    const done = await press("tess", { uid: "ines", groupId: GROUP_B, email: false });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const placed = read(seatPath("ines"));
    assert.deepEqual(
      [placed.runId, placed.uid, placed.groupId, placed.status, placed.role, placed.applicationId, placed.joinedWeekNumber, "allocatedEmailAt" in placed],
      [SPRING, "ines", GROUP_B, "active", "learner", `${SPRING}__ines`, 1, false],
    );
    assert.equal(read(`courseGroups/${GROUP_B}`).memberCount, 1);
  });

  test("a waiting account whose university address is confirmed is approved, in the giver's name", async () => {
    fresh();
    const done = await press("tess", later("pat"));
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const account = read("users/pat");
    assert.deepEqual([account.role, account.approvedBy], ["member", "tess"]);
  });

  // ADDED: the approval records who gave the place and when, as an offer's approval records its decider
  // (`approveWaiting`: `approvedBy`, `approvedAt`); an account whose university address is not confirmed is refused and
  // nothing about it is recorded.
  for (const who of ["tess", "zach"]) {
    test(`${who}: the approval names who added them and when, exactly as an offer's does; unconfirmed, refused and nothing recorded`, async () => {
      fresh();
      const done = await press(who, later("pat"));
      assert.equal(done.status, 200, JSON.stringify(done.body));
      const account = read("users/pat");
      assert.deepEqual([account.role, account.approvedBy], ["member", who]);
      assert.ok(account.approvedAt instanceof Date && account.approvedAt.getTime() === NOW.getTime(), "the moment of the add");
      assert.ok(!("rejectedAt" in account) && !("rejectedBy" in account));

      const wenBefore = read("users/wen");
      assert.equal(wenBefore.role, "pending");
      const before = everything();
      const refused = await press(who, later("wen"));
      assert.deepEqual([refused.status, refused.body.error], [409, words.waitingUnconfirmed("Wen")]);
      assert.equal(everything(), before, "nothing written");
      assert.ok(!("approvedBy" in read("users/wen")) && !("approvedAt" in read("users/wen")), "no approval recorded");
    });
  }
});

// ---------------------------------------------------------------------------
// 2. Every reader of a place given by hand
// ---------------------------------------------------------------------------

const projectLib = await w.lib("applications", "intakes", "review", "project.ts");
/** The view a page hands its component, read off the element. */
function viewOf(drawn, has) {
  const visit = (node) => {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = visit(child);
        if (found) return found;
      }
      return null;
    }
    if (node.props?.view && typeof node.props.view === "object" && has in node.props.view) return node.props.view;
    return visit(node.props?.children);
  };
  return drawn.element ? visit(drawn.element) : null;
}
const applicantOf = (uid) => ({ uid, email: `${uid}@example.com`, role: "member", displayName: CAST[uid].displayName });
/** The Home card's words for these rows. */
const renderCard = (rows) => textOf(renderToStaticMarkup(createElement(YourApplications, { rows })));

describe("2. every reader of a place given by hand", () => {
  test("never in Review or any count of Review's; counted against the places, as coming and never as an offer waiting", async () => {
    fresh();
    const waitingBefore = await reviewRead.readIntakeWaiting(world.db, as("tess"), TERM, INTAKE);
    const placesBefore = await places.readIntakePlaces(world.db, TERM, INTAKE);
    assert.equal((await press("tess", later("ines"))).status, 200);
    const all = await reviewRead.readIntakeList(world.db, as("tess"), TERM, INTAKE, "all", projectLib.NO_FILTERS);
    assert.equal(all.ok, true);
    assert.equal(JSON.stringify(all.value).includes("ines"), false, "not a row of All applications");
    const queue = await reviewRead.readIntakeList(world.db, as("lloyd"), TERM, INTAKE, "queue", projectLib.NO_FILTERS);
    assert.equal(JSON.stringify(queue.value).includes("ines"), false, "not in a reviewer's queue");
    assert.equal(await reviewRead.readIntakeWaiting(world.db, as("tess"), TERM, INTAKE), waitingBefore);
    const facts = reviewWorld.factsOf(await reviewWorld.loadWorld(world.db, TERM, INTAKE));
    assert.equal(facts.some((fact) => fact.application.uid === "ines"), false);
    const placesAfter = await places.readIntakePlaces(world.db, TERM, INTAKE);
    assert.equal(placesAfter.held, placesBefore.held + 1);
    // ADDED: coming, so Settings' line never counts it among the places offered and not yet answered.
    assert.equal(placesAfter.coming, placesBefore.coming + 1, "a place given by hand asks nothing, so it is coming");
  });

  test("People: Coming with nobody asked, the outline mark, and the words where the link to an application would be", async () => {
    fresh();
    assert.equal((await press("zach", later("ines"))).status, 200);
    for (const who of ["tess", "zach"]) {
      const drawn = await w.draw(PeoplePage, who, P());
      const row = viewOf(drawn, "rows").rows.find((each) => each.uid === "ines");
      assert.deepEqual([row.category, row.coming, row.addedByHand, row.applicationHref], ["holding", { kind: "not-asked" }, true, null], who);
      assert.equal(peopleWords.comingWords(row.coming), "Not asked");
      assert.deepEqual(rowMenu.rowMenuOf(row)[0], { kind: "words", label: "Added by hand, no application" });
      // CHANGED ON PURPOSE: an intake's tab is the list of everybody, where the mark is a pill in the person's own row.
      assert.match(drawn.html, /Ines Carvalho<\/a>(?:(?!<\/tr>)[\s\S])*?<span class="chip[^"]*outline"><span[^>]*>Added by hand<\/span>/, `${who}: the outline mark in the row`);
      // Somebody who applied has no mark.
      assert.doesNotMatch(drawn.html, /Amara Okafor<\/a>(?:(?!<\/tr>)[\s\S])*?Added by hand/);
    }
  });

  test("the list of everybody: a participant coming, with who gave the place (as the reader is shown them) and the day", async () => {
    fresh();
    assert.equal((await press("tess", later("ines"))).status, 200);
    for (const who of ["tess", "zach"]) {
      const out = await everybodyLib.loadEverybodyOnIntake(world.db, as(who), TERM, INTAKE, NOW);
      const person = out.view.people.find((each) => each.uid === "ines");
      const place = person.roles.find((role) => role.kind === "participant").place;
      assert.equal(place.status, "coming", who);
      assert.deepEqual(place.marks.byHand, { byUid: "tess", by: "Tess Okoro", on: { key: "2027-02-01", words: "Mon 1 Feb" } }, who);
      assert.deepEqual([place.placeWithoutOffer, place.noApplication, place.saidYesOn], [true, true, null]);
      assert.ok(person.filters.includes("coming") && person.filters.includes("participants"));
    }
    // Anybody else's place carries no such mark.
    const out = await everybodyLib.loadEverybodyOnIntake(world.db, as("tess"), TERM, INTAKE, NOW);
    const amara = out.view.people.find((each) => each.uid === "amara").roles.find((role) => role.kind === "participant").place;
    assert.equal(amara.marks.byHand, null);
  });

  test("the Offers view: Not read, Accepted, Accepted, the group as for anybody, and \"Added by hand, {day}\"", async () => {
    fresh();
    assert.equal((await press("tess", later("ines"))).status, 200);
    for (const who of ["tess", "zach"]) {
      const out = await offersLib.loadOffersView(world.db, as(who), TERM, INTAKE, NOW);
      assert.equal(out.status, "ok", who);
      const row = out.view.rows.find((each) => each.uid === "ines");
      assert.equal(row.line, "Added by hand, Mon 1 Feb");
      assert.deepEqual(
        [row.pills.review.label, row.pills.decision.label, row.pills.place.label, row.pills.group.label, row.pills.group.line],
        ["Not read", "Accepted", "Accepted", "Not emailed", "Timings by Fri 5 Feb"],
      );
      assert.equal(row.href, `/admin/admissions/forms/${TERM}/programmes/${INTAKE}/people/ines`);
    }
  });

  test("email by stage: in no group", async () => {
    fresh();
    assert.equal((await press("tess", later("ines"))).status, 200);
    const record = normalise.normaliseIntakeApplication(`${TERM}__${INTAKE}__ines`, read(appPath("ines")));
    const fact = {
      uid: "ines", stage: record.stage, keptBack: false, wasSent: record.wasSent, resultOutcome: record.result.outcome, resultWasSent: true,
      invited: false, replyGiven: false, placeEnded: false, decision: null,
    };
    assert.deepEqual(stageGroups.groupsOf(fact, true), []);
    assert.deepEqual(stageGroups.groupsOf(fact, false), []);
  });

  test("their own page asks for no answer: the email's sentences but its last, then \"I can't make it\"; their list and Home say the place, never news on an application", async () => {
    fresh();
    assert.equal((await press("tess", later("ines"))).status, 200);
    const page = await mine.loadOwnApplicationPage(world.db, applicantOf("ines"), TERM, INTAKE, NOW);
    assert.equal(page.state, "added");
    assert.deepEqual(page.outcome.sentences, [
      "Tess has given you a place on AGI Strategy Fellowship this term.",
      "Week 1 starts on Mon 8 Feb.",
      "We’ll confirm your group’s day, time and campus by Fri 5 Feb.",
      "You don’t need to do anything now.",
    ]);
    const drawn = await w.draw(OwnPage, "ines", { roundId: TERM, intakeId: INTAKE });
    assert.equal(drawn.wrote, false, "opening the page writes nothing");
    for (const sentence of page.outcome.sentences) assert.ok(drawn.text.includes(sentence), sentence);
    assert.ok(drawn.text.includes("I can’t make it"));
    assert.ok(!drawn.text.includes(words.IF_YOU_CANT), "the email's last sentence is the email's");
    assert.ok(!drawn.text.includes("Accept my place"), "nothing to accept");
    // CHANGED ON PURPOSE: the list and Home say the email's subject as a sentence, never "News on your application".
    const PLACE_LINE = "You have a place on AGI Strategy Fellowship, Spring 2027.";
    const lines = await mine.listOwnIntakeApplications(world.db, "ines", NOW);
    assert.deepEqual(lines.map((line) => [line.state, line.news, line.placeLine]), [["added", false, PLACE_LINE]]);
    const list = await w.draw(ListPage, "ines", {});
    assert.ok(list.text.includes(PLACE_LINE), list.text);
    assert.ok(!list.text.includes("News on your application"));
    const card = renderCard([{ roundId: `${TERM}__${INTAKE}`, label: "AGI Strategy Fellowship · Spring 2027", href: lines[0].href, news: lines[0].news, line: lines[0].placeLine }]);
    assert.ok(card.includes(PLACE_LINE), card);
    assert.ok(!card.includes("News on your application"));
  });

  test("their page takes \"I can't make it\" alone, which gives the place back as any place is given back", async () => {
    fresh();
    assert.equal((await press("tess", later("ines"))).status, 200);
    const coming = await w.call("ines", R.reply.POST, { roundId: TERM, intakeId: INTAKE }, { body: { answer: "coming" } });
    assert.deepEqual([coming.status, coming.body.error], [409, replyRules.DOES_NOT_FIT]);
    const accepted = read(`courseRuns/${SPRING}`).applicationCounts.accepted;
    const cannot = await w.call("ines", R.reply.POST, { roundId: TERM, intakeId: INTAKE }, { body: { answer: "cannot", reason: "" } });
    assert.equal(cannot.status, 200, JSON.stringify(cannot.body));
    assert.equal(read(rowPath("ines")).status, "withdrawn");
    assert.equal(read(`courseRuns/${SPRING}`).applicationCounts.accepted, accepted - 1);
    const page = await mine.loadOwnApplicationPage(world.db, applicantOf("ines"), TERM, INTAKE, NOW);
    assert.equal(page.outcome.reply.answer, "cannot");
    assert.equal((await places.readIntakePlaces(world.db, TERM, INTAKE)).held, 1, "Amara's alone");
    // Given back, their line says no place and no news.
    const lines = await mine.listOwnIntakeApplications(world.db, "ines", NOW);
    assert.deepEqual(lines.map((line) => [line.state, line.news, line.placeLine]), [["added", false, null]]);
  });

  // -------------------------------------------------------------------------
  // NEVER AN OFFER WAITING FOR AN ANSWER: every reader of the question, held to one rule.
  // -------------------------------------------------------------------------

  /**
   * Each reader of "is this an offer waiting for the person's answer", asked of one record as its loader hands it
   * on (`read`, the normaliser's), the stored document (`raw`) and the decision on it. Each answers whether the
   * record waits. A new reader joins here, or the walk below fails.
   */
  const TODAY = "2027-02-01";
  const READERS = {
    sentOf: ({ read }) => ["offered", "invited"].includes(placingLib.sentOf(read)),
    intakeSentPlace: ({ read }) => ["offered", "invited"].includes(everybodyModel.intakeSentPlace(read)?.status),
    placeStandsOf: ({ read }) => offerStands.placeStandsOf(read, TODAY).state === "emailed",
    // `saysComing` is private to the places count: a place held that is not coming waits for an answer.
    countPlaces: ({ read }) => {
      const count = places.countPlaces(null, [read], { termId: TERM, intakeId: INTAKE });
      return count.held === 1 && count.coming === 0;
    },
    offerAwaitingAnswer: ({ read, decision }) => chaseLib.offerAwaitingAnswer(read, decision) !== null,
    acceptedNoReply: ({ read, raw }) => stageGroups.inGroup("accepted-no-reply", stageGroups.stageFactOf(read, raw, null), true),
    // A place held that was reached in none of the three ways is an offer not taken up yet.
    placeReachedOf: ({ read }) => replyRules.holdsAPlace(read) && placeCardLib.placeReachedOf(read) === null,
    placeOnIntake: ({ raw }) => {
      const place = coFacilitatorPlace.placeOnIntake({ id: `${TERM}__${INTAKE}__ines`, raw }, null);
      return place.kind === "refused" && place.why === "offer-waiting";
    },
  };

  /**
   * EVERY FUNCTION IN THE TREE THAT READS A PERSON'S ANSWER (their `reply`, whether one was given at all, or a fact
   * made of it), with what it does with it. "asks" names the reader above that puts it to the table; every other
   * entry says why it is not a question of an offer waiting for an answer. Checked both ways: a function found and
   * not listed fails, and so does one listed and not found.
   */
  const REPLY_READERS = {
    "src/lib/applications/intakes/apply/placing.ts#sentOf": { asks: "sentOf" },
    "src/lib/applications/intakes/everybody/model.ts#intakeSentPlace": { asks: "intakeSentPlace" },
    "src/lib/applications/intakes/decide/offerStands.ts#placeStandsOf": { asks: "placeStandsOf" },
    "src/lib/applications/intakes/decide/places.ts#saysComing": { asks: "countPlaces" },
    "src/lib/applications/intakes/decide/chase.ts#offerAwaitingAnswer": { asks: "offerAwaitingAnswer" },
    "src/lib/applications/intakes/stageEmail/groups.ts#stageFactOf": { asks: "acceptedNoReply" },
    "src/lib/applications/intakes/stageEmail/groups.ts#inGroup": { asks: "acceptedNoReply" },
    "src/lib/applications/intakes/apply/placeCard.ts#placeReachedOf": { asks: "placeReachedOf" },
    // ADDED: where somebody stands for an offer to co-facilitate, which refuses one whose offer of a place waits.
    "src/lib/courses/facilitating/coFacilitatorPlace.ts#placeOnIntake": { asks: "placeOnIntake" },
    "src/lib/applications/intakes/apply/view.ts#loadApplyPage": { why: "the apply page's card for the person's own place given back or ended, which asks placeGoneOf first: the day they said they couldn't make it, for the sentence their own page says" },
    "src/lib/applications/intakes/apply/groupAnswer.ts#groupAnswerStateOf": { why: "whether a person's own seat asks them to accept their group: only an offer said yes to and still held is ever asked, and it asks `via` first, so a place given by hand is never an offer; never whether an offer waits for an answer" },
    "src/lib/applications/intakes/apply/groupAnswerStore.ts#recordGroupAnswer": { why: "a person accepting their group: refuses a place given back or ended and reads their seat through groupAnswerStateOf, which asks `via` first; it never asks whether an offer waits for an answer" },
    "src/lib/applications/intakes/placing/size.ts#openOfferGroupOf": { why: "whether an offer that named a group still holds one of its places: answered at all (any reply) counts it no more, since a yes seats them and a no gives the place back; a place given by hand never names a group, so it is never one" },
    "src/lib/applications/intakes/whenFree/read.ts#sendPlaceOf": { why: "how a place somebody HOLDS was reached, for the one choice of the email that tells them their group: asked only of people the placing reader already holds a place for, never whether an offer waits for an answer; it asks `via` first, so a place given by hand is never an offer" },
    "src/lib/applications/intakes/apply/placeCard.ts#placeGoneOf": { why: "how a place that no longer holds was once reached, for the apply page: it asks holdsAPlace first, so an offer still waiting is never one gone" },
    "src/lib/applications/intakes/apply/model.ts#(module)": { why: "the record's type: `replyWasGiven` is a field of it" },
    "src/lib/applications/intakes/apply/normalise.ts#normaliseIntakeApplication": { why: "reads the stored record into its type" },
    "src/lib/applications/intakes/apply/outcome.ts#storedReplySaysAnswered": { why: "whether a stored reply says an answer was given, readable or not" },
    "src/lib/applications/intakes/apply/replyRules.ts#holdsAPlace": { why: "whether a place is held, never whether it waits for an answer" },
    "src/lib/applications/intakes/apply/replyStore.ts#recordIntakeReply": { why: "the person's own answer: a place given by hand takes \"I can't make it\" alone" },
    "src/lib/applications/intakes/apply/store.ts#isDeadInvitation": { why: "an invitation said no to, on the person's own application" },
    "src/lib/applications/intakes/apply/mine.ts#listOwnIntakeApplications": { why: "the person's own list: only an invitation is left to answer there, and a place given by hand says its place" },
    "src/lib/applications/intakes/apply/ownOutcome.ts#said": { why: "what the person said, for their own page" },
    "src/lib/applications/intakes/apply/ownOutcome.ts#handCard": { why: "the person's own card for a place given by hand, which asks for no answer" },
    "src/lib/applications/intakes/apply/ownOutcome.ts#readOutcomeCard": { why: "the person's own card, a place given by hand's built first" },
    "src/app/(public)/applications/[roundId]/[intakeId]/page.tsx#OwnIntakeApplicationPage": { why: "draws the person's own card as it was built" },
    "src/features/applications/applyIntake/OutcomeCard.tsx#OutcomeCard": { why: "draws the person's own card as it was built" },
    "src/lib/applications/intakes/byHand/standing.ts#recordStanding": { why: "where somebody stands for giving a place by hand, which refuses anybody already answered" },
    "src/lib/applications/intakes/decide/invite.ts#planInvitation": { why: "whether an invitation nobody answered can be given afresh" },
    "src/lib/applications/intakes/decide/read.ts#readReadyToSend": { why: "whether a decision's sent offer was answered, for its own email; a place given by hand has no decision" },
    "src/lib/applications/intakes/decide/resend.ts#resendDecisionEmail": { why: "a decision's email sent again; a place given by hand has no decision" },
    "src/lib/applications/intakes/decide/reverse.ts#reverseDecision": { why: "an admin reversing a decision's send; a place given by hand has no decision" },
    "src/lib/courses/personPage/load.ts#reasonWhenTheirPlaceEnded": { why: "the reason somebody gave when they gave their place back" },
    "src/lib/courses/excused/model.ts#parseDecision": { why: "an answer to a request to be excused a week, not an application's" },
    "src/lib/courses/moveRequest/model.ts#parseMoveApprove": { why: "an answer to a request to move, not an application's" },
    // Found by the widened pattern: this module imports the intake tree only to find the intake that names a run.
    "src/lib/courses/moveRequest/decide.ts#approveMoveRequest": { why: "the reply a decider writes to a request to change group, not an application's answer" },
    "src/lib/courses/moveRequest/decide.ts#declineMoveRequest": { why: "the reply a decider writes to a request to change group, not an application's answer" },
    "src/lib/courses/moveRequest/decide.ts#replyToMoveRequest": { why: "the reply a decider writes to a request to change group, not an application's answer" },
    "src/lib/courses/teamAsk/model.ts#parseReply": { why: "an answer to the team's ask, not an application's" },
    "src/lib/applications/intakes/apply/groupAskStore.ts#recordGroupAsk": { why: "a person asking for a different group: refuses a place given back or ended and reads their seat through groupAnswerStateOf, which asks `via` first; with no seat it asks offerWaitsWithGroup, which asks `via` first too, before it accepts the place" },
    "src/lib/applications/intakes/decide/groupRemind.ts#readGroupAsked": {
      why: "who Remind everyone could remind about their group: it reads a reply only to keep the people who said yes to their offer before it reads their seats, and asks groupAnswerStateOf of each, which asks the answer and the place held again; never whether an offer waits",
    },
    // ADDED (December 2026): the ask page and its send for somebody whose offer names a group.
    "src/lib/applications/intakes/apply/groupAskStore.ts#offerWaitsWithGroup": { why: "whether the person's own offer that names a group waits for their answer, for the page that asks for a different group and its send: it asks `via` first, so a place given by hand is never one (and a place given by hand never names a group)" },
    "src/lib/applications/intakes/decide/groupAsks.ts#parseGroupAskPress": { why: "a decider's press on an ask for a different group: its body names the press, not an application's answer" },
    "src/features/applications/intakeReview/GroupAskDecision.tsx#GroupAskDecision": { why: "the answer of its own route to a decider's press, not an application's" },
    "src/features/courses/timeAnswer/TimeAnswerCard.tsx#TimeAnswerCard": { why: "an answer about a group's time, not an application's" },
  };
  /** The ways of naming an answer anywhere in the tree: its answer, whether one was given, a fact made of it. */
  const READS_A_REPLY = /\breply\??\.answer\b|\breplyWasGiven\b|\breply\s*[!=]==\s*null\b|\bstoredReplySaysAnswered\s*\(|\breplyGiven\b/;
  /**
   * Any read of a `reply` at all (`!app.reply`, `app.reply == null`, `Boolean(app.reply)`, `app.reply ?? {}`,
   * `readReply(raw.reply)`, `const { reply } = app`, a parameter `{ reply }: …`), asked of every module that handles
   * intake applications, where a `reply` is the person's answer.
   */
  const READS_REPLY_AT_ALL = /\.reply\b|\{[^}]*\breply\b[^}]*\}\s*[=:]/;
  const SRC_ROOT = join(ROOT, "src");
  const INTAKE_TREE = join(SRC_ROOT, "lib", "applications", "intakes") + sep;
  /** A module that handles intake applications: it is in the intake tree, imports a module of it, or names the collection. */
  const handlesIntakeApplications = (scanned) =>
    scanned.file.startsWith(INTAKE_TREE) ||
    /\bINTAKE_APPLICATIONS_COLLECTION\b|["']intakeApplications["']/.test(scanned.text) ||
    [...new Set(scanned.imports.values())].some((specifier) => resolveImport(scanned.file, specifier, SRC_ROOT)?.startsWith(INTAKE_TREE) ?? false);
  const readsAReply = (text, handles) => READS_A_REPLY.test(text) || (handles && READS_REPLY_AT_ALL.test(text));

  test("every function in the tree that reads a person's answer is listed, each reader of an offer waiting for an answer is put to the table", () => {
    const found = [];
    for (const file of walkSource(SRC_ROOT)) {
      const scanned = scanModule(file);
      const handles = handlesIntakeApplications(scanned);
      const path = relative(ROOT, file).split("\\").join("/");
      const hits = [...scanned.functions.values()].filter((fn) => readsAReply(stripSource(fn.text), handles)).map((fn) => `${path}#${fn.name}`);
      found.push(...hits);
      // A read outside every function (a type, a constant) is listed for the file as a whole.
      if (hits.length === 0 && readsAReply(stripSource(scanned.text), handles)) found.push(`${path}#(module)`);
    }
    assert.deepEqual(found.sort(), Object.keys(REPLY_READERS).sort());
    for (const [key, entry] of Object.entries(REPLY_READERS)) {
      if ("asks" in entry) assert.ok(entry.asks in READERS, `${key} asks through ${entry.asks}, which the table does not hold`);
      else assert.ok(entry.why.length > 20, `${key} needs its reason`);
    }
    for (const name of Object.keys(READERS)) assert.ok(Object.values(REPLY_READERS).some((entry) => entry.asks === name), `${name} is no listed reader's`);
  });

  test("the walk sees a new reader that forgets how the place was given, whichever way it reads the answer", () => {
    // A module beside the readers, importing the record's type as each of them does: what the walk is handed for it.
    const file = join(INTAKE_TREE, "decide", "aNewReader.ts");
    const elsewhere = join(SRC_ROOT, "lib", "courses", "aNewReader.ts");
    const moduleOf = (at, imports) => ({ file: at, text: "", imports: new Map(imports) });
    const intakeModule = moduleOf(file, [["IntakeApplication", "../apply/model"]]);
    const importsTheTree = moduleOf(elsewhere, [["IntakeApplication", "@/lib/applications/intakes/apply/model"]]);
    const unrelated = moduleOf(elsewhere, [["CourseRequest", "@/lib/firestore/courseRequests"]]);
    assert.equal(handlesIntakeApplications(intakeModule), true);
    assert.equal(handlesIntakeApplications(importsTheTree), true);
    assert.equal(handlesIntakeApplications(unrelated), false);
    const shapes = [
      "app.result?.outcome === \"accept\" && !app.reply",
      "app.result?.outcome === \"accept\" && app.reply == null",
      "Boolean(app.reply)",
      "(app.reply ?? {}).at === undefined",
      "readReply(raw.reply) === null",
    ];
    for (const shape of shapes) {
      const reader = stripSource(`export function waits(app: IntakeApplication, raw: Record<string, unknown>) { return ${shape}; }`);
      assert.equal(readsAReply(reader, true), true, shape);
      assert.equal(readsAReply(reader, handlesIntakeApplications(importsTheTree)), true, `${shape}, imported from outside the tree`);
      // A request of another kind, outside the intake tree, is asked only the narrow ways, as before.
      assert.equal(readsAReply(reader, handlesIntakeApplications(unrelated)), false, `${shape}, in an unrelated module`);
    }
    for (const reader of [
      "export function waits(app: IntakeApplication) { const { reply } = app; return reply === undefined; }",
      "export function waits({ result, reply }: IntakeApplication) { return result !== null && !reply; }",
    ]) {
      assert.equal(readsAReply(stripSource(reader), true), true, reader);
    }
    // The narrow ways are still asked of every module.
    assert.equal(readsAReply(stripSource("export function f(r: X) { return r.reply?.answer === \"coming\"; }"), false), true);
  });

  test("one rule, held by every reader: a place given by hand is never an offer waiting for an answer, whatever else its record says", () => {
    const sentAt = at("2027-01-25T10:00:00Z");
    const reply = (answer) => ({ answer, at: at("2027-01-27T10:00:00Z"), reason: "" });
    const decisionOf = (second) => ({ sent: [{ outcome: "accept", at: sentAt, byUid: "tess", second, groupsBy: GROUPS_DAY, week1: "2027-02-08" }], reversals: [], unreadable: false });
    const recordOf = (via, extra) => {
      const raw = { ...sentApp("ines"), via, ...extra };
      return { raw, read: normalise.normaliseIntakeApplication(`${TERM}__${INTAKE}__ines`, raw) };
    };
    const results = outcomeLib.RESULT_OUTCOMES.map((outcome) => ({ ...PLACE, outcome, sentAt, replyBy: "2027-01-29", groupsBy: GROUPS_DAY }));
    const replies = [null, ...outcomeLib.REPLY_ANSWERS.map(reply), { answer: "something-new", at: sentAt }];
    const asks = (record, decision) => Object.fromEntries(Object.entries(READERS).map(([name, ask]) => [name, ask({ ...record, decision })]));
    let rows = 0;

    // Every reader can say yes: an ordinary offer sent, not answered, past its day, waits for every one of them; once
    // answered, for none. That is the agreement, and the rule below is not met by readers that never say yes.
    for (const answer of [null, reply("coming"), reply("cannot")]) {
      const record = recordOf("form", { stage: "sent", result: results[0], reply: answer });
      const said = asks(record, decisionOf(false));
      for (const [name, waits] of Object.entries(said)) assert.equal(waits, answer === null, `${name}, answered ${answer?.answer ?? "nothing"}`);
    }

    // The same record given by hand, in every shape a record can be stored in: no reader says it waits.
    for (const result of results) {
      for (const answer of replies) {
        for (const stage of ["started", "sent"]) {
          for (const placeEnded of [null, { how: "left", at: sentAt, byUid: "tess" }]) {
            for (const decision of [null, decisionOf(false), decisionOf(true)]) {
              const record = recordOf("hand", { stage, result, reply: answer, addedByUid: "tess", ...(placeEnded ? { placeEnded } : {}) });
              assert.equal(record.read.via, "hand");
              const said = asks(record, decision);
              const shape = JSON.stringify({ outcome: result.outcome, reply: answer?.answer ?? null, stage, ended: placeEnded !== null, decision: decision?.sent[0].second ?? null });
              for (const [name, waits] of Object.entries(said)) assert.equal(waits, false, `${name}: ${shape}`);
              assert.equal(chaseLib.neverAnOfferHere(record.read, decision), true, shape);
              rows += 1;
            }
          }
        }
      }
    }
    assert.equal(rows, results.length * replies.length * 2 * 2 * 3);

    // By `via` alone: the one waiting record above, given by hand and nothing else changed, waits for no reader.
    const waiting = { stage: "sent", result: results[0], reply: null };
    assert.ok(Object.values(asks(recordOf("form", waiting), decisionOf(false))).every(Boolean));
    assert.ok(Object.values(asks(recordOf("hand", waiting), decisionOf(false))).every((waits) => !waits));
  });

  test("with and without a group, past any day to reply by: in no Needs you, reached by no Remind everyone, and refused by Remind, Give more time and Withdraw, writing nothing", async () => {
    fresh();
    // Bea is offered a place the ordinary way and does not answer: past her day, she is under Needs you, so every
    // reader below is seen to name somebody.
    const settings = read(settingsPath(INTAKE));
    const outcomeTests = Object.fromEntries(
      decideWords.OUTCOME_EMAIL_KINDS.map((kind) => [kind, { byUid: "zach", at: at("2027-01-20T10:00:00Z"), wording: outcomeTest.outcomeWordingFingerprint(kind, { outcomeWording: {} }) }]),
    );
    world.db.seed(settingsPath(INTAKE), { ...settings, outcomeWording: {}, offerReplyBy: "2027-01-29", emailTests: { ...settings.emailTests, ...outcomeTests } });
    const offeredAt = at("2027-01-25T10:00:00Z");
    const decided = await decideStore.changeDecision(world.db, as("tess"), TERM, INTAKE, "bea", { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null }, offeredAt);
    assert.equal(decided.ok, true, JSON.stringify(decided));
    const sent = await decideSend.sendDecision(world.db, as("tess"), TERM, INTAKE, "bea", { message: "" }, offeredAt);
    assert.equal(sent.ok, true, JSON.stringify(sent));
    await decideSend.deliverSentDecision(world.db, as("tess"), TERM, INTAKE, "bea", sent.value);

    // Ines is given a place with Place later, Cora with Group A, both before the groups go out.
    assert.equal((await press("tess", later("ines"))).status, 200);
    assert.equal((await press("zach", { uid: "cora", groupId: GROUP_A, email: false })).status, 200);
    assert.ok(read(seatPath("cora")), "Cora has a seat in Group A");
    // And Ines's record is made to look as like an offer nobody answered as a record can: sent, a day to reply by
    // that has passed, and a decision whose last send is an ordinary place. Only `via` still says given by hand.
    world.db.poke(appPath("ines"), { stage: "sent", "result.replyBy": "2027-01-29" });
    const beaDecision = read(`intakeDecisions/${TERM}__${INTAKE}__bea`);
    world.db.seed(`intakeDecisions/${TERM}__${INTAKE}__ines`, { ...beaDecision, uid: "ines" });
    world.mail.length = 0;

    const HAND = ["ines", "cora"];
    for (const who of ["tess", "zach"]) {
      // The one list every chase begins from, and Remind everyone's candidates.
      const loaded = await reviewWorld.loadWorld(world.db, TERM, INTAKE);
      const tempted = loaded.applications.find((app) => app.uid === "ines");
      assert.deepEqual([applyModel.isReviewable(tempted), tempted.result.replyBy, loaded.decisions.get("ines")?.sent.at(-1)?.outcome], [true, "2027-01-29", "accept"], "read as an offer nobody answered, but for via");
      assert.deepEqual(chaseRead.waitingOf(as(who), loaded).map((each) => each.app.uid), ["bea"], who);
      const candidates = await chaseRead.remindCandidates(world.db, await chaseRead.readWaiting(world.db, as(who), loaded), NOW);
      assert.deepEqual(candidates.map((each) => each.uid), ["bea"], who);

      // The Offers view: Needs you, Remind everyone at every window, the dialogs and the head's count.
      const offers = await offersLib.loadOffersView(world.db, as(who), TERM, INTAKE, NOW);
      assert.equal(offers.status, "ok", who);
      const { chase, rows } = offers.view;
      assert.deepEqual(chase.lines.filter((line) => line.kind === "person").map((line) => line.uid), ["bea"], `${who}: Needs you`);
      assert.deepEqual(Object.keys(chase.dialogs), ["bea"], who);
      for (const window of chase.everyone.windows) {
        assert.deepEqual(window.rows.map((row) => row.uid), ["bea"], `${who}: Remind everyone at ${window.hours} hours`);
        assert.equal(window.leftOut, null, `${who}: nobody is left out at ${window.hours} hours, so nobody given by hand is counted there`);
      }
      assert.deepEqual(rows.filter((row) => row.pills.place.state === "emailed").map((row) => row.uid), ["bea"], `${who}: the head counts Bea alone`);
      for (const uid of HAND) assert.equal(rows.find((row) => row.uid === uid).pills.place.label, "Accepted", `${who}: ${uid}`);

      // The intake's home: its Needs you names Bea and nobody given by hand.
      const { home } = await homeLib.loadIntakeHome(world.db, as(who), TERM, INTAKE, NOW);
      const offerLines = home.needsYou.filter((line) => line.key.startsWith("offer"));
      assert.deepEqual(offerLines.map((line) => line.key), ["offer-past:bea"], who);
      for (const uid of HAND) assert.ok(!JSON.stringify(home.needsYou).includes(CAST[uid].displayName), `${who}: ${uid} under the home's Needs you`);

      // Remind, Give more time and Withdraw each refuse them, writing nothing and emailing nobody.
      for (const uid of HAND) {
        const presses = [
          ["remind", () => w.call(who, R.remind.POST, P(), { body: { uid } })],
          ["more time", () => w.call(who, R.moreTime.POST, P(), { body: { uid, replyBy: "2027-02-12" } })],
          ["withdraw", () => w.call(who, R.withdraw.POST, P(), { body: { uid, reason: "No answer after the day.", message: "Hi, we have withdrawn the offer." } })],
        ];
        for (const [what, pressIt] of presses) {
          const before = everything();
          const refused = await pressIt();
          // The record that looks like an offer is refused by the rule itself; the plain one is never sent, so it
          // is refused before the rule is asked.
          const expected = uid === "ines" ? chaseWords.NOT_AN_OFFER_HERE : decideModel.NOT_SENT_APPLICATION;
          assert.deepEqual([refused.status, refused.body.error], [409, expected], `${who}: ${what} ${uid}`);
          assert.equal(everything(), before, `${who}: ${what} ${uid} wrote something`);
          assert.equal(world.mail.length, 0, `${who}: ${what} ${uid} emailed`);
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 3. The email
// ---------------------------------------------------------------------------

const HELLO = "Hi Ines, Tess has given you a place on AGI Strategy Fellowship this term.";
const TAIL = "You don’t need to do anything now. If you can’t take the place, press the button and tell us.";
const SUBJECT = "You have a place on AGI Strategy Fellowship, Spring 2027";
const PAGE = `${SITE}/applications/${encodeURIComponent(TERM)}/${encodeURIComponent(INTAKE)}`;
const groupsGoOut = () => world.db.poke(`courseRuns/${SPRING}`, { allocationPublishedAt: at("2027-02-05T18:00:00Z") });

describe("3. \"Add and email {first name}\": the email, exactly, in each form", () => {
  test("before the groups go out, with no group: the day they will hear by; one email, to them alone", async () => {
    fresh();
    const done = await press("tess", later("ines", true));
    assert.deepEqual([done.status, done.body], [200, { ok: true, emailed: true, said: "Added Ines and emailed them." }]);
    assert.equal(world.mail.length, 1);
    const [sent] = world.mail;
    assert.deepEqual([sent.to, sent.subject, sent.kind, sent.referenceId], ["ines@example.com", SUBJECT, "course-added-by-hand", `${TERM}__${INTAKE}`]);
    const text = await emailText(sent);
    assert.ok(text.includes(`${HELLO} Week 1 starts on Mon 8 Feb. We’ll confirm your group’s day, time and campus by Fri 5 Feb. ${TAIL}`), text);
    assert.ok(text.includes("See your place"));
    const html = await render(sent.react);
    // The one button only opens their own page.
    assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((href) => href.includes("/applications/")), [PAGE]);
  });

  test("before the groups go out, with a group: the seat is not told yet, and the email promises the day", async () => {
    fresh();
    const done = await press("zach", { uid: "ines", groupId: GROUP_B, email: true });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal("allocatedEmailAt" in read(seatPath("ines")), false);
    const text = await emailText(world.mail[0]);
    assert.ok(text.includes("Hi Ines, Zach has given you a place on AGI Strategy Fellowship this term. Week 1 starts on Mon 8 Feb. We’ll confirm your group’s day, time and campus by Fri 5 Feb."), text);
    assert.ok(!text.includes("Group B"), "the group is told when the groups go out");
  });

  test("once the groups have gone out: emailing needs a group; with one, the seat is told and the email says the group", async () => {
    fresh();
    groupsGoOut();
    const before = everything();
    const refused = await press("tess", later("ines", true));
    assert.deepEqual([refused.status, refused.body.error], [409, words.GROUP_TO_EMAIL]);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
    const done = await press("tess", { uid: "ines", groupId: GROUP_B, email: true });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.ok(read(seatPath("ines")).allocatedEmailAt, "told, as a sent group is");
    assert.equal(read(seatPath("ines")).toldGroupId, GROUP_B, "with the group it was about, as Publish stamps one");
    assert.equal("groupsBy" in read(appPath("ines")).result, false);
    const text = await emailText(world.mail[0]);
    assert.ok(text.includes(`${HELLO} Week 1 starts on Mon 8 Feb. Your group is Group B, Wednesdays at 6pm, Jubilee. ${TAIL}`), text);
    const page = await mine.loadOwnApplicationPage(world.db, applicantOf("ines"), TERM, INTAKE, NOW);
    assert.ok(page.outcome.sentences.includes("Your group is Group B, Wednesdays at 6pm, Jubilee."), JSON.stringify([page.outcome, read(seatPath("ines"))]));
  });

  test("once the groups have gone out, the seat is written untold and stamped told only after the email that names its group went, once", async () => {
    fresh();
    groupsGoOut();
    let seatWhenSent = null;
    world.mailFate = () => {
      seatWhenSent = read(seatPath("ines"));
      return "sent";
    };
    const done = await press("tess", { uid: "ines", groupId: GROUP_B, email: true });
    world.mailFate = null;
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal("allocatedEmailAt" in seatWhenSent, false, "untold while the email was being sent");
    const seated = enrolmentsLib.normalizeCourseEnrolment(`${SPRING}__ines`, read(seatPath("ines")));
    assert.deepEqual([enrolmentsLib.placementIsTold(seated), seated.toldGroupId, read(seatPath("ines")).allocatedEmailDelivery], [true, GROUP_B, "sent"]);
    const marker = read(appPath("ines")).addedEmail;
    assert.equal(marker.outcome, "went");
    assert.ok(marker.doneAt, "the claim is finished, so nothing sends it again");
  });

  // CHANGED ON PURPOSE: a mail call that threw ("fail") has a test of its own below, since it may have gone; and the
  // sentence is pressed as the lead and as an admin, since only an admin publishes the groups.
  for (const fate of ["held", "suppressed"]) {
    test(`once the groups have gone out, an email that did not go (${fate}) leaves the seat untold for the next publish, and the staff are told so`, async () => {
      for (const [who, admin] of [["tess", false], ["zach", true]]) {
        fresh();
        groupsGoOut();
        world.mailFate = () => fate;
        const done = await press(who, { uid: "ines", groupId: GROUP_B, email: true });
        world.mailFate = null;
        assert.equal(done.status, 200, JSON.stringify(done.body));
        assert.deepEqual(done.body, { ok: true, emailed: false, said: words.addedNotEmailedUntold("Ines", admin) }, who);
        const seated = enrolmentsLib.normalizeCourseEnrolment(`${SPRING}__ines`, read(seatPath("ines")));
        assert.equal(enrolmentsLib.placementIsTold(seated), false, "untold: the next publish of the groups tells them");
        assert.equal("toldGroupId" in read(seatPath("ines")), false);
        const marker = read(appPath("ines")).addedEmail ?? {};
        assert.equal(marker.claimedAt ?? null, null, "the claim is let go");
        assert.equal(marker.outcome ?? null, null);
      }
    });
  }

  test("the sentence for a seat the email did not tell: an admin publishes the groups; a lead is told they will be told when the groups are published", () => {
    assert.equal(
      words.addedNotEmailedUntold("Ines", true),
      "Added Ines. The email didn’t go, so they haven’t been told their group yet: publishing the groups will tell them, or tell them yourself.",
    );
    assert.equal(
      words.addedNotEmailedUntold("Ines", false),
      "Added Ines. The email didn’t go, so they haven’t been told their group yet: they will be when the groups are published, or tell them yourself.",
    );
    // CHANGED ON PURPOSE: the sentence for an email nobody can vouch for ends, as the other two do, with what staff can do.
    assert.equal(
      words.addedMayHaveGone("Ines"),
      "Added Ines. Nobody can say whether the email to Ines went, so it won’t be sent again: tell them yourself.",
    );
  });

  test("a mail call the mail service refused (a reply code of 550) did not go: the seat stays untold, the didn't-go sentence, the claim let go, as the lead and as an admin", async () => {
    try {
      for (const [who, admin] of [["tess", false], ["zach", true]]) {
        fresh();
        groupsGoOut();
        world.mailError = Object.assign(new Error("refused"), { responseCode: 550 });
        const done = await press(who, { uid: "ines", groupId: GROUP_B, email: true });
        world.mailError = null;
        assert.equal(done.status, 200, JSON.stringify(done.body));
        assert.deepEqual(done.body, { ok: true, emailed: false, said: words.addedNotEmailedUntold("Ines", admin) }, who);
        const stored = read(seatPath("ines"));
        const seated = enrolmentsLib.normalizeCourseEnrolment(`${SPRING}__ines`, stored);
        assert.equal(enrolmentsLib.placementIsTold(seated), false, `${who}: untold, so the next publish of the groups tells them`);
        assert.equal("toldGroupId" in stored, false, who);
        const marker = read(appPath("ines")).addedEmail ?? {};
        assert.deepEqual([marker.claimedAt ?? null, marker.outcome ?? null, "threwAt" in marker], [null, null, false], `${who}: the claim is let go, and nothing says it may have gone`);
        assert.equal(world.mail.length, 0, who);
      }
      // Before the groups go out, the same refusal says to tell them yourself, as any email that did not go does.
      fresh();
      world.mailError = Object.assign(new Error("refused"), { responseCode: 550 });
      const done = await press("tess", { uid: "ines", groupId: GROUP_B, email: true });
      world.mailError = null;
      assert.deepEqual(done.body, { ok: true, emailed: false, said: words.addedNotEmailed("Ines") });
      assert.equal("threwAt" in (read(appPath("ines")).addedEmail ?? {}), false);
    } finally {
      world.mailError = null;
    }
  });

  test("a thrown mail call is placed by the tree's one reading of a failed send: never reached or stopped before the message did not go; a timeout after it may have gone", async () => {
    const cases = [
      ["the mail service was never reached", Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED", syscall: "connect" }), "not-sent"],
      ["the conversation stopped before the message", Object.assign(new Error("recipient refused"), { code: "EENVELOPE" }), "not-sent"],
      ["a timeout once the message was offered", Object.assign(new Error("Timeout"), { code: "ETIMEDOUT" }), "may-have-gone"],
    ];
    try {
      for (const [what, error, fate] of cases) {
        fresh();
        groupsGoOut();
        world.mailError = error;
        const done = await press("zach", { uid: "ines", groupId: GROUP_B, email: true });
        world.mailError = null;
        const said = fate === "not-sent" ? words.addedNotEmailedUntold("Ines", true) : words.addedMayHaveGone("Ines");
        assert.deepEqual(done.body, { ok: true, emailed: false, said }, what);
        const seated = enrolmentsLib.normalizeCourseEnrolment(`${SPRING}__ines`, read(seatPath("ines")));
        assert.equal(enrolmentsLib.placementIsTold(seated), fate === "may-have-gone", what);
        assert.equal(Boolean((read(appPath("ines")).addedEmail ?? {}).threwAt), fate === "may-have-gone", what);
      }
    } finally {
      world.mailError = null;
    }
  });

  test("a throw while the email's own words are built, after the claim and before the mail call, hands nothing over: it did not go, the claim is let go and the seat stays untold", async () => {
    fresh();
    groupsGoOut();
    // Placed without an email, then emailed through the add's own sender, with facts that cannot be read.
    assert.equal((await press("tess", { uid: "ines", groupId: GROUP_B, email: false })).status, 200);
    let claimedWhenBuilt = null;
    const added = {
      uid: "ines", to: "ines@example.com", firstName: "Ines", courseName: "AGI Strategy Fellowship", term: "Spring 2027", emailing: true,
      tells: { runId: SPRING, groupId: GROUP_B },
      get facts() {
        claimedWhenBuilt = Boolean(read(appPath("ines")).addedEmail?.claimedAt);
        throw new TypeError("a fact of the email could not be read");
      },
    };
    const fate = await byHandEmail.sendAddedEmail(world.db, added, { uid: "tess" }, { termId: TERM, intakeId: INTAKE });
    // Not "may have gone": the mail call never began, so nothing can have reached them. The tree's reading of a failed
    // send would call this throw unknown (it carries no reply code), which is why the email is built before it.
    assert.equal(claimedWhenBuilt, true, "it threw after the claim");
    assert.equal(fate, "not-sent");
    assert.equal(world.mail.length, 0);
    const marker = read(appPath("ines")).addedEmail ?? {};
    assert.deepEqual([marker.claimedAt ?? null, marker.outcome ?? null, "threwAt" in marker], [null, null, false]);
    const seated = enrolmentsLib.normalizeCourseEnrolment(`${SPRING}__ines`, read(seatPath("ines")));
    assert.equal(enrolmentsLib.placementIsTold(seated), false, "untold, so the next publish of the groups tells them");
  });

  // A mail call that threw in a way the tree's reading cannot place (here a plain error with no reply code) is as built.
  test("a mail call that threw may have gone: said so, never sent again, and the seat its email named is stamped told, so the next publish does not tell them twice", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      groupsGoOut();
      world.mailFate = () => "fail";
      const done = await press(who, { uid: "ines", groupId: GROUP_B, email: true });
      world.mailFate = null;
      assert.equal(done.status, 200, JSON.stringify(done.body));
      assert.deepEqual(done.body, { ok: true, emailed: false, said: words.addedMayHaveGone("Ines") }, who);
      // Told, with the group it named and no word of how it went: Publish never sends a seat that is told its first
      // email about a group again, and their own page says their group from now on.
      const stored = read(seatPath("ines"));
      const seated = enrolmentsLib.normalizeCourseEnrolment(`${SPRING}__ines`, stored);
      assert.deepEqual([enrolmentsLib.placementIsTold(seated), stored.toldGroupId, "allocatedEmailDelivery" in stored], [true, GROUP_B, false], who);
      const page = await mine.loadOwnApplicationPage(world.db, applicantOf("ines"), TERM, INTAKE, NOW);
      assert.ok(page.outcome.sentences.includes("Your group is Group B, Wednesdays at 6pm, Jubilee."), who);
      // The marker says it may have gone, and holds no claim: nothing sends this email again.
      const marker = read(appPath("ines")).addedEmail;
      assert.deepEqual([marker.claimedAt ?? null, marker.outcome ?? null, Boolean(marker.threwAt)], [null, null, true], who);
      const again = await press(who, { uid: "ines", groupId: GROUP_B, email: true });
      assert.deepEqual([again.status, again.body.error], [409, words.alreadyHere("Ines")], `${who}: a second press gives nothing and emails nobody`);
      assert.equal(world.mail.length, 0, who);
    }
  });

  test("before the groups go out, a mail call that threw is said the same way, and no seat is told", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      world.mailFate = () => "fail";
      const done = await press(who, { uid: "ines", groupId: GROUP_B, email: true });
      world.mailFate = null;
      assert.deepEqual(done.body, { ok: true, emailed: false, said: words.addedMayHaveGone("Ines") }, who);
      assert.equal("allocatedEmailAt" in read(seatPath("ines")), false, `${who}: the groups tell them when they go out`);
      assert.ok(read(appPath("ines")).addedEmail.threwAt, who);
    }
  });

  test("before the groups go out, an email that did not go says to tell them yourself, as it always did", async () => {
    fresh();
    world.mailFate = () => "suppressed";
    const done = await press("tess", { uid: "ines", groupId: GROUP_B, email: true });
    world.mailFate = null;
    assert.deepEqual(done.body, { ok: true, emailed: false, said: words.addedNotEmailed("Ines") });
    assert.equal("allocatedEmailAt" in read(seatPath("ines")), false);
  });

  test("once the groups have gone out, \"Add without emailing\" places them untold, for the next send of groups to tell", async () => {
    fresh();
    groupsGoOut();
    const done = await press("tess", { uid: "ines", groupId: GROUP_B, email: false });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal("allocatedEmailAt" in read(seatPath("ines")), false);
    assert.equal(world.mail.length, 0);
  });

  test("once week 1 has started, \"Week 1 starts on\" is left out", async () => {
    fresh();
    groupsGoOut();
    w.at("2027-02-10T12:00:00Z");
    const done = await press("tess", { uid: "ines", groupId: GROUP_B, email: true });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const text = await emailText(world.mail[0]);
    assert.ok(text.includes(`${HELLO} Your group is Group B, Wednesdays at 6pm, Jubilee. ${TAIL}`), text);
    w.at(NOW);
  });

  test("with no day set for the groups to go out, and no group, emailing is refused; adding without emailing goes", async () => {
    fresh();
    world.db.poke(`courseRuns/${SPRING}`, { groupsGoOutOn: null });
    const before = everything();
    const refused = await press("tess", later("ines", true));
    assert.deepEqual([refused.status, refused.body.error], [409, words.DAY_TO_EMAIL]);
    assert.equal(everything(), before);
    const done = await press("tess", later("ines"));
    assert.equal(done.status, 200);
    assert.equal("groupsBy" in read(appPath("ines")).result, false);
    const page = await mine.loadOwnApplicationPage(world.db, applicantOf("ines"), TERM, INTAKE, NOW);
    assert.deepEqual(page.outcome.sentences, ["Tess has given you a place on AGI Strategy Fellowship this term.", "Week 1 starts on Mon 8 Feb.", "You don’t need to do anything now."]);
  });

  test("with the day the groups go out set and gone, emailing is refused in the words for a day gone; adding without emailing goes", async () => {
    fresh();
    world.db.poke(`courseRuns/${SPRING}`, { groupsGoOutOn: "2027-01-29" });
    const before = everything();
    const refused = await press("tess", later("ines", true));
    assert.deepEqual([refused.status, refused.body.error], [409, words.dayToEmailPassed("Fri 29 Jan")]);
    assert.ok(refused.body.error.startsWith("Groups were due to go out on Fri 29 Jan, so this email can’t promise a day."), "the tree's own form for a day gone");
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
    assert.equal((await press("tess", later("ines"))).status, 200);
  });

  test("the email's words are the approved ones, piece by piece", () => {
    const facts = { who: "Tess", courseName: "AGI Strategy Fellowship", week1: "Mon 8 Feb", group: null, groupsBy: "Fri 5 Feb" };
    assert.equal(words.addedSubject("AGI Strategy Fellowship", "Spring 2027"), SUBJECT);
    assert.equal(
      words.addedParagraph("Ines", facts),
      "Hi Ines, Tess has given you a place on AGI Strategy Fellowship this term. Week 1 starts on Mon 8 Feb. We’ll confirm your group’s day, time and campus by Fri 5 Feb. You don’t need to do anything now. If you can’t take the place, press the button and tell us.",
    );
    assert.equal(words.yourGroupIs({ name: "Group B", when: null, campus: null }), "Your group is Group B.");
    assert.equal(words.SEE_YOUR_PLACE, "See your place");
  });
});

// ---------------------------------------------------------------------------
// 4. Who may, and every refusal
// ---------------------------------------------------------------------------

describe("4. who may, and every refusal, each writing nothing and emailing nobody", () => {
  test("the other intake's lead, a reviewer, a facilitator, a member and SU committee on nothing: Not found; signed out 401; view-as 403", async () => {
    fresh();
    const before = everything();
    for (const who of ["nadia", "lloyd", "rahul", "bea", "yusuf"]) {
      const refused = await press(who, later("ines", true));
      assert.deepEqual([refused.status, refused.body], [404, { error: "Not found" }], who);
    }
    assert.equal((await press(null, later("ines"))).status, 401);
    assert.equal((await press("tess", later("ines"), { viewAs: true })).status, 403);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("a made-up term, intake or person is Not found before the body is read; a combined form's programme likewise", async () => {
    fresh();
    const before = everything();
    for (const params of [P(INTAKE, "e2e-missing-roundId"), P("e2e-missing-programmeId"), P(AGI, ROUND)]) {
      for (const who of ["tess", "zach", "claudia"]) {
        const refused = await press(who, {}, { params });
        assert.deepEqual([refused.status, refused.body], [404, { error: "Not found" }], `${who} ${JSON.stringify(params)}`);
      }
    }
    assert.deepEqual([(await press("tess", later("nobody-at-all"))).status, (await press("tess", later("nobody-at-all"))).body], [404, { error: "Not found" }]);
    assert.equal((await press("tess", {})).status, 400);
    assert.equal((await press("tess", { uid: "ines" })).status, 400);
    assert.equal((await press("tess", { uid: "ines", groupId: null, email: true, warningsSeen: ["whatever"] })).status, 400);
    assert.equal(everything(), before);
  });

  test("each person who cannot be added, with their own sentence", async () => {
    fresh();
    world.db.seed(appPath("cora"), { ...sentApp("cora"), stage: "started", sentAt: null });
    world.db.seed(appPath("dev"), { ...heldPlace("dev"), reply: { answer: "cannot", at: at("2027-01-31T10:00:00Z"), reason: "" } });
    world.db.seed(appPath("pat"), { ...heldPlace("pat"), placeEnded: { how: "taken-off", at: at("2027-01-31T10:00:00Z"), byUid: "tess" } });
    const before = everything();
    for (const [uid, words_, status] of [
      ["tess", words.NOT_YOURSELF, 409],
      ["rex", words.ACCOUNT_REFUSED, 409],
      ["wen", words.waitingUnconfirmed("Wen"), 409],
      ["bea", words.hasApplied("Bea"), 409],
      ["cora", words.hasStarted("Cora"), 409],
      ["amara", words.alreadyHere("Amara"), 409],
      ["dev", words.gaveItUp("Dev"), 409],
      ["pat", words.placeEndedHere("Pat"), 409],
    ]) {
      const refused = await press("tess", later(uid, true));
      assert.deepEqual([refused.status, refused.body.error], [status, words_], uid);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("a group that is not one of the run's groups that still meet is refused", async () => {
    fresh();
    world.db.poke(`courseGroups/${GROUP_B}`, { archived: true });
    for (const groupId of [GROUP_B, TWO_GROUP, "no-such-group"]) {
      const refused = await press("tess", { uid: "ines", groupId, email: false });
      assert.deepEqual([refused.status, refused.body.error], [409, words.NOT_A_GROUP], groupId);
    }
  });

  test("a second place this term: refused for a lead; an admin's goes, marked as a second place; a lead's goes between courses held alongside", async () => {
    fresh();
    const before = everything();
    const refused = await press("tess", later("dev", true));
    assert.deepEqual([refused.status, refused.body.error], [403, words.SECOND_PLACE_BY_HAND]);
    assert.equal(everything(), before);
    const admins = await press("zach", later("dev"));
    assert.equal(admins.status, 200, JSON.stringify(admins.body));
    assert.equal(read(appPath("dev")).secondPlaceByUid, "zach");
    const out = await everybodyLib.loadEverybodyOnIntake(world.db, as("tess"), TERM, INTAKE, NOW);
    assert.equal(out.view.people.find((each) => each.uid === "dev").roles.find((role) => role.kind === "participant").place.marks.secondPlace, true);

    fresh();
    world.db.poke(settingsPath(INTAKE), { heldAlongside: [INTAKE_TWO] });
    const leads = await press("tess", later("dev"));
    assert.equal(leads.status, 200, JSON.stringify(leads.body));
    assert.equal(read(appPath("dev")).secondPlaceByUid, undefined, "no mark: an ordinary place");
  });

  test("two presses at once give one place and one email", async () => {
    fresh();
    const [a, b] = await Promise.all([press("tess", later("ines", true)), press("zach", later("ines", true))]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    assert.equal(world.mail.length, 1);
    assert.equal(handOvers().filter((row) => row.subjectUid === "ines").length, 1);
    assert.equal(read(`courseRuns/${SPRING}`).applicationCounts.accepted, 1);
  });
});

// ---------------------------------------------------------------------------
// 5. The warnings: each a question, never a refusal
// ---------------------------------------------------------------------------

describe("5. the warnings, each a question answered before anything is written, and gone on with a yes", () => {
  test("past the places set on the course", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.places`]: 1 });
    const before = everything();
    const asked = await press("tess", later("ines", true));
    assert.deepEqual(
      [asked.status, asked.body],
      [409, { error: "That’s 2 people with a place, for 1 place. Add anyway?", warnings: [{ kind: "places", words: "That’s 2 people with a place, for 1 place." }] }],
    );
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
    const yes = await press("tess", later("ines", true, { warningsSeen: ["places"] }));
    assert.equal(yes.status, 200, JSON.stringify(yes.body));
    assert.equal(world.mail.length, 1);
    assert.equal(words.addAnyway("Ines", true), "Add anyway and email Ines");
    assert.equal(words.addAnyway("Ines", false), "Add anyway");
  });

  test("past a group's size, as the placing board says it", async () => {
    fresh();
    // CHANGED ON PURPOSE (December 2026): a group's size is its participants. Group B for 1 is at its
    // size because Omar holds a place in it; Sofia, who facilitates it holding none, no longer fills it.
    world.db.poke(`courseGroups/${GROUP_B}`, { capacity: 1 });
    omarInGroupB();
    const before = everything();
    const asked = await press("tess", { uid: "ines", groupId: GROUP_B, email: false });
    const bar = placingWords.sizeBar("Group B", 1, 1);
    assert.deepEqual([asked.status, asked.body], [409, { error: `${bar.lead} Add anyway?`, warnings: [{ kind: "size", words: bar.lead }] }]);
    assert.equal(asked.body.error, "Group B already has 1, the group size for this course. Add anyway?");
    assert.equal(everything(), before);
    const yes = await press("tess", { uid: "ines", groupId: GROUP_B, email: false, warningsSeen: ["size"] });
    assert.equal(yes.status, 200, JSON.stringify(yes.body));
    assert.equal(read(seatPath("ines")).groupId, GROUP_B);
  });

  test("a group's size is its participants, a place given by hand among them: never its facilitator who holds no place", async () => {
    fresh();
    // Group B for 2: Omar holds a place in it, and Sofia facilitates it holding none. One participant of two: nothing to ask.
    world.db.poke(`courseGroups/${GROUP_B}`, { capacity: 2 });
    omarInGroupB();
    const roomy = await press("tess", { uid: "ines", groupId: GROUP_B, email: false });
    assert.equal(roomy.status, 200, JSON.stringify(roomy.body));
    assert.equal("warnings" in roomy.body, false, "no question");
    assert.deepEqual([read(seatPath("ines")).groupId, read(`courseGroups/${GROUP_B}`).memberCount], [GROUP_B, 2]);
    // Ines's place given by hand makes 2 of 2: the next is asked the board's sentence, nothing written before the yes.
    const before = everything();
    const asked = await press("tess", { uid: "cora", groupId: GROUP_B, email: false });
    const bar = placingWords.sizeBar("Group B", 2, 2);
    assert.deepEqual([asked.status, asked.body], [409, { error: `${bar.lead} Add anyway?`, warnings: [{ kind: "size", words: bar.lead }] }]);
    assert.equal(asked.body.error, "Group B already has 2, the group size for this course. Add anyway?");
    assert.equal(everything(), before);
    const yes = await press("tess", { uid: "cora", groupId: GROUP_B, email: false, warningsSeen: ["size"] });
    assert.equal(yes.status, 200, JSON.stringify(yes.body));
    assert.deepEqual([read(seatPath("cora")).groupId, read(`courseGroups/${GROUP_B}`).memberCount], [GROUP_B, 3]);
  });

  test("a group meeting at the same time as their group on another course this term, as the placing board says it", async () => {
    fresh();
    world.db.seed(seatPath("ines", RUN_TWO), seat("ines", TWO_GROUP, RUN_TWO));
    const before = everything();
    const asked = await press("tess", { uid: "ines", groupId: GROUP_B, email: false });
    const bar = placingWords.twoGroupsBar("Ines Carvalho", "Alignment Research");
    assert.deepEqual([asked.status, asked.body], [409, { error: `${bar.lead} Add anyway?`, warnings: [{ kind: "two-groups", words: bar.lead }] }]);
    assert.equal(everything(), before);
    // Group A meets on Mondays: nothing to ask.
    assert.equal((await press("tess", { uid: "ines", groupId: GROUP_A, email: false })).status, 200);
  });

  test("several at once are asked together, and a yes to some is asked again for the rest", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.places`]: 1 });
    // CHANGED ON PURPOSE (December 2026): Group B for 1 is filled by Omar, who holds a place in it, not by its facilitator.
    world.db.poke(`courseGroups/${GROUP_B}`, { capacity: 1 });
    omarInGroupB();
    const before = everything();
    const asked = await press("tess", { uid: "ines", groupId: GROUP_B, email: false });
    assert.deepEqual([asked.status, asked.body.warnings.map((warning) => warning.kind)], [409, ["places", "size"]]);
    const half = await press("tess", { uid: "ines", groupId: GROUP_B, email: false, warningsSeen: ["places"] });
    assert.deepEqual([half.status, half.body.warnings.map((warning) => warning.kind)], [409, ["size"]]);
    assert.equal(everything(), before, "nothing written before the yes to both");
    assert.equal((await press("tess", { uid: "ines", groupId: GROUP_B, email: false, warningsSeen: ["places", "size"] })).status, 200);
  });
});

// ---------------------------------------------------------------------------
// 6. An admin's marker
// ---------------------------------------------------------------------------

const PLANTED = new Date("2026-11-20T10:00:00Z");
const deprioritised = (uid) => ({
  uid,
  entries: [{
    id: "plantflag001", kind: "deprioritise", about: { kind: "other", label: "Planted" }, reason: "Planted words zq7731.",
    setByUid: "quill", setByName: "Quill Marsh", setAt: PLANTED, reasonByUid: "quill", reasonByName: "Quill Marsh", reasonAt: PLANTED,
    changedByUid: null, changedByName: null, changedAt: null, lookAgainOn: "2099-03-17",
  }],
  updatedAt: PLANTED,
});
const showings = () => world.db.paths().filter((path) => path.startsWith("recordOpenings/")).map(read).filter((row) => row.kind === "conduct-flag-marker");
const allButOpenings = () => JSON.stringify(world.db.paths().filter((path) => !path.startsWith("recordOpenings/")).sort().map((path) => [path, read(path)]));

describe("6. a person an admin has marked: asked last, only of a press that would give the place now", () => {
  test("the lead is refused in the marker's own words, with the showing recorded first, nothing written and nobody emailed", async () => {
    fresh();
    world.db.seed("memberConductFlags/cora", deprioritised("cora"));
    const before = allButOpenings();
    const refused = await press("tess", later("cora", true));
    assert.equal(refused.status, 403);
    assert.ok(refused.body.marker.admins.includes("Zach Levin"));
    assert.deepEqual(refused.body, { error: adminFirstWords.adminFirstRefusal(refused.body.marker.admins), marker: { admins: refused.body.marker.admins } });
    assert.equal(allButOpenings(), before);
    assert.equal(world.mail.length, 0);
    assert.deepEqual(showings().map((row) => [row.actorUid, row.subjectUids, row.where]), [["tess", ["cora"], "refused"]]);
  });

  test("an admin is never asked: the place is given", async () => {
    fresh();
    world.db.seed("memberConductFlags/cora", deprioritised("cora"));
    const done = await press("zach", later("cora", true));
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.deepEqual(showings(), []);
  });

  test("a press answered with a question or another refusal is answered exactly as for anybody, and nothing is recorded", async () => {
    fresh();
    world.db.seed("memberConductFlags/cora", deprioritised("cora"));
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.places`]: 1 });
    const ask = async (uid, body) => (await press("tess", { uid, ...body })).body;
    for (const body of [
      { groupId: null, email: false },
      { groupId: "no-such-group", email: false, warningsSeen: ["places"] },
      { groupId: GROUP_B, email: true, warningsSeen: [] },
      { groupId: GROUP_B, email: false, warningsSeen: ["places"] },
    ]) {
      const forCora = await ask("cora", body);
      const forIns = await ask("ines", body);
      if (body.groupId === GROUP_B && !body.email) {
        // The one press that would give the place: Ines is added, Cora is refused.
        assert.equal(forIns.ok, true);
        assert.equal(forCora.marker !== undefined, true);
        continue;
      }
      assert.deepEqual(JSON.parse(JSON.stringify(forCora).replaceAll("Cora", "X")), JSON.parse(JSON.stringify(forIns).replaceAll("Ines", "X")), JSON.stringify(body));
    }
    assert.deepEqual(showings().map((row) => row.subjectUids), [["cora"]], "only the press that would have given the place");
  });

  test("finding them answers exactly as for anybody", async () => {
    fresh();
    const plain = await w.call("tess", R.find.GET, P(), { query: "?q=cora" });
    world.db.seed("memberConductFlags/cora", deprioritised("cora"));
    const marked = await w.call("tess", R.find.GET, P(), { query: "?q=cora" });
    assert.deepEqual(marked, plain);
    assert.deepEqual(showings(), []);
  });

  test("the add's writer asks the marker last, inside its transaction, after every refusal and question and before any write", () => {
    const code = stripSource(readFileSync(join(ROOT, "src/lib/applications/intakes/byHand/add.ts"), "utf8"));
    const tx = code.indexOf("runTransaction(");
    const asks = code.indexOf("if (await waitsForAnAdmin(db, tx, actor, access, uid)) return WAITS_FOR_AN_ADMIN;");
    const lastQuestion = code.indexOf("if (unseen.length > 0) return");
    const firstWrite = code.search(/\b(?:approveWaiting|tx\.(?:set|create|update|delete))\(/);
    assert.ok(tx > -1 && asks > lastQuestion && lastQuestion > tx && firstWrite > asks, "the order");
    assert.equal(code.split("waitsForAnAdmin(").length - 1, 1);
    assert.ok(code.includes("if (outcome === WAITS_FOR_AN_ADMIN) return refuseForAnAdmin(db, actor, uid);"), "answered through the refusal that records the showing");
  });
});

// ---------------------------------------------------------------------------
// 7. Finding an account
// ---------------------------------------------------------------------------

const find = (who, q, options = {}) => w.call(who, R.find.GET, options.params ?? P(), { query: `?q=${encodeURIComponent(q)}`, viewAs: options.viewAs ?? false });

describe("7. finding an account, for an admin and the intake's lead alone", () => {
  test("by any part of a name, or one whole address: uid, name, initials and one line, nothing else", async () => {
    fresh();
    for (const who of ["tess", "zach"]) {
      const byName = await find(who, "NES carv");
      assert.deepEqual([byName.status, byName.body], [200, { found: [{ uid: "ines", name: "Ines Carvalho", initials: "IC", line: words.FOUND_LINE.free }] }], who);
      const byAddress = await find(who, "Ines@Example.com");
      assert.deepEqual(byAddress.body, byName.body, who);
      for (const each of byName.body.found) assert.deepEqual(Object.keys(each).sort(), ["initials", "line", "name", "uid"]);
    }
  });

  test("each card's line: on the course, applied, waiting; refused accounts and the caller are not listed; at most eight", async () => {
    fresh();
    for (let n = 1; n <= 10; n += 1) world.db.seed(`users/quinn${n}`, userDoc(session(`quinn${n}`, "member", false, `Quinn Number${n}`)));
    const line = async (q) => (await find("tess", q)).body.found.map((each) => [each.uid, each.line]);
    assert.deepEqual(await line("amara"), [["amara", words.FOUND_LINE.here]]);
    assert.deepEqual(await line("bea"), [["bea", words.FOUND_LINE.applied]]);
    assert.deepEqual(await line("pat nolan"), [["pat", words.FOUND_LINE.waiting]]);
    assert.deepEqual(await line("rex"), []);
    assert.deepEqual(await line("tess"), []);
    assert.equal((await find("tess", "quinn")).body.found.length, 8);
  });

  test("each card's line says what the add will do, from the one function the add refuses through, and the add refuses each in the same words", async () => {
    const invitation = (reply) =>
      sentApp("cora", INTAKE, {
        via: "invitation", stage: "started", sentAt: null, answers: {},
        result: { ...PLACE, outcome: "invitation" }, reply: reply ? { answer: reply, at: at("2027-01-31T10:00:00Z"), reason: "" } : null,
      });
    const cases = [
      ["a started, unsent application", { [appPath("cora")]: { ...sentApp("cora"), stage: "started", sentAt: null } }, "started", words.hasStarted("Cora")],
      ["a place given back", { [appPath("cora")]: { ...heldPlace("cora"), reply: { answer: "cannot", at: at("2027-01-31T10:00:00Z"), reason: "" } } }, "gave-up", words.gaveItUp("Cora")],
      ["an invitation declined", { [appPath("cora")]: invitation("declined") }, "gave-up", words.gaveItUp("Cora")],
      ["an invitation not answered", { [appPath("cora")]: invitation(null) }, "invited", words.isInvited("Cora")],
      ["a seat on the run they left", { [seatPath("cora")]: seat("cora", null, SPRING, { status: "withdrawn" }) }, "ended", words.placeEndedHere("Cora")],
      ["a seat in a group on the run, with no record", { [seatPath("cora")]: seat("cora", GROUP_A) }, "here", words.alreadyHere("Cora")],
      [
        "an accepted row on the run, with no record and no seat",
        { [rowPath("cora")]: { runId: SPRING, courseId: "agi-strategy__c0urse01", uid: "cora", displayName: "Cora Hale", status: "accepted", fromForm: null } },
        "here",
        words.alreadyHere("Cora"),
      ],
      [
        "an accepted row this intake's hand-over wrote, with no record and no seat",
        { [rowPath("cora")]: { runId: SPRING, courseId: "agi-strategy__c0urse01", uid: "cora", displayName: "Cora Hale", status: "accepted", fromForm: { roundId: TERM, programmeId: INTAKE } } },
        "here",
        words.alreadyHere("Cora"),
      ],
    ];
    for (const [what, docs, state, refusal] of cases) {
      for (const who of ["tess", "zach"]) {
        fresh();
        for (const [path, doc] of Object.entries(docs)) world.db.seed(path, doc);
        const found = await find(who, "cora hale");
        assert.deepEqual(found.body.found.map((each) => each.line), [words.FOUND_LINE[state]], `${who}: ${what}`);
        const before = everything();
        const refused = await press(who, later("cora", true));
        assert.deepEqual([refused.status, refused.body.error], [409, refusal], `${who}: ${what}`);
        assert.equal(everything(), before, `${who}: ${what} wrote something`);
        assert.equal(world.mail.length, 0);
      }
    }
  });

  test("a waiting account whose university email is not confirmed, and a facilitator of a group here: the card says the add's own sentence, and the add does it", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      // Wen waits for approval with the university address not confirmed: the add refuses, in the words the card says.
      const wen = await find(who, "wen zhao");
      assert.deepEqual(wen.body.found.map((each) => each.line), [words.waitingUnconfirmed("Wen")], who);
      let before = everything();
      const refused = await press(who, later("wen"));
      assert.deepEqual([refused.status, refused.body.error], [409, words.waitingUnconfirmed("Wen")], who);
      assert.equal(everything(), before, `${who}: wrote something for Wen`);
      // Pat waits too, the address confirmed: the add approves them, and the card says only that they wait.
      assert.deepEqual((await find(who, "pat nolan")).body.found.map((each) => each.line), [words.FOUND_LINE.waiting], who);
      // Rahul facilitates Group A here: a group is refused, Place later gives the place, as the card says.
      world.db.seed(seatPath("rahul"), seat("rahul", GROUP_A, SPRING, { role: "facilitator", allocatedEmailAt: null }));
      const rahul = await find(who, "rahul mehta");
      assert.deepEqual(rahul.body.found.map((each) => each.line), [words.facilitatesHere("Rahul")], who);
      before = everything();
      const grouped = await press(who, { uid: "rahul", groupId: GROUP_B, email: false });
      assert.deepEqual([grouped.status, grouped.body.error], [409, words.facilitatesHere("Rahul")], who);
      assert.equal(everything(), before, `${who}: wrote something for a group`);
      const placed = await press(who, later("rahul"));
      assert.equal(placed.status, 200, `${who}: ${JSON.stringify(placed.body)}`);
      assert.equal(read(appPath("rahul")).via, "hand");
      assert.equal(read(seatPath("rahul")).role, "facilitator", "their own seat is left as it is");
      assert.deepEqual((await find(who, "rahul mehta")).body.found.map((each) => each.line), [words.FOUND_LINE.here], `${who}: on the course now`);
      assert.equal(world.mail.length, 0);
    }
  });

  test("one letter, a broken address and nothing typed are refused; everybody else is told Not found; signed out 401", async () => {
    fresh();
    for (const q of ["a", "", "not@an", "x@"]) assert.equal((await find("tess", q)).status, 400, q);
    for (const who of ["nadia", "lloyd", "rahul", "bea", "yusuf"]) assert.deepEqual([(await find(who, "ines")).status, (await find(who, "ines")).body], [404, { error: "Not found" }], who);
    assert.equal((await find(null, "ines")).status, 401);
    assert.equal((await find("tess", "ines", { viewAs: true })).status, 404, "a view-as session");
    for (const who of ["claudia", "zach"]) assert.equal((await find(who, "ines", { params: P(AGI, ROUND) })).status, 404, `${who} on a combined form`);
    assert.equal(findLib.initialsOf("Priya Shah (Pri)"), "PS");
  });
});

// ---------------------------------------------------------------------------
// 8. The link to join first
// ---------------------------------------------------------------------------

const link = (who, email, options = {}) => w.call(who, R.link.POST, options.params ?? P(), { body: { email }, viewAs: options.viewAs ?? false });
const NEW_ADDRESS = "new.person@students.example.com";

describe("8. \"No account? Send them a link to join first\"", () => {
  test("the email, exactly, to the one address typed; nothing is stored about them", async () => {
    fresh();
    const before = everything();
    const sent = await link("tess", "  New.Person@Students.Example.com ");
    assert.deepEqual([sent.status, sent.body], [200, { ok: true, said: words.linkSent(NEW_ADDRESS) }]);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 1);
    const [mail] = world.mail;
    assert.deepEqual([mail.to, mail.subject, mail.kind, mail.referenceId], [NEW_ADDRESS, "Join NAISI", "course-join-link", `${TERM}__${INTAKE}`]);
    const text = await emailText(mail);
    const parts = [
      "Hi, Tess at NAISI would like to add you to AGI Strategy Fellowship. You’ll need an account first: it takes a few minutes and asks for your university email.",
      "Make an account",
      "If you weren’t expecting this, you can ignore it.",
    ];
    const where = parts.map((part) => text.indexOf(part));
    assert.ok(where.every((at, i) => at > -1 && (i === 0 || at > where[i - 1])), text);
    assert.ok((await render(mail.react)).includes(`href="${SITE}/register"`));
  });

  test("at most one to one address for one course a London day, read from the email log", async () => {
    fresh();
    const row = (over) => ({ kind: "course-join-link", to: NEW_ADDRESS, referenceId: `${TERM}__${INTAKE}`, sentAt: at("2027-02-01T09:00:00Z"), ...over });
    world.db.seed("emailSends/sent-today", row({}));
    const refused = await link("zach", NEW_ADDRESS);
    assert.deepEqual([refused.status, refused.body.error], [409, words.ALREADY_LINKED_TODAY]);
    assert.equal(world.mail.length, 0);
    fresh();
    world.db.seed("emailSends/yesterday", row({ sentAt: at("2027-01-31T09:00:00Z") }));
    world.db.seed("emailSends/other-course", row({ referenceId: `${TERM}__${INTAKE_TWO}` }));
    assert.equal((await link("zach", NEW_ADDRESS)).status, 200);
  });

  test("an address that is not one is refused; everybody else is told Not found", async () => {
    fresh();
    for (const typed of ["not an address", "x@y", ""]) assert.equal((await link("tess", typed)).status, 400, typed);
    for (const who of ["nadia", "lloyd", "rahul", "bea"]) assert.equal((await link(who, NEW_ADDRESS)).status, 404, who);
    assert.equal((await link(null, NEW_ADDRESS)).status, 401);
    assert.equal((await link("tess", NEW_ADDRESS, { viewAs: true })).status, 403);
    assert.equal((await link("zach", NEW_ADDRESS, { params: P(AGI, ROUND) })).status, 404);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 9. Taken off and put back; placing them
// ---------------------------------------------------------------------------

describe("9. somebody added by hand is taken off, put back and placed as anybody is", () => {
  test("taken off: the place ends on their record and their page says so; put back: it is theirs again", async () => {
    fresh();
    assert.equal((await press("tess", { uid: "ines", groupId: GROUP_B, email: false })).status, 200);
    const asked = await w.call("tess", R.remove.POST, { runId: SPRING, uid: "ines" }, { body: { preview: true }, course: true });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    const off = await w.call("tess", R.remove.POST, { runId: SPRING, uid: "ines" }, {
      body: { emails: asked.body.preview.emails, how: "taken-off", reason: "Agreed in week 1 that another term suits better.", survey: false },
      course: true,
    });
    assert.equal(off.status, 200, JSON.stringify(off.body));
    assert.deepEqual([read(appPath("ines")).via, read(appPath("ines")).placeEnded.how, read(appPath("ines")).placeEnded.byUid], ["hand", "taken-off", "tess"]);
    let page = await mine.loadOwnApplicationPage(world.db, applicantOf("ines"), TERM, INTAKE, NOW);
    assert.equal(page.outcome.ended, "Your place on AGI Strategy has ended.");
    const drawn = await w.draw(OwnPage, "ines", { roundId: TERM, intakeId: INTAKE });
    assert.ok(drawn.text.includes("Your place on AGI Strategy has ended."));
    assert.ok(!drawn.text.includes("I can’t make it"));
    // Added again by hand: refused while the place has ended.
    assert.deepEqual([(await press("tess", later("ines"))).status, (await press("tess", later("ines"))).body.error], [409, words.placeEndedHere("Ines")]);
    const back = await w.call("tess", R.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "ines", groupId: GROUP_B }] }, course: true });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(back.body.placed, 1, JSON.stringify(back.body));
    assert.equal("placeEnded" in read(appPath("ines")), false);
    page = await mine.loadOwnApplicationPage(world.db, applicantOf("ines"), TERM, INTAKE, NOW);
    assert.equal(page.outcome.ended, null);
    assert.equal(page.outcome.kind, "hand");
  });

  test("the placing board and When people are free: not placed, with no week and no campuses on file", async () => {
    fresh();
    await world.db.collection("availability").doc("ines").delete();
    assert.equal((await press("tess", later("ines"))).status, 200);
    const reading = await whenFree.readPlacingWeeks(world.db, as("tess"), TERM, INTAKE, NOW);
    const person = reading.reading.people.find((each) => each.uid === "ines");
    assert.deepEqual(
      [person.status, person.group, person.campuses, person.confirmedAt, person.offerUnanswered, person.week.kind],
      ["coming", null, { mainCampus: null, weekdayCampuses: null, weekendCampuses: null }, null, false, "not-on-file"],
    );
    const view = await whenFreeView.loadWhenFreeView(world.db, as("tess"), TERM, INTAKE, NOW);
    const row = view.view.rows.find((each) => each.uid === "ines");
    assert.deepEqual([row.mainCampus, row.canMake, row.group, row.placed, row.confirmed], ["Not said", "No availability given", "Not placed", false, null]);
    const board = await placingLoad.loadPlacingBoard(world.db, as("tess"), TERM, INTAKE, "all", NOW);
    const card = board.view.people.ines;
    assert.deepEqual([card.where, card.groupId, card.heldBack, card.confirmed], ["Not placed", null, false, "Not confirmed since their place was offered."]);
  });
});

// ---------------------------------------------------------------------------
// 10. The dialog
// ---------------------------------------------------------------------------

describe("10. the dialog \"Add somebody\"", () => {
  test("the People tab of an intake offers it to its lead and an admin, with the groups as the placing board says them", async () => {
    fresh();
    omarInGroupB();
    for (const who of ["tess", "zach"]) {
      const drawn = await w.draw(PeoplePage, who, P());
      assert.match(drawn.html, /<button[^>]*><span>Add somebody<\/span><\/button>/, who);
      const dialog = (function find(node) {
        if (!node || typeof node !== "object") return null;
        if (Array.isArray(node)) return node.map(find).find(Boolean) ?? null;
        if (node.props && Array.isArray(node.props.groups) && "groupsOut" in node.props) return node.props;
        return find(node.props?.children);
      })(drawn.element);
      // CHANGED ON PURPOSE (December 2026): places left are 12 less the people who hold a place in the group.
      // Group A: Amara (Rahul facilitates holding none); Group B: Omar (Sofia likewise). Each facilitator was counted before.
      assert.deepEqual(dialog.groups.map((group) => group.label), ["Group A · Mondays 6pm to 7:30pm · 11 places left", "Group B · Wednesdays 6pm to 8pm · 11 places left"]);
      assert.equal(dialog.groupsOut, false);
    }
  });

  test("its presses send what the routes read, and nothing else", () => {
    const code = readFileSync(join(ROOT, "src/features/applications/people/AddSomebody.tsx"), "utf8");
    assert.match(code, /body: JSON\.stringify\(\{ uid: chosen\.uid, groupId: placing, email, warningsSeen \}\)/);
    assert.match(code, /body: JSON\.stringify\(\{ email: address \}\)/);
    assert.match(code, /`\$\{api\(termId, intakeId, "find"\)\}\?q=\$\{encodeURIComponent\(typed\)\}`/);
    for (const word of ["ADD_SOMEBODY", "WHO", "NO_ACCOUNT", "SEND_A_LINK_FIRST", "THEYLL_BE_A", "PARTICIPANT", "PARTICIPANT_LINE", "GROUP", "CHOOSE_NOW", "PLACE_LATER", "ADD_WITHOUT_EMAILING", "addAndEmail("]) {
      assert.ok(code.includes(`W.${word}`), word);
    }
    assert.deepEqual(
      [words.ADD_SOMEBODY, words.WHO, words.NO_ACCOUNT, words.SEND_A_LINK_FIRST, words.THEYLL_BE_A, words.PARTICIPANT, words.PARTICIPANT_LINE, words.GROUP, words.CHOOSE_NOW, words.PLACE_LATER, words.ADD_WITHOUT_EMAILING, words.addAndEmail("Ines")],
      ["Add somebody", "Who", "No account?", "Send them a link to join first", "They’ll be a", "Participant", "Holds a place on the course", "Group", "Choose now", "Place later", "Add without emailing", "Add and email Ines"],
    );
    assert.equal(words.FOUND_LINE.free, "Has an account. Not on this course yet.");
  });

  test("the dialog remembers every yes: each press after one sends every kind said yes to in the dialog", () => {
    const code = readFileSync(join(ROOT, "src/features/applications/people/AddSomebody.tsx"), "utf8");
    assert.match(code, /async function add\(email: boolean, warningsSeen: string\[\] = yeses\)/, "every press sends the yeses so far");
    assert.ok(code.includes("const all = [...new Set([...yeses, ...question.warnings.map((warning) => warning.kind)])];"), "a yes is added to the ones before it");
    assert.ok(code.includes("setYeses(all);") && code.includes("void add(question.email, all);"));
  });

  test("a new warning appearing between two presses is asked once, and the press that says yes to both then goes", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.places`]: 1 });
    // CHANGED ON PURPOSE (December 2026): Group B is for 1 from the start, and Sofia, who facilitates it holding
    // no place, does not fill it, so the first press is asked about the course's places alone.
    world.db.poke(`courseGroups/${GROUP_B}`, { capacity: 1 });
    const before = everything();
    const first = await press("tess", { uid: "ines", groupId: GROUP_B, email: false });
    assert.deepEqual([first.status, first.body.warnings.map((warning) => warning.kind)], [409, ["places"]]);
    assert.equal(everything(), before);
    // Somebody else's press fills the group meanwhile, placing Omar there: a second warning appears.
    omarInGroupB();
    const second = await press("tess", { uid: "ines", groupId: GROUP_B, email: false, warningsSeen: ["places"] });
    assert.deepEqual([second.status, second.body.warnings.map((warning) => warning.kind)], [409, ["size"]], "only the new one is asked");
    const third = await press("tess", { uid: "ines", groupId: GROUP_B, email: false, warningsSeen: ["places", "size"] });
    assert.equal(third.status, 200, JSON.stringify(third.body));
  });

  test("a combined form's People tab offers nothing of it, and Autumn's programme answers every route Not found", async () => {
    fresh();
    for (const who of ["claudia", "zach"]) {
      const drawn = await w.draw(PeoplePage, who, P(AGI, ROUND));
      assert.doesNotMatch(drawn.html, /Add somebody/, who);
      const before = everything();
      assert.equal((await press(who, later("ines"), { params: P(AGI, ROUND) })).status, 404);
      assert.equal(everything(), before);
    }
  });
});

// ---------------------------------------------------------------------------
// 11. The page that asks when they are free
// ---------------------------------------------------------------------------

const FREE = `/applications/${TERM}/${INTAKE}/free`;
const free = (uid = "ines") => freePageLib.loadFreeConfirmPage(world.db, uid, TERM, INTAKE, new Date());
/** Tuesday and Thursday evenings, on the form's own grid. */
const PAINTED = week({ 2: [["18:00", "20:00"]], 4: [["18:00", "20:00"]] }).days;

describe("11. somebody added by hand is asked when they are free, and the page that asks them opens", () => {
  test("Place later with nothing on file: the page opens blank; a week and campuses are saved from blank and read back, and staff see them", async () => {
    fresh();
    await world.db.collection("availability").doc("ines").delete();
    assert.equal((await press("tess", later("ines"))).status, 200);
    const blank = await free();
    assert.equal(blank.state, "page", "the page opens: the place asks for no answer");
    assert.deepEqual([blank.campuses, blank.applicationWeek, blank.confirmedOn], [{ mainCampus: null, weekdayCampuses: null, weekendCampuses: null }, null, null]);
    assert.ok(blank.usual.every((day) => /^0+$/.test(day)), "nothing on file: no time marked");
    const drawn = await w.draw(FreePage, "ines", { roundId: TERM, intakeId: INTAKE });
    // CHANGED ON PURPOSE: with no times on file the page asks when they are free, never whether it is "still" so.
    assert.ok(drawn.text.includes(freeWords.FREE_CONFIRM_TITLE_NO_TIMES), drawn.text);
    assert.ok(!drawn.text.includes(freeWords.FREE_CONFIRM_TITLE), drawn.text);
    assert.ok(!drawn.text.includes(applyWords.NOT_HERE_TITLE));
    assert.equal(drawn.wrote, false, "opening it writes nothing");

    // Saved from blank, an hour later, into their own record (`availability/{uid}`), through their own route.
    w.at(new Date(NOW.getTime() + 60 * 60 * 1000));
    const saved = await w.call("ines", R.usualRight.POST, {}, {
      body: { usual: blank.usual, days: PAINTED, campus: "jubilee", weekdayCampuses: ["university-park"], weekendCampuses: [] },
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const again = await free();
    assert.deepEqual([again.usual, again.campuses], [PAINTED, { mainCampus: "jubilee", weekdayCampuses: ["university-park"], weekendCampuses: [] }]);
    assert.ok(again.confirmedOn, "said right after the place was given");
    assert.ok((await w.draw(FreePage, "ines", { roundId: TERM, intakeId: INTAKE })).text.includes(freeWords.FREE_CONFIRM_TITLE), "times on file now");

    // Staff then read what they said.
    const reading = await whenFree.readPlacingWeeks(world.db, as("tess"), TERM, INTAKE, new Date());
    const person = reading.reading.people.find((each) => each.uid === "ines");
    assert.equal(person.campuses.mainCampus, "jubilee");
    assert.ok(person.confirmedAt, "confirmed, for staff too");
    const view = await whenFreeView.loadWhenFreeView(world.db, as("tess"), TERM, INTAKE, new Date());
    const row = view.view.rows.find((each) => each.uid === "ines");
    assert.equal(row.mainCampus, "Jubilee");
    assert.notEqual(row.canMake, "No availability given");
  });

  test("\"Ask N people\" reaches them, and the button in that email opens the page", async () => {
    fresh();
    await world.db.collection("availability").doc("ines").delete();
    assert.equal((await press("tess", later("ines"))).status, 200);
    world.mail.length = 0;
    assert.equal((await w.call("tess", R.askTest.POST, P(), {})).status, 200, "the test comes first");
    world.mail.length = 0;
    const asked = await w.call("tess", R.ask.POST, P(), { body: { emails: 1 } });
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    assert.deepEqual(world.mail.map((mail) => mail.to), ["ines@example.com"], "Amara was told her group: only Ines is asked");
    const html = await render(world.mail[0].react);
    assert.ok(html.includes(`href="${SITE}${FREE}"`), "the email's button is the page");
    assert.equal((await free()).state, "page", "and that page opens for them");
  });

  // -------------------------------------------------------------------------
  // The email's two versions, chosen by whether the person has times on file.
  // -------------------------------------------------------------------------

  const WITH_TIMES =
    "Hi Cora, we’re about to put people into groups for AGI Strategy. Please check that the times you gave us are still right, and tell us which campuses you can get to. It takes a minute. We’ll place you by Fri 5 Feb.";
  const WITHOUT_TIMES =
    "Hi Ines, we’re about to put people into groups for AGI Strategy. Please tell us when you’re free and which campuses you can get to. It takes a minute. We’ll place you by Fri 5 Feb.";
  /** Cora's saved week, Tuesday and Thursday evenings, not yet said to be right. */
  function coraHasTimes() {
    const { days, ...grid } = week({ 2: [["18:00", "20:00"]], 4: [["18:00", "20:00"]] });
    world.db.seed("availability/cora", { grid, usualWeek: { ...grid, days }, weeks: {}, mainCampus: "jubilee", weekdayCampuses: null, weekendCampuses: null });
  }

  test("the two versions' words, letter for letter: the approved email for somebody with times on file, and the approved one for somebody without", () => {
    const values = { firstName: "Ines", courseName: "AGI Strategy", day: "Fri 5 Feb", link: "https://naisi.invalid/free" };
    assert.deepEqual(askEmailLib.freeAskEmail({ ...values, firstName: "Cora", timesOnFile: true }), {
      subject: "Two quick things before we place you in a group",
      greeting: "",
      paragraphs: [WITH_TIMES],
      button: { label: "Check my times and campuses", href: "https://naisi.invalid/free" },
      signOff: { name: "NAISI", role: "" },
    });
    assert.deepEqual(askEmailLib.freeAskEmail({ ...values, timesOnFile: false }), {
      subject: "Two quick things before we place you in a group",
      greeting: "",
      paragraphs: [WITHOUT_TIMES],
      button: { label: "Add my times and campuses", href: "https://naisi.invalid/free" },
      signOff: { name: "NAISI", role: "" },
    });
    assert.equal(freeWords.FREE_CONFIRM_TITLE, "Is this still when you’re free?");
    assert.equal(freeWords.FREE_CONFIRM_TITLE_NO_TIMES, "When are you free?");
  });

  test("one press reaches somebody with times on file and somebody without, each with their own version; the page each opens is titled for them", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      // Ines has nothing marked (a campus only); Cora has a week on file. Both are given a place by hand, Place later.
      coraHasTimes();
      assert.equal((await press("tess", later("ines"))).status, 200);
      assert.equal((await press("tess", later("cora"))).status, 200);
      assert.equal((await w.call(who, R.askTest.POST, P(), {})).status, 200, `${who}: the test comes first`);
      world.mail.length = 0;
      const asked = await w.call(who, R.ask.POST, P(), { body: { emails: 2 } });
      assert.equal(asked.status, 200, `${who}: ${JSON.stringify(asked.body)}`);
      const byTo = new Map(world.mail.map((mail) => [mail.to, mail]));
      assert.deepEqual([...byTo.keys()].sort(), ["cora@example.com", "ines@example.com"], who);
      const said = async (to) => textOf(await render(byTo.get(to).react));
      const cora = await said("cora@example.com");
      const ines = await said("ines@example.com");
      assert.ok(cora.includes(WITH_TIMES) && cora.includes("Check my times and campuses"), `${who}: ${cora}`);
      assert.ok(ines.includes(WITHOUT_TIMES) && ines.includes("Add my times and campuses"), `${who}: ${ines}`);
      assert.ok(!ines.includes("the times you gave us") && !cora.includes("Add my times"), who);
      for (const mail of world.mail) assert.equal(mail.subject, "Two quick things before we place you in a group");
      // The page each button opens: its title asks the same question of the week it draws.
      const coraPage = await w.draw(FreePage, "cora", { roundId: TERM, intakeId: INTAKE });
      const inesPage = await w.draw(FreePage, "ines", { roundId: TERM, intakeId: INTAKE });
      assert.ok(coraPage.text.includes(freeWords.FREE_CONFIRM_TITLE) && !coraPage.text.includes(freeWords.FREE_CONFIRM_TITLE_NO_TIMES), who);
      assert.ok(inesPage.text.includes(freeWords.FREE_CONFIRM_TITLE_NO_TIMES) && !inesPage.text.includes(freeWords.FREE_CONFIRM_TITLE), who);
      assert.deepEqual(
        [timesLib.hasTimesOnFile((await free("cora")).usual), timesLib.hasTimesOnFile((await free("ines")).usual)],
        [true, false],
        `${who}: the question the email asked, asked of the week each page draws`,
      );
    }
  });

  test("by the week on file alone, never by how the place came: somebody who applied and has no week saved gets the version without times", async () => {
    fresh();
    // Amara applied and holds a place; she has no saved week. Untold of her group, she is asked as anybody is.
    world.db.poke(seatPath("amara"), { allocatedEmailAt: null, groupId: null });
    world.db.poke(`courseGroups/${GROUP_A}`, { memberCount: 0 });
    assert.equal((await w.call("tess", R.askTest.POST, P(), {})).status, 200);
    world.mail.length = 0;
    assert.equal((await w.call("tess", R.ask.POST, P(), { body: { emails: 1 } })).status, 200);
    assert.deepEqual(world.mail.map((mail) => mail.to), ["amara@example.com"]);
    assert.ok(textOf(await render(world.mail[0].react)).includes("Add my times and campuses"), "applied, and nothing on file: the version without times");
  });

  test("the test covers both versions: it sends both, marked; a test of the first version alone no longer counts, so neither version goes to anybody", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      coraHasTimes();
      assert.equal((await press("tess", later("ines"))).status, 200);
      assert.equal((await press("tess", later("cora"))).status, 200);
      // A test on record of the email as it was worded before it had a second version: the first alone.
      const firstAlone = createHash("sha256")
        .update(JSON.stringify(["free-confirm", askEmailLib.freeAskEmail({ ...askEmailLib.FREE_ASK_SAMPLE, timesOnFile: true })]), "utf8")
        .digest("hex");
      const settings = read(settingsPath(INTAKE));
      world.db.seed(settingsPath(INTAKE), { ...settings, emailTests: { ...settings.emailTests, "free-confirm": { byUid: "tess", at: NOW, wording: firstAlone, to: "me" } } });
      assert.notEqual(firstAlone, askTestLib.freeAskFingerprint(), "the fingerprint on record now is of both versions");
      world.mail.length = 0;
      const before = everything();
      const refused = await w.call(who, R.ask.POST, P(), { body: { emails: 2 } });
      assert.deepEqual([refused.status, refused.body.error], [409, decideModel.testFirst("“Two quick things before we place you in a group”")], who);
      assert.equal(world.mail.length, 0, `${who}: nobody is emailed while only the first version has been tested`);
      assert.equal(everything(), before, who);
      // The test sends both, each marked, to the presser alone, and records the fingerprint of both.
      const tested = await w.call(who, R.askTest.POST, P(), {});
      assert.equal(tested.status, 200, JSON.stringify(tested.body));
      assert.deepEqual(world.mail.map((mail) => [mail.to, mail.subject, mail.kind]), [
        [`${who}@example.com`, "[Test] Two quick things before we place you in a group", "application-test"],
        [`${who}@example.com`, "[Test] Two quick things before we place you in a group", "application-test"],
      ]);
      const [first, second] = await Promise.all(world.mail.map(async (mail) => textOf(await render(mail.react))));
      assert.ok(first.includes("Please check that the times you gave us are still right") && first.includes("Check my times and campuses"), first);
      assert.ok(second.includes("Please tell us when you’re free and which campuses you can get to.") && second.includes("Add my times and campuses"), second);
      assert.equal(read(settingsPath(INTAKE)).emailTests["free-confirm"].wording, askTestLib.freeAskFingerprint());
      world.mail.length = 0;
      assert.equal((await w.call(who, R.ask.POST, P(), { body: { emails: 2 } })).status, 200, who);
      assert.equal(world.mail.length, 2);
    }
  });

  test("after the test, staff are told it went as two emails and which is which, in the form the other two-email tests are said in", async () => {
    fresh();
    const tested = await w.call("tess", R.askTest.POST, P(), {});
    assert.equal(tested.status, 200, JSON.stringify(tested.body));
    assert.equal(
      whenFreeWords.askTestSentWords(tested.body.sentTo),
      "Test sent to tess@example.com, as two emails: one for somebody with times on file, and one for somebody without. Nobody else was emailed.",
    );
    // The order the sentence names them in is the order they went in.
    const [first, second] = await Promise.all(world.mail.map(async (mail) => textOf(await render(mail.react))));
    assert.ok(first.includes("Check my times and campuses") && second.includes("Add my times and campuses"));
    // The tab that presses it says that sentence; the placing board's test of its one email keeps its own.
    const tab = stripSource(readFileSync(join(ROOT, "src/features/applications/groups/WhenPeopleFree.tsx"), "utf8"));
    assert.match(tab, /setTestNote\(askTestSentWords\(/);
    assert.doesNotMatch(tab, /\btestSentWords\(/);
    // The board's ask is its own control, drawn by the board's panel and by Suggest groups (`AskElsewhere.tsx`).
    const board = stripSource(readFileSync(join(ROOT, "src/features/applications/groups/AskElsewhere.tsx"), "utf8"));
    assert.match(board, /setNote\(testSentWords\(/);
    assert.equal(whenFreeWords.testSentWords("tess@example.com"), "Test sent to tess@example.com. Nobody else was emailed.");
  });

  test("a test whose second email did not go is not recorded, and the press stays refused", async () => {
    fresh();
    assert.equal((await press("tess", later("ines"))).status, 200);
    const settings = read(settingsPath(INTAKE));
    world.db.seed(settingsPath(INTAKE), { ...settings, emailTests: {} });
    let n = 0;
    world.mailFate = () => (++n === 2 ? "held" : "sent");
    const tested = await w.call("tess", R.askTest.POST, P(), {});
    world.mailFate = null;
    assert.equal(tested.status, 409, JSON.stringify(tested.body));
    assert.equal(read(settingsPath(INTAKE)).emailTests["free-confirm"], undefined, "nothing recorded");
    world.mail.length = 0;
    assert.equal((await w.call("tess", R.ask.POST, P(), { body: { emails: 1 } })).status, 409);
    assert.equal(world.mail.length, 0);
  });

  test("a combined form's programme: Ask N people and its test answer as before, Not found, emailing nobody", async () => {
    fresh();
    for (const who of ["claudia", "zach"]) {
      const before = everything();
      assert.equal((await w.call(who, R.ask.POST, P(AGI, ROUND), { body: { emails: 1 } })).status, 404, who);
      assert.equal((await w.call(who, R.askTest.POST, P(AGI, ROUND), {})).status, 404, who);
      assert.equal(everything(), before, who);
      assert.equal(world.mail.length, 0, who);
    }
  });

  test("\"I can't make it\" closes the place, and the page then answers as for anybody who gave a place back", async () => {
    fresh();
    assert.equal((await press("tess", later("ines"))).status, 200);
    const cannot = await w.call("ines", R.reply.POST, { roundId: TERM, intakeId: INTAKE }, { body: { answer: "cannot", reason: "" } });
    assert.equal(cannot.status, 200, JSON.stringify(cannot.body));
    assert.equal((await free()).state, "missing");
    const drawn = await w.draw(FreePage, "ines", { roundId: TERM, intakeId: INTAKE });
    assert.ok(drawn.text.includes(applyWords.NOT_HERE_TITLE), drawn.text);
    const reading = await whenFree.readPlacingWeeks(world.db, as("tess"), TERM, INTAKE, new Date());
    assert.equal(reading.reading.people.some((each) => each.uid === "ines"), false, "no longer asked when they are free");
  });
});

// ---------------------------------------------------------------------------
// 12. The intake's home
// ---------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
const homeOf = async (who = "tess") => (await homeLib.loadIntakeHome(world.db, as(who), TERM, INTAKE, new Date())).home;
const standingOf = () => standingLib.loadIntakeStanding(world.db, { round: { id: TERM } }, INTAKE, "lead", new Date());

/** The tabs across the intake's pages, drawn for `who`: the label of each tab, in order. */
async function tabsOf(who) {
  const drawn = await w.draw(({ params }) => TabsLayout({ children: null, params }), who, P());
  const base = `/admin/admissions/forms/${TERM}/programmes/${INTAKE}/`;
  return [...drawn.html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g)]
    .filter((match) => match[1].startsWith(base))
    .map((match) => match[1].slice(base.length));
}

describe("12. the intake's home: a place given by hand is no application started and no offer sent", () => {
  test("an intake not open yet stays Setting up, with its checklist, with one place given by hand and with several", async () => {
    fresh();
    // Nothing offered on this intake yet: Amara's place and Bea's application are taken away.
    await world.db.collection("intakeApplications").doc(`${TERM}__${INTAKE}__amara`).delete();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applications`]: "draft" });
    assert.equal((await homeOf()).stage, "setting-up");
    for (const [n, uid] of [[1, "ines"], [2, "cora"], [3, "pat"]]) {
      assert.equal((await press("tess", later(uid))).status, 200, uid);
      for (const who of ["tess", "zach"]) {
        const home = await homeOf(who);
        assert.equal(home.stage, "setting-up", `${who}, ${n} given by hand`);
        assert.equal(home.sentence.lead, "Setting up.");
        assert.ok(home.setUp, "its checklist is still drawn");
      }
      const standing = await standingOf();
      // CHANGED ON PURPOSE: a place given is one of the stage's facts now (it moves a course people join by invitation).
      assert.deepEqual([standing.facts.offerSent, standing.facts.placeGiven], [false, true], "no offer sent, a place given: the tabs still offer Groups");
      assert.equal((await places.readIntakePlaces(world.db, TERM, INTAKE)).held, n, "counted wherever places are counted");
    }
  });

  test("with only places given by hand and no group made, the tabs offer Groups, drawn, as the lead and as an admin", async () => {
    fresh();
    // Nothing offered and no group on the run: Groups is offered only once somebody holds a place to place.
    await world.db.collection("intakeApplications").doc(`${TERM}__${INTAKE}__amara`).delete();
    for (const id of [GROUP_A, GROUP_B]) await world.db.collection("courseGroups").doc(id).delete();
    await world.db.collection("courseEnrolments").doc(`${SPRING}__amara`).delete();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applications`]: "draft" });
    for (const who of ["tess", "zach"]) assert.ok(!(await tabsOf(who)).includes("groups"), `${who}: no Groups before anybody holds a place`);
    assert.equal((await press("tess", later("ines"))).status, 200);
    for (const who of ["tess", "zach"]) {
      const tabs = await tabsOf(who);
      assert.ok(tabs.includes("groups"), `${who}: ${tabs.join(", ")}`);
      assert.equal((await homeOf(who)).stage, "setting-up", `${who}: a course people apply to does not move on a place given by hand`);
    }
  });

  test("a course people join by invitation moves on to placing once a place is given by hand, as an invitation sent moves it", async () => {
    fresh();
    // Nobody invited and no group on the run yet: Amara's place, row and seat are taken away.
    await world.db.collection("intakeApplications").doc(`${TERM}__${INTAKE}__amara`).delete();
    for (const id of [GROUP_A, GROUP_B]) await world.db.collection("courseGroups").doc(id).delete();
    await world.db.collection("courseEnrolments").doc(`${SPRING}__amara`).delete();
    await world.db.collection("courseApplications").doc(`${SPRING}__amara`).delete();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.joinMode`]: "invitation" });
    for (const who of ["tess", "zach"]) {
      const home = await homeOf(who);
      assert.deepEqual([home.stage, home.sentence.lead], ["setting-up", "Setting up."], who);
      assert.ok(home.sentence.rest.endsWith("Nobody has been invited yet."), home.sentence.rest);
    }
    for (const [n, uid] of [[1, "ines"], [2, "cora"]]) {
      assert.equal((await press("tess", later(uid))).status, 200, uid);
      for (const who of ["tess", "zach"]) {
        const home = await homeOf(who);
        assert.equal(home.stage, "placing", `${who}, ${n} given by hand`);
        assert.equal(home.sentence.lead, n === 1 ? "1 person is coming." : `${n} people are coming.`, who);
        assert.ok(!home.sentence.rest.includes("Nobody has been invited yet."), home.sentence.rest);
      }
      const standing = await standingOf();
      assert.deepEqual([standing.facts.offerSent, standing.facts.placeGiven, standing.stage], [false, true, "placing"]);
    }
    for (const who of ["tess", "zach"]) assert.ok((await tabsOf(who)).includes("groups"), who);
  });

  test("an intake taking applications: the sentence never counts a place given by hand as somebody who has started, with one and with several", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, {
      [`programmes.${INTAKE}.applications`]: "open",
      [`programmes.${INTAKE}.opensAt`]: new Date(NOW.getTime() - DAY),
      [`programmes.${INTAKE}.applyBy`]: new Date(NOW.getTime() + 10 * DAY),
    });
    world.db.seed(appPath("cora"), { ...sentApp("cora"), stage: "started", sentAt: null });
    const SAID = "2 have been sent so far, and 1 more person has started.";
    let home = await homeOf();
    assert.equal(home.stage, "applying");
    assert.ok(home.sentence.rest.startsWith(SAID), home.sentence.rest);
    for (const uid of ["ines", "pat"]) {
      assert.equal((await press("zach", later(uid))).status, 200, uid);
      home = await homeOf();
      assert.equal(home.stage, "applying");
      assert.ok(home.sentence.rest.startsWith(SAID), `${uid}: ${home.sentence.rest}`);
    }
  });
});

// ---------------------------------------------------------------------------
// 13. The test to yourself, before either email goes from an intake
// ---------------------------------------------------------------------------

const untested = () => {
  const settings = read(settingsPath(INTAKE));
  const tests = { ...settings.emailTests };
  delete tests["added-by-hand"];
  delete tests["join-link"];
  world.db.seed(settingsPath(INTAKE), { ...settings, emailTests: tests });
};
const sendTest = (who, kind, options = {}) => w.call(who, R.test.POST, options.params ?? P(), { body: { kind }, viewAs: options.viewAs ?? false });
const FIRST = { tess: "Tess", zach: "Zach" };

describe("13. each email needs its test to yourself for this intake first, the mechanism every intake email is tested by", () => {
  for (const who of ["tess", "zach"]) {
    test(`${who}: "Add and email" is refused until "You have a place" is tested; the test is its two forms, to the caller alone; then it goes`, async () => {
      fresh();
      untested();
      const before = everything();
      const refused = await press(who, later("ines", true));
      assert.deepEqual([refused.status, refused.body.error], [409, words.testFirstFor("added")]);
      assert.equal(refused.body.error, decideModel.testFirst("“You have a place”"), "the sentence the mechanism already uses");
      assert.equal(everything(), before, "nothing written");
      assert.equal(world.mail.length, 0);
      // "Add without emailing" needs no test.
      assert.equal((await press(who, later("cora"))).status, 200);
      world.mail.length = 0;

      const went = await sendTest(who, "added");
      assert.equal(went.status, 200, JSON.stringify(went.body));
      assert.equal(went.body.said, words.testWent("added", `${who}@example.com`));
      assert.deepEqual(world.mail.map((mail) => [mail.to, mail.subject, mail.kind]), [
        [`${who}@example.com`, "[Test] You have a place on AGI Strategy Fellowship, Spring 2027", "application-test"],
        [`${who}@example.com`, "[Test] You have a place on AGI Strategy Fellowship, Spring 2027", "application-test"],
      ]);
      // Its own words exactly: the email's sentences, drawn with sample values where a person's own go.
      const forms = [
        { group: null, groupsBy: "Wed 9 Jan" },
        { group: { name: "Sample group", when: "Mondays at 6pm", campus: "Sample campus" }, groupsBy: null },
      ];
      for (const [at, form] of forms.entries()) {
        const text = await emailText(world.mail[at]);
        const paragraph = words.addedParagraph("Sample", { who: FIRST[who], courseName: "AGI Strategy Fellowship", week1: "Mon 14 Jan", ...form });
        assert.ok(text.includes(paragraph), text);
        assert.ok(text.includes(words.SEE_YOUR_PLACE));
      }
      // Recorded for this intake and this kind only.
      const tests = read(settingsPath(INTAKE)).emailTests;
      assert.deepEqual([tests["added-by-hand"].byUid, tests["added-by-hand"].wording, tests["added-by-hand"].to], [who, emailTestLib.byHandFingerprint("added"), "me"]);
      assert.equal(tests["join-link"], undefined, "the other email is not tested by it");
      assert.equal((read(settingsPath(INTAKE_TWO)).emailTests ?? {})["added-by-hand"], undefined, "nor is the term's other course");

      world.mail.length = 0;
      const done = await press(who, later("ines", true));
      assert.equal(done.status, 200, JSON.stringify(done.body));
      assert.deepEqual(world.mail.map((mail) => mail.to), ["ines@example.com"]);
    });

    test(`${who}: "Send them a link" is refused until "Join NAISI" is tested; the test is its words, to the caller alone; then it goes`, async () => {
      fresh();
      untested();
      const before = everything();
      const refused = await link(who, NEW_ADDRESS);
      assert.deepEqual([refused.status, refused.body.error], [409, words.testFirstFor("join-link")]);
      assert.equal(everything(), before);
      assert.equal(world.mail.length, 0);

      const went = await sendTest(who, "join-link");
      assert.equal(went.status, 200, JSON.stringify(went.body));
      assert.equal(went.body.said, words.testWent("join-link", `${who}@example.com`));
      assert.deepEqual(world.mail.map((mail) => [mail.to, mail.subject, mail.kind]), [[`${who}@example.com`, "[Test] Join NAISI", "application-test"]]);
      const text = await emailText(world.mail[0]);
      assert.ok(text.includes(words.joinFirstParagraph(FIRST[who], "AGI Strategy Fellowship")), text);
      assert.ok(text.includes(words.MAKE_AN_ACCOUNT) && text.includes(words.JOIN_IGNORE));
      const tests = read(settingsPath(INTAKE)).emailTests;
      assert.deepEqual([tests["join-link"].byUid, tests["join-link"].wording], [who, emailTestLib.byHandFingerprint("join-link")]);
      assert.equal(tests["added-by-hand"], undefined);

      world.mail.length = 0;
      assert.equal((await link(who, NEW_ADDRESS)).status, 200);
      assert.deepEqual(world.mail.map((mail) => mail.to), [NEW_ADDRESS]);
    });
  }

  test("a test whose words have changed since no longer counts", async () => {
    fresh();
    world.db.poke(settingsPath(INTAKE), { emailTests: { "added-by-hand": { ...tested("added"), wording: "words that were" }, "join-link": tested("join-link") } });
    const refused = await press("tess", later("ines", true));
    assert.deepEqual([refused.status, refused.body.error], [409, words.testFirstFor("added")]);
  });

  test("the test as everybody else: Not found for the other intake's lead, a reviewer, a facilitator and a member; signed out 401; view-as 403; a kind it does not know 400; a combined form 404", async () => {
    fresh();
    untested();
    const before = everything();
    for (const who of ["nadia", "lloyd", "rahul", "bea", "yusuf"]) {
      const refused = await sendTest(who, "added");
      assert.deepEqual([refused.status, refused.body.error], [404, "Not found"], who);
    }
    assert.equal((await sendTest(null, "added")).status, 401);
    assert.equal((await sendTest("tess", "added", { viewAs: true })).status, 403);
    assert.equal((await sendTest("tess", "something-else")).status, 400);
    for (const who of ["claudia", "zach"]) assert.equal((await sendTest(who, "added", { params: P(AGI, ROUND) })).status, 404, who);
    assert.equal(everything(), before, "nothing recorded");
    assert.equal(world.mail.length, 0, "nobody emailed");
  });

  test("the dialog offers each test as the decide dialogs do, and holds the email's button until it is on record", async () => {
    fresh();
    untested();
    const dialogOf = (element) =>
      (function find(node) {
        if (!node || typeof node !== "object") return null;
        if (Array.isArray(node)) return node.map(find).find(Boolean) ?? null;
        if (node.props && Array.isArray(node.props.groups) && "tested" in node.props) return node.props;
        return find(node.props?.children);
      })(element);
    for (const who of ["tess", "zach"]) {
      const drawn = await w.draw(PeoplePage, who, P());
      assert.deepEqual(dialogOf(drawn.element).tested, { added: false, joinLink: false }, who);
    }
    const code = readFileSync(join(ROOT, "src/features/applications/people/AddSomebody.tsx"), "utf8");
    assert.match(code, /body: JSON\.stringify\(\{ kind \}\)/);
    assert.ok(code.includes("disabled={busy || !chosen || (when === \"now\" && !groupId) || !tested.added}"), "Add and email waits for its test");
    assert.ok(code.includes("disabled={busy || !address.trim() || !tested.joinLink}"), "Send them a link waits for its test");
    for (const email of ["added", "join-link"]) {
      assert.ok(code.includes(`{W.testFirstFor("${email}")}`) && code.includes(`{W.sendMeTheTest("${email}")}`), `the dialog offers the ${email} test`);
    }
    assert.equal(words.sendMeTheTest("added"), "Send me the “You have a place” test");
    assert.equal(words.sendMeTheTest("join-link"), "Send me the “Join NAISI” test");
    fresh();
    const ready = await w.draw(PeoplePage, "tess", P());
    assert.deepEqual(dialogOf(ready.element).tested, { added: true, joinLink: true }, "tested: nothing to offer");
  });
});

// ---------------------------------------------------------------------------
// 14. The course's apply page
// ---------------------------------------------------------------------------

describe("14. the course's apply page, for somebody given a place by hand", () => {
  const PLACE_TITLE = "You have a place on AGI Strategy Fellowship, Spring 2027.";
  const OWN = `/applications/${encodeURIComponent(TERM)}/${encodeURIComponent(INTAKE)}`;
  const applyPage = (who) => w.draw(ApplyPage, who, { roundId: TERM, intakeId: INTAKE });
  /** The intake's entry on the term, changed as an admin's Settings would change it. */
  function setIntake(fields) {
    const path = `admissionRounds/${TERM}`;
    const term = read(path);
    world.db.seed(path, { ...term, programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], ...fields } } });
  }
  const NOT_ABOUT_AN_APPLICATION = [applyWords.SENT_ALREADY, applyWords.WHILE_WE_READ, applyWords.SEE_YOUR_APPLICATION];

  test("while the place holds: one card, the place as its email says it and \"See your place\" to their own page, and no other sentence; with and without a group, whatever the course takes now", async () => {
    fresh();
    assert.equal((await press("tess", later("ines"))).status, 200);
    assert.equal((await press("zach", { uid: "cora", groupId: GROUP_A, email: false })).status, 200);
    for (const [label, change] of [["taking applications", null], ["closed", { applications: "closed" }], ["a draft", { applications: "draft" }], ["by invitation", { joinMode: "invitation" }]]) {
      if (change) setIntake(change);
      for (const who of ["ines", "cora"]) {
        // What the page is handed: the place's one line and where it leads, nothing of the record.
        const view = await applyView.loadApplyPage(world.db, applicantOf(who), TERM, INTAKE, NOW);
        assert.deepEqual(view, { state: "place", title: PLACE_TITLE, href: OWN }, `${who}, ${label}`);
        const drawn = await applyPage(who);
        assert.equal(drawn.wrote, false, "opening the page writes nothing");
        assert.equal(drawn.text.replace(/\s+/g, " ").trim(), `${PLACE_TITLE} ${words.SEE_YOUR_PLACE}`, `${who}, ${label}: the title and the button, nothing else`);
        assert.deepEqual([...drawn.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), [OWN], `${who}, ${label}`);
        for (const line of NOT_ABOUT_AN_APPLICATION) assert.ok(!drawn.text.includes(line), `${who}, ${label}: ${line}`);
      }
    }
    // The words are the ones the place's email and their own list already say.
    assert.equal(PLACE_TITLE, `${words.addedSubject("AGI Strategy Fellowship", "Spring 2027")}.`);
    assert.equal((await mine.listOwnIntakeApplications(world.db, "ines", NOW))[0].placeLine, PLACE_TITLE);
  });

  test("once the place is given back or ended, a course not taking applications or a draft answers as for anybody with no application here", async () => {
    fresh();
    assert.equal((await press("tess", later("ines"))).status, 200);
    assert.equal((await press("tess", { uid: "cora", groupId: GROUP_B, email: false })).status, 200);
    // Ines gives it back; Cora is taken off.
    const cannot = await w.call("ines", R.reply.POST, { roundId: TERM, intakeId: INTAKE }, { body: { answer: "cannot", reason: "" } });
    assert.equal(cannot.status, 200, JSON.stringify(cannot.body));
    const asked = await w.call("tess", R.remove.POST, { runId: SPRING, uid: "cora" }, { body: { preview: true }, course: true });
    const off = await w.call("tess", R.remove.POST, { runId: SPRING, uid: "cora" }, {
      body: { emails: asked.body.preview.emails, how: "taken-off", reason: "Agreed in week 1 that another term suits better.", survey: false },
      course: true,
    });
    assert.equal(off.status, 200, JSON.stringify(off.body));
    assert.ok(read(appPath("cora")).placeEnded, "Cora's place has ended");
    // Pat has nothing on this course: what anybody with no application here is answered.
    for (const [label, change, state] of [["closed", { applications: "closed" }, "unavailable"], ["by invitation", { joinMode: "invitation", applications: "open" }, "unavailable"], ["a draft", { applications: "draft", joinMode: "form" }, "missing"]]) {
      setIntake(change);
      const nobody = await applyPage("pat");
      for (const who of ["ines", "cora"]) {
        const view = await applyView.loadApplyPage(world.db, applicantOf(who), TERM, INTAKE, NOW);
        assert.equal(view.state, state, `${who}, ${label}`);
        if (view.state === "unavailable") assert.deepEqual([view.started, view.sent, view.keptBack, view.confirm], [false, false, false, null], `${who}, ${label}`);
        const drawn = await applyPage(who);
        assert.equal(drawn.text, nobody.text, `${who}, ${label}: as for somebody with no application here`);
        for (const line of [...NOT_ABOUT_AN_APPLICATION, PLACE_TITLE, words.SEE_YOUR_PLACE]) assert.ok(!drawn.text.includes(line), `${who}, ${label}: ${line}`);
      }
    }
  });

  // CHANGED ON PURPOSE (the owner's answer of 30 Dec): a place given back, on a course taking applications, reads one
  // card titled with the sentence their own page says about it, and "See what’s running"; before, the card about an
  // application, which was true of none of it. Still never the form: the record at the address is theirs.
  test("once the place is given back, a course taking applications draws one card: the sentence their own page says, and \"See what’s running\"", async () => {
    fresh();
    assert.equal((await press("tess", later("ines"))).status, 200);
    assert.equal((await w.call("ines", R.reply.POST, { roundId: TERM, intakeId: INTAKE }, { body: { answer: "cannot", reason: "" } })).status, 200);
    const said = recordOf("ines").reply.at;
    const view = await applyView.loadApplyPage(world.db, applicantOf("ines"), TERM, INTAKE, NOW);
    assert.deepEqual(view, { state: "place-gone", placeEnded: null, course: "AGI Strategy", cannotOn: applyView.sentLabelOf(said) });
    const drawn = await applyPage("ines");
    const title = `You told us you can’t make it on ${applyView.sentLabelOf(said)}.`;
    assert.equal(drawn.text.replace(/\s+/g, " ").trim(), `${title} ${applyWords.SEE_COURSES}`, "the title and the link, nothing else");
    assert.deepEqual([...drawn.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["/courses"]);
    // The same sentence as the first their own page says of that place.
    const own = await w.draw(OwnPage, "ines", { roundId: TERM, intakeId: INTAKE });
    assert.ok(own.text.includes(title), own.text);
    // Nobody else learns from the page that somebody held a place: a stranger and somebody signed out read it as before.
    for (const who of ["pat", null]) {
      const other = await applyPage(who);
      assert.ok(!other.text.includes(title) && !other.text.includes("can’t make it"), `${who}: ${other.text}`);
    }
  });

  /** Cora's own record: an invitation to this course, accepted. */
  const coraAcceptedAnInvitation = () =>
    world.db.seed(appPath("cora"), sentApp("cora", INTAKE, {
      via: "invitation",
      result: { outcome: "invitation", sentAt: at("2027-01-29T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null },
      reply: { answer: "accepted", at: at("2027-01-30T10:00:00Z"), reason: "" },
    }));
  const recordOf = (uid) => normalise.normaliseIntakeApplication(appPath(uid).split("/")[1], read(appPath(uid)));
  const ENDED = { how: "taken-off", at: at("2027-02-01T10:00:00Z"), byUid: "tess" };

  // CHANGED ON PURPOSE (the owner's answer of 29 Dec): an accepted offer and an accepted invitation read the place,
  // as a place given by hand does; before, they read the card about an application.
  test("an accepted offer and an accepted invitation read their place while it holds, whatever the course takes, and its button opens their own page for it", async () => {
    fresh();
    // Amara accepted an offer (the seed); Cora accepted an invitation.
    coraAcceptedAnInvitation();
    for (const [label, change, term] of [
      ["taking applications", null],
      ["closed", { applications: "closed" }],
      ["by invitation", { joinMode: "invitation" }],
      ["a draft", { applications: "draft" }],
      // A closed term (archived) takes no applications, whatever its intake says.
      ["a closed term", { applications: "open", joinMode: "form" }, { archived: true }],
    ]) {
      if (change) setIntake(change);
      if (term) world.db.poke(`admissionRounds/${TERM}`, term);
      for (const who of ["amara", "cora"]) {
        const view = await applyView.loadApplyPage(world.db, applicantOf(who), TERM, INTAKE, NOW);
        assert.deepEqual(view, { state: "place", title: PLACE_TITLE, href: OWN }, `${who}, ${label}`);
        const drawn = await applyPage(who);
        assert.equal(drawn.text.replace(/\s+/g, " ").trim(), `${PLACE_TITLE} ${words.SEE_YOUR_PLACE}`, `${who}, ${label}`);
        for (const line of NOT_ABOUT_AN_APPLICATION) assert.ok(!drawn.text.includes(line), `${who}, ${label}: ${line}`);
      }
    }
    // The button's page is their own: it reads the place of whoever opens it, and says theirs.
    const amaraOwn = await w.draw(OwnPage, "amara", { roundId: TERM, intakeId: INTAKE });
    assert.ok(amaraOwn.text.includes("You accepted your place on"), amaraOwn.text);
    const coraOwn = await w.draw(OwnPage, "cora", { roundId: TERM, intakeId: INTAKE });
    assert.ok(coraOwn.text.includes("You accepted the invitation on"), coraOwn.text);
    const strangerOwn = await w.draw(OwnPage, "pat", { roundId: TERM, intakeId: INTAKE });
    assert.ok(!strangerOwn.text.includes("You accepted") && !strangerOwn.text.includes("Amara") && !strangerOwn.text.includes("Cora"), strangerOwn.text);
  });

  test("once an accepted offer is given back or ended, or an accepted invitation ended, a course not taking applications or a draft answers as for anybody with no application", async () => {
    for (const [what, who, end] of [
      ["an offer given back", "bea", async () => {
        world.db.seed(appPath("bea"), heldPlace("bea"));
        assert.equal((await w.call("bea", R.reply.POST, { roundId: TERM, intakeId: INTAKE }, { body: { answer: "cannot", reason: "" } })).status, 200);
      }],
      ["an accepted offer ended", "amara", async () => world.db.poke(appPath("amara"), { placeEnded: ENDED })],
    ]) {
      fresh();
      await end();
      assert.equal(placeCardLib.placeGoneOf(recordOf(who)), "offer-accepted", what);
      for (const [label, change, state, term] of [
        ["closed", { applications: "closed" }, "unavailable"],
        ["by invitation", { joinMode: "invitation", applications: "open" }, "unavailable"],
        ["a draft", { applications: "draft", joinMode: "form" }, "missing"],
        // A closed term (archived) takes no applications, whatever its intake says.
        ["a closed term", { applications: "open", joinMode: "form" }, "unavailable", { archived: true }],
      ]) {
        setIntake(change);
        if (term) world.db.poke(`admissionRounds/${TERM}`, term);
        const view = await applyView.loadApplyPage(world.db, applicantOf(who), TERM, INTAKE, NOW);
        assert.equal(view.state, state, `${what}, ${label}`);
        const drawn = await applyPage(who);
        assert.equal(drawn.text, (await applyPage("pat")).text, `${what}, ${label}: as for somebody with no application here`);
        for (const line of [...NOT_ABOUT_AN_APPLICATION, PLACE_TITLE]) assert.ok(!drawn.text.includes(line), `${what}, ${label}: ${line}`);
      }
    }
    fresh();
    coraAcceptedAnInvitation();
    world.db.poke(appPath("cora"), { placeEnded: ENDED });
    assert.equal(placeCardLib.placeGoneOf(recordOf("cora")), "invitation-accepted");
    setIntake({ joinMode: "invitation" });
    assert.equal((await applyPage("cora")).text, (await applyPage("pat")).text, "an accepted invitation ended, on a course joined by invitation");
  });

  // CHANGED ON PURPOSE (the owner's answer of 30 Dec): on a course taking applications, a place given back or ended,
  // of every kind, reads one card titled with the sentence their own page says about it; before, the card about an
  // application ("You’ve sent this application." ...), true of none of them.
  test("on a course taking applications, a place given back or ended reads one card, of every kind: their own page's sentence and \"See what’s running\"", async () => {
    fresh();
    coraAcceptedAnInvitation();
    world.db.seed(appPath("bea"), heldPlace("bea"));
    assert.equal((await w.call("bea", R.reply.POST, { roundId: TERM, intakeId: INTAKE }, { body: { answer: "cannot", reason: "" } })).status, 200);
    world.db.poke(appPath("amara"), { placeEnded: ENDED });
    world.db.poke(appPath("cora"), { placeEnded: ENDED });
    assert.equal((await press("tess", later("ines"))).status, 200);
    world.db.poke(appPath("ines"), { placeEnded: ENDED });
    // And a place ended as its holder asked: Omar's accepted offer, as Amara's is, ended when Omar left.
    omarInGroupB();
    world.db.poke(appPath("omar"), { placeEnded: { ...ENDED, how: "left" } });
    const expected = {
      bea: `You told us you can’t make it on ${applyView.sentLabelOf(recordOf("bea").reply.at)}.`,
      amara: "Your place on AGI Strategy has ended.",
      cora: "Your place on AGI Strategy has ended.",
      ines: "Your place on AGI Strategy has ended.",
      omar: "Your place on AGI Strategy has ended, as you asked.",
    };
    for (const [who, title] of Object.entries(expected)) {
      const drawn = await applyPage(who);
      assert.equal(drawn.text.replace(/\s+/g, " ").trim(), `${title} ${applyWords.SEE_COURSES}`, `${who}: the title and the link, nothing else`);
      for (const line of [...NOT_ABOUT_AN_APPLICATION, PLACE_TITLE]) assert.ok(!drawn.text.includes(line), `${who}: ${line}`);
      // Their own page says the same sentence about that place.
      const own = await w.draw(OwnPage, who, { roundId: TERM, intakeId: INTAKE });
      assert.ok(own.text.includes(title), `${who}: ${own.text}`);
    }
    // Every state that takes no applications answers them as before: as for anybody with no application here.
    for (const [label, change, state] of [["closed", { applications: "closed" }, "unavailable"], ["by invitation", { joinMode: "invitation", applications: "open" }, "unavailable"], ["a draft", { applications: "draft", joinMode: "form" }, "missing"]]) {
      setIntake(change);
      for (const who of Object.keys(expected)) {
        assert.equal((await applyView.loadApplyPage(world.db, applicantOf(who), TERM, INTAKE, NOW)).state, state, `${who}, ${label}`);
        assert.equal((await applyPage(who)).text, (await applyPage("pat")).text, `${who}, ${label}`);
      }
    }
  });

  /** Told about their group, as Publish tells a seat: what lets its owner see it, and leave it. */
  const toldTheirGroup = (uid) => world.db.poke(seatPath(uid), { allocatedEmailAt: at("2027-01-31T18:00:00Z") });
  /** "Leave the programme" on their programme page: the course's own leave, through its route, as its owner. */
  async function leavesTheCourse(uid) {
    const left = await w.call(uid, R.enrol.DELETE, { runId: SPRING }, { body: { confirmName: "AGI Strategy Fellowship", reason: null }, course: true });
    assert.equal(left.status, 200, `${uid}: ${JSON.stringify(left.body)}`);
    // The email the leave sends after its answer.
    for (let i = 0; i < 25; i += 1) await new Promise((resolve) => setImmediate(resolve));
    assert.equal(read(seatPath(uid)).status, "withdrawn", `${uid} has left`);
  }
  /** The states of the course that take no applications, and what the page answers somebody with no application in each. */
  const NOT_TAKING = [
    ["closed", { applications: "closed" }, "unavailable"],
    ["by invitation", { joinMode: "invitation", applications: "open" }, "unavailable"],
    ["a draft", { applications: "draft", joinMode: "form" }, "missing"],
    ["a closed term", { applications: "open", joinMode: "form" }, "unavailable", { archived: true }],
  ];
  /** Each of `people`, in each state of NOT_TAKING in turn (the term is left closed), reads exactly what a stranger reads. */
  async function readAsNobody(people, label) {
    for (const [state, change, expected, term] of NOT_TAKING) {
      setIntake(change);
      if (term) world.db.poke(`admissionRounds/${TERM}`, term);
      const nobody = await applyPage("pat");
      for (const who of people) {
        const view = await applyView.loadApplyPage(world.db, applicantOf(who), TERM, INTAKE, NOW);
        assert.equal(view.state, expected, `${who}, ${label}, ${state}`);
        if (view.state === "unavailable") assert.deepEqual([view.started, view.sent, view.keptBack, view.confirm], [false, false, false, null], `${who}, ${label}, ${state}`);
        const drawn = await applyPage(who);
        assert.equal(drawn.text, nobody.text, `${who}, ${label}, ${state}: as for somebody with no application here`);
        for (const line of [...NOT_ABOUT_AN_APPLICATION, PLACE_TITLE, words.SEE_YOUR_PLACE]) assert.ok(!drawn.text.includes(line), `${who}, ${label}, ${state}: ${line}`);
      }
    }
  }

  test("somebody in a group who leaves through the course's own leave page no longer reads a place, however they held it, and their record at the intake says the place ended as they asked", async () => {
    fresh();
    // Ines is given a place by hand in Group A; Amara accepted an offer and sits in Group A (the seed); Cora accepted an
    // invitation and sits in Group B, with her row on the run as the hand-over writes it. Each is told their group.
    assert.equal((await press("tess", { uid: "ines", groupId: GROUP_A, email: false })).status, 200);
    toldTheirGroup("ines");
    coraAcceptedAnInvitation();
    world.db.seed(rowPath("cora"), { runId: SPRING, courseId: "agi-strategy__c0urse01", uid: "cora", displayName: "Cora Hale", status: "accepted", fromForm: { roundId: TERM, programmeId: INTAKE } });
    world.db.seed(seatPath("cora"), seat("cora", GROUP_B));
    world.db.poke(`courseGroups/${GROUP_B}`, { memberCount: 1 });
    const PEOPLE = ["ines", "amara", "cora"];
    for (const who of PEOPLE) {
      const view = await applyView.loadApplyPage(world.db, applicantOf(who), TERM, INTAKE, NOW);
      assert.deepEqual(view, { state: "place", title: PLACE_TITLE, href: OWN }, `${who}, in their group: the place`);
    }
    for (const who of PEOPLE) await leavesTheCourse(who);
    // CHANGED ON PURPOSE (December 2026): the leave ends the place on their record at the intake in the same write as the
    // seat, as staff's "They've left" ends it (how "left", by their own account), so the record alone holds nothing now;
    // the place each had reached is still read as the place that has gone.
    for (const who of PEOPLE) {
      assert.equal(replyRules.holdsAPlace(recordOf(who)), false, `${who}'s record`);
      assert.deepEqual([recordOf(who).placeEnded.how, recordOf(who).placeEnded.byUid], ["left", who], `${who}'s record`);
    }
    assert.deepEqual(PEOPLE.map((who) => placeCardLib.placeReachedOf(recordOf(who))), [null, null, null]);
    assert.deepEqual(PEOPLE.map((who) => placeCardLib.placeGoneOf(recordOf(who))), ["given-by-hand", "offer-accepted", "invitation-accepted"]);
    // A course taking applications answers as it answers a place given back or ended. CHANGED ON PURPOSE (the owner's
    // answer of 30 Dec): one card, the sentence their own page says ("..., as you asked": they left), and "See what’s
    // running"; before, the card about an application.
    for (const who of PEOPLE) {
      const drawn = await applyPage(who);
      assert.equal(drawn.text.replace(/\s+/g, " ").trim(), `Your place on AGI Strategy has ended, as you asked. ${applyWords.SEE_COURSES}`, who);
      for (const line of [PLACE_TITLE, words.SEE_YOUR_PLACE, applyWords.SENT_ALREADY, applyWords.WHILE_WE_READ]) assert.ok(!drawn.text.includes(line), `${who}: ${line}`);
    }
    await readAsNobody(PEOPLE, "left");
  });

  test("a finished seat ends the place as a seat left does; a place with no seat yet still holds; the one function, by the seat's state", async () => {
    fresh();
    // No seat yet: Ines given a place by hand with no group, Bea's accepted offer and Cora's accepted invitation.
    assert.equal((await press("tess", later("ines"))).status, 200);
    world.db.seed(appPath("bea"), heldPlace("bea"));
    coraAcceptedAnInvitation();
    setIntake({ applications: "closed" });
    for (const who of ["ines", "bea", "cora"]) {
      assert.equal(read(seatPath(who)), undefined, `${who} has no seat`);
      assert.deepEqual(await applyView.loadApplyPage(world.db, applicantOf(who), TERM, INTAKE, NOW), { state: "place", title: PLACE_TITLE, href: OWN }, `${who}, no seat yet`);
      assert.equal((await applyPage(who)).text.replace(/\s+/g, " ").trim(), `${PLACE_TITLE} ${words.SEE_YOUR_PLACE}`, `${who}, no seat yet`);
    }
    // Amara finished the course: her seat holds nothing, as a seat left holds nothing.
    world.db.poke(seatPath("amara"), { status: "completed" });
    setIntake({ applications: "open" });
    const taking = await applyPage("amara");
    assert.ok(taking.text.includes(applyWords.SENT_ALREADY) && taking.text.includes(applyWords.WHILE_WE_READ), "finished, on a course taking applications");
    assert.ok(!taking.text.includes(PLACE_TITLE), "finished, on a course taking applications");
    await readAsNobody(["amara"], "finished");
    // The one function, for each way of holding a place: no seat or a seat taking part holds it; a seat left, taken off
    // or finished ends it. An offer not answered yet and an application not decided are neither, whatever their seat.
    const answered = (answer) => ({ answer, at: NOW, reason: "" });
    for (const [kind, record] of [
      ["given-by-hand", { via: "hand", result: PLACE, reply: null, placeEnded: null }],
      ["offer-accepted", { via: "form", result: PLACE, reply: answered("coming"), placeEnded: null }],
      ["invitation-accepted", { via: "invitation", result: { ...PLACE, outcome: "invitation" }, reply: answered("accepted"), placeEnded: null }],
    ]) {
      for (const onRun of [null, { status: "active", groupId: GROUP_A }, { status: "active", groupId: null }]) {
        assert.equal(placeCardLib.placeReachedOf(record, onRun), kind, `${kind}, ${onRun?.status ?? "no seat"}`);
        assert.equal(placeCardLib.placeGoneOf(record, onRun), null, `${kind}, ${onRun?.status ?? "no seat"}`);
      }
      for (const status of ["withdrawn", "removed", "completed"]) {
        assert.equal(placeCardLib.placeReachedOf(record, { status, groupId: GROUP_A }), null, `${kind}, ${status}`);
        assert.equal(placeCardLib.placeGoneOf(record, { status, groupId: GROUP_A }), kind, `${kind}, ${status}`);
      }
    }
    for (const record of [{ via: "form", result: PLACE, reply: null, placeEnded: null }, { via: "form", result: null, reply: null, placeEnded: null }]) {
      for (const status of ["active", "withdrawn", "removed", "completed"]) {
        assert.equal(placeCardLib.placeReachedOf(record, { status, groupId: null }), null, status);
        assert.equal(placeCardLib.placeGoneOf(record, { status, groupId: null }), null, status);
      }
    }
  });

  test("an applicant not decided yet, a combined form's course, and the one function's answers", async () => {
    fresh();
    // Bea sent an application nobody has decided: the card about it, exactly as before.
    const bea = await applyPage("bea");
    assert.equal(bea.text.replace(/\s+/g, " ").trim(), `${applyWords.SENT_ALREADY} ${applyWords.WHILE_WE_READ} ${applyWords.SEE_YOUR_APPLICATION}`);
    // The combined form's course is no per-course intake: this page's reader answers it as no course, as before.
    assert.equal((await applyView.loadApplyPage(world.db, applicantOf("amara"), ROUND, AGI, NOW)).state, "missing");
    coraAcceptedAnInvitation();
    const reached = (uid) => placeCardLib.placeReachedOf(recordOf(uid));
    assert.equal(reached("amara"), "offer-accepted");
    assert.equal(reached("cora"), "invitation-accepted");
    assert.equal(reached("bea"), null, "an application with no place");
    assert.equal(placeCardLib.placeGoneOf(recordOf("bea")), null, "an application not decided is no place gone");
    assert.equal(placeCardLib.applyPageShowsThePlace("offer-accepted"), true);
    assert.equal(placeCardLib.applyPageShowsThePlace("invitation-accepted"), true);
    assert.equal(placeCardLib.applyPageShowsThePlace("given-by-hand"), true);
    assert.equal(placeCardLib.applyPageShowsThePlace(null), false);
    // Gone, by kind; held, or never held this way, is no place gone.
    const offer = { via: "form", result: PLACE, reply: { answer: "coming", at: NOW, reason: "" }, placeEnded: null };
    assert.equal(placeCardLib.placeGoneOf(offer), null, "an accepted offer that holds");
    assert.equal(placeCardLib.placeGoneOf({ ...offer, reply: { answer: "cannot", at: NOW, reason: "" } }), "offer-accepted");
    assert.equal(placeCardLib.placeGoneOf({ ...offer, placeEnded: ENDED }), "offer-accepted");
    assert.equal(placeCardLib.placeGoneOf({ ...offer, reply: null }), null, "an offer not answered yet holds");
    assert.equal(placeCardLib.placeGoneOf({ ...offer, result: null, reply: null }), null, "a reversed decision is an application again");
    assert.equal(placeCardLib.placeGoneOf({ ...offer, result: { ...PLACE, outcome: "not-this-time" }, reply: null }), null, "another outcome is no place");
    const invitation = { via: "invitation", result: { ...PLACE, outcome: "invitation" }, reply: { answer: "accepted", at: NOW, reason: "" }, placeEnded: null };
    assert.equal(placeCardLib.placeGoneOf(invitation), null);
    assert.equal(placeCardLib.placeGoneOf({ ...invitation, placeEnded: ENDED }), "invitation-accepted");
    assert.equal(placeCardLib.placeGoneOf({ ...invitation, reply: { answer: "declined", at: NOW, reason: "" } }), null, "an invitation said no to held nothing");
    // Given by hand, the place is reached that way whatever else the record says; given back or ended, it is reached by nobody.
    const hand = { via: "hand", result: PLACE, reply: null, placeEnded: null };
    assert.equal(placeCardLib.placeReachedOf(hand), "given-by-hand");
    assert.equal(placeCardLib.placeReachedOf({ ...hand, reply: { answer: "cannot", at: NOW, reason: "" } }), null);
    assert.equal(placeCardLib.placeReachedOf({ ...hand, placeEnded: { at: NOW, byUid: "tess", how: "taken-off" } }), null);
    assert.equal(placeCardLib.placeReachedOf({ via: "form", result: PLACE, reply: null, placeEnded: null }), null, "an offer not answered yet");
    // The page asks those two functions, of the record and of the caller's own seat on the run, and nothing else decides it.
    // CHANGED ON PURPOSE: both are asked with the seat, since a seat they left, were taken off or finished holds nothing.
    const viewCode = stripSource(readFileSync(join(ROOT, "src/lib/applications/intakes/apply/view.ts"), "utf8"));
    assert.match(viewCode, /applyPageShowsThePlace\(placeReachedOf\(state\.application, seat\)\)/);
    assert.match(viewCode, /placeGoneOf\(state\.application, seat\) !== null \? null : state\.application/);
    assert.match(viewCode, /ownSeatOn\(db, reader, ctx\.entry\.runId, user\.uid\)/, "the seat is the caller's own, by the session's uid");
    // CHANGED ON PURPOSE (the owner's answer of 29 Dec): all three ways show the place.
    const decides = readFileSync(join(ROOT, "src/lib/applications/intakes/apply/placeCard.ts"), "utf8");
    assert.match(decides, /"given-by-hand": true,\n\s+"offer-accepted": true,\n\s+"invitation-accepted": true,/);
  });

  test("a signed-out visitor and a signed-in stranger read exactly what they read before anybody was given a place", async () => {
    fresh();
    const before = { out: await applyPage(null), stranger: await applyPage("pat") };
    assert.equal((await press("tess", later("ines"))).status, 200);
    assert.equal((await press("tess", { uid: "cora", groupId: GROUP_B, email: false })).status, 200);
    // Amara holds an accepted offer before and after; then Bea, offered a place and coming, gives hers back.
    world.db.seed(appPath("bea"), heldPlace("bea"));
    const holding = { out: await applyPage(null), stranger: await applyPage("pat") };
    assert.equal((await w.call("bea", R.reply.POST, { roundId: TERM, intakeId: INTAKE }, { body: { answer: "cannot", reason: "" } })).status, 200);
    const after = { out: await applyPage(null), stranger: await applyPage("pat") };
    for (const [now, label] of [[holding, "with places held"], [after, "with a place given back"]]) {
      assert.equal(now.out.html, before.out.html, `signed out, ${label}`);
      assert.equal(now.stranger.html, before.stranger.html, `a signed-in stranger, ${label}`);
    }
    for (const drawn of [after.out, after.stranger]) {
      for (const line of [PLACE_TITLE, words.SEE_YOUR_PLACE, "Ines", "Cora", "Amara", "Bea"]) assert.ok(!drawn.text.includes(line), line);
    }
  });
});
