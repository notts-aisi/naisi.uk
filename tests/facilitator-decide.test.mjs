/**
 * READING AND DECIDING AN APPLICATION TO FACILITATE (run via `npm test`).
 *
 *   GET  /api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/[uid]
 *   POST …/facilitators/applications/[uid]/decide
 *   POST …/facilitators/applications/test
 *
 * THE WORLD is Spring 2027's AGI Strategy intake (Tess leads it, Lloyd
 * reviews it; Nadia leads the term's other intake and Wilf reviews that one),
 * its run, and sent applications to facilitate it from Pia, Quinn and Orla,
 * with a draft from Bea. The shared world's admin persona is the admin; Claudia facilitates an Autumn
 * group; Nell is a member on nothing. Every press goes through the real
 * routes and writers; the mail door records what it is handed and sends
 * nothing. Whether somebody finished a run is the finished record's
 * (`finishedForMember`), stubbed here to answer from a set: its own suites
 * hold it.
 *
 * Held:
 *
 *  1. Who reads: an admin, the intake's lead and its reviewer (without the
 *     decision panel); everybody else, the applicant, a combined form's
 *     programme, a draft and the caller's own "Not found"; signed out 401;
 *     a view-as session 403.
 *  2. Who decides: an admin and the lead; a reviewer and everybody else 404
 *     with nothing written and nobody emailed.
 *  3. Facilitator: refused before its email's test; then the decision and
 *     the standing together, one email in the owner's words to the person,
 *     `toldAt` written; a second decision refused; two presses at once
 *     decide once and email once.
 *  4. No: the decision and the note, no standing, one email with the note.
 *  5. Refusals that write nothing: a course taken off its term, a body that
 *     is not one of the choices, a note too long, an application not sent,
 *     somebody already a facilitator.
 *  6. The tests of the two emails: who may, to the caller alone, recorded.
 *  7. About them: what they study, done this course, main campus, when free
 *     and which groups they can make.
 *  8. "{n} of {m} to decide" and Next walk the undecided, oldest sent first.
 *  9. The list on the Facilitators view, and the applicant's own page.
 * 10. The account's deletion clears the decider and keeps the decision.
 * 11. The one reader: every staff screen of an application to facilitate
 *     asks `applicationRead.ts`, and the decision has one writer.
 * 12. The email that did not go: said from the record on every later read, to
 *     every reader, with "Send the email again" for a decider alone; the same
 *     one email, once, under a claim on the record taken in a transaction
 *     (by the decision's own send too); a claim older than ten minutes taken
 *     again.
 * 13. Somebody who already facilitates the course, added by hand before or
 *     after they applied: not to decide, in each of the five places, worked
 *     out from the standing at each read; to decide again were it ended.
 * 14. The decision's writer reads the record first: a uid with no
 *     application is "Not found" whatever its account, a decided one is
 *     "decided already" whatever its account, and the account is read inside
 *     the transaction, so the address used is the one it saw.
 * 16. A send whose mail call threw: the record keeps when (`emailThrewAt`),
 *     and every read says nobody can say whether the email went, never that
 *     it did not go, however long after; the press still offered to a
 *     decider; a clean failure (held, suppressed, refused) says it did not
 *     go; a send that goes clears either.
 * 17. A No whose person has since been made a facilitator by hand: no press,
 *     and Send the email again refused in the house's sentence.
 * 18. The presser's account going lets go a claim they held.
 * 19. A co-lead who stands reads, decides, sends again and tests as the lead
 *     does; one whose standing has ended is refused each.
 * 20. Where and when they can be (the main campus, the usual week, the
 *     groups they can make) is an admin's and every standing lead's alone:
 *     a reviewer's route answer and drawn page hold none of it, and their
 *     read makes neither the read of the week nor of the run's groups;
 *     "Studying" and "Done this course" stay for every reader. Somebody who
 *     reviews the intake and stands as its lead reads all three; the lead of
 *     another course who reviews this one reads none.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@react-email/render";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { AGI, CAST, COURSE, GRID, ROUND, RUN, groupDoc, makeWorld, runDoc, week } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, TERM, applySeed, q, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Tue 26 Jan 2027, 10am in London. */
