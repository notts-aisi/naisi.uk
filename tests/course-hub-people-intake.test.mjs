/**
 * AN INTAKE'S PEOPLE, THROUGH THE COURSE HUB: the People tab, a person's
 * page, moving somebody to another group for good, sending them to another
 * group's session for a week, the week they have been in their group since,
 * and the notes about them, for an intake of a term whose courses each take
 * their own applications.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * THE WORLD is the list of everybody on a course's own (`tests/intake-everybody.test.mjs`),
 * made the same way: Spring 2027's AGI Strategy intake, led by Tess and
 * reviewed by Lloyd, its run in week 3 with Group A (Mondays, Rahul) and
 * Group B (Wednesdays, Sofia); every place decided, sent and answered through
 * the product's own writers, and only the seats planted (allocation, Publish,
 * leaving and a take-off are course routes with their own suites):
 *
 *  - Amara and Rahul said they are coming and are in Group A, told; Milo
 *    finished in Group A; Dev is in Group B and not told yet; Lena is in
 *    Group B, put back after a take-off; Bea said they are coming and is in no
 *    group; Tariq has not answered; Pia's place is a second place an admin
 *    sent; Nina said they can't make it; Omar left the run; Ines was taken off.
 *  - Kofi was told not this time and holds no place. Hana is on hold, and has
 *    a told seat in Group A all the same (planted): no offer gave Hana a
 *    place, so the seat on the run is the place, as the list of everybody
 *    counts one, and every page here treats it as one. Nobody asked Hana
 *    whether they are coming ("Not asked"), and Hana's application, on file,
 *    keeps its link.
 *  - A told seat in Group A planted for Nina, who said they can't make it, is
 *    a seat the run's own plan would act on behind a place given back, which
 *    no page here may treat as a place: the person's own answer wins.
 *  - Alignment Research, Nadia's intake, is joined by invitation: Pia
 *    accepted, Bea accepted one an admin made Bea's second place, Kofi has not
 *    answered, Sana said no thanks.
 *
 * Autumn's combined form beside it is the hand-over world's, Claudia leading
 * AGI Strategy there.
 *
 * Held:
 *
 *  1. The People tab, a person's page and the move and visit pages open for
 *     an admin and the intake's lead; the intake's reviewer is told they are
 *     the lead's; the lead of the term's other intake and the lead of an
 *     Autumn programme are shown no programme here; everybody else is sent
 *     away by the admissions pages' gate; a view-as session is shown no
 *     programme, or no place. As on an Autumn programme.
 *  2. The tab lists exactly who the list of everybody on the course says, in
 *     every state, in the tab's own words, with no column for when they are
 *     free, no address, no reason and nothing of an application. Somebody put
 *     on the course by hand reads "Not asked" for Coming?, counted under
 *     neither Coming nor Haven't said; with no application on file, no link
 *     to one, and "Added by hand, no application" in its place, on the tab
 *     and on their page.
 *  3. A person's page reads nothing only the combined form holds, shows an
 *     address to an admin alone, and refuses somebody who holds no place.
 *     Each week the person reached links to its reading on the Coursework
 *     tab, which opens for an intake, as on a programme.
 *  4. Every route those pages send, as every kind of reader: exactly the
 *     people the same route lets through on an Autumn programme, everybody
 *     else refused with the route's own status and nothing written or sent,
 *     a view-as session refused every write first, and somebody who holds no
 *     place on the intake refused though their seat would do.
 *  5. What the intake's lead and an admin write lands on the intake's run,
 *     and nothing of Autumn's changes.
 *  6. Autumn's tab is read exactly as before.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { COURSE_TWO, RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { AGI, COURSE, ROUND, RUN, makePeopleWorld } from "./lib/peopleWorld.mjs";
import { weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";

/** Tue 16 Feb 2027, noon in London: week 3 of Spring's AGI Strategy run. */
const NOW = new Date("2027-02-16T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makePeopleWorld("__peopleIntake");
const { world } = w;

const PROGRAMME = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const pages = {
  people: (await w.loadTs(join(PROGRAMME, "(tabs)", "people", "page.tsx"))).default,
  person: (await w.loadTs(join(PROGRAMME, "people", "[uid]", "page.tsx"))).default,
  move: (await w.loadTs(join(PROGRAMME, "people", "[uid]", "move", "page.tsx"))).default,
  visit: (await w.loadTs(join(PROGRAMME, "people", "[uid]", "visit", "page.tsx"))).default,
  /** One person's coursework, where a week's Read on a person's page leads. */
  coursework: (await w.loadTs(join(PROGRAMME, "coursework", "[uid]", "page.tsx"))).default,
  /** A facilitator's cut of a person's page, behind their group's door. */
  cut: (await w.loadTs(join("app", "(app)", "learn", "[runId]", "group", "[groupId]", "people", "[uid]", "page.tsx"))).default,
  /** The page where somebody leaves the course: what leaving does, and who reads the reason. */
  leave: (await w.loadTs(join("app", "(app)", "learn", "[runId]", "leave", "page.tsx"))).default,
};
const R = {
  move: await w.formRoute("programmes", "[programmeId]", "people", "[uid]", "move"),
  visit: await w.formRoute("programmes", "[programmeId]", "people", "[uid]", "visit"),
  joined: await w.formRoute("programmes", "[programmeId]", "people", "[uid]", "joined-week"),
  notes: await w.formRoute("programmes", "[programmeId]", "people", "[uid]", "notes"),
  note: await w.formRoute("programmes", "[programmeId]", "people", "[uid]", "notes", "[noteId]"),
  /** "Remind N people" to say when they're free: still the combined form's alone. */
  remind: await w.formRoute("programmes", "[programmeId]", "when-free", "remind"),
};
const everybodyLib = await w.lib("applications", "intakes", "everybody", "load.ts");
const peopleLib = await w.lib("applications", "people", "load.ts");
const hubPeople = await w.lib("applications", "people", "hubLoad.ts");
const reviewLib = await w.lib("applications", "intakes", "review", "read.ts");
const rowMenu = await w.lib("applications", "people", "rowMenu.ts");
/** The open More menu of one row, as the People tab draws it when its button is pressed. */
const RowMenu = (await w.loadTs(join("features", "applications", "people", "RowMenu.tsx"))).default;
const drawMenu = (row) => renderToStaticMarkup(createElement(RowMenu, { id: `menu-${row.uid}`, label: `More for ${row.name}`, items: rowMenu.rowMenuOf(row) }));
const replies = await w.lib("applications", "intakes", "apply", "replyStore.ts");
const decideLib = await w.lib("applications", "intakes", "decide", "store.ts");
const sendLib = await w.lib("applications", "intakes", "decide", "sendOne.ts");
const inviteLib = await w.lib("applications", "intakes", "decide", "invite.ts");
const testLib = await w.lib("applications", "intakes", "decide", "outcomeTest.ts");

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const at = (iso) => new Date(iso);
const DECIDED_ON = at("2027-01-28T10:00:00Z");
const SENT_ON = at("2027-01-29T10:00:00Z");
const INVITED_ON = at("2027-02-01T10:00:00Z");
const REPLIED_ON = at("2027-02-02T10:00:00Z");
/** When Amara and Lena agreed to the privacy policy that lets a course's leads keep notes about them. */
const AGREED = at("2027-01-05T10:00:00Z");

const SPRING = RUN.agiSpring;
const SPRING_A = "agi-spring-2027-group-a__grp00011";
const SPRING_B = "agi-spring-2027-group-b__grp00012";
/** Alignment Research's one group on its run, planted where a test needs one. */
const TEAM = "alignment-spring-2027-team__grp00021";
const INTAKE_PATH = `/admin/admissions/forms/${TERM}/programmes/${INTAKE}`;
const TWO_PATH = `/admin/admissions/forms/${TERM}/programmes/${INTAKE_TWO}`;

/**
 * Words no page or answer here may carry, planted where each kind of thing is kept. One exception, held in 3b:
 * `reason` is what Nina said on giving the place back, and Nina's own page reads it to the intake's lead and an
 * admin, as a programme's Overview reads a leaver's reason to its lead and admins. No list carries it.
 */
const NEVER = {
  answer: "An answer only the committee reads about strategy.",
  reason: "Lectures clash with every session this term.",
  message: "A message from the deciders that only the person reads.",
  hold: "Waiting to hear about the person's timetable.",
  access: "A step-free room, please, near the lift.",
  score: "A reviewer's note that only deciders read.",
  conduct: "A conduct note only admins may read.",
  adminNote: "Asked to sit near the front; kept for admins.",
};

const extra = {
  rahul: session("rahul", "member", false, "Rahul Mehta"),
  sofia: session("sofia", "member", false, "Sofia Rossi"),
  kofi: session("kofi", "member", false, "Kofi Asante"),
  sana: session("sana", "member", false, "Sana Malik"),
  hugo: session("hugo", "committee", false, "Hugo Brandt"),
  lena: session("lena", "member", false, "Lena Fischer"),
  milo: session("milo", "member", false, "Milo Grant"),
  pia: session("pia", "member", false, "Pia Moreau"),
  hana: session("hana", "member", false, "Hana Novak"),
};
for (const [uid, who] of Object.entries(extra)) CAST[uid] = CAST[uid] ?? who;
const nameOf = (uid) => CAST[uid].displayName;

/** A person's own application to an intake, sent, before anything is decided about it. */
function sentApp(uid, intakeId, over = {}) {
  return {
    termId: TERM,
    intakeId,
    courseId: null,
    uid,
    email: `${uid}@example.com`,
    displayName: nameOf(uid),
    via: "form",
    stage: "sent",
    answers: { [`${intakeId}-own`]: { why: NEVER.answer } },
    sharedSnapshot: null,
    sentAt: at("2027-01-20T10:00:00Z"),
    afterDeadline: false,
    createdAt: at("2027-01-18T10:00:00Z"),
    updatedAt: at("2027-01-20T10:00:00Z"),
    ...over,
  };
}

/** Every email an intake can send, tested as its wording stands: what a send and an invitation ask first. */
const KINDS = ["accept", "lets-talk", "another-course", "invitation", "not-this-time", "reversal", "second-place"];
function tested(intakeId) {
  const emailTests = {};
  for (const kind of KINDS) emailTests[kind] = { byUid: "zach", at: DECIDED_ON, wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  return { termId: TERM, intakeId, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null };
}

/** A learner's seat as allocation and Publish leave one: placed and told, unless said. */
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

const must = (answer, what) => {
  assert.equal(answer?.ok, true, `${what}: ${JSON.stringify(answer)}`);
  return answer;
};
const ACCEPT = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };
const sessionOf = (uid) => w.sessionOf(uid);
const decide = (uid, change, who = "tess") => decideLib.changeDecision(world.db, sessionOf(who), TERM, INTAKE, uid, change, DECIDED_ON);
const send = (uid, who = "tess", message = "") => sendLib.sendDecision(world.db, sessionOf(who), TERM, INTAKE, uid, { message }, SENT_ON);
const invite = (who, uid, message = "") => inviteLib.inviteToIntake(world.db, sessionOf(who), TERM, INTAKE_TWO, uid, INVITED_ON, { message });
const reply = (uid, intakeId, answer, reason = "") =>
  replies.recordIntakeReply(world.db, { uid, displayName: nameOf(uid) }, TERM, intakeId, answer, reason, REPLIED_ON);

/** Everybody AGI Strategy sends a place to, by the lead's decision and send. */
const ACCEPTED = ["amara", "rahul", "dev", "tariq", "nina", "omar", "ines", "bea", "lena", "milo"];

/** Spring 2027 as the head of this file says, made once; each test starts from a copy of it. */
async function makeSpring() {
  const seed = applySeed();
  const term = seed[`admissionRounds/${TERM}`];
  term.programmes[INTAKE_TWO].joinMode = "invitation";
  seed[settingsPath(INTAKE)] = tested(INTAKE);
  seed[settingsPath(INTAKE_TWO)] = tested(INTAKE_TWO);
  seed[`courseRuns/${SPRING}`] = runDoc({
    label: "Spring 2027",
    status: "running",
    startDate: "2027-02-01",
    weekPlan: Array.from({ length: 8 }, (_, i) => ({ kind: "week", weekNumber: i + 1, weekId: `w0${i + 1}` })),
    groupsGoOutOn: GROUPS_OUT,
  });
  seed[`courseRuns/${RUN_TWO}`] = { ...seed[`courseRuns/${RUN_TWO}`], status: "running", groupsGoOutOn: GROUPS_OUT };
  for (const [uid, who] of Object.entries(extra)) seed[`users/${uid}`] = userDoc(who);
  for (const uid of ["amara", "lena"]) {
    seed[`users/${uid}`] = { ...seed[`users/${uid}`], policyVersion: "terms.1+privacy.15", policyAgreedAt: AGREED, courseworkUseAgreedAt: AGREED };
  }
  // Group A meets on Mondays at 6pm (Rahul), Group B on Wednesdays at 6pm (Sofia); a third no longer meets.
  seed[`courseGroups/${SPRING_A}`] = groupDoc({ runId: SPRING, name: "Group A", facilitatorUids: ["rahul"], capacity: 12, memberCount: 4 });
  seed[`courseGroups/${SPRING_B}`] = groupDoc({
    runId: SPRING,
    name: "Group B",
    facilitatorUids: ["sofia"],
    capacity: 12,
    memberCount: 2,
    session: { weekday: 3, startTimeLocal: "18:00", durationMinutes: 120, location: "Room B8", meetingUrl: null, notes: "" },
  });
  seed["courseGroups/agi-spring-2027-old__grp00013"] = groupDoc({ runId: SPRING, name: "Group Z", facilitatorUids: ["yusuf"], archived: true });
  // Weeks 1 to 3 of the run, published, written as blocks.
  for (const n of [1, 2, 3]) {
    seed[`courseRuns/${SPRING}/weeks/w0${n}`] = {
      weekNumber: n,
      title: `Spring week ${n}`,
      summary: "",
      guideBlocks: [],
      materials: [],
      exercises: [],
      checklist: [],
      questions: [],
      estimatedMinutes: null,
      published: true,
      blocks: weekOneBlocks(`s${n}`),
    };
  }

  for (const uid of [...ACCEPTED, "pia", "kofi", "hana"]) seed[appPath(uid, INTAKE)] = sentApp(uid, INTAKE);
  seed[appPath("sana", INTAKE)] = sentApp("sana", INTAKE, { stage: "started", sentAt: null });

  // Where the committee's thoughts and a person's private answers are kept: no page here reads them.
  seed[`intakeReviews/${TERM}__${INTAKE}__amara__lloyd`] = { termId: TERM, intakeId: INTAKE, applicantUid: "amara", reviewerUid: "lloyd", notes: NEVER.score, scores: { q: 9 } };
  seed[`admissionApplicationPrivate/${TERM}__amara`] = { roundId: TERM, uid: "amara", accessRequirements: NEVER.access };
  seed["memberConductFlags/amara"] = { uid: "amara", reason: NEVER.conduct, setByUid: "zach", setAt: at("2027-01-01T10:00:00Z") };
  // A note an admin kept about Amara for admins alone, and one Tess kept for the course's leads.
  const note = (text, over) => ({ uid: "amara", text, authorUid: "zach", draftedByClaude: false, runId: SPRING, programmeLabel: "AGI Strategy Fellowship, Spring 2027", createdAt: at("2027-02-10T10:00:00Z"), updatedAt: at("2027-02-10T10:00:00Z"), ...over });
  seed["memberNotes/spring-admins"] = note(NEVER.adminNote, { audience: "admins" });
  seed["memberNotes/spring-tess"] = note("Asks good questions in the second hour.", { audience: "leads", authorUid: "tess" });

  w.reset(seed);
  world.db.poke("users/nadia", { admissionsReviewer: true });
  w.at(REPLIED_ON);

  // Alignment Research's first invitation, accepted: Pia's first place.
  must(await invite("nadia", "pia"), "Nadia invites Pia");
  assert.equal((await reply("pia", INTAKE_TWO, "accepted")).changed, true);

  // AGI Strategy decides, and sends.
  for (const uid of ACCEPTED) must(await decide(uid, uid === "amara" ? { ...ACCEPT, message: NEVER.message } : ACCEPT), `decide ${uid}`);
  must(await decide("pia", ACCEPT), "decide pia");
  must(await decide("kofi", { ...ACCEPT, outcome: "not-this-time" }), "decide kofi");
  must(await decide("hana", { kind: "hold", reason: NEVER.hold, lookAgainOn: null }), "hold hana");
  for (const uid of [...ACCEPTED, "kofi"]) must(await send(uid), `send ${uid}`);
  // Pia holds a place elsewhere, so this one is a second place, which an admin sends.
  must(await send("pia", "zach", "A second place, with our thanks."), "an admin sends Pia's second place");

  // Alignment Research's other invitations: Bea's is an admin's second place, the others Nadia's.
  must(await invite("zach", "bea", "A second place on Alignment Research."), "Zach invites Bea");
  must(await invite("nadia", "kofi"), "Nadia invites Kofi");
  must(await invite("nadia", "sana"), "Nadia invites Sana");

  // Each answer the person's own reply route writes.
  for (const uid of ["amara", "rahul", "dev", "omar", "ines", "bea", "lena", "milo"]) await reply(uid, INTAKE, "coming");
  await reply("nina", INTAKE, "cannot", NEVER.reason);
  await reply("bea", INTAKE_TWO, "accepted");
  await reply("sana", INTAKE_TWO, "declined");

  // Then the seats, as allocation, Publish, leaving and a take-off leave them (planted: see the head).
  world.db.seed(`courseEnrolments/${SPRING}__amara`, seat("amara", SPRING_A));
  world.db.seed(`courseEnrolments/${SPRING}__rahul`, seat("rahul", SPRING_A));
  world.db.seed(`courseEnrolments/${SPRING}__milo`, seat("milo", SPRING_A, { status: "completed" }));
  world.db.seed(`courseEnrolments/${SPRING}__dev`, seat("dev", SPRING_B, { allocatedEmailAt: null }));
  world.db.seed(`courseEnrolments/${SPRING}__lena`, seat("lena", SPRING_B, { droppedOutAt: at("2027-02-08T09:00:00Z"), putBackAt: at("2027-02-09T09:00:00Z") }));
  world.db.seed(`courseEnrolments/${SPRING}__omar`, seat("omar", SPRING_B, { status: "withdrawn", droppedOutAt: at("2027-02-12T10:00:00Z") }));
  world.db.seed(`courseEnrolments/${SPRING}__ines`, seat("ines", null, { status: "removed", droppedOutAt: at("2027-02-15T09:00:00Z"), allocatedEmailAt: null }));
  // A told seat no application gave a place behind: Hana is on hold, and the seat is the place.
  world.db.seed(`courseEnrolments/${SPRING}__hana`, seat("hana", SPRING_A));

  // The store numbers documents made with no id from 1 again on each reset: those made here keep a name of their own.
  return Object.fromEntries(world.db.paths().map((path) => [path.replace(/\/auto-(\d+)$/, "/made-$1"), structuredClone(world.db.read(path))]));
}

const SPRING_SEED = await makeSpring();

/**
 * Two people put on AGI Strategy by hand, nothing of either on file: Callum
 * with a told seat in Group A, Ruth with the run's accepted row alone (made by
 * hand, from no form), as a course's own routes leave them.
 */
function byHand() {
  for (const [uid, name] of [["callum", "Callum Price"], ["ruth", "Ruth Adler"]]) world.db.seed(`users/${uid}`, userDoc(session(uid, "member", false, name)));
  world.db.seed(`courseEnrolments/${SPRING}__callum`, seat("callum", SPRING_A));
  world.db.seed(`courseApplications/${SPRING}__ruth`, {
    runId: SPRING,
    courseId: COURSE.agi,
    uid: "ruth",
    displayName: "Ruth Adler",
    status: "accepted",
    fromForm: null,
    createdAt: at("2027-02-05T10:00:00Z"),
    updatedAt: at("2027-02-05T10:00:00Z"),
  });
}

/** Start a test from Spring as made above, at the clock in the head. */
function fresh() {
  w.reset(structuredClone(SPRING_SEED));
  w.at(NOW);
  world.mail.length = 0;
}

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
const draw = (Page, who, params, searchParams = {}) => w.draw(Page, who, params, searchParams);
const on = (programmeId = INTAKE) => ({ roundId: TERM, programmeId });
const about = (uid, programmeId = INTAKE) => ({ roundId: TERM, programmeId, uid });

/** The `view` a page hands its component, read off the element: what leaves the server. */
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
    if (typeof node.type === "function" && !node.props?.children) return null;
    return visit(node.props?.children);
  };
  return drawn.element ? visit(drawn.element) : null;
}

