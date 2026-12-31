/**
 * TAKING SOMEBODY OFF AN INTAKE'S COURSE, IN ONE DIALOG.
 *
 *   POST /api/courses/runs/[runId]/enrolments/[uid]/remove, on a run an
 *   intake of a per-course term names.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * THE WORLD is Spring 2027 as the People suites make it
 * (`tests/course-hub-people-intake.test.mjs`): AGI Strategy's intake, led by
 * Tess and reviewed by Lloyd, its run in week 3 with Group A (Mondays at
 * 6pm, Rahul) and Group B (Wednesdays at 6pm, Sofia). Amara and Rahul hold
 * places and are in Group A, told; Dev holds one and is in Group B, not told
 * yet; Bea holds one and has a seat in no group. Every place was decided,
 * sent and answered through the product's own writers; only the seats are
 * planted. Alignment Research beside it is Nadia's, joined by invitation;
 * Autumn's combined form beside both is Claudia's. Zach is an admin; Yusuf is
 * made a track lead of the Spring run where a test needs one.
 *
 * Held:
 *
 *  1. The question: the lead's and an admin's, in their words, with the
 *     forms for no group, a group not told yet and nobody to email; the flag
 *     part an admin's alone; Autumn's keys beside it.
 *  2. Both choices, by the lead and by an admin: the seat, the place on the
 *     application, the one History row, the emails word for word, the count
 *     held to the question, and a second press that writes nothing.
 *  3. Everybody else refused before anything is written or sent, and a press
 *     without which it is or why.
 *  4. The places count, putting somebody back, and a second place.
 *  5. The person's own application page, and their reply refused.
 *  6. The team's reason: read by the lead and an admin on the person's page,
 *     and by nobody else anywhere; never on the seat or the application;
 *     taken off the rows with the account, the rows kept.
 *  7. The leaving survey: shut on every course with none open; planted open,
 *     its start, its row, its line in the person's email alone. The course's
 *     own, made and opened by the question on a dated course (one survey,
 *     emailing nobody), made and left waiting on a course with no dated
 *     sessions, and made and opened by the press's own call after the commit;
 *     a combined form's question writes nothing.
 *  8. An admin's flag: both kinds, copied or written afresh; no flag reads
 *     nothing; a full record; the admin's own; nothing of it in any answer.
 *  9. The doors: the person's page and the Groups tab's card menu.
 * 10. A place staff ended is held by nobody for placing: the page that asks
 *     when they are free does not open and their card does not link to it,
 *     the staff view of when people are free and its "Ask N people" leave
 *     them out; the Offers view's Place pill says "Left" or "Taken off", red,
 *     with who recorded it and when.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { render } from "@react-email/render";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { CAST, groupDoc, runDoc } from "./lib/handoverWorld.mjs";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { COURSE, RUN, makePeopleWorld } from "./lib/peopleWorld.mjs";
import { textOf } from "./lib/facilitatorPagesWorld.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

/** Tue 16 Feb 2027, noon in London: week 3 of Spring's AGI Strategy run. */
const NOW = new Date("2027-02-16T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makePeopleWorld("__intakeTakeOff");
const { world } = w;

const PROGRAMME = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]");
const pages = {
  person: (await w.loadTs(join(PROGRAMME, "people", "[uid]", "page.tsx"))).default,
  cut: (await w.loadTs(join("app", "(app)", "learn", "[runId]", "group", "[groupId]", "people", "[uid]", "page.tsx"))).default,
};
const R = {
  remove: await w.courseRoute("runs", "[runId]", "enrolments", "[uid]", "remove"),
  allocate: await w.courseRoute("runs", "[runId]", "allocate"),
};
const words = await w.lib("courses", "takeOff", "intakeWords.ts");
const replies = await w.lib("applications", "intakes", "apply", "replyStore.ts");
const replyRules = await w.lib("applications", "intakes", "apply", "replyRules.ts");
const mine = await w.lib("applications", "intakes", "apply", "mine.ts");
const places = await w.lib("applications", "intakes", "decide", "places.ts");
const decideLib = await w.lib("applications", "intakes", "decide", "store.ts");
const sendLib = await w.lib("applications", "intakes", "decide", "sendOne.ts");
const inviteLib = await w.lib("applications", "intakes", "decide", "invite.ts");
const testLib = await w.lib("applications", "intakes", "decide", "outcomeTest.ts");
const history = await w.lib("courses", "groupHistory", "load.ts");
const everybodyLib = await w.lib("applications", "intakes", "everybody", "load.ts");
const freePage = await w.lib("applications", "intakes", "apply", "freePage.ts");
const whenFree = await w.lib("applications", "intakes", "whenFree", "read.ts");
const whenFreeView = await w.lib("applications", "intakes", "whenFree", "view.ts");
const askLib = await w.lib("applications", "intakes", "whenFree", "ask.ts");
const offersLib = await w.lib("applications", "intakes", "decide", "offers.ts");
const stageView = await w.lib("applications", "intakes", "stageEmail", "view.ts");
const stagePress = await w.lib("applications", "intakes", "stageEmail", "press.ts");
const readyLib = await w.lib("applications", "intakes", "decide", "read.ts");
const resendLib = await w.lib("applications", "intakes", "decide", "resend.ts");
const reverseLib = await w.lib("applications", "intakes", "decide", "reverse.ts");
const deletion = await w.lib("firestore", "accountDeletion.ts");
const templates = await w.lib("surveys", "templates.ts");
const items = await w.lib("surveys", "items.ts");
const courseLeaving = await w.lib("surveys", "courseLeaving.ts");
const board = await w.loadTs(join("features", "applications", "groups", "peopleInGroupsBoard.ts"));
const { IntakeQuestion } = await w.loadTs(join("features", "courses", "takeOff", "TakeOffSheet.tsx"));
const { WRITE_AS_IF_READ } = await w.loadTs(join("components", "ui", "MayReadLine.tsx"));

/**
 * The sheet and the person page's door on their own, the dialog standing in
 * as its content (a server render draws no dialog), so the sheet's states
 * and the door's handlers are read without a browser. Every stylesheet in
 * `src` is its class names.
 */