const NOW = new Date("2027-01-26T10:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });
process.env.NEXT_PUBLIC_APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://naisi.invalid";
const SITE = process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");

const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const FINISHED = (globalThis.__facilitatorDecideFinished = { set: new Set(), asked: [] });
// The page itself is drawn too (section 20): Next's link and navigation, the stylesheets and the one browser hook stood in.
globalThis.__facilitatorDecideUi = { h: createElement };
const STYLESHEETS = [
  ...new Set(
    [...walkSource(join(ROOT, "src"))].flatMap((file) => [...readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)].map(([, specifier]) => specifier)),
  ),
];
const made = makeWorld("__facilitatorDecide", [
  [
    "next/navigation",
    "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export function useRouter() { return { replace() {}, push() {}, refresh() {}, back() {} }; }",
  ],
  [
    "next/link",
    "export default ({ href, className, children, scroll, prefetch, onClick, ...rest }) =>\n" +
      "  globalThis.__facilitatorDecideUi.h('a', { href, className, ...rest }, children);",
  ],
  ["@/hooks/useHydrated", "export function useHydrated() { return false; }"],
  ...STYLESHEETS.map((specifier) => [specifier, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
  ["firebase-admin/firestore", FIRESTORE],
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__facilitatorDecideHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
  [
    "@/lib/courses/finishing/record",
    "export function liveGroupsOf(runId, groups) { return groups.filter((group) => !group.archived && group.runId === runId); }\n" +
      "export async function finishedForMember(db, run, seat) { const f = globalThis.__facilitatorDecideFinished; f.asked.push(`${run.id}/${seat.uid}`); return f.set.has(`${run.id}/${seat.uid}`); }",
  ],
]);
const { world, reset, loadTs, call, everything, formRoute, sessionOf } = made;

const R = {
  read: await formRoute("programmes", "[programmeId]", "facilitators", "applications", "[uid]"),
  decide: await formRoute("programmes", "[programmeId]", "facilitators", "applications", "[uid]", "decide"),
  test: await formRoute("programmes", "[programmeId]", "facilitators", "applications", "test"),
  again: await formRoute("programmes", "[programmeId]", "facilitators", "applications", "[uid]", "resend"),
  add: await formRoute("programmes", "[programmeId]", "facilitators", "add"),
};
const D = await loadTs(join("lib", "courses", "facilitating", "decideWords.ts"));
const AW = await loadTs(join("lib", "courses", "facilitating", "applyWords.ts"));
const W = await loadTs(join("lib", "courses", "facilitating", "words.ts"));
const readLib = await loadTs(join("lib", "courses", "facilitating", "applicationRead.ts"));
const applyPage = await loadTs(join("lib", "courses", "facilitating", "applyPage.ts"));
const testLib = await loadTs(join("lib", "applications", "intakes", "decide", "facilitatorDecisionTest.ts"));
const deletion = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const decideModel = await loadTs(join("lib", "applications", "intakes", "decide", "model.ts"));
const confirmationWords = await loadTs(join("lib", "applications", "intakes", "confirmationWords.ts"));
const { NOTHING_TO_SEND_AGAIN } = decideModel;
const recordModel = await loadTs(join("lib", "courses", "facilitating", "application.ts"));

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

for (const [uid, role, name] of [
  ["pia", "member", "Pia Marsh"],
  ["quinn", "member", "Quinn Abel"],
  ["orla", "member", "Orla Finch"],
]) {
  CAST[uid] = session(uid, role, false, name);
}
CAST.nadia ??= session("nadia", "committee", true, "Nadia Hassan");
CAST.wilf = session("wilf", "committee", true, "Wilf Ashby");

const SPRING = RUN.agiSpring;
const AUTUMN = RUN.agi;
const GROUP_TUE = "agi-spring-2027-tuesday__grp00091";
const GROUP_FAR = "agi-spring-2027-far__grp00092";
const P = { roundId: TERM, programmeId: INTAKE };
const COMBINED = { roundId: ROUND, programmeId: AGI };
const appPath = (uid) => `courseFacilitating/${SPRING}__facapply__${uid}`;
const standingPath = (uid) => `courseFacilitating/${SPRING}__standing__${uid}`;
const read = (path) => world.db.read(path);
const QUESTIONS = [q("why", "What draws you to running a group?", { type: "long", minWords: null, maxWords: null }), q("before", "Have you run a reading group?", { type: "short" })];

/** A sent application to facilitate, sent `minutesAgo` before now. */
function sentApplication(uid, minutesAgo, over = {}) {
  const sentAt = new Date(NOW.getTime() - minutesAgo * 60 * 1000);
  return {
    kind: "application",
    runId: SPRING,
    termId: TERM,
    intakeId: INTAKE,
    uid,
    startedAt: new Date(sentAt.getTime() - 60 * 60 * 1000),
    answers: { why: `Answer from ${uid}.`, before: "Twice, at school." },
    questions: QUESTIONS,
    sentAt,
    decision: null,
    byUid: "",
    decidedAt: null,
    toldAt: null,
    message: "",
    ...over,
  };
}

/** A saved week: Tuesdays 5pm to 9pm, at Jubilee. */
const savedWeek = () => ({
  grid: { ...GRID },
  usualWeek: { ...week({ 2: [["17:00", "21:00"]] }) },
  weeks: {},
  mainCampus: "jubilee",
  weekdayCampuses: [],
  weekendCampuses: [],
});

function seed({ tested = true } = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`admissionRounds/${TERM}`].programmes[INTAKE_TWO].reviewerUids = ["wilf"];
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15" });
  base[`courseRuns/${AUTUMN}`] = runDoc({ label: "Autumn 2026", status: "completed" });
  for (const uid of ["pia", "quinn", "orla", "nadia", "wilf"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[appPath("pia")] = sentApplication("pia", 300);
  base[appPath("quinn")] = sentApplication("quinn", 200);
  base[appPath("orla")] = sentApplication("orla", 100);
  base[appPath("bea")] = { ...sentApplication("bea", 50), sentAt: null, questions: [] };
  base["availability/pia"] = savedWeek();
  if (tested) {
    const settings = base[settingsPath(INTAKE)];
    base[settingsPath(INTAKE)] = {
      ...settings,
      emailTests: {
        ...(settings.emailTests ?? {}),
        "facilitator-application-yes": { byUid: "tess", at: new Date("2027-01-20T10:00:00Z"), wording: testLib.facilitatorDecisionFingerprint("yes"), to: "me" },
        "facilitator-application-no": { byUid: "tess", at: new Date("2027-01-20T10:00:00Z"), wording: testLib.facilitatorDecisionFingerprint("no"), to: "me" },
      },
    };
  }
  return base;
}

function fresh(options) {
  globalThis.__facilitatorDecideHits?.clear();
  reset(seed(options));
  world.mail.length = 0;
  world.mailFate = null;
  FINISHED.set.clear();
  FINISHED.asked.length = 0;
  mock.timers.setTime(NOW.getTime());
}

const params = (uid, over = P) => ({ ...over, uid });
const look = (who, uid, options = {}) => call(who, R.read.GET, params(uid, options.params), { viewAs: options.viewAs });
const decide = (who, uid, body, options = {}) => call(who, R.decide.POST, params(uid, options.params), { body, viewAs: options.viewAs });
const sendAgain = (who, uid, options = {}) => call(who, R.again.POST, params(uid, options.params), { viewAs: options.viewAs });
const sendTest = (who, email, options = {}) => call(who, R.test.POST, options.params ?? P, { body: { email }, viewAs: options.viewAs });

/** An email as its reader reads it. */
async function emailText(sent) {
  const html = await render(sent.react);
  return html
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#820[23];|[\u200b-\u200f]/g, "")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/\s+/g, " ")
    .trim();
}

/** Everybody with no claim on the intake's applications to facilitate, with what each is. */
const OUTSIDERS = [
  ["nadia", "the lead of the term's other intake"],
  ["wilf", "a reviewer of the term's other intake"],
  ["claudia", "a facilitator of a group of another run"],
  ["nobody", "a member on nothing"],
  ["pia", "the applicant themselves"],
];

// ---------------------------------------------------------------------------
// 1. Who reads
// ---------------------------------------------------------------------------

describe("1. who reads an application to facilitate", () => {
  test("an admin and the intake's lead read it with the decision panel, its reviewer without", async () => {
    fresh();
    const before = everything();
    for (const who of ["zach", "tess"]) {
      const res = await look(who, "pia");
      assert.equal(res.status, 200, who);
      assert.equal(res.body.application.name, "Pia Marsh");
      assert.deepEqual(res.body.application.decide, { tested: { yes: true, no: true }, closed: null }, `${who} decides`);
    }
    const asReviewer = await look("lloyd", "pia");
    assert.equal(asReviewer.status, 200);
    assert.equal(asReviewer.body.application.decide, null, "a reviewer reads everything but the decision");
    assert.equal(asReviewer.body.application.backTo, "review", "a reviewer's way back is their own Review tab");
    assert.equal((await look("tess", "pia")).body.application.backTo, "facilitators");
    assert.equal(asReviewer.body.application.answers.length, 2);
    assert.ok(!JSON.stringify(asReviewer.body).includes("pia@example.com"), "no address is sent");
    assert.equal(everything(), before, "reading writes nothing");
  });

  test("everybody else, the applicant, a combined form, a draft and an id that names nothing are Not found", async () => {
    fresh();
    for (const [who, what] of OUTSIDERS) assert.deepEqual([(await look(who, "pia")).status, (await look(who, "pia")).body.error], [404, D.NOT_FOUND], what);
    assert.equal((await look("tess", "bea")).status, 404, "a draft is never shown to staff");
    assert.equal((await look("tess", "nobody-at-all")).status, 404);
    assert.equal((await look("zach", "pia", { params: COMBINED })).status, 404, "a combined form's programme");
    assert.equal((await look(null, "pia")).status, 401);
    assert.equal((await look("tess", "pia", { viewAs: true })).status, 403, "a view-as session is refused first");
  });

  test("nobody reads their own application to facilitate here, an admin included", async () => {
    fresh();
    world.db.seed(appPath("zach"), sentApplication("zach", 10));
    assert.equal((await look("zach", "zach")).status, 404);
    assert.equal((await look("tess", "zach")).status, 200, "another decider reads it");
  });
});

// ---------------------------------------------------------------------------
// 2. Who decides
// ---------------------------------------------------------------------------

describe("2. who decides", () => {
  test("a reviewer and everybody else are Not found before the body, and nothing is written or emailed", async () => {
    fresh();
    const before = everything();
    for (const [who, what] of [["lloyd", "a reviewer of the intake"], ...OUTSIDERS]) {
      assert.equal((await decide(who, "pia", { decision: "facilitator" })).status, 404, `${what}: decide`);
      assert.equal((await decide(who, "pia", {})).status, 404, `${what}: before the body`);
      assert.equal((await sendTest(who, "yes")).status, 404, `${what}: test`);
    }
    assert.equal((await decide(null, "pia", { decision: "no" })).status, 401);
    assert.equal((await decide("tess", "pia", { decision: "no" }, { viewAs: true })).status, 403, "a view-as session is refused first");
    assert.equal((await sendTest("tess", "no", { viewAs: true })).status, 403);
    assert.equal((await decide("zach", "pia", { decision: "no" }, { params: COMBINED })).status, 404, "a combined form");
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 3. Facilitator
// ---------------------------------------------------------------------------

describe("3. Facilitator", () => {
  test("refused before its email has been tested for this intake, with nothing written", async () => {
    fresh({ tested: false });
    const before = everything();
    const res = await decide("tess", "pia", { decision: "facilitator" });
    assert.deepEqual([res.status, res.body.error], [409, D.testFirstOf("yes")]);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("writes the decision and the standing together, and emails the person once in the owner's words", async () => {
    fresh();
    const res = await decide("tess", "pia", { decision: "facilitator", note: "not kept for a yes" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual([res.body.decision, res.body.emailed, res.body.said], ["facilitator", true, D.decidedAndEmailed("facilitator", "Pia")]);
    const record = read(appPath("pia"));
    assert.deepEqual([record.decision, record.byUid, record.decidedAt?.getTime(), record.message], ["facilitator", "tess", NOW.getTime(), ""]);
    assert.ok(record.toldAt instanceof Date, "told once the email went");
    const standing = read(standingPath("pia"));
    assert.deepEqual([standing.kind, standing.role, standing.how, standing.byUid, standing.at?.getTime()], ["standing", "facilitator", "application", "tess", NOW.getTime()]);
    assert.equal(world.mail.length, 1);
    const [sent] = world.mail;
    assert.deepEqual([sent.to, sent.subject, sent.kind, sent.actorUid, sent.referenceId], ["pia@example.com", "You're facilitating AGI Strategy Fellowship", "course-facilitator-application-yes", "tess", SPRING]);
    const text = await emailText(sent);
    assert.ok(
      text.includes(
        "Hi Pia, thank you for applying. We'd like you to run a group on AGI Strategy Fellowship this term. We'll give you a group once we have the groups' times, and tell you its day, time and campus then.",
      ),
      text,
    );
    assert.ok(text.includes("See what happens next"));
    assert.ok((await render(sent.react)).includes(`href="${SITE}/dashboard"`), "the button opens their own Home");
  });

  test("a decided application is decided again by nobody: refused, nothing written, nobody emailed", async () => {
    fresh();
    assert.equal((await decide("tess", "pia", { decision: "facilitator" })).status, 200);
    world.mail.length = 0;
    const before = everything();
    for (const [who, decision] of [["tess", "no"], ["zach", "facilitator"]]) {
      const res = await decide(who, "pia", { decision });
      assert.deepEqual([res.status, res.body.error], [409, D.ALREADY_DECIDED], who);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("two presses at once decide once and email once", async () => {
    fresh();
    const [a, b] = await Promise.all([decide("tess", "quinn", { decision: "facilitator" }), decide("zach", "quinn", { decision: "no" })]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    assert.equal(world.mail.length, 1);
  });

  test("an email that did not go leaves the decision made and toldAt empty, and says so", async () => {
    fresh();
    world.mailFate = () => "held";
    const res = await decide("tess", "pia", { decision: "facilitator" });
    assert.deepEqual([res.status, res.body.emailed, res.body.said], [200, false, D.decidedNotEmailed("Pia")]);
    assert.deepEqual([read(appPath("pia")).decision, read(appPath("pia")).toldAt], ["facilitator", null]);
  });
});

// ---------------------------------------------------------------------------
// 4. No
// ---------------------------------------------------------------------------

describe("4. No", () => {
  test("writes the decision and the note, no standing, and emails the person once with the note", async () => {
    fresh();
    const note = "Thank you for the care in your answers.";
    const res = await decide("zach", "quinn", { decision: "no", note: `  ${note}  ` });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const record = read(appPath("quinn"));
    assert.deepEqual([record.decision, record.byUid, record.message], ["no", "zach", note]);
    assert.equal(read(standingPath("quinn")), undefined, "No makes no standing");
    assert.equal(world.mail.length, 1);
    const [sent] = world.mail;
    assert.deepEqual([sent.to, sent.subject, sent.kind], ["quinn@example.com", "Your application to facilitate AGI Strategy Fellowship", "course-facilitator-application-no"]);
    const text = await emailText(sent);
    assert.ok(text.includes("Hi Quinn, thank you for applying to facilitate. We won't be asking you to run a group this term."), text);
    assert.ok(text.includes(note));
    assert.ok(text.includes("You're very welcome to take part in a course, and to apply again another term."));
    assert.ok(!(await render(sent.react)).includes("<a "), "no button");
  });

  test("without a note, the email has none, and the words are the owner's", () => {
    const email = D.facilitatorNoEmail({ firstName: "", courseName: "A course", note: "   " });
    assert.deepEqual(email.paragraphs, [
      "Hi there, thank you for applying to facilitate. We won't be asking you to run a group this term.",
      "You're very welcome to take part in a course, and to apply again another term.",
    ]);
    assert.equal(email.button, null);
  });
});

// ---------------------------------------------------------------------------
// 5. Refusals that write nothing
// ---------------------------------------------------------------------------

describe("5. refusals that write nothing and email nobody", () => {
  test("a body that is not a choice, a note too long, an application not sent, and somebody already a facilitator", async () => {
    fresh();
    const before = everything();
    assert.deepEqual([(await decide("tess", "pia", {})).status, (await decide("tess", "pia", { decision: "co-facilitator" })).status], [400, 400]);
    assert.deepEqual((await decide("tess", "pia", { decision: "no", note: "x".repeat(D.NOTE_MAX + 1) })).body, { error: D.NOTE_TOO_LONG });
    assert.equal((await decide("tess", "bea", { decision: "no" })).status, 404, "a draft");
    assert.equal((await decide("tess", "nobody", { decision: "no" })).status, 404, "nobody applied");
    world.db.seed(standingPath("orla"), {
      kind: "standing", runId: SPRING, termId: TERM, intakeId: INTAKE, uid: "orla", role: "facilitator", how: "by-hand", byUid: "tess", at: NOW,
      availabilityAskedAt: null, availabilityAsks: 0, endedAt: null, endedByUid: "",
    });
    const held = everything();
    const already = await decide("tess", "orla", { decision: "facilitator" });
    assert.deepEqual([already.status, already.body.error], [409, "Orla is already a facilitator on this course."]);
    assert.equal(everything(), held);
    assert.notEqual(held, before);
    assert.equal(world.mail.length, 0);
  });

  test("a course taken off its term takes no decision: the house's sentence, and the panel says it", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { programmes: { ...read(`admissionRounds/${TERM}`).programmes, [INTAKE]: { ...read(`admissionRounds/${TERM}`).programmes[INTAKE], closed: true } } });
    const before = everything();
    const res = await decide("tess", "pia", { decision: "no" });
    assert.deepEqual([res.status, res.body.error], [409, AW.TAKEN_OFF]);
    assert.equal(everything(), before);
    assert.equal((await look("tess", "pia")).body.application.decide.closed, AW.TAKEN_OFF);
  });
});

// ---------------------------------------------------------------------------
// 6. The tests of the two emails
// ---------------------------------------------------------------------------

describe("6. the tests of the two emails", () => {
  test("each goes to the caller alone, marked as a test, and is recorded for this intake as it is worded now", async () => {
    fresh({ tested: false });
    for (const kind of ["yes", "no"]) {
      const res = await sendTest("tess", kind);
      assert.deepEqual([res.status, res.body.said], [200, D.testWent(kind, "tess@example.com")]);
    }
    assert.deepEqual(world.mail.map((each) => [each.to, each.kind, each.subject.startsWith(confirmationWords.TEST_SUBJECT_MARK)]), [
      ["tess@example.com", "application-test", true],
      ["tess@example.com", "application-test", true],
    ]);
    const tests = read(settingsPath(INTAKE)).emailTests;
    assert.equal(tests["facilitator-application-yes"].wording, testLib.facilitatorDecisionFingerprint("yes"));
    assert.equal(tests["facilitator-application-no"].wording, testLib.facilitatorDecisionFingerprint("no"));
    assert.equal(read(settingsPath(INTAKE_TWO)).emailTests["facilitator-application-yes"], undefined, "not the other intake's");
    assert.equal((await sendTest("tess", "maybe")).status, 400);
  });

  test("a test of words that have since changed does not count", async () => {
    fresh({ tested: false });
    world.db.poke(settingsPath(INTAKE), { emailTests: { "facilitator-application-yes": { byUid: "tess", at: NOW, wording: "words that were", to: "me" } } });
    assert.deepEqual((await decide("tess", "pia", { decision: "facilitator" })).body, { error: D.testFirstOf("yes") });
    assert.equal(decideModel.testFirst(D.TEST_LABEL.yes), D.testFirstOf("yes"));
  });
});

// ---------------------------------------------------------------------------
// 7. About them
// ---------------------------------------------------------------------------

describe("7. about them", () => {
  test("what they study, their main campus and when they are free, from their own account and week", async () => {
    fresh();
    const { about } = (await look("tess", "pia")).body.application;
    assert.equal(about.studying, "BA Philosophy · Graduating July 2028");
    assert.equal(about.mainCampus, "Jubilee");
    assert.deepEqual(about.free, ["Tue, 5pm to 9pm"]);
    assert.equal(about.canMake, "No group yet", "the run has no group that still meets");
    const none = (await look("tess", "quinn")).body.application.about;
    assert.deepEqual([none.mainCampus, none.free], ["No availability given", ["No availability given"]]);
  });

  test("Can make: the placing board's rule over the run's groups that still meet, with and without a campus", async () => {
    fresh();
    const tue = (name, campus) => ({ name, campus, session: { weekday: 2, startTimeLocal: "18:00", durationMinutes: 90, location: "", meetingUrl: null, notes: "" } });
    world.db.seed(`courseGroups/${GROUP_TUE}`, groupDoc({ runId: SPRING, facilitatorUids: [], ...tue("Group W", "jubilee") }));
    assert.equal((await look("tess", "pia")).body.application.about.canMake, "Can make Group W");
    world.db.seed(`courseGroups/${GROUP_FAR}`, groupDoc({ runId: SPRING, facilitatorUids: [], ...tue("Group Q", "sutton-bonington") }));
    assert.equal((await look("tess", "pia")).body.application.about.canMake, "Can make Group W", "not a campus they did not say they can get to");
    world.db.poke(`courseGroups/${GROUP_FAR}`, { campus: null });
    assert.equal((await look("tess", "pia")).body.application.about.canMake, "Can make Groups Q and W", "a group with no campus set is placeable");
    world.db.poke(`courseGroups/${GROUP_TUE}`, { archived: true });
    world.db.poke(`courseGroups/${GROUP_FAR}`, { session: { weekday: 1, startTimeLocal: "18:00", durationMinutes: 90, location: "", meetingUrl: null, notes: "" } });
    assert.equal((await look("tess", "pia")).body.application.about.canMake, "Can make 0 of 1 group", "an archived group is left out, and a time they are not free");
  });

  test("Done this course: a finished place on an earlier run of the same course, and nothing else", async () => {
    fresh();
    const seat = (runId, over = {}) => ({ runId, uid: "pia", role: "learner", status: "active", groupId: "g1", courseId: COURSE.agi, ...over });
    assert.equal((await look("tess", "pia")).body.application.about.done, false, "no earlier place");
    world.db.seed(`courseEnrolments/${AUTUMN}__pia`, seat(AUTUMN));
    assert.equal((await look("tess", "pia")).body.application.about.done, false, "a place not finished");
    assert.ok(FINISHED.asked.includes(`${AUTUMN}/pia`), "the finished record was asked");
    FINISHED.set.add(`${AUTUMN}/pia`);
    assert.equal((await look("tess", "pia")).body.application.about.done, true);
    FINISHED.set.clear();
    FINISHED.asked.length = 0;
    world.db.seed(`courseRuns/${RUN.tais}`, runDoc({ courseId: COURSE.tais, label: "Autumn 2026" }));
    world.db.seed(`courseEnrolments/${RUN.tais}__pia`, seat(RUN.tais));
    FINISHED.set.add(`${RUN.tais}/pia`);
    world.db.seed(`courseEnrolments/${AUTUMN}__pia`, seat(AUTUMN, { role: "facilitator" }));
    assert.equal((await look("tess", "pia")).body.application.about.done, false, "another course's run, or a place facilitating, is not this course done");
    assert.ok(!FINISHED.asked.includes(`${RUN.tais}/pia`), "another course's run is never asked about");
  });
});

// ---------------------------------------------------------------------------
// 8. The walk
// ---------------------------------------------------------------------------

describe("8. {n} of {m} to decide, and Next", () => {
  test("walk the undecided, oldest sent first, round again; a decided one points at the first still to decide", async () => {
    fresh();
    const walk = async (uid) => (await look("tess", uid)).body.application.walk;
    assert.deepEqual(await walk("pia"), { line: "1 of 3 to decide", nextUid: "quinn" });
    assert.deepEqual(await walk("orla"), { line: "3 of 3 to decide", nextUid: "pia" });
    assert.equal((await decide("tess", "quinn", { decision: "no" })).status, 200);
    assert.deepEqual(await walk("pia"), { line: "1 of 2 to decide", nextUid: "orla" });
    assert.deepEqual(await walk("quinn"), { line: null, nextUid: "pia" });
    const decided = (await look("lloyd", "quinn")).body.application.decided;
    assert.match(decided, /^Decided: No, by Tess Okoro, Tue 26 Jan\.$/);
  });
});

// ---------------------------------------------------------------------------
// 9. The list, and the applicant's own page
// ---------------------------------------------------------------------------

describe("9. the list on the Facilitators view, and the applicant's own page", () => {
  test("the list: sent applications only, oldest first, To decide or the decision, for the intake's staff alone", async () => {
    fresh();
    assert.equal((await decide("tess", "orla", { decision: "facilitator" })).status, 200);
    const rows = await readLib.listFacilitatorApplications(world.db, CAST.tess, TERM, INTAKE);
    assert.deepEqual(
      rows.map((row) => [row.uid, row.name, row.state, row.toDecide]),
      [
        ["pia", "Pia Marsh", D.TO_DECIDE, true],
        ["quinn", "Quinn Abel", D.TO_DECIDE, true],
        ["orla", "Orla Finch", "Facilitator", false],
      ],
    );
    assert.match(rows[0].appliedOn, /^Applied Tue 26 Jan$/);
    for (const [who] of OUTSIDERS) assert.equal(await readLib.listFacilitatorApplications(world.db, CAST[who], TERM, INTAKE), null, who);
    assert.equal(await readLib.listFacilitatorApplications(world.db, CAST.lloyd, TERM, INTAKE), null, "the intake's reviewer: the list is the lead's and an admin's");
    assert.equal(await readLib.listFacilitatorApplications(world.db, CAST.zach, ROUND, AGI), null, "a combined form");
  });

  test("the caller's own application is left out of the list, the count and the walk, and another decider's include it", async () => {
    fresh();
    world.db.seed(appPath("zach"), sentApplication("zach", 150));
    const listed = async (who) => (await readLib.listFacilitatorApplications(world.db, CAST[who], TERM, INTAKE)).map((row) => row.uid);
    assert.deepEqual(await listed("zach"), ["pia", "quinn", "orla"], "an admin's own is not in their list");
    assert.deepEqual(await listed("tess"), ["pia", "quinn", "zach", "orla"], "the lead's list has it");
    const walks = [];
    for (const uid of ["pia", "quinn", "orla"]) walks.push((await look("zach", uid)).body.application.walk);
    assert.deepEqual(walks.map((walk) => walk.line), ["1 of 3 to decide", "2 of 3 to decide", "3 of 3 to decide"], "not counted for its writer");
    assert.ok(walks.every((walk) => walk.nextUid !== "zach"), "Next never walks its writer to their own");
    assert.equal((await look("tess", "quinn")).body.application.walk.nextUid, "zach", "the lead's walk reaches it");
  });

  test("the applicant's page promises an email only while a decision can still come", async () => {
    fresh();
    const page = async (uid) => applyPage.loadFacilitatePage(world.db, CAST[uid], TERM, INTAKE, new Date());
    assert.equal((await page("pia")).waiting, true);
    assert.equal((await decide("tess", "pia", { decision: "no" })).status, 200);
    assert.equal((await page("pia")).waiting, false, "decided: its email has gone");
    assert.equal((await page("quinn")).waiting, true);
    world.db.poke(`admissionRounds/${TERM}`, { programmes: { ...read(`admissionRounds/${TERM}`).programmes, [INTAKE]: { ...read(`admissionRounds/${TERM}`).programmes[INTAKE], closed: true } } });
    assert.equal((await page("quinn")).waiting, false, "nobody can decide on a course taken off its term");
    assert.equal(AW.receivedLine("A course"), "We’ve got your application to facilitate A course.");
    assert.ok(AW.sentLine("A course", null).startsWith(`${AW.receivedLine("A course")} `), "the line keeps its first sentence");
  });
});

// ---------------------------------------------------------------------------
// 10. The account's deletion
// ---------------------------------------------------------------------------

describe("10. the account's deletion", () => {
  test("the decider's account going clears who decided and keeps the decision; the applicant's takes the application", async () => {
    fresh();
    assert.equal((await decide("tess", "pia", { decision: "facilitator" })).status, 200);
    await deletion.clearFacilitatorAsks(world.db, "tess");
    const kept = read(appPath("pia"));
    assert.deepEqual([kept.decision, kept.byUid], ["facilitator", ""]);
    assert.match((await look("zach", "pia")).body.application.decided, new RegExp(`^Decided: Facilitator, by ${D.DECIDER_GONE}, `));
    await deletion.clearFacilitatorAsks(world.db, "quinn");
    assert.equal(read(appPath("quinn")), undefined);
  });
});

// ---------------------------------------------------------------------------
// 11. The one reader, and the one writer of a decision
// ---------------------------------------------------------------------------

const SRC = join(ROOT, "src");
const repoPath = (file) => relative(ROOT, file).split("\\").join("/");
function* walkSource(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* walkSource(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) yield full;
  }
}
const codeOf = (file) => stripSource(readFileSync(join(ROOT, file), "utf8"), { keepStrings: true });

/**
 * Every file in `src` that reads the applications to facilitate of a run, or
 * one by id, with why it may. Staff screens go through `applicationRead.ts`;
 * the others are the person's own or the writers'.
 */
const READS_APPLICATIONS = {
  "src/lib/courses/facilitating/applicationStore.ts": "the store: the one writer of a person's own application, and the readers everybody else calls",
  "src/lib/courses/facilitating/applicationRead.ts": "THE ONE READER FOR STAFF: an admin, the intake's lead and its reviewers, of sent applications only",
  "src/lib/courses/facilitating/applyPage.ts": "the person's own page: their own application, by the session's uid",
};

describe("11. the one reader for staff, both ways, and the one writer of a decision", () => {
  const readers = [...walkSource(SRC)]
    .map(repoPath)
    .filter((file) => /\breadFacilitatorApplications?OfRun(?:WithDrafts)?\s*\(|\breadFacilitatorApplication\s*\(|\breadOpenCoFacilitatorOffersOfRun\s*\(/.test(codeOf(file)))
    .sort();

  test("every file that reads applications to facilitate is listed with its reason, and every listed file reads them", () => {
    assert.ok(readers.length >= 2, "the walk found nothing: has the tree moved?");
    assert.deepEqual(readers, Object.keys(READS_APPLICATIONS).sort());
    for (const [file, why] of Object.entries(READS_APPLICATIONS)) assert.ok(why.length > 40, `${file} needs its reason`);
  });

  test("the staff reader reads sent applications only, never the reader that returns drafts too", () => {
    const code = codeOf("src/lib/courses/facilitating/applicationRead.ts");
    assert.doesNotMatch(code, /readFacilitatorApplicationsOfRunWithDrafts\s*\(/);
    assert.match(code, /if \(!application \|\| !application\.sentAt \|\| application\.termId !== termId \|\| application\.intakeId !== intakeId\) return notFound\(\);/);
  });

  test("the decision's fields are written in one place, and its writer asks the role before it reads the body", () => {
    const writers = [...walkSource(SRC)]
      .map(repoPath)
      .filter((file) => /\bdecidedAt\s*:\s*now\b/.test(codeOf(file)) && /courses\/facilitating/.test(file));
    assert.deepEqual(writers, ["src/lib/courses/facilitating/applicationDecide.ts"]);
    const route = codeOf("src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/[uid]/decide/route.ts");
    assert.ok(route.indexOf("assertNotImpersonating()") < route.indexOf("getCurrentUser()"), "view-as first");
    assert.ok(route.indexOf("decides(gate.role)") < route.indexOf("parseDecide("), "who may before the body");
  });

  test("ONE PLACE SAYS WHO LEADS, and every choice between the two emails is a record keyed by kind, never a ternary", () => {
    for (const file of ["src/lib/courses/facilitating/applicationRead.ts", "src/lib/applications/intakes/decide/facilitatorDecisionTest.ts"]) {
      const code = codeOf(file);
      assert.match(code, /\bintakeAccessOf\(/, `${file} builds its access through intakeAccessOf`);
      assert.doesNotMatch(code, /leadUid:\s*entry\.leadUid/, `${file} builds an intake's access of its own`);
    }
    assert.match(codeOf("src/lib/courses/facilitating/intakeAccess.ts"), /export function intakeAccessOf\(/);
    for (const file of ["src/lib/courses/facilitating/applicationEmails.ts", "src/lib/applications/intakes/decide/facilitatorDecisionTest.ts", "src/lib/courses/facilitating/applicationDecide.ts"]) {
      assert.doesNotMatch(codeOf(file), /kind\s*===\s*"(?:yes|no)"|"(?:yes|no)"\s*===\s*\w*kind/i, `${file} chooses between the emails by a comparison`);
    }
    assert.deepEqual(Object.keys(D.DECISION_EMAIL).sort(), [...D.DECISION_EMAIL_KINDS].sort());
    assert.deepEqual(Object.keys(D.LINKS_HOME).sort(), [...D.DECISION_EMAIL_KINDS].sort());
    assert.deepEqual(Object.keys(D.EMAIL_OF).sort(), ["co-facilitator", "facilitator", "no"], "every decision is named");
    assert.match(codeOf("src/lib/courses/facilitating/applicationEmails.ts"), /satisfies Record<DecisionEmailKind, EmailSendKind>/, "the log line is a record over every kind");
  });

  test("a decided line is under Decision, which every reader reads; only the panel a decider chooses on is Your decision", () => {
    const screen = codeOf("src/features/applications/facilitate/FacilitatorApplicationScreen.tsx");
    assert.equal(screen.match(/\{D\.DECISION\}/g)?.length, 2, "the decided card and the card of somebody already a facilitator");
    assert.doesNotMatch(screen, /\{D\.YOUR_DECISION\}/);
    assert.equal(D.DECISION, "Decision");
    assert.match(codeOf("src/features/applications/facilitate/FacilitatorDecidePanel.tsx"), /\{D\.YOUR_DECISION\}/);
  });

  test("the panel's choices are one list: each decision that emails has its email", () => {
    assert.deepEqual(D.DECISION_CHOICES.map((each) => each.decision), ["facilitator", "co-facilitator", "no"]);
    for (const choice of D.DECISION_CHOICES) assert.ok(D.EMAIL_OF[choice.decision], `${choice.decision} has no email`);
    assert.equal(D.makeFacilitator("Pia"), "Make Pia a facilitator and email them");
    assert.equal(D.sayNo("Pia"), "Say no and email Pia");
    assert.equal(D.EMAILS_ONE, "Emails 1 person.");
  });
});

// ---------------------------------------------------------------------------
// 12. The email that did not go
// ---------------------------------------------------------------------------

describe("12. the email that did not go, and Send the email again", () => {
  const NOTE = "Your answers were thoughtful; do come back to us another term.";
  const MINUTE = 60 * 1000;
  /** A decision whose email did not go: the mail door holds it, as a copy of the site that may not write to them does. */
  async function decidedNotEmailed(uid, decision, note = "") {
    world.mailFate = () => "held";
    const res = await decide("tess", uid, { decision, note });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    world.mailFate = null;
    world.mail.length = 0;
    return res;
  }
  const rowOf = async (uid, who = "tess") => (await readLib.listFacilitatorApplications(world.db, CAST[who], TERM, INTAKE)).find((row) => row.uid === uid);

  test("the email fails: the decider is told, and every later read says so, the card to every reader and the row", async () => {
    fresh();
    const res = await decidedNotEmailed("pia", "facilitator");
    assert.equal(res.body.said, D.decidedNotEmailed("Pia"));
    const record = read(appPath("pia"));
    assert.deepEqual([record.decision, record.toldAt, record.sending], ["facilitator", null, null], "the claim is cleared when it did not go");
    for (const who of ["tess", "zach"]) {
      const { email } = (await look(who, "pia")).body.application;
      assert.deepEqual(email, { line: D.emailDidntGo("Pia"), again: { kind: "yes", tested: true, closed: null } }, who);
    }
    const asReviewer = (await look("lloyd", "pia")).body.application.email;
    assert.deepEqual(asReviewer, { line: D.emailDidntGo("Pia"), again: null }, "a reviewer reads the line and is offered no press");
    assert.equal((await rowOf("pia")).emailDidntGo, true);
    assert.equal((await rowOf("quinn")).emailDidntGo, false, "an undecided one says nothing of an email");
    assert.equal(D.EMAIL_DIDNT_GO, "Email didn’t go");
  });

  test("Send the email again: the same No email with the recorded note, once, then toldAt; the card and the row lose their line", async () => {
    fresh();
    await decidedNotEmailed("quinn", "no", NOTE);
    const res = await sendAgain("tess", "quinn");
    assert.deepEqual([res.status, res.body.emailed, res.body.said], [200, true, D.decidedAndEmailed("no", "Quinn")], JSON.stringify(res.body));
    assert.equal(world.mail.length, 1);
    const [sent] = world.mail;
    assert.deepEqual([sent.to, sent.subject, sent.kind, sent.actorUid], ["quinn@example.com", "Your application to facilitate AGI Strategy Fellowship", "course-facilitator-application-no", "tess"]);
    const text = await emailText(sent);
    assert.ok(text.includes("Hi Quinn, thank you for applying to facilitate. We won't be asking you to run a group this term."), text);
    assert.ok(text.includes(NOTE), "the note on the record");
    const record = read(appPath("quinn"));
    assert.ok(record.toldAt instanceof Date);
    assert.deepEqual([record.decision, record.byUid, record.message, record.sending], ["no", "tess", NOTE, null], "the decision is as it was");
    assert.equal((await look("tess", "quinn")).body.application.email, null);
    assert.equal((await rowOf("quinn")).emailDidntGo, false);
    const after = await sendAgain("zach", "quinn");
    assert.deepEqual([after.status, after.body.error], [409, D.GONE_ALREADY], "a retry after the answer was lost sends nothing");
    assert.equal(world.mail.length, 1);
  });

  test("the yes email goes again as the yes email, with its button, to the address the account holds now", async () => {
    fresh();
    await decidedNotEmailed("pia", "facilitator");
    world.db.poke("users/pia", { email: "pia.new@example.com" });
    const res = await sendAgain("zach", "pia");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(world.mail.map((each) => [each.to, each.subject, each.kind]), [["pia.new@example.com", "You're facilitating AGI Strategy Fellowship", "course-facilitator-application-yes"]]);
    assert.ok((await render(world.mail[0].react)).includes(`href="${SITE}/dashboard"`));
    assert.equal(read(standingPath("pia")).how, "application", "the standing the decision made is not touched");
  });

  test("it fails again: the house's sentence, toldAt still empty, the claim let go and the press offered", async () => {
    fresh();
    await decidedNotEmailed("orla", "no");
    world.mailFate = () => "suppressed";
    const res = await sendAgain("tess", "orla");
    assert.deepEqual([res.status, res.body.emailed, res.body.said], [200, false, D.decidedNotEmailed("Orla")]);
    assert.deepEqual([read(appPath("orla")).toldAt, read(appPath("orla")).sending], [null, null]);
    assert.equal((await look("tess", "orla")).body.application.email.again.kind, "no");
    world.mailFate = () => "fail";
    const thrown = await sendAgain("tess", "orla");
    assert.deepEqual([thrown.status, thrown.body.said], [200, D.decidedMayHaveGone("Orla")], "a send that threw: nobody can say");
    assert.equal(read(appPath("orla")).sending, null, "let go, as the house lets go a send that threw");
  });

  test("two presses at once send ONE email", async () => {
    fresh();
    await decidedNotEmailed("pia", "no", NOTE);
    const [a, b] = await Promise.all([sendAgain("tess", "pia"), sendAgain("tess", "pia")]);
    assert.deepEqual([a.status, b.status], [200, 409]);
    assert.ok([D.BEING_SENT_NOW, D.GONE_ALREADY].includes(b.body.error), b.body.error);
    assert.equal(world.mail.length, 1);
  });

  test("the decision's own send takes the same claim: a press while it is still out is refused, and the card offers none", async () => {
    fresh();
    let release;
    let entered;
    const held = new Promise((resolve) => (release = resolve));
    const inTheDoor = new Promise((resolve) => (entered = resolve));
    world.mailWait = async () => {
      entered();
      await held;
    };
    const deciding = decide("tess", "quinn", { decision: "no", note: NOTE });
    await inTheDoor;
    assert.deepEqual(read(appPath("quinn")).sending, { byUid: "tess", since: NOW }, "claimed in the decision's own write");
    const during = await sendAgain("zach", "quinn");
    assert.deepEqual([during.status, during.body.error], [409, D.BEING_SENT_NOW]);
    for (const who of ["zach", "lloyd"]) assert.deepEqual((await look(who, "quinn")).body.application.email, { line: D.BEING_SENT_NOW, again: null }, who);
    assert.equal((await rowOf("quinn")).emailDidntGo, false, "the row says nothing while it is being sent");
    world.mailWait = null;
    release();
    assert.equal((await deciding).status, 200);
    assert.equal(world.mail.length, 1);
    const record = read(appPath("quinn"));
    assert.ok(record.toldAt instanceof Date);
    assert.equal(record.sending, null);
  });

  test("a claim older than ten minutes was left by a send that never finished, and is taken again; a younger one is not", async () => {
    fresh();
    const decided = { decision: "no", byUid: "tess", decidedAt: new Date(NOW.getTime() - 30 * MINUTE), message: NOTE };
    world.db.seed(appPath("pia"), sentApplication("pia", 300, { ...decided, sending: { byUid: "tess", since: new Date(NOW.getTime() - 9 * MINUTE) } }));
    assert.deepEqual((await look("tess", "pia")).body.application.email, { line: D.BEING_SENT_NOW, again: null });
    const young = await sendAgain("tess", "pia");
    assert.deepEqual([young.status, young.body.error], [409, D.BEING_SENT_NOW]);
    world.db.poke(appPath("pia"), { sending: { byUid: "tess", since: new Date(NOW.getTime() - 11 * MINUTE) } });
    assert.equal((await look("tess", "pia")).body.application.email.line, D.emailDidntGo("Pia"));
    assert.equal((await rowOf("pia")).emailDidntGo, true);
    const old = await sendAgain("zach", "pia");
    assert.equal(old.status, 200, JSON.stringify(old.body));
    assert.equal(world.mail.length, 1);
    assert.deepEqual([read(appPath("pia")).sending, read(appPath("pia")).toldAt instanceof Date], [null, true]);
  });

  test("who may: a reviewer, everybody else and the applicant are Not found with nothing written; a view-as session is refused first", async () => {
    fresh();
    await decidedNotEmailed("pia", "no");
    const before = everything();
    for (const [who, what] of [["lloyd", "a reviewer of the intake"], ...OUTSIDERS]) {
      assert.deepEqual([(await sendAgain(who, "pia")).status, (await sendAgain(who, "pia")).body.error], [404, D.NOT_FOUND], what);
    }
    assert.equal((await sendAgain(null, "pia")).status, 401);
    assert.equal((await sendAgain("tess", "pia", { viewAs: true })).status, 403, "a view-as session is refused first");
    assert.equal((await sendAgain("zach", "pia", { params: COMBINED })).status, 404, "a combined form");
    assert.equal((await sendAgain("tess", "nobody-at-all")).status, 404, "nobody applied");
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("what is true is said: nothing decided, its test first, a course taken off its term", async () => {
    fresh();
    assert.deepEqual((await sendAgain("tess", "quinn")).body, { error: NOTHING_TO_SEND_AGAIN }, "nothing is decided");
    await decidedNotEmailed("pia", "facilitator");
    world.db.poke(settingsPath(INTAKE), { emailTests: { "facilitator-application-yes": { byUid: "tess", at: NOW, wording: "words that were", to: "me" } } });
    assert.deepEqual((await look("tess", "pia")).body.application.email.again, { kind: "yes", tested: false, closed: null });
    assert.deepEqual((await sendAgain("tess", "pia")).body, { error: D.testFirstOf("yes") });
    world.db.poke(`admissionRounds/${TERM}`, { programmes: { ...read(`admissionRounds/${TERM}`).programmes, [INTAKE]: { ...read(`admissionRounds/${TERM}`).programmes[INTAKE], closed: true } } });
    assert.deepEqual((await sendAgain("tess", "pia")).body, { error: AW.TAKEN_OFF });
    assert.equal((await look("tess", "pia")).body.application.email.again.closed, AW.TAKEN_OFF);
    assert.equal(world.mail.length, 0);
  });

  test("the route asks the view-as guard first and who may before anything else, and the send has one call site", () => {
    const route = codeOf("src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/[uid]/resend/route.ts");
    assert.ok(route.indexOf("assertNotImpersonating()") < route.indexOf("getCurrentUser()"), "view-as first");
    assert.ok(route.indexOf("decides(gate.role)") < route.indexOf("sendDecisionEmailAgain("), "who may first");
    const writer = codeOf("src/lib/courses/facilitating/applicationDecide.ts");
    assert.equal(writer.match(/\bsendFacilitatorDecisionEmail\s*\(/g)?.length, 1, "one send, under the claim, for the decision and its send again");
    assert.match(writer, /tx\.update\(ref, \{ decision: input\.decision, byUid: actor\.uid, decidedAt: now, toldAt: null, message: input\.note, sending: claim \}\)/);
  });
});

// ---------------------------------------------------------------------------
// 13. Somebody who already facilitates the course
// ---------------------------------------------------------------------------

describe("13. an applicant who already holds a facilitator's standing on the run is not to decide", () => {
  const rows = async (who = "tess") =>
    Object.fromEntries((await readLib.listFacilitatorApplications(world.db, CAST[who], TERM, INTAKE)).map((row) => [row.uid, [row.state, row.toDecide]]));
  const page = async (uid) => (await applyPage.loadFacilitatePage(world.db, CAST[uid], TERM, INTAKE, new Date())).waiting;

  /** The five places, as a decider and the applicant read them, for an applicant who holds a standing. */
  async function holdsInEveryPlace(uid, first) {
    const list = await rows();
    assert.deepEqual(list[uid], [D.ALREADY_A_FACILITATOR, false], "the row's chip");
    const others = Object.keys(list).filter((each) => each !== uid);
    for (const other of others) {
      const { walk } = (await look("tess", other)).body.application;
      assert.match(walk.line, new RegExp(` of ${others.length} to decide$`), "left out of the count");
      assert.notEqual(walk.nextUid, uid, "Next never walks to it");
    }
    const own = (await look("tess", uid)).body.application;
    assert.deepEqual([own.already, own.decide, own.decided, own.walk.line], [W.alreadyAFacilitator(first), null, null, null], "where the panel would be: the sentence, no choices");
    assert.equal(await page(uid), false, "the applicant's page promises no email");
    for (const decision of ["facilitator", "no"]) {
      const res = await decide("tess", uid, { decision });
      assert.deepEqual([res.status, res.body.error], [409, W.alreadyAFacilitator(first)], `the route still refuses ${decision}`);
    }
  }

  test("applied, then added by hand: in every place at once, worked out from the standing, nothing written to the application", async () => {
    fresh();
    const before = read(appPath("orla"));
    const added = await call("tess", R.add.POST, P, { body: { uid: "orla", email: false } });
    assert.equal(added.status, 200, JSON.stringify(added.body));
    await holdsInEveryPlace("orla", "Orla");
    assert.deepEqual(read(appPath("orla")), before, "the application is not written");
    assert.equal(await page("pia"), true, "somebody else's still promises one");
    // A reviewer is shown no standing anywhere, and reads it as before.
    const asReviewer = (await look("lloyd", "orla")).body.application;
    assert.deepEqual([asReviewer.already, asReviewer.walk.line], [null, "3 of 3 to decide"]);
    assert.equal(world.mail.length, 0);
  });

  test("added by hand, then applied: the same, since it is read from the standing whenever it was made", async () => {
    fresh();
    world.db.seed(standingPath("pia"), {
      kind: "standing", runId: SPRING, termId: TERM, intakeId: INTAKE, uid: "pia", role: "facilitator", how: "by-hand", byUid: "tess",
      at: new Date(NOW.getTime() - 3 * 24 * 60 * 60 * 1000), availabilityAskedAt: null, availabilityAsks: 0, endedAt: null, endedByUid: "",
    });
    assert.ok(read(standingPath("pia")).at < read(appPath("pia")).sentAt, "the standing is older than the application");
    await holdsInEveryPlace("pia", "Pia");
  });

  test("were the standing ended, it would be to decide again by the same rule (nothing ends one today)", async () => {
    fresh();
    assert.equal((await call("tess", R.add.POST, P, { body: { uid: "orla", email: false } })).status, 200);
    world.db.poke(standingPath("orla"), { endedAt: NOW, endedByUid: "tess" });
    assert.deepEqual((await rows()).orla, [D.TO_DECIDE, true]);
    assert.equal((await look("tess", "orla")).body.application.already, null);
    assert.equal(await page("orla"), true);
  });
});

// ---------------------------------------------------------------------------
// 14. The record first, the account inside the transaction
// ---------------------------------------------------------------------------

describe("14. the decision's writer reads the record before anything of the account", () => {
  test("a uid with no application is Not found, and nothing of its account is said: a waiting account, an approved one, an id that is not one", async () => {
    fresh();
    world.db.seed("users/waiting-one", { ...userDoc(session("waiting-one", "pending", false, "Wren Tolley")), role: "pending" });
    for (const uid of ["waiting-one", "nadia", "not/an id"]) {
      const res = await decide("tess", uid, { decision: "no" });
      assert.deepEqual([res.status, res.body.error], [404, D.NOT_FOUND], uid);
    }
    assert.equal(world.mail.length, 0);
  });

  test("a decided application whose account was turned down since is decided already, not an account that cannot be emailed", async () => {
    fresh();
    assert.equal((await decide("tess", "pia", { decision: "no" })).status, 200);
    world.db.poke("users/pia", { role: "rejected" });
    assert.deepEqual((await decide("zach", "pia", { decision: "facilitator" })).body, { error: D.ALREADY_DECIDED });
  });

  test("the account is read inside the transaction: an address changed before it commits is the one the email goes to", async () => {
    fresh();
    world.db.beforeCommit = () => world.db.poke("users/quinn", { email: "quinn.moved@example.com" });
    const res = await decide("tess", "quinn", { decision: "no" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(world.mail.map((each) => each.to), ["quinn.moved@example.com"]);
  });

  test("No pressed before its email's test is refused, as Facilitator is, with nothing written", async () => {
    fresh({ tested: false });
    const before = everything();
    assert.deepEqual((await decide("tess", "quinn", { decision: "no", note: "A note." })).body, { error: D.testFirstOf("no") });
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 15. An account that holds no name
// ---------------------------------------------------------------------------

describe("15. an account that holds no name reads rightly in every sentence it lands in", () => {
  test("This person at a sentence's start, this person inside one: the buttons, the refusals, the email's lines", async () => {
    fresh();
    world.db.poke("users/pia", { displayName: "", profile: { ...read("users/pia").profile, preferredName: "", fullName: "" } });
    const view = (await look("tess", "pia")).body.application;
    assert.equal(view.first, D.THIS_PERSON);
    assert.deepEqual([D.makeFacilitator(view.first), D.sayNo(view.first), D.noteLabel(view.first)], [
      "Make this person a facilitator and email them",
      "Say no and email this person",
      "Your note to this person (optional)",
    ]);
    world.mailFate = () => "held";
    assert.equal((await decide("tess", "pia", { decision: "no" })).body.said, "That’s decided, but the email to this person didn’t go.");
    assert.equal((await look("tess", "pia")).body.application.email.line, "The email to this person didn’t go.");
    world.db.poke("users/pia", { role: "pending" });
    assert.deepEqual((await sendAgain("tess", "pia")).body, { error: "This person can’t be emailed: their account isn’t approved." });
    world.db.poke("users/pia", { role: "member", email: "" });
    assert.deepEqual((await sendAgain("tess", "pia")).body, { error: "There’s no email address on this person’s account, so they can’t be emailed." });
    world.db.seed(standingPath("quinn"), {
      kind: "standing", runId: SPRING, termId: TERM, intakeId: INTAKE, uid: "quinn", role: "facilitator", how: "by-hand", byUid: "tess", at: NOW,
      availabilityAskedAt: null, availabilityAsks: 0, endedAt: null, endedByUid: "",
    });
    world.db.poke("users/quinn", { displayName: "", profile: { ...read("users/quinn").profile, preferredName: "", fullName: "" } });
    assert.deepEqual((await decide("tess", "quinn", { decision: "no" })).body, { error: "This person is already a facilitator on this course." });
    assert.equal((await look("tess", "quinn")).body.application.already, "This person is already a facilitator on this course.");
  });
});

// ---------------------------------------------------------------------------
// 16. A send nobody can vouch for
// ---------------------------------------------------------------------------

describe("16. a send whose mail call threw is one nobody can vouch for, on every read, until a send of it goes", () => {
  const NOTE = "We kept a copy of your answers and would be glad to read them again next time.";
  const MINUTE = 60 * 1000;
  const rowOf = async (uid, who = "tess") => (await readLib.listFacilitatorApplications(world.db, CAST[who], TERM, INTAKE)).find((row) => row.uid === uid);
  const rowSays = async (uid) => {
    const row = await rowOf(uid);
    return { didntGo: row.emailDidntGo, mayHaveGone: row.emailMayHaveGone };
  };

  test("the words: the card's line is the second sentence the decider is told, and the row's the house's", () => {
    assert.equal(D.emailMayHaveGone("Orla"), "Nobody can say whether the email to Orla went.");
    assert.equal(D.decidedMayHaveGone("Orla"), `That’s decided. ${D.emailMayHaveGone("Orla")}`);
    assert.equal(D.EMAIL_MAY_NOT_HAVE_GONE, "Email may not have gone");
  });

  test("the decision's own send throws: the record keeps when, and a fresh read says nobody can say, never that it did not go", async () => {
    fresh();
    world.mailFate = () => "fail";
    const res = await decide("tess", "orla", { decision: "no", note: NOTE });
    world.mailFate = null;
    assert.deepEqual([res.status, res.body.emailed, res.body.said], [200, false, D.decidedMayHaveGone("Orla")]);
    const record = read(appPath("orla"));
    assert.deepEqual([record.toldAt, record.sending], [null, null], "not told, and the claim let go");
    assert.ok(record.emailThrewAt instanceof Date, "when the send threw is kept");
    for (const minutes of [0, 11, 60 * 24]) {
      mock.timers.setTime(NOW.getTime() + minutes * MINUTE);
      for (const who of ["tess", "zach"]) {
        const { email } = (await look(who, "orla")).body.application;
        assert.deepEqual(email, { line: D.emailMayHaveGone("Orla"), again: { kind: "no", tested: true, closed: null } }, `${who}, ${minutes} minutes on`);
      }
      const asReviewer = (await look("lloyd", "orla")).body;
      assert.deepEqual(asReviewer.application.email, { line: D.emailMayHaveGone("Orla"), again: null }, "a reviewer reads the line and is offered no press");
      assert.ok(!JSON.stringify(asReviewer).includes("didn’t go"), "never that it did not go");
      assert.deepEqual(await rowSays("orla"), { didntGo: false, mayHaveGone: true }, `the row, ${minutes} minutes on`);
    }
  });

  test("Send the email again is still offered under it; a clean failure after it keeps the stamp, a send that goes clears it", async () => {
    fresh();
    world.mailFate = () => "fail";
    await decide("tess", "orla", { decision: "no", note: NOTE });
    world.mailFate = () => "suppressed";
    const refused = await sendAgain("tess", "orla");
    assert.deepEqual([refused.status, refused.body.said], [200, D.decidedNotEmailed("Orla")], "what this press did");
    assert.ok(read(appPath("orla")).emailThrewAt instanceof Date, "the earlier send may still have reached them");
    assert.equal((await look("tess", "orla")).body.application.email.line, D.emailMayHaveGone("Orla"));
    world.mailFate = null;
    world.mail.length = 0;
    const went = await sendAgain("zach", "orla");
    assert.deepEqual([went.status, went.body.emailed, went.body.said], [200, true, D.decidedAndEmailed("no", "Orla")]);
    assert.equal(world.mail.length, 1);
    assert.ok((await emailText(world.mail[0])).includes(NOTE), "the same email, with the note on the record");
    const record = read(appPath("orla"));
    assert.ok(record.toldAt instanceof Date);
    assert.deepEqual([record.emailThrewAt, record.sending], [null, null], "the stamp cleared by the send that went");
    assert.equal((await look("tess", "orla")).body.application.email, null);
    assert.deepEqual(await rowSays("orla"), { didntGo: false, mayHaveGone: false });
  });

  test("a send again that throws leaves the stamp too", async () => {
    fresh();
    world.mailFate = () => "held";
    await decide("tess", "quinn", { decision: "facilitator" });
    assert.equal(read(appPath("quinn")).emailThrewAt ?? null, null);
    world.mailFate = () => "fail";
    const thrown = await sendAgain("tess", "quinn");
    assert.deepEqual([thrown.status, thrown.body.said], [200, D.decidedMayHaveGone("Quinn")]);
    assert.ok(read(appPath("quinn")).emailThrewAt instanceof Date);
    assert.equal((await look("tess", "quinn")).body.application.email.line, D.emailMayHaveGone("Quinn"));
  });

  test("a clean failure says it did not go, whichever way the sender says so: held, suppressed or refused; a send again that goes clears it", async () => {
    const refusedByTheServer = Object.assign(new Error("550 mailbox unavailable"), { responseCode: 550 });
    for (const [what, fate, error] of [["held", () => "held", null], ["suppressed", () => "suppressed", null], ["refused", null, refusedByTheServer]]) {
      fresh();
      world.mailFate = fate;
      world.mailError = error;
      try {
        const res = await decide("tess", "pia", { decision: "no", note: NOTE });
        assert.deepEqual([res.status, res.body.said], [200, D.decidedNotEmailed("Pia")], what);
      } finally {
        world.mailFate = null;
        world.mailError = null;
      }
      assert.equal(read(appPath("pia")).emailThrewAt ?? null, null, `${what}: no stamp`);
      for (const who of ["tess", "lloyd"]) assert.equal((await look(who, "pia")).body.application.email.line, D.emailDidntGo("Pia"), `${what}, ${who}`);
      assert.deepEqual(await rowSays("pia"), { didntGo: true, mayHaveGone: false }, what);
      world.mail.length = 0;
      assert.equal((await sendAgain("tess", "pia")).body.emailed, true, what);
      assert.equal((await look("tess", "pia")).body.application.email, null, `${what}: the line goes`);
      assert.deepEqual(await rowSays("pia"), { didntGo: false, mayHaveGone: false }, what);
    }
  });

  test("the record reads a stamp it can read and nothing else; only the decision's writer writes it", () => {
    const model = recordModel.normaliseFacilitatorApplication;
    const base = sentApplication("pia", 10, { decision: "no", byUid: "tess", decidedAt: NOW });
    assert.equal(model(base).emailThrewAt, null, "absent reads as none");
    assert.equal(model({ ...base, emailThrewAt: "yesterday" }).emailThrewAt, null, "damaged reads as none");
    assert.deepEqual(model({ ...base, emailThrewAt: NOW }).emailThrewAt, NOW);
    assert.equal(recordModel.decisionEmailState(model({ ...base, emailThrewAt: NOW }), NOW), "unknown");
    assert.equal(recordModel.decisionEmailState(model({ ...base, emailThrewAt: NOW, sending: { byUid: "tess", since: NOW } }), NOW), "sending", "a send at work first");
    assert.equal(recordModel.decisionEmailState(model({ ...base, emailThrewAt: NOW, toldAt: NOW }), NOW), "went");
    const writers = [...walkSource(SRC)].map(repoPath).filter((file) => /\bemailThrewAt\s*=/.test(codeOf(file)));
    assert.deepEqual(writers, ["src/lib/courses/facilitating/applicationDecide.ts"]);
  });
});

// ---------------------------------------------------------------------------
// 17. A No, and somebody made a facilitator by hand since
// ---------------------------------------------------------------------------

describe("17. Send the email again never tells somebody No who has since been made a facilitator by hand", () => {
  test("the page offers no press, and the route refuses in the house's sentence, sending nothing and writing nothing", async () => {
    fresh();
    world.mailFate = () => "held";
    await decide("tess", "quinn", { decision: "no" });
    world.mailFate = null;
    world.mail.length = 0;
    const added = await call("tess", R.add.POST, P, { body: { uid: "quinn", email: false } });
    assert.equal(added.status, 200, JSON.stringify(added.body));
    for (const who of ["tess", "zach"]) {
      assert.deepEqual((await look(who, "quinn")).body.application.email, { line: D.emailDidntGo("Quinn"), again: null }, `${who}: no press`);
    }
    const before = everything();
    for (const who of ["tess", "zach"]) {
      const res = await sendAgain(who, "quinn");
      assert.deepEqual([res.status, res.body.error], [409, W.alreadyAFacilitator("Quinn")], who);
    }
    assert.equal(everything(), before, "nothing written: no claim taken");
    assert.equal(world.mail.length, 0, "nobody emailed");
  });

  test("a Facilitator decision's email is still sent again: its standing is the one the decision made", async () => {
    fresh();
    world.mailFate = () => "held";
    await decide("tess", "pia", { decision: "facilitator" });
    world.mailFate = null;
    world.mail.length = 0;
    assert.equal((await look("tess", "pia")).body.application.email.again.kind, "yes");
    assert.equal((await sendAgain("tess", "pia")).body.emailed, true);
    assert.equal(world.mail.length, 1);
  });

  test("were the standing ended, the No could go again by the same rule", async () => {
    fresh();
    world.mailFate = () => "held";
    await decide("tess", "quinn", { decision: "no" });
    world.mailFate = null;
    assert.equal((await call("tess", R.add.POST, P, { body: { uid: "quinn", email: false } })).status, 200);
    world.db.poke(standingPath("quinn"), { endedAt: NOW, endedByUid: "tess" });
    world.mail.length = 0;
    assert.equal((await look("tess", "quinn")).body.application.email.again.kind, "no");
    assert.equal((await sendAgain("tess", "quinn")).body.emailed, true);
  });
});

// ---------------------------------------------------------------------------
// 18. The presser's account
// ---------------------------------------------------------------------------

describe("18. a claim on a decision's email goes with the account that pressed", () => {
  test("the presser's deletion lets go a claim they held; one they also decided loses both; nobody else's claim is touched", async () => {
    fresh();
    const decided = (by) => ({ decision: "no", byUid: by, decidedAt: new Date(NOW.getTime() - 30 * 60 * 1000), message: "" });
    const left = (by) => ({ byUid: by, since: new Date(NOW.getTime() - 20 * 60 * 1000) });
    world.db.seed(appPath("pia"), sentApplication("pia", 300, { ...decided("tess"), sending: left("tess") }));
    world.db.seed(appPath("quinn"), sentApplication("quinn", 200, { ...decided("zach"), sending: left("tess") }));
    world.db.seed(appPath("orla"), sentApplication("orla", 100, { ...decided("tess"), sending: left("zach") }));
    await deletion.clearFacilitatorAsks(world.db, "tess");
    assert.deepEqual([read(appPath("pia")).byUid, read(appPath("pia")).sending], ["", null], "decided and claimed by them: both cleared");
    assert.deepEqual([read(appPath("quinn")).byUid, read(appPath("quinn")).sending], ["zach", null], "claimed by them: the claim let go, the decider kept");
    assert.deepEqual([read(appPath("orla")).byUid, read(appPath("orla")).sending], ["", left("zach")], "somebody else's claim kept");
    assert.equal(read(appPath("pia")).decision, "no", "the decision stays");
  });

  test("a record deleted with the account is not written again", async () => {
    fresh();
    world.db.seed(appPath("pia"), sentApplication("pia", 300, { decision: "no", byUid: "zach", decidedAt: NOW, sending: { byUid: "pia", since: NOW } }));
    await deletion.clearFacilitatorAsks(world.db, "pia");
    assert.equal(read(appPath("pia")), undefined);
  });

  test("the sweep finds the claim by its one equality", () => {
    const code = codeOf("src/lib/firestore/accountDeletion.ts");
    const from = code.indexOf("export async function clearFacilitatorAsks(");
    const sweep = code.slice(from, code.indexOf("\n}\n", from));
    assert.match(sweep, /rows\.where\("sending\.byUid", "==", uid\)\.get\(\)/);
    assert.match(sweep, /batch\.update\(doc\.ref, \{ sending: null \}\)/);
  });
});

// ---------------------------------------------------------------------------
// 19. Co-leads
// ---------------------------------------------------------------------------

describe("19. a co-lead who stands reads, decides, sends again and tests as the lead does; one whose standing has ended is refused each", () => {
  CAST.idris = session("idris", "committee", true, "Idris Calloway");
  CAST.vera = session("vera", "committee", false, "Vera Lund");
  /** The intake with two co-leads beside its lead: Idris, who meets the bar, and Vera, who no longer does. */
  function withCoLeads() {
    fresh();
    world.db.seed("users/idris", userDoc(CAST.idris));
    world.db.seed("users/vera", userDoc(CAST.vera));
    const term = read(`admissionRounds/${TERM}`);
    world.db.poke(`admissionRounds/${TERM}`, { programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], coLeadUids: ["idris", "vera"] } } });
  }

  test("Idris reads with the panel, lists them, decides with the standing and the email, and is the email's actor", async () => {
    withCoLeads();
    const res = await look("idris", "pia");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual([res.body.application.decide, res.body.application.backTo], [{ tested: { yes: true, no: true }, closed: null }, "facilitators"]);
    assert.ok((await readLib.listFacilitatorApplications(world.db, CAST.idris, TERM, INTAKE)).some((row) => row.uid === "pia"));
    const decided = await decide("idris", "pia", { decision: "facilitator" });
    assert.deepEqual([decided.status, decided.body.said], [200, D.decidedAndEmailed("facilitator", "Pia")], JSON.stringify(decided.body));
    assert.deepEqual([read(appPath("pia")).byUid, read(standingPath("pia")).byUid, read(standingPath("pia")).how], ["idris", "idris", "application"]);
    assert.deepEqual(world.mail.map((each) => [each.to, each.kind, each.actorUid]), [["pia@example.com", "course-facilitator-application-yes", "idris"]]);
  });

  test("Idris sends the email again, once, and sends a test of each email to themselves, recorded as theirs", async () => {
    withCoLeads();
    world.mailFate = () => "held";
    await decide("idris", "quinn", { decision: "no" });
    world.mailFate = null;
    world.mail.length = 0;
    assert.equal((await look("idris", "quinn")).body.application.email.again.kind, "no");
    const again = await sendAgain("idris", "quinn");
    assert.deepEqual([again.status, again.body.emailed], [200, true], JSON.stringify(again.body));
    assert.equal(world.mail.length, 1);
    world.mail.length = 0;
    for (const email of ["yes", "no"]) {
      const res = await sendTest("idris", email);
      assert.deepEqual([res.status, res.body.sentTo], [200, "idris@example.com"], JSON.stringify(res.body));
      assert.equal(read(settingsPath(INTAKE)).emailTests[`facilitator-application-${email}`].byUid, "idris");
    }
    assert.deepEqual(world.mail.map((each) => each.to), ["idris@example.com", "idris@example.com"]);
  });

  test("Vera, whose standing has ended, is Not found for each, with nothing written and nobody emailed", async () => {
    withCoLeads();
    world.mailFate = () => "held";
    await decide("tess", "orla", { decision: "no" });
    world.mailFate = null;
    world.mail.length = 0;
    const before = everything();
    assert.equal((await look("vera", "pia")).status, 404, "reads");
    assert.deepEqual([(await decide("vera", "pia", { decision: "facilitator" })).status], [404], "decides");
    assert.equal((await sendAgain("vera", "orla")).status, 404, "sends again");
    for (const email of ["yes", "no"]) assert.equal((await sendTest("vera", email)).status, 404, `tests ${email}`);
    assert.equal(await readLib.listFacilitatorApplications(world.db, CAST.vera, TERM, INTAKE), null, "the list");
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 20. Where and when they can be: a decider's alone
// ---------------------------------------------------------------------------

describe("20. where and when they can be is an admin's and every standing lead's alone, never a reviewer's", () => {
  const PAGE = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)", "people", "facilitate", "[uid]", "page.tsx");
  /** Everything of the three a page or an answer could carry: their words, the labels over them and the keys holding them. */
  const WHERE_AND_WHEN = ["Jubilee", "Tue, 5pm to 9pm", "Can make", "No group yet", "No availability given", D.MAIN_CAMPUS, D.WHEN_THEYRE_FREE];
  const KEYS = ["mainCampus", "free", "canMake"];
  const STUDYING = "BA Philosophy · Graduating July 2028";

  /** The intake with a co-lead who stands (Idris) and one who no longer does (Vera), a Tuesday group at Jubilee, and everybody flagged as the page's gate asks. */
  function world20() {
    fresh();
    CAST.idris ??= session("idris", "committee", true, "Idris Calloway");
    CAST.vera ??= session("vera", "committee", false, "Vera Lund");
    world.db.seed("users/idris", userDoc(CAST.idris));
    world.db.seed("users/vera", userDoc(CAST.vera));
    const term = read(`admissionRounds/${TERM}`);
    world.db.poke(`admissionRounds/${TERM}`, { programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], coLeadUids: ["idris", "vera"] } } });
    for (const uid of ["tess", "lloyd", "idris", "vera"]) world.db.poke(`users/${uid}`, { admissionsReviewer: true });
    world.db.seed(`courseGroups/${GROUP_TUE}`, groupDoc({
      runId: SPRING, facilitatorUids: [], name: "Group Nine", campus: "jubilee",
      session: { weekday: 2, startTimeLocal: "18:00", durationMinutes: 90, location: "", meetingUrl: null, notes: "" },
    }));
  }

  /** The page drawn as `who`: its HTML and its words. */
  async function drawPage(who, uid) {
    const Page = (await loadTs(PAGE)).default;
    world.user = sessionOf(who);
    const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ roundId: TERM, programmeId: INTAKE, uid }) }));
    return { html, text: html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ") };
  }

  /** The collections a read as `who` asked for, in order. */
  async function collectionsAskedBy(who, uid) {
    const asked = [];
    const real = world.db.collection;
    world.db.collection = (name) => {
      asked.push(name);
      return real(name);
    };
    try {
      assert.equal((await look(who, uid)).status, 200, who);
    } finally {
      world.db.collection = real;
    }
    return asked;
  }

  test("the route answers a reviewer what they study and Done this course, and nothing of where or when; an admin, the lead and a co-lead who stands all three, as before", async () => {
    world20();
    const asReviewer = await look("lloyd", "pia");
    assert.equal(asReviewer.status, 200);
    assert.deepEqual(asReviewer.body.application.about, { studying: STUDYING, done: false });
    const whole = JSON.stringify(asReviewer.body);
    for (const words of WHERE_AND_WHEN) assert.ok(!whole.includes(words), `a reviewer's answer carries "${words}"`);
    for (const key of KEYS) assert.ok(!whole.includes(`"${key}"`), `a reviewer's answer has the key ${key}`);
    assert.equal(asReviewer.body.application.answers.length, 2, "their answers are read");
    // Quinn saved no week: a reviewer is not told even that.
    assert.deepEqual((await look("lloyd", "quinn")).body.application.about, { studying: STUDYING, done: false });

    const full = { studying: STUDYING, done: false, mainCampus: "Jubilee", free: ["Tue, 5pm to 9pm"], canMake: "Can make Group Nine" };
    for (const who of ["zach", "tess", "idris"]) {
      const res = await look(who, "pia");
      assert.equal(res.status, 200, who);
      assert.deepEqual(res.body.application.about, full, who);
      assert.deepEqual(Object.keys(res.body.application.about), ["studying", "done", ...KEYS], `${who}: the keys in the order they were`);
    }
    const none = (await look("tess", "quinn")).body.application.about;
    assert.deepEqual([none.mainCampus, none.free, none.canMake], ["No availability given", ["No availability given"], "Can make 0 of 1 group"]);
    assert.equal((await look("vera", "pia")).status, 404, "a co-lead whose standing has ended reads nothing, as the gate has it");
  });

  test("a reviewer's read makes neither the read of the person's week nor of the run's groups; a decider's makes both", async () => {
    world20();
    const reviewer = await collectionsAskedBy("lloyd", "pia");
    assert.ok(!reviewer.includes("availability"), "a reviewer's read reads the person's week");
    assert.ok(!reviewer.includes("courseGroups"), "a reviewer's read reads the run's groups");
    for (const who of ["tess", "zach", "idris"]) {
      const decider = await collectionsAskedBy(who, "pia");
      assert.ok(decider.includes("availability") && decider.includes("courseGroups"), `${who}: ${decider.join(", ")}`);
    }
  });

  test("the drawn page: a reviewer reads Studying, Done this course and the answers, and no row of where or when; an admin and both leads read every row", async () => {
    world20();
    const reviewer = await drawPage("lloyd", "pia");
    for (const words of [D.ABOUT_THEM, D.STUDYING, STUDYING, D.DONE_THIS_COURSE, D.THEIR_ANSWERS, "Answer from pia."]) {
      assert.ok(reviewer.text.includes(words), `a reviewer's page lacks "${words}"`);
    }
    for (const words of WHERE_AND_WHEN) assert.ok(!reviewer.html.includes(words), `a reviewer's page draws "${words}"`);
    for (const who of ["zach", "tess", "idris"]) {
      const page = await drawPage(who, "pia");
      for (const words of [D.STUDYING, STUDYING, D.DONE_THIS_COURSE, D.MAIN_CAMPUS, "Jubilee", D.WHEN_THEYRE_FREE, "Tue, 5pm to 9pm", "Can make Group Nine"]) {
        assert.ok(page.text.includes(words), `${who}'s page lacks "${words}"`);
      }
    }
  });

  test("somebody who reviews this intake and stands as its lead reads all three; the lead of another course who reviews this one reads none", async () => {
    world20();
    const term = read(`admissionRounds/${TERM}`);
    const entry = term.programmes[INTAKE];
    // Idris, a co-lead who stands, also reviews it; Nadia, who leads the term's other intake, reviews this one.
    world.db.poke(`admissionRounds/${TERM}`, { programmes: { ...term.programmes, [INTAKE]: { ...entry, reviewerUids: [...(entry.reviewerUids ?? []), "idris", "nadia"] } } });
    world.db.poke("users/nadia", { admissionsReviewer: true });
    assert.equal(read(`admissionRounds/${TERM}`).programmes[INTAKE_TWO].leadUid, "nadia", "the world's other intake is not Nadia's");

    // The lead's role is asked of this intake before the reviewer's, so both at once is a lead's read.
    const both = await look("idris", "pia");
    assert.equal(both.status, 200);
    assert.deepEqual(both.body.application.about, { studying: STUDYING, done: false, mainCampus: "Jubilee", free: ["Tue, 5pm to 9pm"], canMake: "Can make Group Nine" });
    const bothReads = await collectionsAskedBy("idris", "pia");
    assert.ok(bothReads.includes("availability") && bothReads.includes("courseGroups"), bothReads.join(", "));
    const bothPage = await drawPage("idris", "pia");
    for (const words of [D.MAIN_CAMPUS, "Jubilee", D.WHEN_THEYRE_FREE, "Tue, 5pm to 9pm", "Can make Group Nine"]) assert.ok(bothPage.text.includes(words), `"${words}"`);

    // Leading another course is asked of that course's entry alone: here Nadia is a reviewer, and reads none of the three.
    const other = await look("nadia", "pia");
    assert.equal(other.status, 200);
    assert.deepEqual(other.body.application.about, { studying: STUDYING, done: false });
    const whole = JSON.stringify(other.body);
    for (const words of WHERE_AND_WHEN) assert.ok(!whole.includes(words), `the other course's lead's answer carries "${words}"`);
    for (const key of KEYS) assert.ok(!whole.includes(`"${key}"`), `the other course's lead's answer has the key ${key}`);
    const otherReads = await collectionsAskedBy("nadia", "pia");
    assert.ok(!otherReads.includes("availability") && !otherReads.includes("courseGroups"), otherReads.join(", "));
    const otherPage = await drawPage("nadia", "pia");
    assert.ok(otherPage.text.includes(STUDYING), otherPage.text);
    for (const words of WHERE_AND_WHEN) assert.ok(!otherPage.html.includes(words), `the other course's lead's page draws "${words}"`);
  });
});