/** The intake's list of everybody (`list`) a page hands its component, read off the element. */
function listOf(drawn) {
  const visit = (node) => {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = visit(child);
        if (found) return found;
      }
      return null;
    }
    if (node.props?.list && Array.isArray(node.props.list.rows)) return node.props.list;
    if (typeof node.type === "function" && !node.props?.children) return null;
    return visit(node.props?.children);
  };
  return drawn.element ? visit(drawn.element) : null;
}

/** Every string in a value, however deep. */
function stringsIn(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const item of value) stringsIn(item, out);
  else if (value && typeof value === "object") for (const item of Object.values(value)) stringsIn(item, out);
  return out;
}

/** Every address in a piece of text, once each. */
const addressesIn = (text) => [...new Set([...text.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)].map((match) => match[0]))].sort();

/**
 * Nothing planted to stay apart, and no address but `address`, on a page or in
 * what it hands its components: the props are serialised into what the
 * browser is sent, whether or not anything draws them.
 */
function holdsNothingApart(drawn, what, { address = null } = {}) {
  for (const [kind, words] of Object.entries(NEVER)) assert.ok(!drawn.html.includes(words), `${what}: the page carries the ${kind}`);
  const payload = JSON.stringify(drawn.element ? stringsIn(drawn.element.props ?? {}) : []);
  for (const [kind, words] of Object.entries(NEVER)) assert.ok(!payload.includes(words), `${what}: the payload carries the ${kind}`);
  assert.deepEqual(addressesIn(drawn.html), address ? [address] : [], `${what}: addresses on the page`);
  assert.deepEqual(addressesIn(payload), address ? [address] : [], `${what}: addresses sent with the page`);
}

/** Everybody the suite asks as, with what each is on Spring 2027. */
const PERSONAS = [
  ["zach", "an admin"],
  ["tess", "the intake's lead"],
  ["lloyd", "the intake's reviewer"],
  ["nadia", "the lead of the term's other intake"],
  ["claudia", "the lead of an Autumn programme of the same course"],
  ["rahul", "a facilitator of Group A, who holds a place in it too"],
  ["sofia", "a facilitator of Group B"],
  ["amara", "somebody holding a place, in Group A"],
  ["yusuf", "SU-recognised committee, named on nothing of Spring's"],
  ["hugo", "committee the Students' Union does not recognise, named on nothing"],
  ["nobody", "a member on nothing"],
  [null, "somebody signed out"],
];

// ---------------------------------------------------------------------------
// 1. Who each page opens for
// ---------------------------------------------------------------------------