const SHEET = "__intakeTakeOffSheet";
globalThis[SHEET] = { modal: null };
function stylesheetSpecifiers() {
  const found = new Set();
  for (const file of walkSource(join(fileURLToPath(new URL("..", import.meta.url)), "src"))) {
    for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) found.add(specifier);
  }
  return [...found];
}
const sheetLoader = createLoader({
  stubs: new Map([
    ...stylesheetSpecifiers().map((specifier) => [specifier, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
    // The dialog keeps what it was handed; a test draws its content with the dismiss it chooses.
    ["@/components/ui/Modal", `export default function Modal(props) { globalThis["${SHEET}"].modal = props; return null; }`],
    ["next/navigation", "export function useRouter() { return { refresh() {}, push() {}, replace() {} }; }"],
  ]),
});
const sheetLib = await sheetLoader.loadTs("features/courses/takeOff/TakeOffSheet.tsx");
const doorLib = await sheetLoader.loadTs("features/courses/takeOff/TakeOffDoor.tsx");

/** Every element in a React element tree, depth first. */
function* elementsIn(node) {
  if (Array.isArray(node)) {
    for (const each of node) yield* elementsIn(each);
    return;
  }
  if (!isValidElement(node)) return;
  yield node;
  yield* elementsIn(node.props.children);
}

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const at = (iso) => new Date(iso);
const DECIDED_ON = at("2027-01-28T10:00:00Z");
const SENT_ON = at("2027-01-29T10:00:00Z");
const INVITED_ON = at("2027-02-01T10:00:00Z");
const REPLIED_ON = at("2027-02-02T10:00:00Z");

const SPRING = RUN.agiSpring;
const SPRING_A = "agi-spring-2027-group-a__grp00011";
const SPRING_B = "agi-spring-2027-group-b__grp00012";

/** The team's reason a test types: a plain course fact, recognisable wherever it might leak. */
const REASON = "Agreed at the week 2 session that this course is not the right fit this term.";
/** A flag's own reason, written afresh. */
const FLAG_REASON = "Asked us to keep a place for next spring instead.";
/** The line typed for the person, which goes in their email alone. */
const LINE = "Good luck with the rest of the term.";

const extra = {
  rahul: session("rahul", "member", false, "Rahul Mehta"),
  sofia: session("sofia", "member", false, "Sofia Rossi"),
  kofi: session("kofi", "member", false, "Kofi Asante"),
  pia: session("pia", "member", false, "Pia Moreau"),
};
for (const [uid, who] of Object.entries(extra)) CAST[uid] = CAST[uid] ?? who;
const nameOf = (uid) => CAST[uid].displayName;

function sentApp(uid, intakeId) {
  return {
    termId: TERM,
    intakeId,
    courseId: null,
    uid,
    email: `${uid}@example.com`,
    displayName: nameOf(uid),
    via: "form",
    stage: "sent",
    answers: {},
    sharedSnapshot: null,
    sentAt: at("2027-01-20T10:00:00Z"),
    afterDeadline: false,
    createdAt: at("2027-01-18T10:00:00Z"),
    updatedAt: at("2027-01-20T10:00:00Z"),
  };
}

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
const ACCEPTED = ["amara", "rahul", "dev", "bea"];

async function makeSpring() {
  const seed = applySeed();
  seed[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].joinMode = "invitation";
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
  seed[`courseGroups/${SPRING_A}`] = groupDoc({ runId: SPRING, name: "Group A", facilitatorUids: ["rahul"], capacity: 12, memberCount: 2 });
  seed[`courseGroups/${SPRING_B}`] = groupDoc({
    runId: SPRING,
    name: "Group B",
    facilitatorUids: ["sofia"],
    capacity: 12,
    memberCount: 1,
    session: { weekday: 3, startTimeLocal: "18:00", durationMinutes: 120, location: "Room B12", meetingUrl: null, notes: "" },
  });
  for (const uid of [...ACCEPTED, "pia", "kofi"]) seed[appPath(uid, INTAKE)] = sentApp(uid, INTAKE);
  w.reset(seed);
  world.db.poke("users/nadia", { admissionsReviewer: true });
  w.at(REPLIED_ON);
  const decide = (uid, change) => decideLib.changeDecision(world.db, sessionOf("tess"), TERM, INTAKE, uid, change, DECIDED_ON);
  const send = (uid, who = "tess", message = "") => sendLib.sendDecision(world.db, sessionOf(who), TERM, INTAKE, uid, { message }, SENT_ON);
  for (const uid of ACCEPTED) must(await decide(uid, ACCEPT), `decide ${uid}`);
  must(await decide("kofi", { ...ACCEPT, outcome: "not-this-time" }), "decide kofi");
  for (const uid of [...ACCEPTED, "kofi"]) must(await send(uid), `send ${uid}`);
  for (const uid of ACCEPTED) await replies.recordIntakeReply(world.db, { uid, displayName: nameOf(uid) }, TERM, INTAKE, "coming", "", REPLIED_ON);
  // The seats, as allocation and Publish leave them: Amara and Rahul in Group A, told; Dev in Group B, not told yet;
  // Bea on the run in no group yet.
  world.db.seed(`courseEnrolments/${SPRING}__amara`, seat("amara", SPRING_A));
  world.db.seed(`courseEnrolments/${SPRING}__rahul`, seat("rahul", SPRING_A));
  world.db.seed(`courseEnrolments/${SPRING}__dev`, seat("dev", SPRING_B, { allocatedEmailAt: null }));
  world.db.seed(`courseEnrolments/${SPRING}__bea`, seat("bea", null, { allocatedEmailAt: null }));
  return Object.fromEntries(world.db.paths().map((path) => [path.replace(/\/auto-(\d+)$/, "/made-$1"), structuredClone(world.db.read(path))]));
}

const SPRING_SEED = await makeSpring();

function fresh() {
  w.reset(structuredClone(SPRING_SEED));
  w.at(NOW);
  world.mail.length = 0;
}

const read = (path) => world.db.read(path);
const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
const seatPath = (uid) => `courseEnrolments/${SPRING}__${uid}`;
const params = (uid) => ({ runId: SPRING, uid });
const ask = (who, uid, options = {}) => w.call(who, R.remove.POST, params(uid), { body: { preview: true }, course: true, viewAs: options.viewAs ?? false });
const press = (who, uid, body, options = {}) => w.call(who, R.remove.POST, params(uid), { body, course: true, viewAs: options.viewAs ?? false });
const rows = () =>
  world.db
    .paths()
    .filter((path) => path.startsWith("courseAudit/"))
    .map(read)
    .filter((row) => row.kind === "member-taken-off" || row.kind === "member-left-recorded");
const draw = (Page, who, routeParams) => w.draw(Page, who, routeParams);
const about = (uid) => ({ roundId: TERM, programmeId: INTAKE, uid });

/** Every string in a value, however deep. */
function stringsIn(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const item of value) stringsIn(item, out);
  else if (value && typeof value === "object") for (const item of Object.values(value)) stringsIn(item, out);
  return out;
}

/** The `view` a page hands its component, read off the element. */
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
const personView = (drawn) => viewOf(drawn, "attendance");

/** An email as its reader reads it, from its heading on. */
async function emailText(sent) {
  const said = textOf(await render(sent.react));
  return said.slice(said.indexOf(sent.subject, 1));
}
const FOOTER = " Nottingham AI Safety Initiative · University of Nottingham · ai-safety@uonsu.com";

/** Ask, then press with what the question showed. */
async function takeOff(who, uid, body) {
  const shown = await ask(who, uid);
  assert.equal(shown.status, 200, JSON.stringify(shown.body));
  return press(who, uid, { emails: shown.body.preview.emails, ...body });
}

/** AGI Strategy's leaving survey, open since the start of the run: three questions, about a minute. */
const SURVEY_ID = "spring-agi-leaving";
const SURVEY_ITEMS = templates.templateItems("leaving", "fellowship", null);
const SURVEY_QUESTIONS = items.surveyQuestionsOf(SURVEY_ITEMS).length;
function openSurvey() {
  world.db.seed(`surveys/${SURVEY_ID}`, {
    kind: "leaving",
    name: "AGI Strategy: leaving",
    title: "Why you left",
    privacy: "confidential",
    intro: "",
    items: SURVEY_ITEMS,
    minutes: 1,
    pairOf: null,
    strand: null,
    audience: { kind: "leaving", roundId: TERM, programmeId: INTAKE },
    roundId: TERM,
    programmeName: "AGI Strategy",
    programmeKind: "fellowship",
    runId: SPRING,
    closesAt: null,
    closedAt: null,
    firstSentAt: at("2027-02-01T09:00:00Z"),
    namesOffOn: "2028-12-09",
    namesOffAt: null,
    tests: {},
    testToken: null,
    presses: [],
    reached: 0,
    createdByUid: "zach",
    createdAt: at("2027-01-30T09:00:00Z"),
    updatedAt: at("2027-02-01T09:00:00Z"),
  });
}
const surveyRows = () => world.db.paths().filter((path) => path.startsWith("surveyPeople/"));

/** The course's own leaving survey, as the site makes it for an intake (`ensureCourseLeavingSurvey`): where it is kept, and its size. */
const COURSE_SURVEY_PATH = `surveys/${courseLeaving.courseLeavingSurveyId(TERM, INTAKE)}`;
const COURSE_SURVEY_QUESTIONS = items.surveyQuestionsOf(templates.courseLeavingItems()).length;
/** Every leaving survey of AGI Strategy's intake, by path. */
const leavingSurveys = () =>
  world.db
    .paths()
    .filter((path) => path.startsWith("surveys/"))
    .filter((path) => {
      const survey = read(path);
      return survey.kind === "leaving" && survey.audience?.roundId === TERM && survey.audience?.programmeId === INTAKE;
    });
/** The paths written since `before` (an `everything()`): new, changed or gone, sorted. */
function writtenSince(before) {
  const was = new Map(JSON.parse(before).map(([path, data]) => [path, JSON.stringify(data)]));
  const now = new Map(world.db.paths().map((path) => [path, JSON.stringify(read(path))]));
  return [...new Set([...was.keys(), ...now.keys()])].filter((path) => was.get(path) !== now.get(path)).sort();
}

// ---------------------------------------------------------------------------
// 1. The question
// ---------------------------------------------------------------------------

describe("1. the question on an intake's course", () => {
  // CHANGED ON PURPOSE (December 2026): on a course whose sessions are dated and whose own leaving survey is not
  // opened yet, the question makes and opens that survey before it reads whether one is open, so the first person
  // taken off is offered it. That survey is the one thing a question writes; a combined form's question still writes
  // nothing (`tests/course-take-off.test.mjs`, and "a combined form's question" in section 7 below).
  test("the lead: which it is, what happens, who is told, the line, the reason with its quiet line, and the course's own leaving survey, made and opened by the question, the one thing it writes", async () => {
    fresh();
    const before = everything();
    const shown = await ask("tess", "amara");
    assert.equal(shown.status, 200, JSON.stringify(shown.body));
    assert.deepEqual(Object.keys(shown.body.preview).sort(), ["emails", "intake", "limit", "sheet", "visits"]);
    assert.equal(shown.body.preview.emails, 2);
    assert.equal(shown.body.preview.sheet.title, "Take Amara Okafor off AGI Strategy?");
    assert.equal(shown.body.preview.sheet.go, "Take Amara off and email 2 people");
    assert.deepEqual(shown.body.preview.intake, {
      choices: [
        { value: "left", label: "Amara has left", note: "Amara’s choice" },
        { value: "taken-off", label: "We’re taking Amara off", note: "Our choice" },
      ],
      happensTitle: "What happens",
      // No register of Group A's is saved yet, so Amara comes off them from its first week.
      happens: ["The place ends now and is free again.", "Amara leaves Group A, and its registers from week 1.", "Sessions and work so far are kept."],
      toldTitle: "Who is told",
      told: "Amara, and Rahul Mehta, who runs Group A. Rahul’s email doesn’t say why.",
      box: { label: "A line for Amara (optional)", hint: "Goes in Amara’s email, and nowhere else." },
      reason: {
        label: "Reason, for the team",
        hint: "Needed. You and the admins read it. Amara isn’t sent it, but can ask to see it. Leave out anything about health.",
        limit: 300,
      },
      survey: {
        legend: "Ask Amara about it?",
        open: true,
        send: { label: "Send the leaving survey", note: `${["No", "One", "Two", "Three", "Four"][COURSE_SURVEY_QUESTIONS]} questions, about a minute. The link goes in Amara’s email.` },
        dont: { label: "Don’t send it" },
        shut: null,
      },
      keep: "Keep Amara on",
    });
    // The question writes the course's own leaving survey, opened, and nothing else; it sends nothing.
    assert.deepEqual(writtenSince(before), [COURSE_SURVEY_PATH]);
    assert.ok(read(COURSE_SURVEY_PATH).firstSentAt, "the course's own leaving survey was not opened");
    assert.equal(world.mail.length, 0);
    // Asked again, with it open: nothing written at all.
    const settled = everything();
    assert.equal((await ask("tess", "amara")).status, 200);
    assert.equal(everything(), settled);
    assert.equal(world.mail.length, 0);
  });

  test("an admin: the admin's hint, and the flag part, which the lead's question never carries", async () => {
    fresh();
    const shown = await ask("zach", "amara");
    assert.equal(shown.status, 200, JSON.stringify(shown.body));
    const intake = shown.body.preview.intake;
    assert.equal(intake.reason.hint, "Needed. The lead and admins read it. Amara isn’t sent it, but can ask to see it.");
    assert.deepEqual(intake.flag, {
      heading: "For next time",
      kinds: [
        { value: "deprioritise", label: "Deprioritise", note: "Consider after others" },
        { value: "record", label: "For the record", note: "A fact, no effect" },
        { value: "none", label: "No flag", note: null },
      ],
      lookAgainLabel: "Look again on",
      // A term ahead: no term starts after this one, so six months on.
      lookAgainOn: "2027-08-16",
      copies: "The flag copies the reason above, which Tess can read. Tess isn’t shown the flag.",
      different: "Write a different reason",
      differentLabel: "The flag’s reason",
      personal: "This is personal data about Amara, who can ask to see it. Leave out health information and allegations of crimes.",
      limit: 500,
    });
    const lead = await ask("tess", "amara");
    assert.equal("flag" in lead.body.preview.intake, false, "the lead's question has no flag part");
    assert.doesNotMatch(JSON.stringify(lead.body), /For next time|Deprioritise|For the record|No flag|flag/i);
    // With no lead on the course, the copy line names nobody.
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.leadUid`]: null });
    assert.equal((await ask("zach", "amara")).body.preview.intake.flag.copies, "The flag copies the reason above. Only admins are shown the flag.");
  });

  test("the forms: no group, a group not told yet, a facilitator who is the presser, and nobody with an address", async () => {
    fresh();
    // Bea is on the run in no group.
    const bea = (await ask("tess", "bea")).body.preview;
    assert.deepEqual(bea.intake.happens, ["The place ends now and is free again.", "Bea isn’t in a group.", "Work so far is kept."]);
    assert.equal(bea.intake.told, "Only Bea.");
    // Dev's group has not been told: Sofia never saw Dev, so is not emailed.
    const dev = (await ask("tess", "dev")).body.preview;
    assert.deepEqual(dev.intake.happens, ["The place ends now and is free again.", "Dev leaves Group B, and its registers from week 1.", "Sessions and work so far are kept."]);
    assert.equal(dev.intake.told, "Only Dev.");
    // Group A gains a second facilitator, who is the admin pressing: Rahul helps run it.
    world.db.poke(`courseGroups/${SPRING_A}`, { facilitatorUids: ["rahul", "zach"] });
    assert.equal((await ask("zach", "amara")).body.preview.intake.told, "Amara, and Rahul Mehta, who helps run Group A. Rahul’s email doesn’t say why.");
    // And with Sofia beside Rahul, both told: they run it together.
    world.db.poke(`courseGroups/${SPRING_A}`, { facilitatorUids: ["rahul", "sofia"] });
    assert.equal((await ask("tess", "amara")).body.preview.intake.told, "Amara, and Rahul Mehta and Sofia Rossi, who run Group A. Their emails don’t say why.");
    // Amara with no address: told nothing, and the survey cannot reach them.
    world.db.poke("users/amara", { email: "" });
    const none = (await ask("tess", "amara")).body.preview.intake;
    assert.equal(none.told, "Rahul Mehta and Sofia Rossi, who run Group A. Their emails don’t say why. Amara has no email address on file, so isn’t told.");
    assert.equal(none.box, null);
    world.db.poke(`courseGroups/${SPRING_A}`, { facilitatorUids: [] });
    assert.equal((await ask("tess", "amara")).body.preview.intake.told, "Nobody is emailed: Amara has no email address on file.");
  });

  test("the words, for every case they say, from the words module", () => {
    const base = { firstName: "Amara", groupName: "Group A", registerWeek: 3, personEmailed: true, facilitators: [], allFacilitators: true, visits: [] };
    assert.deepEqual(words.happensWords({ ...base, registerWeek: null }), ["The place ends now and is free again.", "Amara leaves Group A.", "Sessions and work so far are kept."]);
    assert.equal(words.toldWords({ ...base, visits: [{ hostName: "Group B", weekNumber: 4, emails: 1 }] }), "Amara. Group B’s facilitator is told Amara’s week 4 visit is off.");
    assert.equal(
      words.toldWords({ ...base, facilitators: [{ name: "Rahul Mehta", firstName: "Rahul" }], visits: [{ hostName: "Group B", weekNumber: 4, emails: 2 }] }),
      "Amara, and Rahul Mehta, who runs Group A. Rahul’s email doesn’t say why. Group B’s facilitators are told Amara’s week 4 visit is off.",
    );
    assert.equal(
      words.toldWords({ ...base, personEmailed: false, visits: [{ hostName: "Group B", weekNumber: 4, emails: 1 }] }),
      "Amara has no email address on file, so isn’t told. Group B’s facilitator is told Amara’s week 4 visit is off.",
    );
    assert.deepEqual(words.surveyPart({ firstName: "Amara", survey: { questions: 3, minutes: 1 }, personEmailed: true }).send, {
      label: "Send the leaving survey",
      note: "Three questions, about a minute. The link goes in Amara’s email.",
    });
    assert.equal(words.surveyPart({ firstName: "Amara", survey: { questions: 3, minutes: 1 }, personEmailed: false }).shut, "Amara has no email address on file, so the leaving survey can’t be sent.");
    // The survey starts on Send for "has left" and on Don't for "taking off", and never on Send while it is shut.
    assert.equal(words.surveyStartsOn("left", true), true);
    assert.equal(words.surveyStartsOn("taken-off", true), false);
    assert.equal(words.surveyStartsOn(null, true), false);
    assert.equal(words.surveyStartsOn("left", false), false);
  });
});

// ---------------------------------------------------------------------------
// 2. Both choices
// ---------------------------------------------------------------------------

describe("2. both choices, by the lead and by an admin", () => {
  for (const [who, byAdmin] of [["tess", false], ["zach", true]]) {
    test(`"We're taking them off", by ${who}: today's seat, the place ended, one row with the reason, the emails word for word`, async () => {
      fresh();
      const done = await takeOff(who, "amara", { how: "taken-off", reason: REASON, line: LINE, survey: false });
      assert.equal(done.status, 200, JSON.stringify(done.body));
      assert.deepEqual(done.body, { ok: true, emails: { sent: 2, suppressed: 0, failed: 0 }, said: "Amara is off AGI Strategy. 2 people were emailed." });

      const place = read(seatPath("amara"));
      assert.deepEqual([place.status, place.groupId, place.removedByUid], ["removed", null, who]);
      assert.equal(new Date(place.droppedOutAt).getTime(), NOW.getTime());
      assert.equal(read(`courseGroups/${SPRING_A}`).memberCount, 1, "the group's count goes down by one");
      // The place on the application, ended with no words.
      const application = read(appPath("amara", INTAKE));
      assert.deepEqual(Object.keys(application.placeEnded).sort(), ["at", "byUid", "how"]);
      assert.deepEqual([application.placeEnded.how, application.placeEnded.byUid], ["taken-off", who]);
      // One row, on the group, with the reason, the survey and who pressed. CHANGED ON PURPOSE (December 2026): the
      // question opened the course's own leaving survey, so a press that chose not to send it says so ("not-sent").
      const [row, ...others] = rows();
      assert.equal(others.length, 0);
      assert.deepEqual(
        [row.kind, row.groupId, row.subjectUid, row.actorUid, row.reason, row.leavingSurvey, row.byAdmin, row.emailed, row.detail],
        ["member-taken-off", SPRING_A, "amara", who, REASON, "not-sent", byAdmin, 2, `${nameOf(who)} took Amara Okafor off the course.`],
      );

      assert.deepEqual(
        world.mail.map((sent) => [sent.to, sent.subject, sent.kind]),
        [
          ["amara@example.com", "Your place on AGI Strategy has ended", "course-taken-off"],
          ["rahul@example.com", "Amara has left Group A", "course-taken-off"],
        ],
      );
      assert.equal(
        await emailText(world.mail[0]),
        "Your place on AGI Strategy has ended " +
          "Hi Amara, your place on AGI Strategy (Spring 2027) has ended, and you’re no longer in Group A. " +
          `${LINE} ` +
          "We keep your work so far. If you think this is a mistake, or you’d like to talk about it, reply to this email and it reaches the NAISI team." +
          FOOTER,
      );
      assert.equal(
        await emailText(world.mail[1]),
        "Amara has left Group A " +
          "Hi Rahul, Amara is no longer in Group A on AGI Strategy. They come off your register from week 1. You don’t need to do anything. Questions? Reply to this email and it reaches the NAISI team." +
          FOOTER,
      );

      // A second press finds them off: nothing written, nobody emailed.
      const settled = everything();
      const again = await press(who, "amara", { emails: 2, how: "taken-off", reason: REASON, survey: false });
      assert.deepEqual(again.body, { ok: true, emails: { sent: 0, suppressed: 0, failed: 0 }, said: "They’re already off the course. Nobody was emailed." });
      assert.equal(everything(), settled);
      assert.equal(world.mail.length, 2);
      assert.equal((await ask(who, "amara")).body.error, "They’re already off the course.");
    });

    test(`"They've left", by ${who}: leaving's own writes and who recorded it, the email "as you asked", the row`, async () => {
      fresh();
      const done = await takeOff(who, "amara", { how: "left", reason: REASON, survey: false });
      assert.equal(done.status, 200, JSON.stringify(done.body));
      assert.deepEqual(done.body, { ok: true, emails: { sent: 2, suppressed: 0, failed: 0 }, said: "Amara is off AGI Strategy. 2 people were emailed." });
      const place = read(seatPath("amara"));
      assert.deepEqual(
        [place.status, place.groupId, place.dropOutReason, place.leaveRecordedByUid, place.removedByUid],
        ["withdrawn", SPRING_A, null, who, undefined],
        "the group is kept, as leaving keeps it, with no reason",
      );
      assert.equal(new Date(place.droppedOutAt).getTime(), NOW.getTime());
      assert.equal(read(`courseGroups/${SPRING_A}`).memberCount, 1, "the group's count goes down by one");
      assert.equal(read(appPath("amara", INTAKE)).placeEnded.how, "left");
      // CHANGED ON PURPOSE (December 2026): open since the question, and chosen not to be sent.
      const [row] = rows();
      assert.deepEqual(
        [row.kind, row.groupId, row.reason, row.leavingSurvey, row.byAdmin, row.detail],
        ["member-left-recorded", SPRING_A, REASON, "not-sent", byAdmin, `${nameOf(who)} recorded that Amara Okafor has left the course.`],
      );
      assert.equal(
        await emailText(world.mail[0]),
        "Your place on AGI Strategy has ended " +
          "Hi Amara, your place on AGI Strategy (Spring 2027) has ended, as you asked, and you’re no longer in Group A. " +
          "We keep your work so far. If you think this is a mistake, or you’d like to talk about it, reply to this email and it reaches the NAISI team." +
          FOOTER,
      );
      // A second press writes nothing.
      const settled = everything();
      assert.deepEqual((await press(who, "amara", { emails: 2, how: "left", reason: REASON, survey: false })).body.said, "They’re already off the course. Nobody was emailed.");
      assert.equal(everything(), settled);
      assert.equal(world.mail.length, 2);
    });
  }

  test("somebody in no group: one row all the same, with no group", async () => {
    fresh();
    const done = await takeOff("tess", "bea", { how: "taken-off", reason: REASON, survey: false });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const [row] = rows();
    assert.deepEqual([row.kind, row.groupId, row.subjectUid, row.targetLabel, row.reason], ["member-taken-off", null, "bea", "AGI Strategy", REASON]);
  });

  test("the count is held to the question's: a press that sends another is refused, and writes nothing", async () => {
    fresh();
    const before = everything();
    const wrong = await press("tess", "amara", { emails: 1, how: "taken-off", reason: REASON, survey: false });
    assert.equal(wrong.status, 409);
    assert.equal(wrong.body.emails, 2);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 3. Refused
// ---------------------------------------------------------------------------

describe("3. everybody else, and a press without which it is or why, refused with nothing written or sent", () => {
  test("a reviewer, both facilitators, the other intake's lead, a track lead, a member, the person, signed out, view-as", async () => {
    fresh();
    world.db.poke(`courseRuns/${SPRING}`, { trackLeadUids: ["yusuf"] });
    const before = everything();
    const body = { emails: 2, how: "taken-off", reason: REASON, survey: false };
    const cases = [
      ["lloyd", "the intake's reviewer"],
      ["rahul", "the facilitator of Amara's group"],
      ["sofia", "another group's facilitator"],
      ["nadia", "the lead of the term's other intake"],
      ["claudia", "the lead of an Autumn programme"],
      ["yusuf", "a track lead of the run"],
      ["kofi", "a member on nothing"],
      ["amara", "the person"],
      [null, "somebody signed out"],
    ];
    for (const [who, what] of cases) {
      for (const sent of [{ preview: true }, body]) {
        const answer = await press(who, "amara", sent);
        assert.ok([401, 403, 404].includes(answer.status), `${what}: ${answer.status} ${JSON.stringify(answer.body)}`);
        assert.deepEqual(Object.keys(answer.body), ["error"], what);
        assert.doesNotMatch(JSON.stringify(answer.body), /Amara|Group A|Rahul/, `${what} was told something about the person`);
      }
    }
    for (const who of ["tess", "zach"]) {
      const viewing = await press(who, "amara", body, { viewAs: true });
      assert.equal(viewing.status, 403, `view-as ${who}`);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("a press with no choice, or no reason, or a reason too long, is refused in words, by the lead and an admin", async () => {
    fresh();
    const before = everything();
    for (const who of ["tess", "zach"]) {
      assert.deepEqual((await press(who, "amara", { emails: 2, reason: REASON })).body, { error: "Choose whether they’ve left or you’re taking them off." });
      assert.deepEqual((await press(who, "amara", { emails: 2, how: "dropped", reason: REASON })).body, { error: "Choose whether they’ve left or you’re taking them off." });
      assert.deepEqual((await press(who, "amara", { emails: 2, how: "left" })).body, { error: "Give a reason for the team: what happened, in a sentence or two." });
      assert.deepEqual((await press(who, "amara", { emails: 2, how: "left", reason: "   " })).body, { error: "Give a reason for the team: what happened, in a sentence or two." });
      assert.deepEqual((await press(who, "amara", { emails: 2, how: "left", reason: "x".repeat(301) })).body, { error: "Keep the reason for the team to 300 characters or fewer." });
      // No body at all, as the older doors send it, is no reason either.
      assert.equal((await press(who, "amara", undefined)).status, 400);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("a flag from the lead is refused before anything about the person is read", async () => {
    fresh();
    const before = everything();
    const refused = await press("tess", "amara", { emails: 2, how: "taken-off", reason: REASON, survey: false, flag: { kind: "deprioritise", lookAgainOn: "2027-08-16" } });
    assert.deepEqual([refused.status, refused.body], [403, { error: "Only an admin can read or change flags." }]);
    // Even on a question: the flag is an admin's alone.
    assert.equal((await press("tess", "amara", { preview: true, flag: { kind: "record", lookAgainOn: "2027-08-16" } })).status, 403);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("the reason is control characters out, one line, as stored", async () => {
    fresh();
    const done = await takeOff("tess", "amara", { how: "taken-off", reason: "  Agreed in week 2\nto\u0007 stop.  ", survey: false });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(rows()[0].reason, "Agreed in week 2 to stop.");
  });
});

// ---------------------------------------------------------------------------
// 4. Places
// ---------------------------------------------------------------------------

describe("4. the places count, putting somebody back, and a second place", () => {
  test("the count drops by one when a place ends, and rises again when they are put back", async () => {
    fresh();
    const held = async () => (await places.readIntakePlaces(world.db, TERM, INTAKE)).held;
    const before = await held();
    must((await takeOff("tess", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    assert.equal(await held(), before - 1);
    assert.equal(replyRules.holdsAPlace({ result: { outcome: "accept" }, reply: { answer: "coming" }, placeEnded: { how: "left", at: null, byUid: null } }), false);
    // Put back on Group A by the lead, through the allocate route: the mark goes with the seat's return.
    const back = await w.call("tess", R.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "amara", groupId: SPRING_A }] }, course: true });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(read(seatPath("amara")).status, "active");
    assert.equal(read(appPath("amara", INTAKE)).placeEnded, undefined);
    // Holding no other place this term, they are put back as the place they had: no second place.
    assert.equal("secondPlaceByUid" in read(appPath("amara", INTAKE)), false);
    assert.equal(await held(), before);
  });

  test("put back after \"They've left\": who recorded the leaving goes with it, so a later leave of their own reads as theirs", async () => {
    fresh();
    must((await takeOff("zach", "amara", { how: "left", reason: REASON, survey: false })).body, "Amara has left");
    assert.equal(read(seatPath("amara")).leaveRecordedByUid, "zach");
    const back = await w.call("tess", R.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "amara", groupId: SPRING_A }] }, course: true });
    assert.deepEqual([back.status, back.body.placed], [200, 1], JSON.stringify(back.body));
    const seated = read(seatPath("amara"));
    assert.deepEqual([seated.status, seated.droppedOutAt, seated.dropOutReason, "leaveRecordedByUid" in seated], ["active", null, null, false]);
    assert.equal(read(appPath("amara", INTAKE)).placeEnded, undefined);
    // Leaving later by their own hand, as leaving writes the seat: the question says they left, not that staff took them off.
    world.db.poke(seatPath("amara"), { status: "withdrawn", droppedOutAt: NOW, dropOutReason: null });
    const asked = await ask("tess", "amara");
    assert.deepEqual([asked.status, asked.body.error], [409, "They left on Tue 16 Feb, so their seat is already free and there’s nothing to remove."]);
  });

  /** Amara taken off AGI Strategy, then invited to Alignment Research by its lead and saying yes, meanwhile. */
  async function placedElsewhere() {
    fresh();
    must((await takeOff("tess", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    must(await inviteLib.inviteToIntake(world.db, sessionOf("nadia"), TERM, INTAKE_TWO, "amara", INVITED_ON, { message: "" }), "Nadia invites Amara");
    await replies.recordIntakeReply(world.db, { uid: "amara", displayName: nameOf("amara") }, TERM, INTAKE_TWO, "accepted", "", NOW);
    assert.equal(replyRules.holdsAPlace(read(appPath("amara", INTAKE_TWO))), true, "Amara holds the other course's place");
  }
  const putBack = (who) => w.call(who, R.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "amara", groupId: SPRING_A }] }, course: true });

  test("putting them back beside a place on the other intake is a second place: the lead is refused in the second place's own words, nothing written", async () => {
    await placedElsewhere();
    const before = everything();
    const refused = await putBack("tess");
    assert.equal(refused.status, 200, JSON.stringify(refused.body));
    assert.deepEqual(refused.body, {
      ok: true,
      placed: 0,
      rejected: [{ uid: "amara", reason: "second-place", words: "This is a second place this term, which only an admin can send. An admin will send it." }],
    });
    assert.equal(everything(), before);
    assert.equal(read(seatPath("amara")).status, "removed");
    assert.equal(read(appPath("amara", INTAKE)).placeEnded.how, "taken-off");
    assert.equal(world.mail.length, 2, "only the take-off's own emails");
  });

  test("an admin's put-back beside a place on the other intake goes through, and is marked as a second place as an invitation marks one", async () => {
    await placedElsewhere();
    const back = await putBack("zach");
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.deepEqual([back.body.placed, back.body.rejected], [1, []]);
    assert.deepEqual([read(seatPath("amara")).status, read(seatPath("amara")).groupId], ["active", SPRING_A]);
    const application = read(appPath("amara", INTAKE));
    assert.equal(application.placeEnded, undefined);
    assert.equal(application.secondPlaceByUid, "zach");
    // The course's list says so, on this place and not on the other.
    const markOn = async (intakeId) => {
      const listed = await everybodyLib.loadEverybodyOnIntake(world.db, sessionOf("zach"), TERM, intakeId, NOW);
      const person = listed.view.people.find((each) => each.uid === "amara");
      return person.roles.find((role) => role.kind === "participant").place.marks.secondPlace;
    };
    assert.deepEqual([await markOn(INTAKE), await markOn(INTAKE_TWO)], [true, false]);
    // A place already marked as an admin's second place is asked nothing more: taken off again, the lead may put it back.
    must((await takeOff("zach", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off again");
    const again = await putBack("tess");
    assert.deepEqual([again.body.placed, again.body.rejected], [1, []]);
    assert.equal(read(appPath("amara", INTAKE)).secondPlaceByUid, "zach");
  });

  test("a place on this intake that ended is no longer one beside a place on the other: inviting them is a first place", async () => {
    fresh();
    const invite = () => inviteLib.inviteToIntake(world.db, sessionOf("nadia"), TERM, INTAKE_TWO, "amara", INVITED_ON, { message: "" });
    // While Amara holds AGI Strategy's place, a place on Alignment Research would be a second, which is an admin's.
    const refused = await invite();
    assert.equal(refused.ok, false);
    assert.equal(refused.status, 403);
    must((await takeOff("zach", "amara", { how: "left", reason: REASON, survey: false })).body, "Amara has left");
    must(await invite(), "Nadia invites Amara once the place has ended");
  });
});

// ---------------------------------------------------------------------------
// 5. The person's own page
// ---------------------------------------------------------------------------

describe("5. the person's own application page, and their reply", () => {
  const card = async (uid) => (await mine.loadOwnApplicationPage(world.db, { uid, displayName: nameOf(uid) }, TERM, INTAKE, NOW)).outcome;

  test("after a take-off: the email's first sentence, nothing to answer, no group promised; a reply refused", async () => {
    fresh();
    must((await takeOff("tess", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    const shown = await card("amara");
    assert.equal(shown.kind, "accept");
    assert.equal(shown.ended, "Your place on AGI Strategy has ended.");
    const OutcomeCard = (await w.loadTs(join("features", "applications", "applyIntake", "OutcomeCard.tsx"))).default;
    const html = renderToStaticMarkup(createElement(OutcomeCard, { card: shown, termId: TERM, intakeId: INTAKE }));
    assert.equal(textOf(html), "Your place on AGI Strategy has ended.");
    assert.doesNotMatch(html, /coming|make it|button/i);
    for (const answer of ["cannot", "coming"]) {
      await assert.rejects(
        () => replies.recordIntakeReply(world.db, { uid: "amara", displayName: nameOf("amara") }, TERM, INTAKE, answer, "", NOW),
        (err) => err.status === 409 && err.message === replyRules.PLACE_NOT_OPEN,
      );
    }
    assert.ok(!JSON.stringify(shown).includes(REASON));
  });

  test("after \"They've left\": the same sentence, as you asked", async () => {
    fresh();
    must((await takeOff("zach", "amara", { how: "left", reason: REASON, survey: false })).body, "Amara has left");
    assert.equal((await card("amara")).ended, "Your place on AGI Strategy has ended, as you asked.");
    // Somebody whose place stands reads no such line.
    assert.equal((await card("rahul")).ended, null);
  });
});

// ---------------------------------------------------------------------------
// 6. The team's reason
// ---------------------------------------------------------------------------

describe("6. the team's reason: the lead and an admin, and nobody else", () => {
  test("the lead and an admin read it on the person's page, with who recorded it and who wrote it", async () => {
    fresh();
    must((await takeOff("tess", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    must((await takeOff("zach", "dev", { how: "left", reason: "Said at the week 2 session that they would rather join next term.", survey: false })).body, "Dev has left");
    for (const who of ["tess", "zach"]) {
      const amara = personView(await draw(pages.person, who, about("amara")));
      assert.deepEqual(amara.ended, { by: "Taken off by Tess Okoro", heading: "Course team’s reason", reason: REASON, written: "Written by Tess Okoro" }, who);
      const drawn = await draw(pages.person, who, about("amara"));
      assert.ok(drawn.text.includes(`Course team’s reason ${REASON} Written by Tess Okoro`), `${who}: ${drawn.text}`);
      const dev = personView(await draw(pages.person, who, about("dev")));
      assert.deepEqual(dev.ended, { by: "Recorded as left by Zach Levin", heading: "Course team’s reason", reason: "Said at the week 2 session that they would rather join next term.", written: "Written by Zach Levin" });
    }
  });

  test("no payload any other reader can fetch carries it, and the seat and the application never hold it", async () => {
    fresh();
    must((await takeOff("tess", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    const carries = (drawn) => drawn.html.includes(REASON) || JSON.stringify(drawn.element ? stringsIn(drawn.element.props ?? {}) : []).includes(REASON);
    for (const who of ["lloyd", "nadia", "claudia", "rahul", "sofia", "amara", "kofi", null]) {
      assert.equal(carries(await draw(pages.person, who, about("amara"))), false, `${who} on the person's page`);
      assert.equal(carries(await draw(pages.cut, who, { runId: SPRING, groupId: SPRING_A, uid: "amara" })), false, `${who} behind the group's door`);
    }
    // A track lead of the run, and a view-as session of the lead.
    world.db.poke(`courseRuns/${SPRING}`, { trackLeadUids: ["yusuf"] });
    world.db.poke("users/yusuf", { admissionsReviewer: true });
    assert.equal(carries(await draw(pages.person, "yusuf", about("amara"))), false, "a track lead");
    world.viewAs = true;
    try {
      assert.equal(carries(await draw(pages.person, "tess", about("amara"))), false, "view-as the lead");
    } finally {
      world.viewAs = false;
    }
    // Every answer of the route, the question included, to anybody.
    for (const who of ["tess", "zach", "lloyd", "rahul"]) assert.ok(!JSON.stringify((await ask(who, "amara")).body).includes(REASON), who);
    // Never on the seat the person can read, nor on their own application.
    assert.ok(!JSON.stringify(read(seatPath("amara"))).includes(REASON));
    assert.ok(!JSON.stringify(read(appPath("amara", INTAKE))).includes(REASON));
    // Not in any email.
    for (const sent of world.mail) assert.ok(!(await emailText(sent)).includes(REASON), sent.to);
  });

  test("the group's History keeps the row for everybody, and its reason only where it is drawn for the lead and admins", async () => {
    fresh();
    must((await takeOff("tess", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    const kept = await history.loadGroupHistory(world.db, SPRING, SPRING_A, { facilitatorRecord: true, isAdmin: true });
    const theirs = kept.rows.find((row) => row.kind === "member-taken-off");
    assert.equal(theirs.reason, REASON);
    const facilitators = await history.loadGroupHistory(world.db, SPRING, SPRING_A, { facilitatorRecord: false, isAdmin: false });
    const row = facilitators.rows.find((each) => each.kind === "member-taken-off");
    assert.ok(row, "the row stays");
    assert.equal(row.reason, null);
    assert.ok(!JSON.stringify(facilitators).includes(REASON));
  });

  test("deleting the account takes the reason off the rows about them, and keeps the rows", async () => {
    fresh();
    must((await takeOff("tess", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    must((await takeOff("zach", "dev", { how: "left", reason: REASON, survey: false })).body, "Dev has left");
    assert.equal(await deletion.clearMoveReasons(world.db, "amara"), 1);
    assert.equal(await deletion.clearMoveReasons(world.db, "dev"), 1);
    const left = rows();
    assert.equal(left.length, 2, "the rows stay");
    for (const each of left) {
      assert.equal(each.reason, undefined, each.kind);
      assert.ok(!JSON.stringify(each).includes(REASON));
    }
  });
});

// ---------------------------------------------------------------------------
// 7. The leaving survey
// ---------------------------------------------------------------------------

describe("7. the leaving survey", () => {
  test("none open: the part is shut, and a press that sends it anyway is refused and asks again", async () => {
    fresh();
    const before = everything();
    const refused = await press("tess", "amara", { emails: 2, how: "left", reason: REASON, survey: true });
    assert.deepEqual([refused.status, refused.body], [409, { error: "There’s no leaving survey open on this course now, so nothing was changed. Check it, then press again." }]);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("one open: the part says its size; chosen, one row and the line with their own link in their email alone", async () => {
    fresh();
    openSurvey();
    const shown = (await ask("tess", "amara")).body.preview.intake.survey;
    assert.deepEqual(shown, {
      legend: "Ask Amara about it?",
      open: true,
      send: { label: "Send the leaving survey", note: `${["No", "One", "Two", "Three", "Four"][SURVEY_QUESTIONS]} questions, about a minute. The link goes in Amara’s email.` },
      dont: { label: "Don’t send it" },
      shut: null,
    });
    const done = await takeOff("tess", "amara", { how: "left", reason: REASON, survey: true, line: LINE });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(done.body.said, "Amara is off AGI Strategy. 2 people were emailed.");
    assert.deepEqual(surveyRows(), [`surveyPeople/${SURVEY_ID}__amara`]);
    const token = read(`surveyPeople/${SURVEY_ID}__amara`).token;
    assert.equal(rows()[0].leavingSurvey, "sent");
    assert.equal(
      await emailText(world.mail[0]),
      "Your place on AGI Strategy has ended " +
        "Hi Amara, your place on AGI Strategy (Spring 2027) has ended, as you asked, and you’re no longer in Group A. " +
        `${LINE} ` +
        `If you have two minutes, we’d be glad to know how it went: https://naisi.invalid/survey/${token} ` +
        "We keep your work so far. If you think this is a mistake, or you’d like to talk about it, reply to this email and it reaches the NAISI team." +
        FOOTER,
    );
    // The address is a link in the email, as its other links are, and the plain address in its plain part.
    const link = `https://naisi.invalid/survey/${token}`;
    const html = await render(world.mail[0].react);
    assert.deepEqual(
      [...html.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].filter((m) => m[1].includes("/survey/")).map((m) => [m[1], m[2]]),
      [[link, link]],
    );
    assert.match(html, new RegExp(`If you have two minutes, we’d be glad to know how it went: <a href="${link}"`));
    const plain = await render(world.mail[0].react, { plainText: true });
    assert.ok(plain.includes(`If you have two minutes, we’d be glad to know how it went: ${link}\n`), plain);
    assert.equal(plain.split(link).length - 1, 1, "the plain part says the address once");
    // The facilitators' email never carries it.
    assert.ok(!(await emailText(world.mail[1])).includes("/survey/"));
    assert.doesNotMatch(await render(world.mail[1].react, { plainText: true }), /\/survey\//);
  });

  test("one open, not chosen: no row and no line", async () => {
    fresh();
    openSurvey();
    must((await takeOff("zach", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    assert.deepEqual(surveyRows(), []);
    assert.equal(rows()[0].leavingSurvey, "not-sent");
    for (const sent of world.mail) assert.ok(!(await emailText(sent)).includes("/survey/"), sent.to);
  });

  test("when their link cannot be made, the email goes without the line and what the press came to says so", async () => {
    fresh();
    openSurvey();
    // A copy of the site that does not know its own address can make no link.
    const address = process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    try {
      const done = await takeOff("tess", "amara", { how: "left", reason: REASON, survey: true });
      assert.equal(done.status, 200, JSON.stringify(done.body));
      assert.equal(done.body.said, "Amara is off AGI Strategy. 2 people were emailed. The leaving survey couldn’t be added, so Amara’s email went without it.");
      assert.ok(!(await emailText(world.mail[0])).includes("If you have two minutes"));
      // The row records what was chosen while it was open; whether the email carried it is the email log's.
      assert.equal(rows()[0].leavingSurvey, "sent");
    } finally {
      process.env.NEXT_PUBLIC_APP_URL = address;
    }
  });

  test("somebody who already has a row keeps it", async () => {
    fresh();
    openSurvey();
    world.db.seed(`surveyPeople/${SURVEY_ID}__amara`, {
      surveyId: SURVEY_ID,
      roundId: TERM,
      respondent: { kind: "account", uid: "amara" },
      token: "keptTokenForAmara0000000000000000000000000A",
      pressId: "",
      sentAt: at("2027-02-10T10:00:00Z"),
      delivery: null,
      remindedAt: null,
      reminders: 0,
      answered: false,
    });
    must((await takeOff("tess", "amara", { how: "left", reason: REASON, survey: true })).body, "Amara has left");
    assert.equal(read(`surveyPeople/${SURVEY_ID}__amara`).token, "keptTokenForAmara0000000000000000000000000A");
    assert.ok((await emailText(world.mail[0])).includes("https://naisi.invalid/survey/keptTokenForAmara0000000000000000000000000A"));
  });

  test("the first take-off on a dated course: the question opens the course's own leaving survey before its answer is built, \"has left\" starts on Send, one survey, and the making emails nobody", async () => {
    fresh();
    assert.deepEqual(leavingSurveys(), [], "the course had a leaving survey already");
    const shown = (await ask("zach", "amara")).body.preview.intake.survey;
    // Open in the very answer that asked: the sheet starts "has left" on Send and "taking off" on Don't.
    assert.equal(shown.open, true);
    assert.equal(shown.shut, null);
    assert.deepEqual([words.surveyStartsOn("left", shown.open), words.surveyStartsOn("taken-off", shown.open)], [true, false]);
    assert.deepEqual(leavingSurveys(), [COURSE_SURVEY_PATH]);
    const survey = read(COURSE_SURVEY_PATH);
    assert.ok(survey.firstSentAt, "not opened");
    assert.match(survey.namesOffOn, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual([survey.createdByUid, survey.reached], ["", 0]);
    assert.equal(world.mail.length, 0, "making or opening the survey emailed somebody");
    // Chosen, as "has left" starts: their own row, and the line with their link in their email alone.
    const done = await press("zach", "amara", { emails: 2, how: "left", reason: REASON, survey: true });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(rows()[0].leavingSurvey, "sent");
    const id = COURSE_SURVEY_PATH.slice("surveys/".length);
    const token = read(`surveyPeople/${id}__amara`)?.token;
    assert.ok(token, "Amara was not reached by it");
    assert.ok((await emailText(world.mail[0])).includes(`If you have two minutes, we’d be glad to know how it went: https://naisi.invalid/survey/${token}`));
    assert.ok(!(await emailText(world.mail[1])).includes("/survey/"), "the facilitator's email carried the link");
    // The press's own call after the commit made no second survey.
    assert.deepEqual(leavingSurveys(), [COURSE_SURVEY_PATH]);
  });

  test("two questions at once, about two people: one survey, open for both", async () => {
    fresh();
    const [amara, dev] = await Promise.all([ask("tess", "amara"), ask("zach", "dev")]);
    for (const shown of [amara, dev]) {
      assert.equal(shown.status, 200, JSON.stringify(shown.body));
      assert.equal(shown.body.preview.intake.survey.open, true);
    }
    assert.deepEqual(leavingSurveys(), [COURSE_SURVEY_PATH]);
    assert.equal(world.mail.length, 0);
  });

  test("a course with no dated sessions: the question makes the survey and leaves it waiting, and the part is shut as before", async () => {
    fresh();
    world.db.poke(`courseRuns/${SPRING}`, { startDate: "" });
    const before = everything();
    const shown = await ask("tess", "bea");
    assert.equal(shown.status, 200, JSON.stringify(shown.body));
    assert.deepEqual(shown.body.preview.intake.survey, {
      legend: "Ask Bea about it?",
      open: false,
      send: { label: "Send the leaving survey", note: null },
      dont: { label: "Don’t send it" },
      shut: "There’s no leaving survey open on this course, so none can be sent.",
    });
    // Made, and waiting: not opened, no day names come off, nobody emailed.
    assert.deepEqual(writtenSince(before), [COURSE_SURVEY_PATH]);
    assert.deepEqual([read(COURSE_SURVEY_PATH).firstSentAt, read(COURSE_SURVEY_PATH).namesOffOn], [null, null]);
    assert.equal(world.mail.length, 0);
    // Asked again, still undated: nothing written.
    const settled = everything();
    assert.equal((await ask("tess", "bea")).body.preview.intake.survey.open, false);
    assert.equal(everything(), settled);
  });

  test("a combined form's question still writes nothing, and makes no leaving survey", async () => {
    fresh();
    world.db.seed(`courseEnrolments/${RUN.agi}__kofi`, { ...seat("kofi", null, { allocatedEmailAt: null }), runId: RUN.agi });
    const before = everything();
    const shown = await w.call("zach", R.remove.POST, { runId: RUN.agi, uid: "kofi" }, { body: { preview: true }, course: true });
    assert.equal(shown.status, 200, JSON.stringify(shown.body));
    assert.equal("intake" in shown.body.preview, false);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("the press's own call after the commit: a take-off pressed with no question first makes and opens the survey, for whoever is taken off next", async () => {
    fresh();
    const done = await press("tess", "amara", { emails: 2, how: "taken-off", reason: REASON, survey: false });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    // None was open at the transaction, so the row says so and nobody was reached.
    assert.equal(rows()[0].leavingSurvey, "none-open");
    assert.deepEqual(surveyRows(), []);
    // Made and opened after the commit, emailing nobody but the take-off's own two.
    assert.deepEqual(leavingSurveys(), [COURSE_SURVEY_PATH]);
    assert.ok(read(COURSE_SURVEY_PATH).firstSentAt, "the press did not open the course's own leaving survey");
    assert.deepEqual(world.mail.map((sent) => sent.kind), ["course-taken-off", "course-taken-off"]);
    // The next question finds it open, and writes nothing.
    const settled = everything();
    assert.equal((await ask("tess", "dev")).body.preview.intake.survey.open, true);
    assert.equal(everything(), settled);
  });
});

// ---------------------------------------------------------------------------
// 8. An admin's flag
// ---------------------------------------------------------------------------

describe("8. an admin's flag, in the same act", () => {
  const flagPath = "memberConductFlags/amara";
  const ABOUT = { kind: "course", courseId: COURSE.agi, runId: SPRING, termId: TERM, intakeId: INTAKE, label: "AGI Strategy Fellowship, Spring 2027" };

  for (const [kind, own] of [["deprioritise", null], ["record", FLAG_REASON]]) {
    test(`${kind}, with ${own ? "a different reason" : "the team's reason copied"}: one entry about this course, set by the admin`, async () => {
      fresh();
      const done = await takeOff("zach", "amara", { how: "taken-off", reason: REASON, survey: false, flag: { kind, lookAgainOn: "2027-09-13", ...(own ? { reason: own } : {}) } });
      assert.equal(done.status, 200, JSON.stringify(done.body));
      // The answer carries nothing of the flag.
      assert.deepEqual(Object.keys(done.body).sort(), ["emails", "ok", "said"]);
      assert.doesNotMatch(JSON.stringify(done.body), /flag|Deprioritise|For the record|2027-09-13/i);
      const stored = read(flagPath);
      assert.equal(stored.entries.length, 1);
      const [entry] = stored.entries;
      assert.deepEqual(
        [entry.kind, entry.about, entry.reason, entry.setByUid, entry.setByName, entry.lookAgainOn],
        [kind, ABOUT, own ?? REASON, "zach", "Zach Levin", "2027-09-13"],
      );
    });
  }

  test("No flag: nothing of the collection is read or written", async () => {
    fresh();
    must((await takeOff("zach", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    assert.equal(read(flagPath), undefined);
    assert.ok(!world.db.paths().some((path) => path.startsWith("recordOpenings/")));
  });

  test("a record already full: an opening of it is recorded, then the whole press is refused, nothing written or sent", async () => {
    fresh();
    const entry = (n) => ({
      id: `fullflag${String(n).padStart(4, "0")}`,
      kind: "record",
      about: { kind: "other", label: "Something else" },
      reason: "A fact worth keeping.",
      setByUid: "rowan",
      setByName: "Rowan Hale",
      setAt: at("2027-01-05T10:00:00Z"),
      reasonByUid: "rowan",
      reasonByName: "Rowan Hale",
      reasonAt: at("2027-01-05T10:00:00Z"),
      changedByUid: null,
      changedByName: null,
      changedAt: null,
      lookAgainOn: "2027-09-01",
    });
    world.db.seed(flagPath, { uid: "amara", entries: Array.from({ length: 20 }, (_, n) => entry(n)), updatedAt: at("2027-01-05T10:00:00Z") });
    // CHANGED ON PURPOSE (December 2026): asked first, since the question opens the course's own leaving survey; the
    // press is what writes nothing.
    const shown = await ask("zach", "amara");
    assert.equal(shown.status, 200, JSON.stringify(shown.body));
    const before = JSON.stringify(world.db.paths().filter((path) => !path.startsWith("recordOpenings/")).sort().map((path) => [path, read(path)]));
    const refused = await press("zach", "amara", { emails: shown.body.preview.emails, how: "taken-off", reason: REASON, survey: false, flag: { kind: "deprioritise", lookAgainOn: "2027-09-13" } });
    assert.deepEqual([refused.status, refused.body], [409, { error: "This record holds 20 flags, the most it can. Remove one before adding another." }]);
    const openings = world.db.paths().filter((path) => path.startsWith("recordOpenings/")).map(read);
    assert.deepEqual(openings.map((row) => [row.kind, row.actorUid, row.subjectUid, row.where]), [["conduct-flag", "zach", "amara", "record"]]);
    assert.equal(JSON.stringify(world.db.paths().filter((path) => !path.startsWith("recordOpenings/")).sort().map((path) => [path, read(path)])), before);
    assert.equal(world.mail.length, 0);
  });

  test("never on the admin's own record", async () => {
    fresh();
    // Zach holds a seat on the run, as an admin can.
    world.db.seed(seatPath("zach"), seat("zach", SPRING_B, { allocatedEmailAt: null }));
    const before = everything();
    const refused = await press("zach", "zach", { emails: 0, how: "taken-off", reason: REASON, survey: false, flag: { kind: "record", lookAgainOn: "2027-09-13" } });
    assert.deepEqual([refused.status, refused.body], [400, { error: "You cannot flag your own account. Ask another admin." }]);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 9. The doors, and the quiet lines by each reason box
// ---------------------------------------------------------------------------

describe("9. the doors, and the lines by each reason box", () => {
  test("the person's page offers Take off the course to the lead and an admin, for a seat still on the run", async () => {
    fresh();
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(pages.person, who, about("amara"));
      assert.deepEqual(personView(drawn).takeOff, { runId: SPRING, label: "Take off the course" }, who);
      assert.ok(drawn.text.includes("Take off the course"), who);
    }
    must((await takeOff("tess", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    assert.equal("takeOff" in personView(await draw(pages.person, "tess", about("amara"))), false, "nothing to take off now");
    // Rahul facilitates Group A: taken off its facilitators first, so not offered here.
    assert.equal("takeOff" in personView(await draw(pages.person, "tess", about("rahul"))), false);
  });

  test("every door opens the one sheet: the three boards and the person page's, by any path, and none asks in the browser's own confirmation", () => {
    const SRC = join(fileURLToPath(new URL("..", import.meta.url)), "src");
    const opening = [...walkSource(SRC)]
      .map((file) => [relative(SRC, file).split(sep).join("/"), readFileSync(file, "utf8")])
      .filter(([file, code]) => file !== "features/courses/takeOff/TakeOffSheet.tsx" && /from "(?:@\/features\/courses\/takeOff|\.)\/TakeOffSheet"/.test(code))
      .map(([file]) => file)
      .sort();
    assert.deepEqual(opening, [
      "features/applications/editor/RunHandOver.tsx",
      "features/applications/groups/PeopleInGroups.tsx",
      "features/courses/AllocationBoard.tsx",
      // The person page's Take off the course, beside the sheet in its own folder.
      "features/courses/takeOff/TakeOffDoor.tsx",
    ]);
    const door = readFileSync(join(SRC, "features", "courses", "takeOff", "TakeOffDoor.tsx"), "utf8");
    assert.match(door, /<TakeOffSheet runId=\{runId\} uid=\{uid\}/);
    assert.doesNotMatch(door, /closeRow|window\.confirm/);
    const page = readFileSync(join(SRC, "features", "courses", "personPage", "PersonPage.tsx"), "utf8");
    assert.match(page, /\{view\.takeOff \? \(\s*<TakeOffDoor runId=\{view\.takeOff\.runId\} uid=\{view\.uid\}/);
  });

  test("the person page's door keeps what the press came to on the sheet until it is closed, and closing reads the page again", async () => {
    fresh();
    openSurvey();
    // The door's state, held here as React holds it for the door; the handlers are the door's own.
    const door = { open: true, said: null, refreshed: 0 };
    const handlers = () =>
      doorLib.doorHandlers({ said: door.said, setOpen: (open) => (door.open = open), setSaid: (said) => (door.said = said), refresh: () => (door.refreshed += 1) });
    /** The sheet as the door draws it now: its content, and the buttons a person can press on it. */
    const sheetNow = () => {
      const { close, done } = handlers();
      renderToStaticMarkup(createElement(sheetLib.default, { runId: SPRING, uid: "amara", onClose: close, onDone: done, said: door.said }));
      const { modal } = globalThis[SHEET];
      const content = modal.children(() => modal.onClose());
      return { html: renderToStaticMarkup(content), buttons: [...elementsIn(content)].filter((el) => typeof el.props.variant === "string") };
    };

    // The route answers the press, here with the sentence that matters most: the survey did not go with their email.
    const address = process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    let answered;
    try {
      answered = await takeOff("tess", "amara", { how: "left", reason: REASON, survey: true });
    } finally {
      process.env.NEXT_PUBLIC_APP_URL = address;
    }
    const said = answered.body.said;
    assert.equal(said, "Amara is off AGI Strategy. 2 people were emailed. The leaving survey couldn’t be added, so Amara’s email went without it.");
    handlers().done(said);
    assert.deepEqual([door.open, door.said, door.refreshed], [true, said, 0], "the sheet stays open on what it came to, and the page is not read again yet");
    const shown = sheetNow();
    assert.equal(/<p class="line" role="status">([^<]+)<\/p>/.exec(shown.html)?.[1], said, shown.html);
    assert.deepEqual(shown.buttons.map((el) => el.props.children), ["Close"], "nothing to press but Close");

    // Closing it, through the sheet's own Close as a person presses it, is what reads the page again.
    shown.buttons[0].props.onClick();
    assert.deepEqual([door.open, door.said, door.refreshed], [false, null, 1]);
    // Closed before any press, nothing happened, so nothing is read again.
    door.open = true;
    sheetNow().buttons[0].props.onClick();
    assert.deepEqual([door.open, door.refreshed], [false, 1]);

    // Closed by Escape or the dimmed page WHILE the press is going: the sheet's handlers are the ones it held when the
    // press went. Closing reads nothing again (nothing has happened yet); the press then answers into a shut door, and
    // the door's effect reads the page again at once, since no sheet is left to show the sentence on.
    door.open = true;
    const held = handlers();
    held.close();
    assert.deepEqual([door.open, door.said, door.refreshed], [false, null, 1]);
    held.done(said);
    const effect = () => {
      if (doorLib.answeredWhileShut(door.open, door.said)) door.refreshed += 1;
    };
    effect();
    assert.deepEqual([door.open, door.refreshed], [false, 2], "the page is read again once the press has gone");
    // The effect asks for nothing while the sheet is open on what the press came to, nor before any press.
    assert.deepEqual([doorLib.answeredWhileShut(true, said), doorLib.answeredWhileShut(false, null)], [false, false]);
    // And the door runs that effect on its own state.
    const doorCode = readFileSync(new URL("../src/features/courses/takeOff/TakeOffDoor.tsx", import.meta.url), "utf8");
    assert.match(doorCode, /useEffect\(\(\) => \{\s*if \(answeredWhileShut\(open, said\)\) router\.refresh\(\);\s*\}, \[open, said, router\]\);/);
  });

  test("the mark that a place ended is written in one file, and only the take-off, the person's own leave, putting back and a reversal reach its writers", () => {
    const SRC = join(fileURLToPath(new URL("..", import.meta.url)), "src");
    const all = [...walkSource(SRC)].map((file) => [relative(SRC, file).split(sep).join("/"), readFileSync(file, "utf8")]);
    // Writing the field: `placeEnded:` as a key of a write. The model, the reader and the card name it otherwise.
    const writing = all.filter(([, code]) => /\bplaceEnded:\s*(?:\{|FieldValue)/.test(code)).map(([file]) => file);
    assert.deepEqual(writing, ["lib/courses/takeOff/placeEnded.ts"]);
    const reaching = all
      .filter(([, code]) => /from "@\/lib\/courses\/takeOff\/placeEnded"/.test(code) && /\b(?:endPlace|clearEndedPlace|placeEndedCleared)\b/.test(code))
      .map(([file]) => file)
      .sort();
    assert.deepEqual(reaching, [
      "app/api/courses/runs/[runId]/allocate/route.ts",
      "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts",
      // A reversal clears it with the result and the reply.
      "lib/applications/intakes/decide/reverse.ts",
      // CHANGED ON PURPOSE (December 2026): leaving an intake's course themselves ends the place their seat held, as
      // staff's "They've left" ends it, in the same transaction as the seat.
      "lib/courses/leaveRun.ts",
    ]);
  });

  test("the Groups tab's card menu reads Take off the course on an intake, and the run's words on a combined form", () => {
    const options = (perCourse) => board.menuOptions({ enrolmentStatus: "active" }, [], () => 0, null, perCourse).map((option) => option.label);
    assert.deepEqual(options(true).slice(-1), ["Take off the course…"]);
    assert.deepEqual(options(false).slice(-1), ["Take off the run…"]);
  });

  test("by the team's reason, its hint and \"Write this as if the person may read it.\"; by the flag's own, that line and the personal-data line", async () => {
    fresh();
    const intake = (await ask("zach", "amara")).body.preview.intake;
    const draw = (state) =>
      textOf(
        renderToStaticMarkup(
          createElement(IntakeQuestion, {
            intake,
            boxId: "t",
            title: "Take Amara Okafor off AGI Strategy?",
            disabled: false,
            how: "taken-off",
            onHow() {},
            line: "",
            onLine() {},
            reason: "",
            onReason() {},
            surveyOn: false,
            onSurvey() {},
            flagKind: "none",
            onFlagKind() {},
            flagDay: intake.flag.lookAgainOn,
            onFlagDay() {},
            different: false,
            onDifferent() {},
            flagReason: "",
            onFlagReason() {},
            ...state,
          }),
        ),
      );
    // The kit's quiet line, word for word, drawn by the kit's own component by each box.
    assert.equal(WRITE_AS_IF_READ, "Write this as if the person may read it.");
    const plain = draw({});
    assert.ok(plain.includes(`Reason, for the team ${"0 / 300"} Needed. The lead and admins read it. Amara isn’t sent it, but can ask to see it. Write this as if the person may read it.`), plain);
    assert.ok(!plain.includes("This is personal data"), "no flag chosen: the flag's lines are not drawn");
    const flagged = draw({ flagKind: "deprioritise" });
    assert.ok(flagged.includes("The flag copies the reason above, which Tess can read. Tess isn’t shown the flag. Write a different reason"), flagged);
    assert.ok(flagged.includes("This is personal data about Amara, who can ask to see it. Leave out health information and allegations of crimes."), flagged);
    const different = draw({ flagKind: "record", different: true });
    assert.ok(
      different.includes(
        "The flag’s reason 0 / 500 Write this as if the person may read it. This is personal data about Amara, who can ask to see it. Leave out health information and allegations of crimes.",
      ),
      different,
    );
    // The lead's question draws no flag at all.
    const lead = (await ask("tess", "amara")).body.preview.intake;
    const leadDrawn = textOf(renderToStaticMarkup(createElement(IntakeQuestion, { ...{ intake: lead, boxId: "t", title: "", disabled: false, how: null, line: "", reason: "", surveyOn: false, flagKind: "none", flagDay: "", different: false, flagReason: "" }, onHow() {}, onLine() {}, onReason() {}, onSurvey() {}, onFlagKind() {}, onFlagDay() {}, onDifferent() {}, onFlagReason() {} })));
    assert.ok(!/For next time|Admins only|flag/i.test(leadDrawn), leadDrawn);
    assert.ok(leadDrawn.includes("Leave out anything about health. Write this as if the person may read it."), leadDrawn);
  });

  test("the sheet draws with the kit: its choices are the kit's cards, the quiet line and the admins' mark the kit's own", async () => {
    const SRC = join(fileURLToPath(new URL("..", import.meta.url)), "src");
    const source = readFileSync(join(SRC, "features", "courses", "takeOff", "TakeOffSheet.tsx"), "utf8");
    for (const kit of ["ChoiceCards", "MayReadLine", "AdminsOnly"]) assert.match(source, new RegExp(`import ${kit} from "@/components/ui/${kit}";`), kit);
    assert.doesNotMatch(source, /type="radio"|Write this as if|Admins only/, "no radio, quiet line or mark of its own");
    fresh();
    // CHANGED ON PURPOSE (December 2026): no leaving survey open because the course's own was closed by hand, since a
    // question on a dated course otherwise opens it.
    openSurvey();
    world.db.poke(`surveys/${SURVEY_ID}`, { closedAt: at("2027-02-10T10:00:00Z") });
    const intake = (await ask("zach", "amara")).body.preview.intake;
    const html = renderToStaticMarkup(
      createElement(IntakeQuestion, {
        intake,
        boxId: "t",
        title: "Take Amara Okafor off AGI Strategy?",
        disabled: false,
        how: "taken-off",
        onHow() {},
        line: "",
        onLine() {},
        reason: "",
        onReason() {},
        surveyOn: false,
        onSurvey() {},
        flagKind: "deprioritise",
        onFlagKind() {},
        flagDay: intake.flag.lookAgainOn,
        onFlagDay() {},
        different: true,
        onDifferent() {},
        flagReason: "",
        onFlagReason() {},
      }),
    );
    // Every choice is a card, in its own set, in the order it always had.
    assert.deepEqual(
      [...html.matchAll(/<input[^>]*name="t-([a-z]+)"[^>]*value="([^"]+)"/g)].map((m) => `${m[1]}:${m[2]}`),
      ["how:left", "how:taken-off", "survey:send", "survey:dont", "flag:deprioritise", "flag:record", "flag:none"],
    );
    // A card's second line is inside its own label, so a reader hears it with the card.
    assert.match(html, /<span class="label">Amara has left<\/span><span class="description">Amara’s choice<\/span>/);
    assert.match(html, /<span class="label">Deprioritise<\/span><span class="description">Consider after others<\/span>/);
    // No survey open: Send cannot be chosen, Don't send it is, and the set says why.
    assert.match(html, /<input disabled="" type="radio" class="input" name="t-survey" value="send"\/>/);
    assert.match(html, /<input type="radio" class="input" name="t-survey" checked="" value="dont"\/>/);
    assert.match(html, /<fieldset class="set" aria-describedby="t-survey-note">[\s\S]*?<p id="t-survey-note" class="note">There’s no leaving survey open on this course, so none can be sent\.<\/p><\/fieldset>/);
    // The flag's heading with the kit's lock, hidden from a reader, and its words.
    assert.match(html, /<legend class="legend"><span class="flagHead"><span>For next time<\/span> <span class="mark"><svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Admins only<\/span><\/span><\/legend>/);
    // The kit's quiet line by both boxes, each named by its box.
    assert.match(html, /aria-describedby="t-reason-hint t-reason-may"/);
    assert.match(html, /aria-describedby="t-flag-may t-flag-personal"/);
    for (const id of ["t-reason-may", "t-flag-may"]) assert.match(html, new RegExp(`<p id="${id}" class="line">${WRITE_AS_IF_READ.replace(".", "\\.")}</p>`), id);
  });
});

// ---------------------------------------------------------------------------
// 10. A place staff ended, where people are placed and where offers stand
// ---------------------------------------------------------------------------

describe("10. a place staff ended is held by nobody for placing, and the Offers view says how it ended", () => {
  /**
   * Bea said yes and has a seat in no group: she holds a place for placing. Here her place is ended on her own
   * application while the seat still stands, the shape a place ended with no seat to take off leaves, so what is held
   * is the mark itself and not the seat.
   */
  const endBeasPlace = () => world.db.poke(appPath("bea", INTAKE), { placeEnded: { how: "taken-off", at: NOW, byUid: "tess" } });
  const ownCard = async (uid) => (await mine.loadOwnApplicationPage(world.db, { uid, displayName: nameOf(uid) }, TERM, INTAKE, NOW)).outcome;

  test("the page that asks when they are free: not opened for a place that ended, and their own card offers no way to it", async () => {
    fresh();
    const page = (uid) => freePage.loadFreeConfirmPage(world.db, uid, TERM, INTAKE, NOW);
    assert.equal((await page("bea")).state, "page");
    assert.match((await ownCard("bea")).offer.checkFree ?? "", /\/free$/, "while the place stands, the card links to it");
    endBeasPlace();
    assert.deepEqual(await page("bea"), { state: "missing" });
    const card = await ownCard("bea");
    assert.deepEqual([card.ended, card.offer.checkFree], ["Your place on AGI Strategy has ended.", null]);
    // Taken off through the take-off itself: the same.
    must((await takeOff("tess", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    assert.deepEqual(await page("amara"), { state: "missing" });
    assert.equal((await ownCard("amara")).offer.checkFree, null);
  });

  test("the staff view of when people are free: not among the people coming, in its count or its rows", async () => {
    fresh();
    const coming = async () => (await whenFree.readPlacingWeeks(world.db, sessionOf("tess"), TERM, INTAKE, NOW)).reading.people.map((person) => person.uid).sort();
    assert.ok((await coming()).includes("bea"));
    const before = (await whenFreeView.loadWhenFreeView(world.db, sessionOf("tess"), TERM, INTAKE, NOW)).view;
    endBeasPlace();
    assert.ok(!(await coming()).includes("bea"));
    const after = (await whenFreeView.loadWhenFreeView(world.db, sessionOf("zach"), TERM, INTAKE, NOW)).view;
    assert.equal(after.people, before.people - 1);
    assert.ok(!after.rows.some((row) => row.uid === "bea"));
    // Taken off through the take-off itself: the same.
    must((await takeOff("tess", "dev", { how: "left", reason: REASON, survey: false })).body, "Dev has left");
    assert.ok(!(await coming()).includes("dev"));
  });

  test("Ask N people: never asks somebody whose place ended, nor counts them among those not emailed", async () => {
    fresh();
    const audience = async () => {
      const read = await whenFree.readPlacingWeeks(world.db, sessionOf("tess"), TERM, INTAKE, NOW);
      const asked = await askLib.readAskAudience(world.db, read.reading, NOW, "Thu 28 Jan");
      return { sendable: asked.sendable.map((person) => person.uid), all: asked.sendable.length + asked.notEmailed };
    };
    const before = await audience();
    assert.ok(before.sendable.includes("bea"), JSON.stringify(before));
    endBeasPlace();
    const after = await audience();
    assert.ok(!after.sendable.includes("bea"));
    assert.equal(after.all, before.all - 1, "not left out for a reason: not there at all");
    assert.equal((await whenFreeView.loadWhenFreeView(world.db, sessionOf("tess"), TERM, INTAKE, NOW)).view.ask.count, after.sendable.length);
  });

  test("the Offers view: an ended place is red, in the People list's words, with who recorded it and when, filtered and sorted with the declined", async () => {
    fresh();
    must((await takeOff("tess", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    must((await takeOff("zach", "dev", { how: "left", reason: REASON, survey: false })).body, "Dev has left");
    for (const who of ["tess", "zach"]) {
      const { view } = await offersLib.loadOffersView(world.db, sessionOf(who), TERM, INTAKE, NOW);
      const place = (uid) => view.rows.find((row) => row.uid === uid).pills.place;
      assert.deepEqual(
        [place("amara").state, place("amara").label, place("amara").tone, place("amara").line],
        ["taken-off", "Taken off", "danger", "By Tess Okoro on Tue 16 Feb"],
        who,
      );
      assert.deepEqual([place("dev").state, place("dev").label, place("dev").tone, place("dev").line], ["left", "Left", "danger", "Recorded by Zach Levin on Tue 16 Feb"], who);
      // Never "Accepted", and the place it ended promises no group.
      assert.equal(place("rahul").label, "Accepted");
      assert.equal(view.rows.find((row) => row.uid === "amara").pills.group.line, null);
      // The filter offers both, and they sort after every place that stands, with the declined.
      assert.deepEqual(view.filters.find((filter) => filter.key === "place").options.slice(-2), [
        { value: "left", label: "Left" },
        { value: "taken-off", label: "Taken off" },
      ]);
      const at = (uid) => view.rows.findIndex((row) => row.uid === uid);
      for (const stands of ["rahul", "bea"]) {
        assert.ok(at(stands) < at("amara") && at(stands) < at("dev"), `${who}: ${stands} before the ended places`);
      }
    }
    // The pure answer: an ended place comes before any reply, however it was answered.
    const ended = (how) => ({ result: { outcome: "accept", sentAt: NOW, replyBy: null }, reply: { answer: "coming", at: NOW }, placeEnded: { how, at: NOW, byUid: "tess" } });
    const stands = await w.lib("applications", "intakes", "decide", "offerStands.ts");
    assert.deepEqual(stands.placeStandsOf(ended("left"), "2027-02-16"), { state: "left", tone: "red", on: NOW, byUid: "tess" });
    assert.equal(stands.placeStandsOf(ended("taken-off"), "2027-02-16").state, "taken-off");
    const words = await w.lib("applications", "intakes", "decide", "offersWords.ts");
    assert.deepEqual(
      [words.endedLine("left", null, "Tue 16 Feb"), words.endedLine("taken-off", "Tess Okoro", null), words.endedLine("left", null, null)],
      ["On Tue 16 Feb", "By Tess Okoro", null],
    );
  });
});

// ---------------------------------------------------------------------------
// 11. An ended place awaits no reply, is not emailed again, and does not outlive a reversal
// ---------------------------------------------------------------------------

describe("11. an ended place awaits no reply, its email is not sent again, and a reversal takes the mark with the place", () => {
  test("Email by stage: Accepted, no reply yet leaves out a place staff ended, in its count and in who a send reaches", async () => {
    fresh();
    // Amara and Dev were sent a place and have not answered it (staff placed them all the same).
    for (const uid of ["amara", "dev"]) world.db.poke(appPath(uid, INTAKE), { reply: null });
    const count = async () => (await stageView.readStageView(world.db, sessionOf("tess"), TERM, INTAKE, NOW)).value.groups.find((group) => group.id === "accepted-no-reply").count;
    const before = await count();
    must((await takeOff("tess", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    assert.equal(await count(), before - 1);
    // A send to the group: tested first, then sent; it reaches Dev and not Amara.
    const words = { subject: "About your place, {first name}", body: "Hi {first name},\n\nplease tell us about your place: {link to their application}" };
    const tested = await stagePress.pressStageTest(world.db, sessionOf("tess"), TERM, INTAKE, { group: "accepted-no-reply", words, draftId: null }, NOW);
    assert.equal(tested.ok, true, JSON.stringify(tested));
    world.mail.length = 0;
    const sent = await stagePress.pressStageSend(world.db, sessionOf("tess"), TERM, INTAKE, { recordId: tested.value.recordId, group: "accepted-no-reply", words, only: "all" }, NOW);
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.deepEqual(world.mail.map((mail) => mail.to), ["dev@example.com"]);
    // The other groups: none means holding a place. Started and in review or on hold need nothing sent, and Everyone
    // who sent one still counts Amara, who did send one.
    const groups = Object.fromEntries((await stageView.readStageView(world.db, sessionOf("tess"), TERM, INTAKE, NOW)).value.groups.map((group) => [group.id, group.count]));
    assert.deepEqual(Object.keys(groups), ["started", "in-review", "on-hold", "accepted-no-reply", "everyone"]);
    const stageGroups = await w.lib("applications", "intakes", "stageEmail", "groups.ts");
    const ended = { uid: "x", stage: "sent", wasSent: true, resultOutcome: "accept", resultWasSent: true, invited: false, replyGiven: false, placeEnded: true, decision: null };
    assert.deepEqual(stageGroups.groupsOf(ended, true), ["everyone"]);
    assert.deepEqual(stageGroups.groupsOf({ ...ended, placeEnded: false }, true), ["accepted-no-reply", "everyone"]);
  });

  test("the email of a place that ended is not sent again, and Ready to send says why in place of its button", async () => {
    fresh();
    must((await takeOff("tess", "amara", { how: "taken-off", reason: REASON, survey: false })).body, "take Amara off");
    const before = everything();
    for (const who of ["tess", "zach"]) {
      const refused = await resendLib.resendDecisionEmail(world.db, sessionOf(who), TERM, INTAKE, "amara", NOW);
      assert.deepEqual([refused.ok, refused.status, refused.error], [false, 409, "Their place has ended, so its email is not sent again."], who);
      const ready = await readyLib.readReadyToSend(world.db, sessionOf(who), TERM, INTAKE);
      // In this world no place's email was marked as gone, so each is listed as not sent.
      const notTheirs = (uid) => ready.value.emailNotSent.find((each) => each.uid === uid).notTheirs;
      assert.equal(notTheirs("amara"), "Their place has ended, so its email is not sent again.", who);
      // Somebody whose place stands is answered as before.
      assert.equal(notTheirs("rahul"), "They have already answered about this place on their page, so its email is not sent again.", who);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 2, "only the take-off's own emails");
  });

  test("a reversal clears the mark that the place ended in the write that clears the result and the reply", async () => {
    fresh();
    must((await takeOff("zach", "dev", { how: "left", reason: REASON, survey: false })).body, "Dev has left");
    assert.equal(read(appPath("dev", INTAKE)).placeEnded.how, "left");
    const reversed = await reverseLib.reverseDecision(world.db, sessionOf("zach"), TERM, INTAKE, "dev", { reason: "Decided again after they left.", message: "We have looked again at your application." }, NOW);
    assert.equal(reversed.ok, true, JSON.stringify(reversed));
    const application = read(appPath("dev", INTAKE));
    assert.deepEqual([application.result, application.reply, "placeEnded" in application], [null, null, false]);
    // So their own page carries no ended sentence over to whatever is sent next.
    assert.equal(await mine.loadOwnApplicationPage(world.db, { uid: "dev", displayName: nameOf("dev") }, TERM, INTAKE, NOW).then((page) => page.outcome), null);
  });
});