describe("1. the People tab, a person's page, Move and Visit, for an intake", () => {
  // CHANGED ON PURPOSE: the reviewer on Amara's page was told "…can open Coursework", on a page that is not
  // Coursework. An intake's reviewer is now told of the page they are on.
  const PAGES = [
    ["the People tab", pages.people, on(), "Only the programme’s lead and admins can open People"],
    ["Amara's page", pages.person, about("amara"), "Only the course’s lead and admins can open a person’s page"],
    // CHANGED ON PURPOSE: a person's Move and Visit are that person's page, so an intake's reviewer is told so in
    // the person page's own words (they said "Groups", a page they had not asked for).
    ["moving Amara", pages.move, about("amara"), "Only the course’s lead and admins can open a person’s page"],
    ["a visit for Amara", pages.visit, about("amara"), "Only the course’s lead and admins can open a person’s page"],
  ];

  test("everybody but the intake's lead and an admin is answered as on an Autumn programme, and nothing is written", async () => {
    fresh();
    const before = everything();
    for (const [label, Page, params, refusal] of PAGES) {
      for (const [who, what] of PERSONAS) {
        if (who === "zach" || who === "tess") continue;
        const page = await draw(Page, who, params);
        if (who === "lloyd") {
          assert.ok(page.text.includes(refusal), `${label}, ${what}: ${page.text.slice(0, 300)}`);
        } else if (who === "nadia" || who === "claudia") {
          assert.match(page.text, /There is no programme here/, `${label}, ${what}`);
        } else {
          assert.equal(page.to, "/dashboard", `${label}, ${what}`);
        }
        assert.ok(!page.text.includes("Amara Okafor"), `${label}, ${what}: a name was drawn`);
      }
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("the intake's lead and an admin: each page opens on the intake's own people, and nothing is written", async () => {
    fresh();
    const before = everything();
    for (const who of ["tess", "zach"]) {
      const tab = await draw(pages.people, who, on());
      assert.equal(tab.to, null, who);
      // CHANGED ON PURPOSE: the list now puts who runs the course first, so Tariq is past the first page; the rows hold him.
      assert.ok(tab.text.includes("Amara Okafor") && viewOf(tab, "rows").rows.some((row) => row.uid === "tariq"), `${who}: the tab's people`);
      const person = await draw(pages.person, who, about("amara"));
      assert.ok(person.text.includes("Holds a place on AGI Strategy"), `${who}: ${person.text}`);
      const move = await draw(pages.move, who, about("amara"));
      assert.ok(move.text.includes("Group B"), `${who}: the group Amara can move to\n${move.text}`);
      assert.ok(!move.text.includes("doesn’t hold a place"), `${who}: ${move.text}`);
      const visit = await draw(pages.visit, who, about("amara"));
      assert.ok(!visit.text.includes("doesn’t hold a place"), `${who}: ${visit.text}`);
      assert.match(visit.text, /Week 4/, `${who}: a week still to come\n${visit.text}`);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("the intake's reviewer is refused People in words true of an intake, and sent to its Review", async () => {
    fresh();
    const intake = await draw(pages.people, "lloyd", on());
    assert.ok(intake.text.includes("Only the programme’s lead and admins can open People"), intake.text);
    assert.ok(
      intake.text.includes("People lists everyone who holds a place or gave it back, by name, with their replies, so only the programme’s lead or an admin can open it."),
      intake.text,
    );
    assert.ok(!intake.text.includes("when they’re free"), "an intake's People draws nobody's week");
    assert.match(intake.html, new RegExp(`href="${INTAKE_PATH}/review"[^>]*>Go to Review<`));
    assert.ok(!intake.html.includes(`${INTAKE_PATH}/applications`), "Applications is the combined form's, and shows nothing for an intake");
    // Lloyd reviews AGI Strategy on Autumn's form too: there the words and the way on are as they were.
    const autumn = await draw(pages.people, "lloyd", { roundId: ROUND, programmeId: AGI });
    const autumnPath = `/admin/admissions/forms/${ROUND}/programmes/${AGI}`;
    assert.ok(
      autumn.text.includes("People lists everyone who holds a place or gave it back, by name, with their replies and when they’re free, so only the programme’s lead or an admin can open it."),
      autumn.text,
    );
    assert.match(autumn.html, new RegExp(`href="${autumnPath}/applications"[^>]*>Go to applications<`));
  });

  test("the intake's reviewer on a person's page is told of that page, and sent to Review; a combined form's reviewer is told what they were", async () => {
    fresh();
    const intake = await draw(pages.person, "lloyd", about("amara"));
    assert.ok(intake.text.includes("Only the course’s lead and admins can open a person’s page"), intake.text);
    assert.ok(
      intake.text.includes("A person’s page shows their coursework, their attendance and the team’s notes on them, by name, so only the course’s lead or an admin can open it."),
      intake.text,
    );
    assert.ok(!intake.text.includes("Coursework shows"), "the reviewer is told of Coursework on a page that is not it");
    assert.match(intake.html, new RegExp(`href="${INTAKE_PATH}/review"[^>]*>Go to Review<`));
    // Lloyd reviews AGI Strategy on Autumn's form too: there a person's page answers in the words it always had.
    const autumnPath = `/admin/admissions/forms/${ROUND}/programmes/${AGI}`;
    const autumn = await draw(pages.person, "lloyd", { roundId: ROUND, programmeId: AGI, uid: "amara" });
    assert.ok(autumn.text.includes("Only the programme’s lead and admins can open Coursework"), autumn.text);
    assert.ok(autumn.text.includes("Coursework shows what everybody holding a place has written, by name"), autumn.text);
    assert.match(autumn.html, new RegExp(`href="${autumnPath}/applications"[^>]*>Go to applications<`));
  });

  test("a view-as session, even one viewing the lead, is shown no programme and nobody's place", async () => {
    fresh();
    world.viewAs = true;
    try {
      assert.match((await draw(pages.people, "tess", on())).text, /There is no programme here/);
      assert.match((await draw(pages.person, "tess", about("amara"))).text, /There is no programme here/);
      for (const Page of [pages.move, pages.visit]) {
        const page = await draw(Page, "tess", about("amara"));
        assert.match(page.text, /This person doesn’t hold a place on this course\./);
        assert.ok(!page.text.includes("Group B"), "a group was offered");
      }
    } finally {
      world.viewAs = false;
    }
  });

  test("the intake's lead is shown no programme on Autumn's, and Autumn's lead none on the intake", async () => {
    fresh();
    for (const Page of [pages.people, pages.person]) {
      assert.match((await draw(Page, "tess", { roundId: ROUND, programmeId: AGI, uid: "amara" })).text, /There is no programme here/);
      assert.match((await draw(Page, "claudia", about("amara"))).text, /There is no programme here/);
    }
    const autumn = await draw(pages.people, "claudia", { roundId: ROUND, programmeId: AGI });
    assert.equal(autumn.to, null);
    assert.ok(autumn.text.includes("Amara Okafor"));
  });
});

// ---------------------------------------------------------------------------
// 2. The People tab's rows
// ---------------------------------------------------------------------------

/** Each row as `[uid, kind of person, group, "Coming?", status, its day]`. */
const rowsOf = (view) =>
  view.rows.map((row) => [row.uid, row.category, row.group, row.coming.kind, row.status.kind === "left" ? `left by ${row.status.by}` : row.status.kind, row.status.on ?? null]);

describe("2. the People tab for an intake", () => {
  test("lists exactly who the list of everybody on the course gives a place, in the tab's order and its own words", async () => {
    fresh();
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(pages.people, who, on());
      const view = viewOf(drawn, "rows");
      assert.ok(view, who);
      const everybody = await everybodyLib.loadEverybodyOnIntake(world.db, sessionOf(who), TERM, INTAKE, NOW);
      const placed = everybody.view.people.filter((person) => person.roles.some((role) => role.kind === "participant")).map((person) => person.uid);
      assert.deepEqual(view.rows.map((row) => row.uid).sort(), [...placed].sort(), `${who}: the rows are the list's people with a place`);
      assert.deepEqual(rowsOf(view), [
        // Holding a place: Group A, then Group B (the board's order), then nobody's group. Hana's place is the
        // told seat alone, no offer having given one, and nobody asked Hana anything.
        ["amara", "holding", "Group A", "yes", "holding", null],
        ["hana", "holding", "Group A", "not-asked", "holding", null],
        ["milo", "holding", "Group A", "yes", "holding", null],
        ["rahul", "holding", "Group A", "yes", "holding", null],
        ["dev", "holding", "Group B", "yes", "holding", null],
        ["lena", "holding", "Group B", "yes", "holding", null],
        ["bea", "holding", null, "yes", "holding", null],
        ["pia", "holding", null, "not-yet", "holding", null],
        ["tariq", "holding", null, "not-yet", "holding", null],
        // Gave their place back, or left the run.
        ["ines", "gave-back", null, "no", "left by staff", "Mon 15 Feb"],
        ["nina", "gave-back", null, "no", "gave-back", "Tue 2 Feb"],
        ["omar", "gave-back", null, "no", "left by themselves", "Fri 12 Feb"],
      ], who);
      // Hana, whom nobody asked, is under neither Coming nor Haven't said.
      assert.deepEqual(view.counts, { everyone: 12, coming: 6, "havent-said": 2, "not-said-free": 0, "gave-back": 3, invited: 0 }, who);
      assert.equal(view.sentence, "9 hold a place; 1 gave theirs back; 2 left.", who);
      assert.equal(view.viewer, who === "zach" ? "admin" : "lead");
      assert.equal(view.blank, null, "an intake has no decision day to wait for");
      assert.equal(view.confirm, null, "an intake has no day to confirm a place by");
      assert.equal(view.perCourse, true);
      for (const row of view.rows) {
        assert.equal(row.detail, "", `${row.uid}: no degree line is read on an intake`);
        assert.deepEqual(row.free, { kind: "not-on-file" }, row.uid);
        assert.equal(row.personHref, `${INTAKE_PATH}/people/${row.uid}`);
        // Everybody on this intake applied to it: their application is on its Review.
        assert.equal(row.applicationHref, `${INTAKE_PATH}/review/applications/${row.uid}`);
        assert.equal(row.groupsHref, row.category === "holding" ? `${INTAKE_PATH}/groups` : null);
        if (row.status.kind === "gave-back") assert.equal(row.status.reason, null, "nobody's reason is read on an intake");
      }
      // Moved or sent for a week: only somebody placed in a group, told it, and running no group.
      const moving = view.rows.filter((row) => row.moveHref || row.visitHref).map((row) => [row.uid, row.moveHref, row.visitHref]);
      assert.deepEqual(moving, [
        ["amara", `${INTAKE_PATH}/people/amara/move`, `${INTAKE_PATH}/people/amara/visit`],
        ["hana", `${INTAKE_PATH}/people/hana/move`, `${INTAKE_PATH}/people/hana/visit`],
        ["lena", `${INTAKE_PATH}/people/lena/move`, `${INTAKE_PATH}/people/lena/visit`],
      ], who);
      // Nobody planted apart, and no address, reaches the page or its payload.
      holdsNothingApart(drawn, who);
    }
  });

  // CHANGED ON PURPOSE: an intake's tab is drawn as the list of everybody on the course, not today's table.
  test("is drawn as the list of everybody on the course, with filters by role and by place and a search for names", async () => {
    fresh();
    const drawn = await draw(pages.people, "tess", on());
    for (const said of [
      "People 15",
      "Everybody 15",
      "Participants 7",
      "Facilitators 2",
      "Reviewers 1",
      "Leads 1",
      "Admins 1",
      "Offered 2",
      "Coming 7",
      "Left 2",
      "Gave their place back 1",
      "On this course as",
    ]) {
      assert.ok(drawn.text.includes(said), `missing ${JSON.stringify(said)}\n${drawn.text}`);
    }
    for (const absent of ["When they’re free", "Not said when they’re free", "Not on file", "Leads see names, degrees and replies", "Search names or degrees", "Coming?", "Haven’t said"]) {
      assert.ok(!drawn.text.includes(absent) && !drawn.html.includes(absent), `drew ${JSON.stringify(absent)}`);
    }
    assert.match(drawn.html, /placeholder="Find a person"/);
    assert.equal((drawn.html.match(/<th /g) ?? []).length, 4, "four columns for a lead: name, on this course as, group and More");
  });

  test("each row's application link opens on the intake's own Review for the lead and an admin", async () => {
    fresh();
    for (const who of ["tess", "zach"]) {
      for (const uid of ["amara", "pia", "nina", "omar"]) {
        const read = await reviewLib.readIntakeApplication(world.db, sessionOf(who), TERM, INTAKE, uid);
        assert.equal(read.ok, true, `${who} opens ${uid}'s application`);
      }
    }
  });

  test("no link and no words where the application on file opens for nobody (kept back), or the record is an invitation's whose status a seat overwrote", async () => {
    fresh();
    // Farah's application to AGI Strategy is kept back for a check, and Farah has a told seat in Group B all the same.
    world.db.seed("users/farah", userDoc(session("farah", "member", false, "Farah Hussain")));
    world.db.seed(appPath("farah", INTAKE), {
      ...sentApp("hana", INTAKE),
      uid: "farah",
      email: "farah@example.com",
      displayName: "Farah Hussain",
      keptBack: { reason: "unconfirmed-email", email: "unconfirmed", at: at("2027-01-20T10:00:00Z") },
    });
    world.db.seed(`courseEnrolments/${SPRING}__farah`, seat("farah", SPRING_B));
    // Sana said no thanks to Alignment Research's invitation, and has a completed seat in a group of its run.
    world.db.seed(`courseGroups/${TEAM}`, groupDoc({ runId: RUN_TWO, courseId: COURSE_TWO, name: "Team", facilitatorUids: [] }));
    world.db.seed(`courseEnrolments/${RUN_TWO}__sana`, { ...seat("sana", TEAM, { status: "completed" }), runId: RUN_TWO, courseId: COURSE_TWO });
    for (const [uid, programmeId, lead] of [["farah", INTAKE, "tess"], ["sana", INTAKE_TWO, "nadia"]]) {
      for (const who of [lead, "zach"]) {
        const tab = viewOf(await draw(pages.people, who, on(programmeId)), "rows");
        const row = tab.rows.find((each) => each.uid === uid);
        assert.equal(row.category, "holding", `${who}: ${uid} holds a place by the seat`);
        assert.equal(row.applicationHref, null, `${who}: ${uid} has no link to an application`);
        assert.equal("addedByHand" in row, false, `${who}: ${uid} is no "added by hand, no application"`);
        const menu = drawMenu(row);
        assert.ok(!menu.includes("/review/applications/") && !menu.includes("Added by hand"), `${who}: ${uid}'s menu draws neither`);
        const drawn = await draw(pages.person, who, about(uid, programmeId));
        const view = personView(drawn);
        assert.ok(view, `${who} about ${uid}`);
        assert.equal(view.application, undefined, `${who} about ${uid}: no Application card`);
        assert.ok(!drawn.text.includes("Open their application") && !drawn.text.includes("Added by hand"), `${who} about ${uid}`);
        assert.ok(!drawn.html.includes("/review/applications/"), `${who} about ${uid}`);
      }
    }
  });

  test("an intake joined by invitation: Invited and a no thanks, in the tab's words, and no application to open", async () => {
    fresh();
    const drawn = await draw(pages.people, "nadia", on(INTAKE_TWO));
    const view = viewOf(drawn, "rows");
    assert.deepEqual(rowsOf(view), [
      ["bea", "holding", null, "yes", "holding", null],
      ["pia", "holding", null, "yes", "holding", null],
      ["sana", "gave-back", null, "no", "gave-back", "Tue 2 Feb"],
      ["kofi", "invited", null, "not-yet", "invited", "Mon 1 Feb"],
    ]);
    assert.deepEqual(view.counts, { everyone: 3, coming: 2, "havent-said": 0, "not-said-free": 0, "gave-back": 1, invited: 1 });
    assert.equal(view.sentence, "2 hold a place; 1 gave theirs back.");
    assert.equal(view.rows.find((row) => row.uid === "kofi").status.until, null, "an intake stores no day to answer by");
    assert.ok(view.rows.every((row) => row.applicationHref === null), "an invitation is no application");
    assert.deepEqual(view.rows.map((row) => row.groupsHref), [`${TWO_PATH}/groups`, `${TWO_PATH}/groups`, null, null], "People in groups, for who holds a place");
    assert.ok(view.rows.every((row) => row.moveHref === null && row.visitHref === null), "the run has no group to move to");
    assert.ok(drawn.text.includes("Invited") && drawn.text.includes("Gave their place back"));
    holdsNothingApart(drawn, "nadia");
    // The other intake's lead, and the intake's own reviewer, read nothing of it.
    assert.match((await draw(pages.people, "tess", on(INTAKE_TWO))).text, /There is no programme here/);
  });

  test("somebody put on the course by hand: Coming? is \"Not asked\", and with no application on file the link is words", async () => {
    fresh();
    byHand();
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(pages.people, who, on());
      const view = viewOf(drawn, "rows");
      const row = (uid) => view.rows.find((each) => each.uid === uid);
      // Callum has a told seat in Group A, Ruth the run's accepted row alone: nothing of either is on file.
      assert.deepEqual(rowsOf({ rows: [row("callum"), row("ruth"), row("hana")] }), [
        ["callum", "holding", "Group A", "not-asked", "holding", null],
        ["ruth", "holding", null, "not-asked", "holding", null],
        ["hana", "holding", "Group A", "not-asked", "holding", null],
      ], who);
      for (const uid of ["callum", "ruth"]) {
        assert.equal(row(uid).applicationHref, null, `${who}: ${uid} has no application to open`);
        assert.equal(row(uid).addedByHand, true, `${who}: ${uid}`);
        assert.deepEqual(rowMenu.rowMenuOf(row(uid))[0], { kind: "words", label: "Added by hand, no application" }, `${who}: ${uid}`);
      }
      // Hana's application is on file (on hold): the link to it stays, and no words.
      assert.equal(row("hana").applicationHref, `${INTAKE_PATH}/review/applications/hana`, who);
      assert.equal("addedByHand" in row("hana"), false, who);
      assert.deepEqual(rowMenu.rowMenuOf(row("hana"))[0], { kind: "link", href: `${INTAKE_PATH}/review/applications/hana`, label: "See Hana’s application" }, who);
      // Everybody an offer placed is as before: the link, no words.
      assert.equal("addedByHand" in row("amara"), false, who);
      // Callum and Ruth hold places nobody asked about: under neither Coming nor Haven't said.
      assert.deepEqual(view.counts, { everyone: 14, coming: 6, "havent-said": 2, "not-said-free": 0, "gave-back": 3, invited: 0 }, who);
      assert.equal(view.sentence, "11 hold a place; 1 gave theirs back; 2 left.", who);
      // CHANGED ON PURPOSE: the list has no "Coming?" column; a place nobody offered with nothing on file is marked "Added by hand".
      const list = listOf(drawn);
      for (const uid of ["callum", "ruth"]) {
        assert.ok(list.rows.find((each) => each.uid === uid).pills.some((pill) => pill.label === "Added by hand" && pill.tone === "outline"), `${who}: ${uid}`);
      }
      assert.ok(!list.rows.find((each) => each.uid === "hana").pills.some((pill) => pill.label === "Added by hand"), `${who}: hana's application is on file`);
      // The menu as it opens under each row: the words, no address and no control to press; Hana's, the link.
      for (const uid of ["callum", "ruth"]) {
        const menu = drawMenu(row(uid));
        assert.ok(menu.includes("Added by hand, no application"), `${who}: ${uid}'s menu draws the words`);
        assert.ok(!menu.includes("/review/applications/"), `${who}: ${uid}'s menu links to no application`);
        assert.match(menu, /<span role="menuitem" aria-disabled="true"[^>]*>Added by hand, no application<\/span>/, `${who}: ${uid}: the words are marked as nothing to press`);
        assert.ok(!/<(a|button)\b[^>]*>Added by hand/.test(menu), `${who}: ${uid}: the words are no link and no button`);
      }
      const hanaMenu = drawMenu(row("hana"));
      assert.match(hanaMenu, new RegExp(`<a[^>]*href="${INTAKE_PATH}/review/applications/hana"[^>]*>See Hana’s application</a>`), who);
      assert.ok(!hanaMenu.includes("Added by hand"), who);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. A person's page
// ---------------------------------------------------------------------------

const personView = (drawn) => viewOf(drawn, "attendance");

describe("3. a person's page on an intake", () => {
  test("Amara's page: the place, the group, Move and Visit, the application's link, and nothing only the combined form holds", async () => {
    fresh();
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(pages.person, who, about("amara"));
      const view = personView(drawn);
      assert.ok(view, who);
      assert.equal(view.header.name, "Amara Okafor");
      assert.match(view.header.group, /^Group A/);
      assert.deepEqual(view.place.find((line) => line.key === "place").value, "Holds a place on AGI Strategy");
      assert.equal(view.move.href, `${INTAKE_PATH}/people/amara/move`);
      assert.equal(view.visit.href, `${INTAKE_PATH}/people/amara/visit`);
      assert.deepEqual(view.application, { href: `${INTAKE_PATH}/review/applications/amara`, label: "Open their application", line: null });
      assert.equal("free" in view, false, `${who}: when they're free is not read for staff on an intake`);
      assert.equal("claude" in view, false, `${who}: Claude and Pangram are not read on an intake`);
      assert.deepEqual(view.weeks.map((week) => week.weekNumber), [1, 2, 3], `${who}: the run's weeks`);
      // Each week Amara reached links to its reading on the Coursework tab, which opens for an intake, as on a programme.
      assert.deepEqual(
        view.weeks.map((week) => [week.weekNumber, week.readHref]),
        [1, 2, 3].map((n) => [n, `${INTAKE_PATH}/coursework/amara?week=${n}`]),
        who,
      );
      for (const n of [1, 2, 3]) {
        const reading = await draw(pages.coursework, who, about("amara"), { week: String(n) });
        assert.equal(reading.to, null, `${who}: week ${n}`);
        assert.ok(!reading.text.includes("There is no programme here"), `${who}: week ${n}'s reading says there is no programme here`);
      }
      // And the section's hint offers the reading, word for word as a programme's.
      assert.equal("noReading" in view, false, who);
      assert.ok(drawn.text.includes("Each week as it was set for them. Read a week to see what they wrote, with the question beside each answer."), who);
      assert.equal(view.notes.runId, SPRING);
      if (who === "tess") {
        assert.deepEqual(view.notes.lead, { roundId: TERM, programmeId: INTAKE }, "the lead's notes go through the intake's own route");
        assert.equal("email" in view, false, "the lead is never handed the address");
        assert.equal("joinedWeek" in view, false);
        holdsNothingApart(drawn, who);
      } else {
        assert.equal(view.notes.lead, null);
        assert.equal(view.email, "amara@example.com", "an admin reads the account's address, as on a programme");
        assert.equal(view.joinedWeek.action, `/api/admissions/forms/${TERM}/programmes/${INTAKE}/people/amara/joined-week`);
        holdsNothingApart(drawn, who, { address: "amara@example.com" });
      }
    }
  });

  test("somebody who gave a place back, left or was taken off is shown as the tab shows them", async () => {
    fresh();
    const cases = [
      // CHANGED ON PURPOSE: Nina's page read "Gave their place back · Tue 2 Feb". The reason Nina gave is now read
      // out to the intake's lead and an admin, in the words a programme's Overview reads a leaver's (see 3b).
      ["nina", `Gave their place back · Nina said: “${NEVER.reason}” · Tue 2 Feb`],
      ["omar", "Left the programme · Fri 12 Feb"],
      ["ines", "Taken off the programme · Mon 15 Feb"],
    ];
    for (const [uid, place] of cases) {
      const view = personView(await draw(pages.person, "tess", about(uid)));
      assert.equal(view.place.find((line) => line.key === "place").value, place, uid);
      assert.equal(view.move, undefined, uid);
    }
  });

  test("somebody put on the course by hand: their page says \"Not asked\", and with no application on file the words where the link would be", async () => {
    fresh();
    byHand();
    for (const who of ["tess", "zach"]) {
      for (const uid of ["callum", "ruth"]) {
        const drawn = await draw(pages.person, who, about(uid));
        const view = personView(drawn);
        assert.ok(view, `${who} about ${uid}`);
        assert.equal(view.place.find((line) => line.key === "place").value, "Holds a place on AGI Strategy", `${who} about ${uid}`);
        assert.equal(view.place.find((line) => line.key === "coming").value, "Not asked", `${who} about ${uid}`);
        assert.deepEqual(view.application, { href: null, label: "Added by hand, no application", line: null }, `${who} about ${uid}`);
        assert.ok(drawn.text.includes("Added by hand, no application"), `${who} about ${uid}`);
        assert.ok(!drawn.text.includes("Open their application") && !drawn.text.includes("Said they’re coming"), `${who} about ${uid}`);
        assert.ok(!drawn.html.includes(`/review/applications/${uid}`), `${who} about ${uid}`);
      }
      // Hana is on hold: nobody asked, and the application on file keeps its link.
      const hana = personView(await draw(pages.person, who, about("hana")));
      assert.equal(hana.place.find((line) => line.key === "coming").value, "Not asked", who);
      assert.deepEqual(hana.application, { href: `${INTAKE_PATH}/review/applications/hana`, label: "Open their application", line: null }, who);
    }
  });

  test("nobody the intake gives no place has a page there, a facilitator's seat on its run or not; a learner's seat is a place", async () => {
    fresh();
    for (const who of ["tess", "zach"]) {
      for (const uid of ["kofi", "sofia", "nobody", "no-such-person"]) {
        const drawn = await draw(pages.person, who, about(uid));
        assert.match(drawn.text, /Nobody to show here/, `${who} about ${uid}`);
        assert.equal(personView(drawn), null, `${who} about ${uid}`);
      }
      // Hana is on hold: no application gave Hana a place, so the told seat in Group A is the place.
      const hana = personView(await draw(pages.person, who, about("hana")));
      assert.ok(hana, `${who} about hana`);
      assert.equal(hana.place.find((line) => line.key === "place").value, "Holds a place on AGI Strategy", who);
      assert.match(hana.header.group, /^Group A/, who);
      assert.equal(hana.move.href, `${INTAKE_PATH}/people/hana/move`, who);
    }
  });
});

// ---------------------------------------------------------------------------
// 3b. What somebody said when their place ended
// ---------------------------------------------------------------------------

/** What Omar typed on leaving the run, kept on Omar's seat as leaving keeps it (planted where a test needs it). */
const OMAR_SAID = "My timetable moved after the second week.";
/** Words on Ines's seat, which staff took off: never a leaver's reason, whatever the seat carries. */
const INES_SEAT_SAYS = "Words on a seat that staff took off.";
/** Every reason planted for this section. */
const SAID_WORDS = [OMAR_SAID, NEVER.reason, INES_SEAT_SAYS];
/** Words left on Lena's seat from before Lena was put back: no reader takes them for a leaver's. */
const LENA_SEAT_SAYS = "Words on a seat from before it was put back.";
/** What Pia typed on leaving Alignment Research's run, planted where a test needs it. */
const PIA_SAID = "The team meets when I have labs.";

/** Where a person's page says their place stands. */
const placeLine = (view) => view.place.find((line) => line.key === "place").value;

/** Spring, with Omar's reason on Omar's seat and words on the seat Ines was taken off. */
function withReasons() {
  fresh();
  world.db.poke(`courseEnrolments/${SPRING}__omar`, { dropOutReason: OMAR_SAID });
  world.db.poke(`courseEnrolments/${SPRING}__ines`, { dropOutReason: INES_SEAT_SAYS });
}

/** None of `words` on a drawn page or in what it hands its components. */
function carriesNone(drawn, what, words = SAID_WORDS) {
  const payload = JSON.stringify(drawn.element ? stringsIn(drawn.element.props ?? {}) : []);
  for (const said of words) {
    assert.ok(!drawn.html.includes(said), `${what}: the page carries ${JSON.stringify(said)}`);
    assert.ok(!payload.includes(said), `${what}: the payload carries ${JSON.stringify(said)}`);
  }
}

describe("3b. what somebody said when their place on an intake ended, read by its lead and an admin alone", () => {
  test("the intake's lead and an admin read it where the place stands, in the Overview's words, between the status and its day", async () => {
    withReasons();
    const before = everything();
    for (const who of ["tess", "zach"]) {
      const places = {};
      for (const uid of ["omar", "nina", "ines"]) places[uid] = placeLine(personView(await draw(pages.person, who, about(uid))));
      assert.deepEqual(
        places,
        {
          // Left the run by themselves: the reason kept with the place on the run.
          omar: `Left the programme · Omar said: “${OMAR_SAID}” · Fri 12 Feb`,
          // Gave the place back before being in a group: the reason kept with that reply.
          nina: `Gave their place back · Nina said: “${NEVER.reason}” · Tue 2 Feb`,
          // Taken off by staff: no reason is a leaver's, whatever the seat carries, as on the Overview.
          ines: "Taken off the programme · Mon 15 Feb",
        },
        who,
      );
      const drawn = await draw(pages.person, who, about("omar"));
      assert.ok(drawn.text.includes(`Left the programme · Omar said: “${OMAR_SAID}” · Fri 12 Feb`), `${who}: ${drawn.text}`);
      carriesNone(drawn, `${who} on Omar's page`, [NEVER.reason, INES_SEAT_SAYS]);
      carriesNone(await draw(pages.person, who, about("nina")), `${who} on Nina's page`, [OMAR_SAID, INES_SEAT_SAYS]);
      carriesNone(await draw(pages.person, who, about("ines")), `${who} on Ines's page`);
      // Somebody holding a place, and somebody the intake gave none, carry nobody's.
      carriesNone(await draw(pages.person, who, about("amara")), `${who} on Amara's page`);
      const kofi = await draw(pages.person, who, about("kofi"));
      assert.equal(personView(kofi), null, `${who}: Kofi holds no place`);
      carriesNone(kofi, `${who} on Kofi's page`);
    }
    // Reading it writes nothing and sends nothing.
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("with no reason given, the status and its day, and nothing in between", async () => {
    fresh();
    // Omar's seat carries no reason as made; Nina's reply is made to say none.
    world.db.poke(appPath("nina", INTAKE), { "reply.reason": "" });
    for (const who of ["tess", "zach"]) {
      assert.equal(placeLine(personView(await draw(pages.person, who, about("omar")))), "Left the programme · Fri 12 Feb", who);
      assert.equal(placeLine(personView(await draw(pages.person, who, about("nina")))), "Gave their place back · Tue 2 Feb", who);
    }
  });

  test("a list never carries it: the People tab, for the two who read the pages it opens", async () => {
    withReasons();
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(pages.people, who, on());
      const view = viewOf(drawn, "rows");
      for (const uid of ["omar", "nina", "ines"]) {
        const row = view.rows.find((each) => each.uid === uid);
        assert.ok(row, `${who}: ${uid} is a row`);
        assert.equal(row.status.kind === "gave-back" ? row.status.reason : null, null, `${who}: ${uid}'s row carries a reason`);
      }
      carriesNone(drawn, `${who} on the People tab`);
    }
  });

  test("everybody else is handed none of it, on any person's page or in what the page hands on", async () => {
    withReasons();
    // Everybody the suite asks as but the two who read it: the intake's reviewer, the lead of the term's other
    // intake, an Autumn lead, the facilitators of Omar's group (Sofia) and of the other (Rahul), somebody holding a
    // place, committee of both kinds named on nothing, a member on nothing, and somebody signed out.
    for (const [who, what] of PERSONAS) {
      if (who === "tess" || who === "zach") continue;
      for (const uid of ["omar", "nina", "ines"]) {
        const drawn = await draw(pages.person, who, about(uid));
        assert.equal(personView(drawn), null, `${what} on ${uid}'s page: handed a person's page`);
        carriesNone(drawn, `${what} on ${uid}'s page`);
      }
    }
    // A view-as session viewing the lead.
    world.viewAs = true;
    try {
      for (const uid of ["omar", "nina"]) carriesNone(await draw(pages.person, "tess", about(uid)), `view-as the lead, on ${uid}'s page`);
    } finally {
      world.viewAs = false;
    }
  });

  test("a facilitator's door opens on somebody in their group whose records hold a reason, and hands on none of it", async () => {
    withReasons();
    // Nina gave the place back with a reason, and a told seat in Rahul's Group A is planted for Nina all the same;
    // Lena's seat in Sofia's Group B, put back after a take-off, still carries words from before.
    world.db.seed(`courseEnrolments/${SPRING}__nina`, seat("nina", SPRING_A));
    world.db.poke(`courseEnrolments/${SPRING}__lena`, { dropOutReason: LENA_SEAT_SAYS });
    for (const [who, groupId, uid] of [["rahul", SPRING_A, "nina"], ["sofia", SPRING_B, "lena"]]) {
      const drawn = await draw(pages.cut, who, { runId: SPRING, groupId, uid });
      assert.ok(personView(drawn), `${who}'s group door is shut on ${uid}, so it shows nothing either way`);
      carriesNone(drawn, `${who}'s group door, about ${uid}`, [...SAID_WORDS, LENA_SEAT_SAYS]);
    }
    // The intake's lead reads Nina's own reason still: the planted seat is not a place (the person's answer wins).
    assert.equal(placeLine(personView(await draw(pages.person, "tess", about("nina")))), `Gave their place back · Nina said: “${NEVER.reason}” · Tue 2 Feb`);
  });

  test("the term's other intake: its own lead reads its leaver's reason; its list, and this intake's lead, carry none", async () => {
    withReasons();
    // Pia, who holds Alignment Research's place, left its run with a reason.
    world.db.seed(`courseGroups/${TEAM}`, groupDoc({ runId: RUN_TWO, courseId: COURSE_TWO, name: "Team", facilitatorUids: [] }));
    world.db.seed(`courseEnrolments/${RUN_TWO}__pia`, {
      ...seat("pia", TEAM, { status: "withdrawn", droppedOutAt: at("2027-02-11T10:00:00Z"), dropOutReason: PIA_SAID }),
      runId: RUN_TWO,
      courseId: COURSE_TWO,
    });
    const own = personView(await draw(pages.person, "nadia", about("pia", INTAKE_TWO)));
    assert.equal(placeLine(own), `Left the programme · Pia said: “${PIA_SAID}” · Thu 11 Feb`, "the other intake's lead reads its own leaver's reason");
    carriesNone(await draw(pages.people, "nadia", on(INTAKE_TWO)), "the other intake's lead on that intake's People", [PIA_SAID]);
    for (const uid of ["omar", "nina"]) carriesNone(await draw(pages.person, "nadia", about(uid)), `the other intake's lead on ${uid}'s page`);
    const across = await draw(pages.person, "tess", about("pia", INTAKE_TWO));
    assert.equal(personView(across), null, "this intake's lead is handed a page on the other intake");
    carriesNone(across, "this intake's lead on the other intake's leaver", [PIA_SAID]);
  });

  test("a track lead of the run, a holder of a course permission with no role on the intake, a replaced lead and a lead below the bar are handed none of it", async () => {
    // Yusuf is made a track lead of the Spring run, with the flag the admissions pages open on; Cara approves
    // courses and has no role on Spring. Each gets past the admissions pages' gate to the page's own.
    withReasons();
    world.db.poke(`courseRuns/${SPRING}`, { trackLeadUids: ["yusuf"] });
    world.db.poke("users/yusuf", { admissionsReviewer: true });
    CAST.cara = CAST.cara ?? { ...session("cara", "member", false, "Cara Lowe"), permissions: { ...CAST.amara.permissions, approveCourse: true, draftCourse: true } };
    world.db.seed("users/cara", { ...userDoc(CAST.cara), permissions: { approveCourse: true, draftCourse: true } });
    const handedNone = async (who, what, answered = null) => {
      for (const uid of ["omar", "nina"]) {
        const drawn = await draw(pages.person, who, about(uid));
        assert.equal(personView(drawn), null, `${what} on ${uid}'s page: handed a person's page`);
        carriesNone(drawn, `${what} on ${uid}'s page`);
        if (answered) assert.match(drawn.text, answered, `${what} on ${uid}'s page: ${drawn.to ?? drawn.text.slice(0, 200)}`);
      }
    };
    // Both reach the page's own gate, which finds no role on the intake.
    await handedNone("yusuf", "a track lead of the run", /There is no programme here/);
    await handedNone("cara", "a holder of a course permission with no role on the intake", /There is no programme here/);
    // Tess is replaced as the intake's lead by Yusuf, who then reads it, and Tess does not.
    withReasons();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.leadUid`]: "yusuf" });
    world.db.poke("users/yusuf", { admissionsReviewer: true });
    await handedNone("tess", "a lead who was replaced");
    assert.equal(placeLine(personView(await draw(pages.person, "yusuf", about("omar")))), `Left the programme · Omar said: “${OMAR_SAID}” · Fri 12 Feb`, "the new lead");
    // Tess is the intake's lead still, and no longer committee: below the bar a lead is appointed behind.
    withReasons();
    world.db.poke("users/tess", { role: "member", suRecognised: false });
    await handedNone("tess", "a lead whose account no longer meets the lead's bar");
  });

  test("somebody who enrolled themselves: their reason is an admin's alone, as their leave page told them", async () => {
    withReasons();
    world.db.poke(`courseEnrolments/${SPRING}__omar`, { selfEnrolled: true });
    const lead = await draw(pages.person, "tess", about("omar"));
    assert.equal(placeLine(personView(lead)), "Left the programme · Fri 12 Feb");
    carriesNone(lead, "the lead on the page of somebody who enrolled themselves");
    assert.equal(placeLine(personView(await draw(pages.person, "zach", about("omar")))), `Left the programme · Omar said: “${OMAR_SAID}” · Fri 12 Feb`);
    // A place the intake gave is read by both, as before (the first test in this section).
  });

  test("they are named by the name they go by, as the Overview names a leaver", async () => {
    withReasons();
    world.db.poke("users/omar", { "profile.preferredName": "Omi Haddad" });
    for (const who of ["tess", "zach"]) {
      assert.equal(placeLine(personView(await draw(pages.person, who, about("omar")))), `Left the programme · Omi said: “${OMAR_SAID}” · Fri 12 Feb`, who);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Every route those pages send
// ---------------------------------------------------------------------------

/** One request to a real handler as `who`. */
const ask = (who, handler, params, { body, viewAs = false } = {}) => w.call(who, handler, params, { body, viewAs });

/** What the route answers anybody it does not let through, as on an Autumn programme. */
const PERSON_ROUTE = (who) => (who === null ? 401 : who === "lloyd" ? 403 : 404);
/** The notes: nobody is shown the notes about themselves, before anything else. */
const NOTES_ROUTE = (who) => (who === null ? 401 : who === "lloyd" || who === "amara" ? 403 : 404);
/** "In the group since week N" is an admin's alone, refused before the term is read. */
const ADMINS_ONLY = (who) => (who === null ? 401 : 403);

const LEAD = ["zach", "tess"];
const MOVE_TO_B = { toGroupId: SPRING_B };
const VISIT_B = { weekNumber: 4, hostGroupId: SPRING_B };

/**
 * What a row needs made first, so that it reaches its action: a move's or a
 * visit's preview (its week and the count of emails the press sends back), or
 * a visit arranged by an admin to call off.
 */
async function needs(kind) {
  if (kind === "move-preview") {
    const preview = await ask("zach", R.move.POST, about("amara"), { body: { ...MOVE_TO_B, preview: true } });
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    return { weekNumber: preview.body.preview.weekNumber, emails: preview.body.preview.emails };
  }
  if (kind === "visit-preview" || kind === "visit") {
    const preview = await ask("zach", R.visit.POST, about("amara"), { body: { ...VISIT_B, preview: true } });
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    if (kind === "visit") {
      const arranged = await ask("zach", R.visit.POST, about("amara"), { body: { ...VISIT_B, emailCount: preview.body.preview.emails, overLimit: false } });
      assert.equal(arranged.status, 200, JSON.stringify(arranged.body));
    }
    return { emails: preview.body.preview.emails };
  }
  return {};
}

/** Who a row emails when it is done: the person, and the two groups' facilitators. */
const MOVE_MAIL = ["amara@example.com", "rahul@example.com", "sofia@example.com"];

/**
 * Every route the four pages send, about Amara (in Group A, told), on the
 * intake. `through` is who the same route lets through on an Autumn
 * programme: an admin and the programme's lead, and for "In the group since
 * week N" an admin alone. `ok` is what each of them is answered, the action
 * done; `refused` what everybody else is answered.
 */
const ROUTES = [
  { label: "a move, previewed", handler: R.move.POST, params: about("amara"), body: () => ({ ...MOVE_TO_B, preview: true }), through: LEAD, ok: 200, refused: PERSON_ROUTE },
  {
    label: "a move",
    handler: R.move.POST,
    params: about("amara"),
    needs: "move-preview",
    body: (ctx) => ({ ...MOVE_TO_B, weekNumber: ctx.weekNumber, emailCount: ctx.emails }),
    through: LEAD,
    ok: 200,
    refused: PERSON_ROUTE,
    mail: MOVE_MAIL,
  },
  { label: "a visit, previewed", handler: R.visit.POST, params: about("amara"), body: () => ({ ...VISIT_B, preview: true }), through: LEAD, ok: 200, refused: PERSON_ROUTE },
  {
    label: "a visit",
    handler: R.visit.POST,
    params: about("amara"),
    needs: "visit-preview",
    body: (ctx) => ({ ...VISIT_B, emailCount: ctx.emails, overLimit: false }),
    through: LEAD,
    ok: 200,
    refused: PERSON_ROUTE,
    mail: MOVE_MAIL,
  },
  {
    label: "a visit, called off",
    handler: R.visit.POST,
    params: about("amara"),
    needs: "visit",
    body: (ctx) => ({ weekNumber: 4, callOff: true, emailCount: ctx.emails }),
    through: LEAD,
    ok: 200,
    refused: PERSON_ROUTE,
    mail: MOVE_MAIL,
  },
  {
    label: "the week Amara has been in Group A since",
    handler: R.joined.POST,
    params: about("amara"),
    body: () => ({ weekNumber: 2, reason: "Joined a week late, by arrangement." }),
    through: ["zach"],
    ok: 200,
    refused: ADMINS_ONLY,
  },
  {
    label: "the notes, read",
    handler: R.notes.GET,
    params: about("amara"),
    through: LEAD,
    ok: 200,
    refused: NOTES_ROUTE,
    // The lead is sent the note kept for leads and never the one an admin kept for admins; an admin both.
    check: (who, body) => {
      const ids = body.notes.map((note) => note.id).sort();
      assert.deepEqual(ids, who === "tess" ? ["spring-tess"] : ["spring-admins", "spring-tess"], `${who}: the notes sent`);
      if (who === "tess") assert.ok(!JSON.stringify(body).includes(NEVER.adminNote), "the lead was sent the admins' note");
    },
  },
  {
    label: "a note, kept",
    handler: R.notes.POST,
    params: about("amara"),
    body: () => ({ text: "Settled into the group well.", audience: "leads" }),
    through: LEAD,
    ok: 200,
    refused: NOTES_ROUTE,
  },
  {
    label: "a note, changed",
    handler: R.note.PATCH,
    params: { ...about("amara"), noteId: "spring-tess" },
    body: () => ({ text: "Asks good questions, and listens.", audience: "leads" }),
    through: LEAD,
    ok: 200,
    refused: NOTES_ROUTE,
  },
  { label: "a note, deleted", handler: R.note.DELETE, params: { ...about("amara"), noteId: "spring-tess" }, through: LEAD, ok: 200, refused: NOTES_ROUTE },
];

/** A fresh world for one request, with what the row needs made first. */
async function prepared(row) {
  fresh();
  const ctx = row.needs ? await needs(row.needs) : {};
  world.mail.length = 0;
  return { body: row.body ? row.body(ctx) : undefined };
}

describe("4. every route the pages send, about somebody on the intake", () => {
  for (const row of ROUTES) {
    test(`${row.label} (${row.handler.name}): done for ${row.through.join(", ")}; refused for everybody else, who changes nothing`, async () => {
      for (const [who, what] of PERSONAS) {
        const { body } = await prepared(row);
        const before = everything();
        const answer = await ask(who, row.handler, row.params, { body });
        if (row.through.includes(who)) {
          assert.equal(answer.status, row.ok, `${what}: ${JSON.stringify(answer.body)}`);
          assert.deepEqual(world.mail.map((message) => message.to).sort(), row.mail ?? [], `${what}: who was emailed`);
          assert.deepEqual(addressesIn(JSON.stringify(answer.body ?? {})), [], `${what}: an address in the answer`);
          if (row.check) row.check(who, answer.body);
        } else {
          assert.equal(answer.status, row.refused(who), `${what}: ${JSON.stringify(answer.body)}`);
          assert.equal(everything(), before, `${what}: a refusal wrote something`);
          assert.equal(world.mail.length, 0, `${what}: a refusal emailed somebody`);
        }
      }
    });
  }

  test("a view-as session is refused every write first, and nothing is written or sent", async () => {
    for (const row of ROUTES) {
      if (row.handler.name === "GET") continue;
      const { body } = await prepared(row);
      const before = everything();
      const answer = await ask("zach", row.handler, row.params, { body, viewAs: true });
      assert.equal(answer.status, 403, `${row.label} (${row.handler.name})`);
      assert.equal(everything(), before, row.label);
      assert.equal(world.mail.length, 0, row.label);
    }
  });

  test("somebody who holds no place on the intake is refused, though a seat on its run would do for the run", async () => {
    fresh();
    // Nina said they can't make it, and has a told seat in Group A: the run's own plan would move Nina. The
    // answer on Nina's own application wins over the seat, so Nina holds no place on the intake.
    world.db.seed(`courseEnrolments/${SPRING}__nina`, seat("nina", SPRING_A));
    const plan = await w.lib("courses", "staffMove", "plan.ts");
    world.course = true;
    const facts = await plan.readMoveFacts(world.db, SPRING, "nina");
    world.course = false;
    assert.equal(facts.ok, true, "the seat alone is a place the run's plan would move");
    const before = everything();
    for (const who of LEAD) {
      const moved = await ask(who, R.move.POST, about("nina"), { body: { ...MOVE_TO_B, preview: true } });
      assert.deepEqual([moved.status, moved.body.error], [404, "This person doesn’t hold a place on this course."], who);
      const visited = await ask(who, R.visit.POST, about("nina"), { body: { ...VISIT_B, preview: true } });
      assert.deepEqual([visited.status, visited.body.error], [404, "This person doesn’t hold a place on this course."], who);
      const notes = await ask(who, R.notes.GET, about("nina"));
      assert.deepEqual([notes.status, notes.body.error], [404, "They don’t hold a place on this programme or facilitate one of its groups."], who);
      for (const Page of [pages.move, pages.visit]) {
        assert.match((await draw(Page, who, about("nina"))).text, /This person doesn’t hold a place on this course\./, who);
      }
    }
    const joined = await ask("zach", R.joined.POST, about("nina"), { body: { weekNumber: 2, reason: "Joined a week late." } });
    assert.deepEqual([joined.status, joined.body.error], [404, "They don’t hold a place on this course, so there’s no week to set."]);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("somebody the run alone places holds a place for every page and preview: Hana, on hold, with a told seat", async () => {
    fresh();
    const before = everything();
    for (const who of LEAD) {
      const moved = await ask(who, R.move.POST, about("hana"), { body: { ...MOVE_TO_B, preview: true } });
      assert.equal(moved.status, 200, `${who}: ${JSON.stringify(moved.body)}`);
      const visited = await ask(who, R.visit.POST, about("hana"), { body: { ...VISIT_B, preview: true } });
      assert.equal(visited.status, 200, `${who}: ${JSON.stringify(visited.body)}`);
      const notes = await ask(who, R.notes.GET, about("hana"));
      assert.equal(notes.status, 200, `${who}: ${JSON.stringify(notes.body)}`);
      for (const Page of [pages.move, pages.visit]) {
        assert.doesNotMatch((await draw(Page, who, about("hana"))).text, /This person doesn’t hold a place on this course\./, who);
      }
    }
    assert.equal(everything(), before, "a preview and a read write nothing");
    assert.equal(world.mail.length, 0);
  });

  test("a course the caller has no role on is not in the term, in a per-course term's words; Autumn's words are as they were", async () => {
    fresh();
    for (const who of ["nadia", "claudia", "amara", "nobody"]) {
      const moved = await ask(who, R.move.POST, about("amara"), { body: { ...MOVE_TO_B, preview: true } });
      assert.deepEqual([moved.status, moved.body.error], [404, "That course is not in this term."], who);
      const visited = await ask(who, R.visit.POST, about("amara"), { body: { ...VISIT_B, preview: true } });
      assert.deepEqual([visited.status, visited.body.error], [404, "That course is not in this term."], who);
    }
    // Tess leads nothing on Autumn's AGI Strategy, and a term nobody made is no per-course term.
    for (const params of [{ roundId: ROUND, programmeId: AGI, uid: "amara" }, { roundId: "no-such-term__t0000000", programmeId: INTAKE, uid: "amara" }]) {
      const moved = await ask("tess", R.move.POST, params, { body: { ...MOVE_TO_B, preview: true } });
      assert.deepEqual([moved.status, moved.body.error], [404, "That programme is not on this form."], params.roundId);
      const visited = await ask("tess", R.visit.POST, params, { body: { ...VISIT_B, preview: true } });
      assert.deepEqual([visited.status, visited.body.error], [404, "That programme is not on this form."], params.roundId);
    }
  });

  test("the reminder to say when they're free answers an intake as it always has: no programme here, and nobody is emailed", async () => {
    fresh();
    const before = everything();
    for (const [who, what] of PERSONAS) {
      const answer = await ask(who, R.remind.POST, on(), { body: { emails: 3 } });
      if (who === null) assert.equal(answer.status, 401, what);
      else assert.deepEqual([answer.status, answer.body.error], [404, "There is no programme here."], what);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("a facilitator of the intake's group has notes kept about them by the lead, as on a programme", async () => {
    fresh();
    const answer = await ask("tess", R.notes.GET, about("sofia"));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
  });
});

// ---------------------------------------------------------------------------
// 5. Where the writes land
// ---------------------------------------------------------------------------

/** Every document that is not Spring's AGI Strategy run's, by path: what a write for the intake must leave alone. */
const beyondSpring = () =>
  new Map(
    world.db
      .paths()
      .filter((path) => !path.includes("spring-2027") && world.db.read(path)?.runId !== SPRING)
      .map((path) => [path, JSON.stringify(world.db.read(path))]),
  );
/** The paths, outside Spring's run, that differ from `before`. */
function changedBeyondSpring(before) {
  const after = beyondSpring();
  return [...new Set([...before.keys(), ...after.keys()])].filter((path) => before.get(path) !== after.get(path)).sort();
}

describe("5. what the intake's lead and an admin write lands on the intake's run, and nothing of Autumn's changes", () => {
  test("a move, a visit, the week somebody joined and a note", async () => {
    fresh();
    const autumn = beyondSpring();
    const autumnSeats = JSON.stringify(world.db.paths().filter((path) => path.startsWith(`courseEnrolments/${RUN.agi}__`)).map((path) => world.db.read(path)));

    const preview = await ask("tess", R.move.POST, about("amara"), { body: { ...MOVE_TO_B, preview: true } });
    const moved = await ask("tess", R.move.POST, about("amara"), { body: { ...MOVE_TO_B, weekNumber: preview.body.preview.weekNumber, emailCount: preview.body.preview.emails } });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__amara`).groupId, SPRING_B, "Amara is in Group B");

    const visit = await ask("tess", R.visit.POST, about("lena"), { body: { weekNumber: 4, hostGroupId: SPRING_A, preview: true } });
    assert.equal(visit.status, 200, JSON.stringify(visit.body));
    const visited = await ask("tess", R.visit.POST, about("lena"), { body: { weekNumber: 4, hostGroupId: SPRING_A, emailCount: visit.body.preview.emails, overLimit: false } });
    assert.equal(visited.status, 200, JSON.stringify(visited.body));
    assert.deepEqual(world.db.read(`courseEnrolments/${SPRING}__lena`).visits.map((each) => [each.weekNumber, each.groupId]), [[4, SPRING_A]]);

    const joined = await ask("zach", R.joined.POST, about("rahul"), { body: { weekNumber: 2, reason: "Joined a week late, by arrangement." } });
    assert.equal(joined.status, 200, JSON.stringify(joined.body));
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__rahul`).joinedWeekNumber, 2);

    const kept = await ask("tess", R.notes.POST, about("lena"), { body: { text: "Keen to help run a session.", audience: "leads" } });
    assert.equal(kept.status, 200, JSON.stringify(kept.body));
    const note = world.db.read(`memberNotes/${kept.body.id}`);
    assert.deepEqual([note.uid, note.runId, note.authorUid, note.audience], ["lena", SPRING, "tess", "leads"]);

    // Outside the run, only the presser's own count of these emails moves: one count for every run, as on a programme (`limits.ts`).
    assert.deepEqual(
      changedBeyondSpring(autumn),
      ["courseNudges/emailrate__staffmover__tess", "courseNudges/emailrate__visitpresser__tess"],
      "something that is not the intake's run's changed",
    );
    assert.equal(
      JSON.stringify(world.db.paths().filter((path) => path.startsWith(`courseEnrolments/${RUN.agi}__`)).map((path) => world.db.read(path))),
      autumnSeats,
      "an Autumn seat changed",
    );
    // The page shows it: Amara is now in Group B.
    const page = await draw(pages.people, "tess", on());
    assert.equal(viewOf(page, "rows").rows.find((row) => row.uid === "amara").group, "Group B");
  });
});

// ---------------------------------------------------------------------------
// 6. Autumn, as before
// ---------------------------------------------------------------------------

describe("6. a programme on Autumn's combined form is read exactly as before", () => {
  test("the hub's loader answers Autumn's tab with the tab's own loader's answer, for every reader", async () => {
    fresh();
    for (const [who] of PERSONAS) {
      if (who === null) continue;
      const user = sessionOf(who);
      const hub = await hubPeople.loadHubProgrammePeople(world.db, user, ROUND, AGI);
      const own = await peopleLib.loadProgrammePeople(world.db, user, ROUND, AGI);
      assert.deepEqual(hub, own, who);
    }
    const claudia = await hubPeople.loadHubProgrammePeople(world.db, sessionOf("claudia"), ROUND, AGI);
    assert.equal(claudia.status, "ok");
    assert.equal("perCourse" in claudia.view, false);
  });

  test("Autumn's tab still draws when people are free, the degree line's search and the line about what a lead sees", async () => {
    fresh();
    const drawn = await draw(pages.people, "claudia", { roundId: ROUND, programmeId: AGI });
    for (const said of ["When they’re free", "Not said when they’re free", "Leads see names, degrees and replies. Email addresses and access requirements stay with admins."]) {
      assert.ok(drawn.text.includes(said), `missing ${JSON.stringify(said)}`);
    }
    assert.match(drawn.html, /placeholder="Search names or degrees"/);
    assert.equal((drawn.html.match(/<th /g) ?? []).length, 6);
  });

  test("whether somebody holds a place on an intake answers no for a combined form, whose pages never ask it", async () => {
    fresh();
    const hub = await w.lib("applications", "people", "hubLoad.ts");
    const form = await (await w.lib("applications", "repo.ts")).loadForm(world.db, ROUND);
    assert.equal(await hub.holdsPlaceOnIntake(world.db, sessionOf("claudia"), form, AGI, "amara"), false, "never asked of a combined form");
  });
});

// ---------------------------------------------------------------------------
// 7. Leaving the intake's course: who reads the reason
// ---------------------------------------------------------------------------

describe("7. the page where somebody leaves the intake's course says who reads the reason, by name", () => {
  /** The line under the reason's box, as Amara is drawn it. */
  async function readersLine() {
    const drawn = await draw(pages.leave, "amara", { runId: SPRING });
    assert.equal(drawn.to, null, "Amara can leave the course");
    assert.equal(drawn.wrote, false);
    const line = /Why are you leaving\? \(optional\) (.*?) Type /.exec(drawn.text);
    assert.ok(line, drawn.text);
    return line[1];
  }

  test("the intake's lead by first name, with the course's name, in the sentence a programme's lead is named in", async () => {
    fresh();
    assert.equal(await readersLine(), "Only Tess, who leads AGI Strategy Fellowship, and admins read this.");
    // And the rest of the page names the course as it did.
    const drawn = await draw(pages.leave, "amara", { runId: SPRING });
    assert.ok(drawn.text.includes("Leave AGI Strategy Fellowship?"), drawn.text);
  });

  test("with no lead, or a lead who no longer stands, the sentence it says with none", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.leadUid`]: null });
    assert.equal(await readersLine(), "Only the programme’s lead and admins read this.");
    fresh();
    // Tess is no longer committee: named on the intake still, and nobody leads it by that name.
    world.db.poke("users/tess", { role: "member", suRecognised: false });
    assert.equal(await readersLine(), "Only the programme’s lead and admins read this.");
    fresh();
    // Tess stands, with no name on record to say: never "Only , who leads".
    world.db.poke("users/tess", { displayName: "", "profile.preferredName": "" });
    assert.equal(await readersLine(), "Only the programme’s lead and admins read this.");
  });
});

// ---------------------------------------------------------------------------
// 8. The list of everybody, the roles given from People, and a person's panel
// ---------------------------------------------------------------------------

const listLib = await w.lib("applications", "people", "intakeList.ts");
const listViewLib = await w.lib("applications", "people", "intakeListView.ts");
const roleLib = await w.lib("applications", "people", "roleActions.ts");
const roleWordsLib = await w.lib("applications", "people", "roleActionWords.ts");
const panelLib = await w.lib("courses", "personPage", "panel.ts");
const roleChoicesLib = await w.lib("applications", "people", "roleChoices.ts");
const intakeRoute = await w.formRoute("programmes", "[programmeId]", "intake");
const reviewersRoute = await w.formRoute("programmes", "[programmeId]", "review", "setup", "reviewers");

/** The panel a page hands its component, read off the element, wherever it is handed (a child, or a prop of the page's). */
function panelOf(drawn) {
  const visit = (node) => {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = visit(child);
        if (found) return found;
      }
      return null;
    }
    if (node.props?.panel && Array.isArray(node.props.panel.pills)) return node.props.panel;
    for (const value of Object.values(node.props ?? node)) {
      if (!value || typeof value !== "object") continue;
      const found = visit(value);
      if (found) return found;
    }
    return null;
  };
  return drawn.element ? visit(drawn.element) : null;
}

// CHANGED ON PURPOSE: a row gains `groupUnder`, the day to answer by under a group asked and not accepted, and
// `phoneGroup`, its second line on a phone.
const ROW_FIELDS = ["filters", "firstName", "group", "groupUnder", "name", "named", "phoneGroup", "pills", "place", "uid", "under"].sort();
const pillsOf = (row) => row.pills.map((pill) => `${pill.label}:${pill.tone}`);

describe("8. the list of everybody on an intake, the roles from People, and a person's panel", () => {
  test("every role, every place and every admin a row, in the rulings' tones, counted as the list of everybody counts", async () => {
    fresh();
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(pages.people, who, on());
      const list = listOf(drawn);
      assert.ok(list, who);
      const everybody = await everybodyLib.loadEverybodyOnIntake(world.db, sessionOf(who), TERM, INTAKE, NOW);
      for (const [key, count] of Object.entries(list.counts)) {
        assert.equal(count, everybody.view.counts[key], `${who}: ${key}`);
        assert.equal(list.rows.filter((row) => row.filters.includes(key)).length, count, `${who}: ${key} draws as many rows as it counts`);
      }
      const row = (uid) => list.rows.find((each) => each.uid === uid);
      assert.equal(list.rows[0].uid, "tess", `${who}: the lead first`);
      assert.equal(list.rows[1].uid, "zach", `${who}: then the admin who holds no role here`);
      assert.deepEqual(pillsOf(row("tess")), ["Lead:accent"]);
      assert.deepEqual(pillsOf(row("zach")), ["Admin:accent"]);
      assert.deepEqual(pillsOf(row("lloyd")), ["Reviewer:neutral"]);
      assert.deepEqual(pillsOf(row("rahul")), ["Facilitator:live", "Participant:neutral"]);
      assert.deepEqual(pillsOf(row("sofia")), ["Facilitator:live"]);
      assert.deepEqual([pillsOf(row("amara")), row("amara").group], [["Participant:neutral"], "Group A"]);
      assert.deepEqual([pillsOf(row("bea")), row("bea").group], [["Participant:neutral"], "Not placed"]);
      assert.deepEqual([pillsOf(row("pia")), row("pia").group], [["Offered:warning", "Second course:outline"], "Not placed"]);
      assert.deepEqual(pillsOf(row("tariq")), ["Offered:warning"]);
      assert.deepEqual([pillsOf(row("omar")), row("omar").under, row("omar").group], [["Left:neutral"], "Fri 12 Feb", "Was in Group B"]);
      assert.deepEqual([pillsOf(row("ines")), row("ines").under, row("ines").group], [["Taken off:neutral"], "Mon 15 Feb", "None"]);
      assert.deepEqual([pillsOf(row("nina")), row("nina").under, row("nina").filters], [[], "Gave their place back, Tue 2 Feb", ["gave-back"]]);
      assert.deepEqual([row("tess").group, row("lloyd").group, row("zach").group], ["None", "None", "None"]);
      // Only a row of the tab's own (a place held or given back) can be ticked for next time, or has a page.
      assert.deepEqual(list.rows.filter((each) => each.place).map((each) => each.uid).sort(), viewOf(drawn, "rows").rows.map((each) => each.uid).sort(), who);
      for (const each of list.rows) assert.deepEqual(Object.keys(each).sort(), ROW_FIELDS, `${who}: ${each.uid}'s fields`);
      holdsNothingApart(drawn, who);
    }
  });

  test("the list's words: a name opens the panel, and the menus, filters and head are the list's own", async () => {
    fresh();
    const drawn = await draw(pages.people, "zach", on());
    assert.match(drawn.html, /<h2[^>]*>People(?:<!-- -->)? <span[^>]*>15<\/span><\/h2>/);
    assert.match(drawn.html, new RegExp(`<a[^>]*href="${INTAKE_PATH}/people/amara"[^>]*>Amara Okafor</a>`), "a name with a page links to it");
    const lloyd = /<a[^>]*href="([^"]*)"[^>]*>Lloyd Brandon<\/a>/.exec(drawn.html);
    assert.equal(lloyd?.[1].replace(/&amp;/g, "&"), `${INTAKE_PATH}/people?person=lloyd`, "a name with no page opens the panel");
    assert.match(drawn.html, /<button[^>]*><span>Add somebody<\/span><\/button>/, "Add somebody in the list's head");
    // The reviewer and the other intake's lead are given no list.
    for (const who of ["lloyd", "nadia"]) assert.equal(listOf(await draw(pages.people, who, on())), null, who);
  });

  test("a co-lead is given the list and a person's panel as the lead is, and is offered reviewers alone", async () => {
    fresh();
    const lead = listOf(await draw(pages.people, "tess", on()));
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.coLeadUids`]: ["nadia"] });
    const drawn = await draw(pages.people, "nadia", on(), { person: "amara" });
    const list = listOf(drawn);
    assert.ok(list, "the co-lead is given the list");
    assert.deepEqual(list.counts, { ...lead.counts, everybody: lead.counts.everybody + 1, leads: lead.counts.leads + 1 }, "the co-lead is counted among the leads");
    assert.deepEqual(pillsOf(list.rows.find((each) => each.uid === "nadia")), ["Lead:accent"]);
    assert.equal(panelOf(drawn)?.uid, "amara", "the co-lead opens a person's panel");
    const choices = await roleChoicesLib.loadRoleChoices(world.db, sessionOf("nadia"), TERM, INTAKE);
    assert.equal(choices.reader, "lead");
    assert.ok(!roleLib.roleActionsFor(choices, "lloyd").includes("make-lead"), "a co-lead makes no lead");
  });

  test("the roles from People: who is offered which, and what a lead's change sends", () => {
    const roles = (over = {}) => ({
      reader: "admin",
      eligible: [{ uid: "tess", admin: false }, { uid: "lloyd", admin: false }, { uid: "siteadmin", admin: true }, { uid: "quill", admin: false }],
      leadUid: "tess",
      coLeadUids: [],
      reviewerUids: ["lloyd", "below"],
      leadNames: ["Tess Okoro"],
      roomForALead: true,
      courseName: "Course name",
      termLabel: "Term label",
      reviewApi: "/api/x/review",
      ...over,
    });
    const { roleActionsFor, leadChangeBody } = roleLib;
    // An admin: a reviewer who meets the bar can be made a lead or taken off as a reviewer; the lead taken off as one.
    assert.deepEqual(roleActionsFor(roles(), "lloyd"), ["make-lead", "take-off-reviewer"]);
    assert.deepEqual(roleActionsFor(roles(), "tess"), ["add-reviewer", "take-off-lead"]);
    assert.deepEqual(roleActionsFor(roles(), "quill"), ["make-lead", "add-reviewer"]);
    // Below the bar: neither role is offered; a reviewer named all the same can be taken off.
    assert.deepEqual(roleActionsFor(roles(), "amara"), []);
    assert.deepEqual(roleActionsFor(roles(), "below"), ["take-off-reviewer"]);
    // No room for a lead: none is offered.
    assert.deepEqual(roleActionsFor(roles({ roomForALead: false }), "quill"), ["add-reviewer"]);
    // A lead: reviewers alone, never a lead, never taking a lead off.
    assert.deepEqual(roleActionsFor(roles({ reader: "lead" }), "quill"), ["add-reviewer"]);
    assert.deepEqual(roleActionsFor(roles({ reader: "lead" }), "lloyd"), ["take-off-reviewer"]);
    assert.deepEqual(roleActionsFor(roles({ reader: "lead", coLeadUids: ["siteadmin"] }), "siteadmin"), ["add-reviewer"]);
    // What a lead's change sends to the intake's writer: one change, whoever leads now, never a list or the lead
    // replaced (CHANGED ON PURPOSE: these four sent the lead, or the co-leads as the page last read them).
    assert.deepEqual(leadChangeBody("lloyd", "add"), { addLead: "lloyd" });
    assert.deepEqual(leadChangeBody("quill", "add"), { addLead: "quill" });
    assert.deepEqual(leadChangeBody("tess", "remove"), { takeOffLead: "tess" });
    assert.deepEqual(leadChangeBody("siteadmin", "remove"), { takeOffLead: "siteadmin" });
    // The words: each asked once, and nobody emailed.
    assert.equal(roleWordsLib.takeOffLeadTitle("Lloyd Brandon"), "Take Lloyd Brandon off as a lead?");
    assert.equal(roleWordsLib.takeOffReviewerTitle("Lloyd Brandon"), "Take Lloyd Brandon off as a reviewer?");
    assert.equal(roleWordsLib.addReviewerTitle("Lloyd Brandon"), "Add Lloyd Brandon as a reviewer?");
    assert.equal(roleWordsLib.takeOffAsLead("Lloyd"), "Take Lloyd off as a lead");
    assert.equal(roleWordsLib.noLongerALead("Lloyd"), "Lloyd is no longer a lead of this intake.");
    assert.equal(roleWordsLib.noLongerReviews("Lloyd"), "Lloyd no longer reviews this intake.");
  });

  test("\"Make {first} a lead\" says what they are now from their row's own role pills, through the words' own function", async () => {
    fresh();
    const { RoleSay } = await w.loadTs(join("features", "applications", "people", "AddSomebody.tsx"));
    const roleWords = await w.lib("applications", "intakes", "byHand", "roleWords.ts");
    const list = listOf(await draw(pages.people, "zach", on()));
    const choices = await roleChoicesLib.loadRoleChoices(world.db, sessionOf("zach"), TERM, INTAKE);
    const row = (uid) => list.rows.find((each) => each.uid === uid);
    // The role pills alone: never where a place stands or a mark.
    assert.deepEqual(listViewLib.rolePillsOf(row("rahul").pills), ["Facilitator", "Participant"]);
    assert.deepEqual(listViewLib.rolePillsOf(row("amara").pills), ["Participant"]);
    assert.deepEqual(listViewLib.rolePillsOf(row("lloyd").pills), ["Reviewer"]);
    assert.deepEqual(listViewLib.rolePillsOf(row("zach").pills), ["Admin"]);
    assert.deepEqual(listViewLib.rolePillsOf(row("pia").pills), [], "Offered and Second course are no role");
    assert.deepEqual(listViewLib.rolePillsOf(row("omar").pills), [], "Left is no role");
    // The words: none, one, and two, each as the question says it.
    assert.equal(roleWords.nowAndAfter("Rahul", ["Facilitator", "Participant"]), "Facilitator and Participant now. Rahul will be Lead, Facilitator and Participant.");
    assert.equal(roleWords.nowAndAfter("Amara", ["Participant"]), "Participant now. Amara will be Lead and Participant.");
    assert.equal(roleWords.nowAndAfter("Pia", []), "Pia will be Lead.");
    // Drawn as the question draws it, from the row.
    const said = (uid, reviews = false) =>
      renderToStaticMarkup(
        createElement(RoleSay, { role: "lead", roles: choices, name: row(uid).name, first: row(uid).firstName, reviews, admin: false, now: listViewLib.rolePillsOf(row(uid).pills) }),
      );
    assert.match(said("rahul"), /Facilitator and Participant now\. Rahul will be Lead, Facilitator and Participant\./);
    assert.match(said("lloyd", true), /Reviewer now\. Lloyd will be Lead and Reviewer\./);
    assert.match(said("pia"), /Pia will be Lead\./);
    assert.doesNotMatch(said("pia"), /now\. Pia/);
    // The question from People hands RoleSay the row's pills, from the list and from the panel.
    const source = readFileSync(fileURLToPath(new URL("../src/features/applications/people/RoleActions.tsx", import.meta.url)), "utf8");
    assert.match(source, /now=\{rolePillsOf\(person\.pills\)\}/);
    const panelSource = readFileSync(fileURLToPath(new URL("../src/features/courses/personPage/PersonPanel.tsx", import.meta.url)), "utf8");
    assert.equal(panelSource.match(/pills: panel\.pills \}\}/g)?.length, 2, "the panel's buttons and More");
  });

  test("the lows: a role off says why, the last lead says the intake will have none, pills in their order, a place that ended says how", async () => {
    fresh();
    const roles = (over = {}) => ({
      reader: "admin",
      eligible: [{ uid: "tess", admin: false }, { uid: "siteadmin", admin: true }],
      leadUid: "tess",
      coLeadUids: [],
      reviewerUids: ["below"],
      leadNames: ["Tess Okoro"],
      roomForALead: true,
      courseName: "Course name",
      termLabel: "Term label",
      reviewApi: "/api/x/review",
      ...over,
    });
    // Below the bar: each role they would be offered, off; nothing for somebody who meets it.
    assert.deepEqual(roleLib.roleActionsOffFor(roles(), "amara"), ["make-lead", "add-reviewer"]);
    assert.deepEqual(roleLib.roleActionsOffFor(roles({ reader: "lead" }), "amara"), ["add-reviewer"]);
    assert.deepEqual(roleLib.roleActionsOffFor(roles(), "below"), ["make-lead"], "already a reviewer");
    assert.deepEqual(roleLib.roleActionsOffFor(roles({ roomForALead: false }), "amara"), ["add-reviewer"]);
    assert.deepEqual(roleLib.roleActionsOffFor(roles(), "siteadmin"), []);
    // Drawn on the panel, as an admin: the roles off, with Add somebody's card's reason.
    const amara = await draw(pages.people, "zach", on(), { person: "amara" });
    assert.match(amara.html, /<button[^>]*disabled=""[^>]*><span>Make Amara a lead<\/span><\/button>/);
    assert.match(amara.html, /<button[^>]*disabled=""[^>]*><span>Add Amara as a reviewer<\/span><\/button>/);
    assert.match(amara.html, /<span class="offWhy">Not on the SU’s committee list<\/span>/);
    // The last lead who meets the bar: taking them off leaves the intake with none, and the question says so.
    assert.equal(roleLib.leavesNoLead(roles(), "tess"), true);
    assert.equal(roleLib.leavesNoLead(roles({ coLeadUids: ["siteadmin"] }), "tess"), false);
    assert.equal(roleLib.leavesNoLead(roles({ coLeadUids: ["below"] }), "tess"), true, "a co-lead below the bar does not lead");
    assert.equal(roleWordsLib.onlyLead("Tess"), "Tess is the only lead. This intake will have no lead until an admin makes one.");
    const actions = readFileSync(fileURLToPath(new URL("../src/features/applications/people/RoleActions.tsx", import.meta.url)), "utf8");
    assert.match(actions, /action === "take-off-lead" && leavesNoLead\(roles, person\.uid\) \?/);
    // The panel's buttons and More say what was done, as the row's menu does.
    assert.match(actions, /onSaid=\{\(line\) => \{\s*setSaid\(line\);\s*onSaid\?\.\(line\);/);
    assert.match(actions, /\{said && !onSaid \? \(\s*<p className=\{styles\.said\} role="status">/);
    // Pills: the Admin pill after a lead's; an invitation's pill; and a place that ended without anybody giving it back.
    const day = (words) => ({ key: "a-day", words });
    const base = { offeredOn: null, replyBy: null, saidYesOn: null, group: null, endedOn: day("Mon 1 Mar"), placeWithoutOffer: false, noApplication: false, applicationKeptBack: false, marks: { secondPlace: false, byInvitation: false, byHand: null } };
    const view = {
      termId: TERM, intakeId: INTAKE, termKind: "per-course", courseName: "x", reader: "admin", runId: null, admins: [],
      counts: { everybody: 2, participants: 0, facilitators: 0, reviewers: 0, leads: 1, admins: 1, offered: 1, coming: 0, left: 0, "gave-back": 2 },
      people: [
        { uid: "q1", name: "Quin Example", email: null, isAdmin: true, roles: [{ kind: "lead", standing: "holds" }], filters: ["everybody", "leads", "admins"] },
        { uid: "q2", name: "Juno Example", email: null, isAdmin: false, roles: [{ kind: "participant", from: "application", place: { ...base, status: "invited", endedOn: null, replyBy: day("Fri 5 Mar") } }], filters: ["everybody", "offered"] },
        { uid: "q3", name: "Sol Example", email: null, isAdmin: false, roles: [{ kind: "participant", from: "application", place: { ...base, status: "declined" } }], filters: ["gave-back"] },
        { uid: "q4", name: "Tam Example", email: null, isAdmin: false, roles: [{ kind: "participant", from: "application", place: { ...base, status: "gave-back" } }], filters: ["gave-back"] },
      ],
    };
    const rows = listLib.intakeListView(view).rows;
    const by = (uid) => rows.find((each) => each.uid === uid);
    assert.deepEqual(pillsOf(by("q1")), ["Lead:accent", "Admin:accent"]);
    assert.deepEqual([pillsOf(by("q2")), by("q2").under], [["Invited:warning"], "Reply by Fri 5 Mar"]);
    assert.deepEqual([pillsOf(by("q3")), by("q3").under], [[], "Declined, Mon 1 Mar"]);
    assert.deepEqual([pillsOf(by("q4")), by("q4").under], [[], "Gave their place back, Mon 1 Mar"]);
    const withdrawn = listLib.intakeListView({ ...view, people: [{ ...view.people[2], uid: "q5", roles: [{ kind: "participant", from: "application", place: { ...base, status: "withdrawn" } }] }] }).rows;
    assert.equal(withdrawn[0].under, "Withdrawn, Mon 1 Mar");
    // Drawn: Rahul's row draws both of his pills, in order.
    const drawn = await draw(pages.people, "tess", on());
    const rahul = drawn.html.slice(drawn.html.indexOf('data-person="rahul"'), drawn.html.indexOf("</tr>", drawn.html.indexOf('data-person="rahul"')));
    assert.match(rahul, /<span class="label">Facilitator<\/span><\/span><span class="chip sm neutral"><span class="label">Participant<\/span>/);
    // No Work part before any week has opened.
    const panel = panelLib.personPanelOf({
      row: by("q2"),
      person: null,
      view: { header: { name: "Juno Example", group: null }, attendance: { counts: [], lines: [] }, weeks: [{ weekNumber: 1, open: false, state: "Not open", readHref: null }] },
      page: "/p",
    });
    assert.equal("work" in panel, false);
  });

  test("one function decides what giving a role needs: a person's page is handed what Add somebody is", async () => {
    fresh();
    const dialogLib = await w.lib("applications", "intakes", "byHand", "dialog.ts");
    for (const who of ["tess", "zach"]) {
      const dialog = await dialogLib.loadAddDialog(world.db, sessionOf(who), TERM, INTAKE, NOW);
      assert.deepEqual(await roleChoicesLib.loadRoleChoices(world.db, sessionOf(who), TERM, INTAKE), dialog.roles, who);
    }
    const source = readFileSync(fileURLToPath(new URL("../src/lib/applications/people/roleChoices.ts", import.meta.url)), "utf8");
    assert.match(source, /return addRolesOf\(gate, await readRoleHolders\(db\), actor, termId, intakeId\);/);
    assert.doesNotMatch(source, /isEligibleAdmissionsReviewer|roomForALead|maxCoLeads/, "the rule is written once, in addRolesOf");
  });

  test("the roles go through today's writers, which decide: an admin makes a lead and a lead does not; a lead adds a reviewer; nobody is emailed", async () => {
    fresh();
    const choices = await roleChoicesLib.loadRoleChoices(world.db, sessionOf("zach"), TERM, INTAKE);
    assert.equal(choices.reader, "admin");
    const make = roleLib.leadChangeBody("lloyd", "add");
    // The lead, the reviewer, the other intake's lead and a member are refused making one; nothing is written.
    const before = everything();
    for (const who of ["tess", "lloyd", "nadia", "amara"]) {
      const answer = await ask(who, intakeRoute.PUT, on(), { body: make });
      assert.ok([403, 404].includes(answer.status), `${who}: ${answer.status} ${JSON.stringify(answer.body)}`);
    }
    assert.equal(everything(), before);
    // An admin makes Lloyd a lead beside Tess, then takes Lloyd off again.
    assert.equal((await ask("zach", intakeRoute.PUT, on(), { body: make })).status, 200);
    const entry = () => world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE];
    assert.deepEqual([entry().leadUid, entry().coLeadUids], ["tess", ["lloyd"]]);
    // A lead may not take a lead off, nor clear the lead, whatever the body; nothing is written.
    const made = everything();
    for (const body of [roleLib.leadChangeBody("lloyd", "remove"), roleLib.leadChangeBody("tess", "remove"), { leadUid: null }]) {
      const answer = await ask("tess", intakeRoute.PUT, on(), { body });
      assert.equal(answer.status, 403, `${JSON.stringify(body)}: ${answer.status} ${JSON.stringify(answer.body)}`);
    }
    assert.equal(everything(), made);
    // Pressed twice (a second tab, or a second admin): the second changes nothing and still answers 200.
    assert.equal((await ask("zach", intakeRoute.PUT, on(), { body: make })).status, 200);
    assert.deepEqual([entry().leadUid, entry().coLeadUids], ["tess", ["lloyd"]]);
    assert.equal((await ask("zach", intakeRoute.PUT, on(), { body: roleLib.leadChangeBody("lloyd", "remove") })).status, 200);
    assert.deepEqual([entry().leadUid, entry().coLeadUids], ["tess", []]);
    assert.equal((await ask("zach", intakeRoute.PUT, on(), { body: roleLib.leadChangeBody("lloyd", "remove") })).status, 200);
    assert.deepEqual([entry().leadUid, entry().coLeadUids], ["tess", []]);
    // A page that still shows Tess as the only lead takes her off after another admin has added Lloyd: Lloyd moves up
    // and stays, where a list read before would have dropped him.
    assert.equal((await ask("zach", intakeRoute.PUT, on(), { body: make })).status, 200);
    assert.equal((await ask("zach", intakeRoute.PUT, on(), { body: roleLib.leadChangeBody("tess", "remove") })).status, 200);
    assert.deepEqual([entry().leadUid, entry().coLeadUids], ["lloyd", []]);
    // Back as it was: Tess added beside Lloyd, Lloyd taken off, Tess moves up.
    assert.equal((await ask("zach", intakeRoute.PUT, on(), { body: roleLib.leadChangeBody("tess", "add") })).status, 200);
    assert.equal((await ask("zach", intakeRoute.PUT, on(), { body: roleLib.leadChangeBody("lloyd", "remove") })).status, 200);
    assert.deepEqual([entry().leadUid, entry().coLeadUids], ["tess", []]);
    // The lead adds a reviewer who meets the bar, and takes them off.
    world.db.seed("users/quill", userDoc(session("quill", "committee", true, "Quill Harrow")));
    const api = choices.reviewApi;
    assert.ok(api.endsWith(`/programmes/${INTAKE}/review`));
    assert.equal((await ask("tess", reviewersRoute.PUT, on(), { body: { add: "quill" } })).status, 200);
    assert.ok(entry().reviewerUids.includes("quill"));
    assert.equal((await ask("tess", reviewersRoute.PUT, on(), { body: { remove: "quill" } })).status, 200);
    assert.ok(!entry().reviewerUids.includes("quill"));
    assert.equal(world.mail.length, 0, "a role emails nobody");
    // The page's role loader answers an admin and the lead, and nobody else.
    assert.equal((await roleChoicesLib.loadRoleChoices(world.db, sessionOf("tess"), TERM, INTAKE)).reader, "lead");
    for (const who of ["lloyd", "nadia", "amara", "rahul"]) assert.equal(await roleChoicesLib.loadRoleChoices(world.db, sessionOf(who), TERM, INTAKE), null, who);
  });

  test("a participant who applied: the panel beside the list, with their sessions, their work and how they joined", async () => {
    fresh();
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(pages.people, who, on(), { person: "amara" });
      const panel = panelOf(drawn);
      assert.ok(panel, who);
      assert.deepEqual([panel.uid, panel.name, panelLib.PANEL_WORDS.joinedTitle(panel.firstName)], ["amara", "Amara Okafor", "How Amara joined"]);
      assert.deepEqual(panel.pills.map((pill) => pill.label), ["Participant"]);
      assert.match(panel.group, /^Group A/);
      assert.ok(panel.sessions && panel.work, `${who}: sessions and work`);
      assert.deepEqual(panel.joined.lines.map((line) => line.label), ["Offered", "Said yes"]);
      assert.deepEqual(panel.joined.application, { href: `${INTAKE_PATH}/review/applications/amara`, label: "Open the application" });
      assert.equal(panel.move, `${INTAKE_PATH}/people/amara/move`);
      assert.equal(panel.visit, `${INTAKE_PATH}/people/amara/visit`);
      assert.equal(panel.page, `${INTAKE_PATH}/people/amara`);
      assert.equal(panel.notes.runId, SPRING, `${who}: the team's notes`);
      for (const said of ["How Amara joined", "Sessions", "Work", "Swap a week", "Move", "Open the application", "Open Amara’s page"]) {
        assert.ok(drawn.text.includes(said), `${who}: missing ${said}`);
      }
      assert.match(drawn.html, new RegExp(`<a(?=[^>]*href="${INTAKE_PATH}/people")(?=[^>]*aria-label="Close: Amara Okafor")[^>]*>`), `${who}: the close`);
      holdsNothingApart(drawn, who);
    }
  });

  test("on a phone a row is two lines: the name with its pills, then the group in the phone's words, a day where a place ended", async () => {
    fresh();
    const drawn = await draw(pages.people, "tess", on());
    const row = (uid) => listOf(drawn).rows.find((each) => each.uid === uid);
    assert.deepEqual(
      Object.fromEntries(["tess", "zach", "amara", "bea", "tariq", "omar", "ines", "nina"].map((uid) => [uid, row(uid).phoneGroup])),
      {
        tess: "No group",
        zach: "No group",
        amara: "Group A",
        bea: "Not placed",
        tariq: "Not placed",
        // The week they left in is drawn as the day: the list reads no weeks, and the day is true.
        omar: "Left Fri 12 Feb · was in Group B",
        ines: "Taken off Mon 15 Feb",
        nina: "Gave their place back, Tue 2 Feb",
      },
    );
    // Drawn (opened on Omar, who is past the first page): the phone's line in his row, and the laptop's Group column
    // and the line under the pills given way to it.
    const opened = await draw(pages.people, "tess", on(), { person: "omar" });
    assert.match(opened.html, /<span class="phoneOnly">Left Fri 12 Feb · was in Group B<\/span>/);
    assert.match(opened.html, /<span class="under wideOnly">Fri 12 Feb<\/span>/);
    assert.match(opened.html, /<span class="pills wideOnly"><span>Was in Group B<\/span><\/span>/);
    // An offer with a day to reply by, and a group asked and not accepted, from rows made for the purpose.
    const day = (words) => ({ key: "a-day", words });
    const base = { offeredOn: null, saidYesOn: null, group: null, endedOn: null, placeWithoutOffer: false, noApplication: false, applicationKeptBack: false, marks: { secondPlace: false, byInvitation: false, byHand: null } };
    const person = (uid, place) => ({ uid, name: `Pat ${uid}`, email: null, isAdmin: false, roles: [{ kind: "participant", from: "application", place }], filters: ["everybody"] });
    const view = {
      termId: TERM, intakeId: INTAKE, termKind: "per-course", courseName: "x", reader: "lead", runId: null, admins: [],
      counts: { everybody: 3, participants: 2, facilitators: 0, reviewers: 0, leads: 0, admins: 0, offered: 1, coming: 2, left: 0, "gave-back": 0 },
      people: [
        person("p1", { ...base, status: "offered", replyBy: day("Thu 4 Mar") }),
        person("p2", { ...base, status: "coming", replyBy: null, group: { id: "g1", name: "Thursday group", told: true, answerBy: day("Sat 6 Mar") } }),
        person("p3", { ...base, status: "coming", replyBy: null, group: { id: "g1", name: "Thursday group", told: true } }),
      ],
    };
    const made = listLib.intakeListView(view).rows;
    assert.deepEqual(made.map((each) => each.phoneGroup), ["Not placed · reply by Thu 4 Mar", "Emailed, no answer · reply by Sat 6 Mar", "Thursday group"]);
    assert.deepEqual(made.map((each) => [each.group, each.groupUnder]), [["Not placed", null], ["Emailed, no answer", "Reply by Sat 6 Mar"], ["Thursday group", null]]);
    // The stylesheet: on a phone the pills sit beside the name and the group is the one line under them.
    const css = readFileSync(fileURLToPath(new URL("../src/features/applications/people/IntakePeople.module.css", import.meta.url)), "utf8");
    const phoneBlock = css.slice(css.lastIndexOf("@media (max-width: 48rem)"));
    assert.match(phoneBlock, /\.table \.cellAs \{\s*grid-column: 2;\s*grid-row: 1;/);
    assert.match(phoneBlock, /\.wideOnly \{\s*display: none;/);
    assert.match(phoneBlock, /\.phoneOnly \{\s*display: inline;/);
  });

  test("somebody asked to accept their group who has not answered: in no group on the list or the panel, with the day to answer by", async () => {
    fresh();
    // Amara was told Group A by the email that asks her to accept it, by a day, and has not answered.
    world.db.poke(`courseEnrolments/${SPRING}__amara`, { groupReplyBy: "2027-02-24" });
    const DAY = "Wed 24 Feb";
    const before = await everybodyLib.loadEverybodyOnIntake(world.db, sessionOf("tess"), TERM, INTAKE, NOW);
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(pages.people, who, on(), { person: "amara" });
      const list = listOf(drawn);
      const amara = list.rows.find((row) => row.uid === "amara");
      // The Applications tab's words for a group asked and not accepted, and the day under it, as Offered has its day.
      assert.deepEqual([amara.group, amara.groupUnder], ["Emailed, no answer", `Reply by ${DAY}`], who);
      assert.deepEqual(pillsOf(amara), ["Participant:neutral"], `${who}: her place, which she accepted, holds`);
      assert.ok(amara.filters.includes("coming"), `${who}: counted where the Applications tab puts her place, Coming`);
      assert.equal(list.counts.coming, before.view.counts.coming, `${who}: the count is the list of everybody's`);
      // Drawn: the Group cell says so, and never the group's name on her row.
      const rowHtml = drawn.html.slice(drawn.html.indexOf('data-person="amara"'), drawn.html.indexOf("</tr>", drawn.html.indexOf('data-person="amara"')));
      assert.match(rowHtml, /Emailed, no answer/, who);
      assert.match(rowHtml, new RegExp(`Reply by ${DAY}`), who);
      assert.doesNotMatch(rowHtml, /Group A/, `${who}: the list says she is in Group A`);
      // The panel's group line says the same, never "Group A" as hers.
      const panel = panelOf(drawn);
      assert.equal(panel.group, `Emailed, no answer · Reply by ${DAY}`, who);
    }
    // Once she accepts, she is in the group, as before.
    world.db.poke(`courseEnrolments/${SPRING}__amara`, { groupAcceptedAt: at("2027-02-16T10:00:00Z"), groupAcceptedGroupId: SPRING_A });
    const accepted = listOf(await draw(pages.people, "tess", on())).rows.find((row) => row.uid === "amara");
    assert.deepEqual([accepted.group, accepted.groupUnder], ["Group A", null]);
    // Somebody who left without accepting a group they were asked to was never in it.
    world.db.poke(`courseEnrolments/${SPRING}__omar`, { groupReplyBy: "2027-02-10" });
    const omar = listOf(await draw(pages.people, "tess", on())).rows.find((row) => row.uid === "omar");
    assert.deepEqual([omar.group, omar.groupUnder], ["None", null]);
    // The list decides by the seat's own rule, never by reading the seat's fields again.
    const source = readFileSync(fileURLToPath(new URL("../src/lib/applications/intakes/everybody/load.ts", import.meta.url)), "utf8");
    assert.match(source, /groupAnswerBy: groupAnswerAsked\(seat\) \? \(seat\.groupReplyBy \?\? null\) : null/);
    const listSource = readFileSync(fileURLToPath(new URL("../src/lib/applications/people/intakeList.ts", import.meta.url)), "utf8");
    assert.doesNotMatch(listSource, /groupReplyBy|groupAcceptedAt/);
  });

  test("pressing a name keeps the list as it was: drawn once, the panel opened beside it, focus to the panel and back", async () => {
    fresh();
    const PAGE = 12;
    /** The rows the list draws, in order, by the name each draws. */
    const drawnUids = (drawn) => [...drawn.html.matchAll(/data-person="([^"]+)"/g)].map((match) => match[1]);
    /** The list's element: the first child of what the page draws. */
    const listElement = (drawn) => [drawn.element.props.children].flat()[0];
    for (const who of ["tess", "zach"]) {
      const alone = await draw(pages.people, who, on());
      const all = listOf(alone).rows.filter((row) => row.filters.includes("everybody")).map((row) => row.uid);
      assert.deepEqual(drawnUids(alone), all.slice(0, PAGE), `${who}: the first page of Everybody`);
      for (const uid of ["amara", "lloyd"]) {
        const open = await draw(pages.people, who, on(), { person: uid });
        assert.ok(panelOf(open), `${who} about ${uid}: the panel`);
        // A press changes only the address. The list is the same component in the same place, with no key, so it
        // stays mounted: its filter, search, rows shown and scroll are what they were before the press.
        const [before, after] = [listElement(alone), listElement(open)];
        assert.ok(before.props.list && after.props.list, `${who} about ${uid}`);
        assert.equal(after.type, before.type);
        assert.deepEqual([before.key, after.key], [null, null], `${who} about ${uid}: a key would remount the list on every press`);
        // An address that arrives with `?person=` (a reload, Back): the whole of Everybody, never the one name.
        assert.deepEqual(drawnUids(open), all.slice(0, PAGE), `${who} about ${uid}: the rows of the list before the press`);
        assert.doesNotMatch(open.html, /<input(?=[^>]*type="search")[^>]*value="/, `${who} about ${uid}: the search box empty`);
        // The panel's heading is where focus goes, and each name says whose it is for focus to come back to.
        assert.match(open.html, new RegExp(`<h2(?=[^>]*id="${panelLib.panelHeadingId(uid)}")(?=[^>]*tabindex="-1")`), `${who} about ${uid}`);
      }
      // Somebody past the first page: the first load shows the pages that reach their row, under Everybody.
      const at = all.indexOf("tariq");
      assert.ok(at >= PAGE, "Tariq is past the first page");
      const tariq = await draw(pages.people, who, on(), { person: "tariq" });
      assert.deepEqual(drawnUids(tariq), all.slice(0, Math.ceil((at + 1) / PAGE) * PAGE), who);
      assert.match(tariq.html, /<button(?=[^>]*aria-pressed="true")[^>]*>Everybody/, who);
      assert.ok(tariq.text.includes("Tariq"), `${who}: the row is drawn`);
    }
    // The list reads `?person=` once, for its first load, and moves focus when it changes after that.
    const source = readFileSync(fileURLToPath(new URL("../src/features/applications/people/IntakePeople.tsx", import.meta.url)), "utf8");
    assert.equal(source.match(/listOpenedOn\(/g)?.length, 1);
    assert.match(source, /useState\(\(\) => listOpenedOn\(list\.rows, person, PAGE_SIZE\)\)/);
    assert.match(source, /const \[search, setSearch\] = useState\(""\)/);
    assert.match(source, /if \(person\) focusInPlace\(document\.getElementById\(panelHeadingId\(person\)\)\)/);
    // And back to the name that opened it when the panel closes (the close, or Back to the list).
    assert.match(source, /else if \(was\) focusInPlace\(listRoot\.current\?\.querySelector<HTMLElement>\(`\[data-person="\$\{CSS\.escape\(was\)\}"\]`\)\)/);
    assert.match(source, /if \(was === person\) return;/, "focus is moved only when the panel changes, never on the first load");
    assert.match(source, /data-person=\{row\.uid\}/);
    const opened = listViewLib.listOpenedOn(listOf(await draw(pages.people, "tess", on())).rows, "tariq", PAGE);
    assert.deepEqual(Object.keys(opened).sort(), ["filter", "shown"], "never a search");
  });

  test("the panel is the person's: keyed by whose it is, so a name pressed after another starts with nothing of the last", async () => {
    fresh();
    /** What the page draws beside the list: the second child of what it draws, or nothing. */
    const panelElement = (drawn) => [drawn.element.props.children].flat()[1] ?? null;
    for (const who of ["tess", "zach"]) {
      const alone = await draw(pages.people, who, on());
      assert.equal(panelElement(alone), null, `${who}: no panel without a name`);
      const keys = [];
      // Two with a page (each panel holds the team's notes, typed into) and one with none.
      for (const uid of ["amara", "omar", "lloyd"]) {
        const drawn = await draw(pages.people, who, on(), { person: uid });
        const element = panelElement(drawn);
        assert.ok(element, `${who} about ${uid}: the panel's place`);
        // Without a key React keeps every client part's state in the same place across a press: a note half typed for
        // one person would be in the next person's box, and Add would save it on their record.
        assert.equal(element.key, uid, `${who} about ${uid}: the panel is keyed by the person`);
        assert.equal(panelOf({ element })?.uid, uid, `${who} about ${uid}: the panel inside is theirs`);
        keys.push(element.key);
      }
      assert.equal(new Set(keys).size, 3, `${who}: each person's panel is a panel of its own`);
    }
  });

  test("a name opens the panel where it sits beside the list, keeping the scroll; narrower, the person's page at its top", () => {
    const source = readFileSync(fileURLToPath(new URL("../src/features/applications/people/IntakePeople.tsx", import.meta.url)), "utf8");
    const css = readFileSync(fileURLToPath(new URL("../src/features/courses/personPage/PeopleWithPanel.module.css", import.meta.url)), "utf8");
    // The width a press opens the panel at is the width the panel sits beside the list: the layout's narrow block
    // ends at 60rem (where the panel goes above the list), and a press opens the panel only past it.
    assert.match(source, /const WIDE = "\(min-width: 60\.01rem\)";/);
    assert.match(css, /@media \(max-width: 60rem\) \{[^}]*\.withPanel \{\s*display: flex;\s*flex-direction: column-reverse;/);
    // Wide: the press is taken and the panel opened with the page's scroll kept, so the list stays where it was.
    assert.match(source, /if \(!tab \|\| event\.metaKey \|\| event\.ctrlKey \|\| event\.shiftKey \|\| !window\.matchMedia\(WIDE\)\.matches\) return;\s*event\.preventDefault\(\);\s*router\.push\(panelHref, \{ scroll: false \}\);/);
    // Narrower: the link to the person's page keeps Next's own scroll, which opens a page whose top is out of sight at
    // the top, never as far down as the list was. A name with no page opens the panel, whose heading takes focus.
    assert.match(source, /href=\{tab \? tab\.personHref : panelHref\}\s*scroll=\{tab \? undefined : false\}/);
    assert.equal(source.match(/scroll=\{false\}/g), null, "no link to a person's page keeps the list's scroll");
  });

  test("somebody who left, a reviewer with no place and an admin with no place: each panel draws what is theirs and nothing else", async () => {
    fresh();
    const omar = panelOf(await draw(pages.people, "tess", on(), { person: "omar" }));
    assert.deepEqual(omar.pills.map((pill) => pill.label), ["Left"]);
    assert.equal(omar.under, "Fri 12 Feb");
    assert.equal("work" in omar, false, "a leaver is no row of Coursework");
    assert.equal("move" in omar || "visit" in omar || "takeOff" in omar, false);
    for (const [who, uid, pill] of [["tess", "lloyd", "Reviewer"], ["zach", "lloyd", "Reviewer"], ["tess", "zach", "Admin"]]) {
      const drawn = await draw(pages.people, who, on(), { person: uid });
      const panel = panelOf(drawn);
      assert.deepEqual(panel.pills.map((each) => each.label), [pill], `${who} about ${uid}`);
      for (const part of ["sessions", "work", "joined", "notes", "move", "visit", "takeOff"]) assert.equal(part in panel, false, `${who} about ${uid}: ${part}`);
      assert.equal(panel.page, null);
    }
    // A uid that is no row opens the list as usual, with no panel.
    assert.equal(panelOf(await draw(pages.people, "tess", on(), { person: "kofi" })), null);
  });

  test("a place given by hand says who gave it and the day; one offered says the day; an invitation says Invited", () => {
    const day = (words) => ({ key: "a-day", words });
    const base = { status: "coming", offeredOn: null, replyBy: null, saidYesOn: null, group: null, endedOn: null, placeWithoutOffer: false, noApplication: false, applicationKeptBack: false };
    const hand = { ...base, placeWithoutOffer: true, noApplication: true, marks: { secondPlace: false, byInvitation: false, byHand: { byUid: "tess", by: "Tess Okoro", on: day("Tue 5 Jan") } } };
    assert.deepEqual(panelLib.joinedLinesOf(hand), [{ label: "Added by hand", value: "Tue 5 Jan, by Tess Okoro" }]);
    const gone = { ...hand, marks: { ...hand.marks, byHand: { byUid: null, by: null, on: day("Tue 5 Jan") } } };
    assert.deepEqual(panelLib.joinedLinesOf(gone), [{ label: "Added by hand", value: "Tue 5 Jan" }]);
    const offered = { ...base, offeredOn: day("Thu 7 Jan"), saidYesOn: day("Sun 10 Jan"), marks: { secondPlace: false, byInvitation: false, byHand: null } };
    assert.deepEqual(panelLib.joinedLinesOf(offered), [{ label: "Offered", value: "Thu 7 Jan" }, { label: "Said yes", value: "Sun 10 Jan" }]);
    assert.deepEqual(panelLib.joinedLinesOf({ ...offered, marks: { ...offered.marks, byInvitation: true } })[0].label, "Invited");
    // The list's rows: a place by hand is marked so, with no "Second course".
    const view = {
      termId: TERM, intakeId: INTAKE, termKind: "per-course", courseName: "x", reader: "lead", runId: null, admins: [],
      counts: { everybody: 1, participants: 1, facilitators: 0, reviewers: 0, leads: 0, admins: 0, offered: 0, coming: 1, left: 0, "gave-back": 0 },
      people: [{ uid: "p1", name: "Pat Example", email: null, isAdmin: false, roles: [{ kind: "participant", from: "application", place: hand }], filters: ["everybody", "participants", "coming"] }],
    };
    const list = listLib.intakeListView(view);
    assert.deepEqual(list.rows[0].pills, [{ label: "Participant", tone: "neutral" }, { label: "Added by hand", tone: "outline" }]);
    assert.equal(list.rows[0].group, "Not placed");
  });

  test("on a phone, an intake person's page gives way only where its panel repeats it, and an admin's parts stay an admin's", async () => {
    fresh();
    const words = await w.lib("courses", "personPage", "words.ts");
    /** The page with every element of the given classes taken out, with all it holds. */
    const without = (html, names) => {
      let out = html;
      const open = new RegExp(`<(\\w+)\\b[^>]*class="(?:[^"]*\\s)?(?:${names.join("|")})(?:\\s[^"]*)?"[^>]*>`);
      for (let found = open.exec(out); found; found = open.exec(out)) {
        const tags = new RegExp(`<${found[1]}\\b[^>]*>|</${found[1]}>`, "g");
        tags.lastIndex = found.index;
        let depth = 0;
        let end = out.length;
        for (let tag = tags.exec(out); tag; tag = tags.exec(out)) {
          if (tag[0].startsWith("</")) depth -= 1;
          else if (!tag[0].endsWith("/>")) depth += 1;
          if (depth === 0) {
            end = tag.index + tag[0].length;
            break;
          }
        }
        out = out.slice(0, found.index) + out.slice(end);
      }
      return out;
    };
    const phoneOf = (html) => without(html, ["wideOnly", "notOnPhone"]);
    const wideOf = (html) => without(html, ["phoneOnly"]);
    const ADMINS_ALONE = ["email", "claude", "account", "events", "activity", "signedUp", "joinedWeek"];
    const seen = [];
    // Ines was taken off by staff, with the team's reason in the course's History, which her page shows its readers.
    const TEAM_REASON = "Moved to the evening course after a timetable clash.";
    world.db.seed("courseAudit/ines-taken-off", {
      kind: "member-taken-off",
      runId: SPRING,
      roundId: TERM,
      subjectUid: "ines",
      actorUid: "zach",
      actorName: "Site Admin",
      reason: TEAM_REASON,
      at: at("2027-02-15T09:00:00Z"),
    });
    for (const who of ["tess", "zach"]) {
      for (const uid of ["amara", "omar", "ines"]) {
        const drawn = await draw(pages.person, who, about(uid));
        const view = personView(drawn);
        assert.ok(view && panelOf(drawn), `${who} about ${uid}`);
        const phone = phoneOf(drawn.html);
        const wide = wideOf(drawn.html);
        const label = `${who} about ${uid}`;
        // What the panel repeats gives way on a phone, and is drawn on a laptop as always.
        for (const id of ["person-attendance", ...(view.weeks ? ["person-coursework"] : [])]) {
          assert.ok(!phone.includes(`id="${id}"`), `${label}: ${id} on a phone`);
          assert.ok(wide.includes(`id="${id}"`), `${label}: ${id} on a laptop`);
        }
        // The links to each card point at cards a phone may not draw, so they give way too.
        assert.ok(!phone.includes(`aria-label="${words.SECTIONS_LABEL}"`), `${label}: the links to each card on a phone`);
        assert.ok(wide.includes(`aria-label="${words.SECTIONS_LABEL}"`), `${label}: the links to each card on a laptop`);
        assert.equal((phone.match(/<h1\b/g) ?? []).length, 1, `${label}: one heading on a phone, the panel's`);
        assert.equal((wide.match(/<h1\b/g) ?? []).length, 1, `${label}: one heading on a laptop, the page's`);
        const group = view.place.find((line) => line.key === "group");
        if (group) assert.ok(!phone.includes(`<dd>${group.value}</dd>`) && wide.includes(`<dd>${group.value}</dd>`), `${label}: the group line`);
        // Everything else the page shows is below the panel on a phone too.
        const place = view.place.find((line) => line.key === "place");
        assert.ok(phone.includes(`<dd>${place.value}</dd>`), `${label}: the place line`);
        if (view.ended) assert.ok(phone.includes(view.ended.by), `${label}: how the place ended`);
        if (view.ended?.reason) assert.ok(phone.includes(view.ended.reason), `${label}: the team's reason`);
        if (view.free || view.timeAnswer) assert.ok(phone.includes(words.WHEN_FREE), `${label}: when they're free`);
        if (view.feedback) assert.ok(phone.includes(`id="person-feedback"`), `${label}: feedback`);
        if (view.application) assert.ok(phone.includes(`id="person-application"`), `${label}: the application`);
        if (view.notes) assert.ok(phone.includes(`id="person-notes"`), `${label}: the notes`);
        for (const week of view.ratings ?? []) for (const line of week.lines) assert.ok(phone.includes(`${words.TEAM_RATING}: ${line}`), `${label}: a rating`);
        if (view.email) assert.ok(phone.includes(view.email), `${label}: the address`);
        if (view.joinedWeek) assert.ok(phone.includes(`for="joined-week"`), `${label}: in the group since week`);
        seen.push(...["ended", "free", "timeAnswer", "feedback", "application", "ratings", "email", "joinedWeek", "claude"].filter((key) => key in view).map((key) => `${who}:${key}`));
        // What is an admin's alone is never handed to the lead: not to the page, the panel or its actions.
        if (who === "tess") {
          for (const key of ADMINS_ALONE) assert.equal(key in view, false, `${label}: ${key}`);
          holdsNothingApart(drawn, label);
        }
      }
    }
    // Each part was there to check, for the lead and for the admin.
    for (const key of ["ended", "feedback", "application", "ratings"]) for (const who of ["tess", "zach"]) assert.ok(seen.includes(`${who}:${key}`), `${who}:${key}`);
    assert.ok(seen.includes("zach:email") && seen.includes("zach:joinedWeek"));
    // An admin reads the address and "in the group since week" on Amara's page, on a phone as on a laptop.
    const admin = await draw(pages.person, "zach", about("amara"));
    const adminView = personView(admin);
    assert.ok(adminView.email && adminView.joinedWeek, "the admin's own parts are there to check");
    assert.equal(phoneOf(admin.html).match(/[\w.+-]+@[\w-]+\.[\w.]+/g)?.length, wideOf(admin.html).match(/[\w.+-]+@[\w-]+\.[\w.]+/g)?.length);
    // A combined form's page has no phone's version: nothing on it gives way.
    const autumn = await draw(pages.person, "claudia", { roundId: ROUND, programmeId: AGI, uid: "amara" });
    assert.doesNotMatch(autumn.html, /wideOnly|notOnPhone|phoneOnly/);
  });

  test("on a phone, an intake person's page draws their panel at its top and More at its foot; Autumn's page is as it was", async () => {
    fresh();
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(pages.person, who, about("amara"));
      const panel = panelOf(drawn);
      assert.ok(panel, who);
      assert.equal(panel.uid, "amara");
      assert.ok(drawn.text.includes("How Amara joined") && drawn.text.includes("More"), who);
      assert.match(drawn.html, /<button[^>]*aria-expanded="false"[^>]*>[\s\S]*?More<\/button>/, `${who}: More, shut`);
      // The notes are drawn once, the page's own.
      assert.equal((drawn.html.match(/new-note-amara-may-read/g) ?? []).length <= 1, true, who);
      // The page shows an admin the address, as it always has; the panel adds none.
      holdsNothingApart(drawn, who, { address: who === "zach" ? "amara@example.com" : null });
    }
    const autumn = await draw(pages.person, "claudia", { roundId: ROUND, programmeId: AGI, uid: "amara" });
    assert.equal(panelOf(autumn), null, "a combined form's page has no panel");
    assert.equal(listOf(await draw(pages.people, "claudia", { roundId: ROUND, programmeId: AGI })), null, "a combined form keeps today's table");
  });
});
