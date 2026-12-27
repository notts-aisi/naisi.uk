/**
 * THE WAITING LIST AND AN INTERVIEW WITH A DAY AND A TIME (run via `npm test`).
 *
 * `src/lib/applications/intakes/decide/` and its routes run for real against a
 * small in-memory Firestore holding an intake with sent applications. Every
 * email door records what it is handed and sends nothing. Held here:
 *
 * 1. THE WAITING LIST is decided like any outcome, waits in Ready to send with
 *    its own test, and is sent and emailed. The email says its one
 *    sentence exactly, the decider's own words after it, and nothing the site
 *    writes about places, numbers or chances.
 * 2. IT IS NOT FINAL: a lead decides again (a place, no place), with no
 *    reversal, sent as a further entry. It is never chosen twice in a row,
 *    and is not followed by a hold or a decline.
 * 3. SOMEBODY ON IT HOLDS NO PLACE: not counted against the number set, not on
 *    the course, and free to hold or be offered a place on another course.
 * 4. Every reader asks the same functions: the stage, the list's label, the
 *    panel, and the waiting list's order (earliest put on it first).
 * 5. AN INTERVIEW WITH A DAY, A TIME AND A PLACE OR A LINK is sent at once from
 *    its route, by the intake's lead or an admin only, never on their own
 *    application, a view-as session refused; its email says its
 *    words in London time, across a clock change; with neither a place nor a
 *    link it is refused; one sent the older way, with a booking link, still
 *    reads and is sent again as it was. One still open is changed to a new
 *    day, time or place until they have met: the person's page, the staff
 *    list and the history each say what is true, and the old time is nowhere
 *    the person reads; a double press or two deciders at once email once; its
 *    test sends both of its forms; it is not sent again once its time has gone.
 * 6. An interview may follow the waiting list, and the waiting list an
 *    interview, with no reversal.
 * 7. A decision holds twelve sends: the thirteenth is refused.
 * 8. Six of the seven older kinds' fingerprints are exactly what they were,
 *    so the tests recorded for them stay current. The Accepted email's moved:
 *    it is a place offered before the groups are made now.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const made = makeWorld("__intakeWaitingInterview");
const { world, reset, lib, call, formRoute } = made;

const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const interviewLib = await lib("applications", "intakes", "decide", "interview.ts");
const readLib = await lib("applications", "intakes", "decide", "read.ts");
const resendLib = await lib("applications", "intakes", "decide", "resend.ts");
const stateLib = await lib("applications", "intakes", "decide", "state.ts");
const wordsLib = await lib("applications", "intakes", "decide", "words.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const parseLib = await lib("applications", "intakes", "decide", "parse.ts");
const modelLib = await lib("applications", "intakes", "decide", "model.ts");
const placesLib = await lib("applications", "intakes", "decide", "places.ts");
const outcomeLib = await lib("applications", "intakes", "apply", "outcome.ts");
const ownLib = await lib("applications", "intakes", "apply", "ownOutcome.ts");
const normaliseLib = await lib("applications", "intakes", "apply", "normalise.ts");
const decisionLib = await lib("applications", "intakes", "review", "decision.ts");
const settingsLib = await lib("applications", "intakes", "normalise.ts");
const normaliseSettings = (stored) => settingsLib.normaliseIntakeSettings(`${TERM}__${INTAKE}`, stored);
const stageLib = await lib("applications", "intakes", "review", "stage.ts");
const everybodyLib = await lib("applications", "intakes", "everybody", "model.ts");
const interviewRoute = await formRoute("programmes", "[programmeId]", "decide", "interview");
const panelRoute = await formRoute("programmes", "[programmeId]", "decide", "applications", "[uid]");
const listRoute = await formRoute("programmes", "[programmeId]", "review");
const oneRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]");

for (const [uid, name] of [["cora", "Cora Hale"], ["dina", "Dina Ward"], ["eli", "Eli Moss"]]) CAST[uid] = session(uid, "member", false, name);

const decisionPath = (uid, intakeId = INTAKE) => `intakeDecisions/${TERM}__${intakeId}__${uid}`;
const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward", eli: "Eli Moss" };
const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12) + days * DAY);
const SENTENCE = "We can’t offer you a place yet and have put you on the waiting list.";
const COURSE = "AGI Strategy Fellowship";

const sentApp = (uid, intakeId = INTAKE, extra = {}) => ({
  termId: TERM, intakeId, uid, courseId: null, email: `${uid}@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: "something" } },
  sharedSnapshot: null, sentAt: t(1), afterDeadline: false, createdAt: t(0), updatedAt: t(1), ...extra,
});

const ALL_KINDS = ["accept", "lets-talk", "interview", "another-course", "invitation", "waiting-list", "not-this-time", "reversal", "second-place"];
function testedSettings(intakeId = INTAKE, kinds = ALL_KINDS) {
  const emailTests = {};
  for (const kind of kinds) emailTests[kind] = { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  return { termId: TERM, intakeId, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null };
}

function seed({ kinds = ALL_KINDS, over = {} } = {}) {
  const base = applySeed();
  for (const uid of Object.keys(NAMES)) base[appPath(uid)] = sentApp(uid);
  base[settingsPath(INTAKE)] = testedSettings(INTAKE, kinds);
  for (const uid of ["cora", "dina", "eli"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
  return { ...base, ...over };
}

/** The session a writer is handed: the cast's, or the account as it is stored (the other intake's lead is only in the store). */
const as = (uid) => CAST[uid] ?? made.sessionOf(uid);
const decide = (actor, uid, change, at = t(5)) => storeLib.changeDecision(world.db, as(actor), TERM, INTAKE, uid, change, at);
const send = (actor, uid, at = t(6)) => sendLib.sendDecision(world.db, as(actor), TERM, INTAKE, uid, { message: "" }, at);
const deliver = (actor, uid, sent) => sendLib.deliverSentDecision(world.db, as(actor), TERM, INTAKE, uid, sent.value);
const waitList = (message = "") => ({ kind: "decide", outcome: "waiting-list", message, suggestedIntakeId: null });
const accept = { kind: "decide", outcome: "accept", message: "", suggestedIntakeId: null };
const notThis = { kind: "decide", outcome: "not-this-time", message: "", suggestedIntakeId: null };
const decline = { kind: "decide", outcome: "decline", message: "", suggestedIntakeId: null };

/** An interview a fortnight after the decisions, in person, unless said otherwise. */
const MEETS_AT = new Date("2027-01-26T15:00:00Z");
const PLACE = "Room B12, the library";
const LINK = "https://meet.example.org/abc-defg-hij";
const meeting = (over = {}) => ({ at: MEETS_AT, mode: "in-person", place: PLACE, link: "", ...over });
const invite = (actor, uid, over = {}, at = t(6), seen = null) =>
  interviewLib.inviteToInterview(world.db, as(actor), TERM, INTAKE, { uid, message: "Come and talk to us.", meeting: meeting(over), seen }, at);

/** Every sentence of an email, as the person reads it, with its tags gone. */
const textOf = (mail) =>
  renderToStaticMarkup(mail.react)
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x27;|&#39;/g, "’")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

/** Words the site never writes about a waiting list: places, numbers, chances, being full, a position. */
const NO_CAPACITY = /capacit|\bfull\b|\bplaces\b|\bspaces?\b|\bnumbers?\b|\bchances?\b|\blikely\b|\bposition\b|\bqueue\b|\branked?\b|\d/i;

describe("1. the waiting list is decided, waits in Ready to send with its own test, and is sent", () => {
  test("a lead decides it with their own words, and nothing is emailed or written to the person until it is sent", async () => {
    reset(seed());
    const before = structuredClone(world.db.read(appPath("bea")));
    assert.equal((await decide("tess", "bea", waitList("We will know more after the first week."))).ok, true);
    assert.deepEqual(world.db.read(appPath("bea")), before);
    assert.equal(world.mail.length, 0);
    const ready = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value;
    const row = ready.ready.find((each) => each.uid === "bea");
    assert.deepEqual([row.outcome, row.kind, row.kindLabel, row.pill, row.outcomeLabel, row.tested], ["waiting-list", "waiting-list", "Waiting list", "Waiting list", "Waiting list", true]);
    assert.ok(ready.tests.some((each) => each.kind === "waiting-list" && each.label === "Waiting list" && each.waiting === 1));
  });

  test("its test must be current before it can go, as every outcome's must", async () => {
    reset(seed({ kinds: ["accept"] }));
    await decide("tess", "bea", waitList());
    const refused = await send("tess", "bea");
    assert.deepEqual([refused.ok, refused.status], [false, 409]);
    assert.equal(refused.error, "Send yourself the Waiting list test first. Each kind of email needs one test to yourself per intake.");
    assert.equal(world.db.read(appPath("bea")).result, undefined);
  });

  test("sent: the result and the decision together, and one email with exactly its sentences and the decider's words", async () => {
    reset(seed());
    await decide("tess", "bea", waitList("We will know more after the first week."));
    const sent = await send("tess", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.deepEqual([sent.value.kind, sent.value.secondPlace, sent.value.handedOver], ["waiting-list", false, false]);
    const result = world.db.read(appPath("bea")).result;
    assert.deepEqual([result.outcome, result.message, result.bookingLink], ["waiting-list", "We will know more after the first week.", null]);
    assert.equal("meeting" in result, false, "nothing of an interview is written for the waiting list");
    assert.deepEqual(world.db.read(decisionPath("bea")).sent.map((each) => each.outcome), ["waiting-list"]);
    assert.equal(world.db.read(`courseApplications/${RUN.agiSpring}__bea`), undefined, "nobody is handed onto the run");
    assert.equal((await deliver("tess", "bea", sent)).emailed, true);
    assert.equal(world.mail.length, 1);
    const mail = world.mail[0];
    assert.equal(mail.to, "bea@example.com");
    assert.equal(mail.subject, `Your application to ${COURSE}`);
    const lines = wordsLib.outcomeLines("waiting-list", { ...wordsLib.OUTCOME_SAMPLE, course: COURSE, firstName: "Bea", message: "We will know more after the first week." });
    assert.deepEqual(
      [lines.greeting, lines.received, ...lines.paragraphs, lines.signOff],
      [
        "Hi Bea,",
        `Thank you for applying. ${SENTENCE}`,
        "We will know more after the first week.",
        "If we can offer you one, we’ll email you. You don’t need to do anything.",
        "If you no longer want a place, reply to this email and tell us.",
        "NAISI",
      ],
    );
    assert.equal(lines.button, null, "no button");
    const said = textOf(mail);
    for (const sentence of ["Hi Bea,", `Thank you for applying. ${SENTENCE}`, "We will know more after the first week.", "If we can offer you one, we’ll email you. You don’t need to do anything.", "If you no longer want a place, reply to this email and tell us.", "NAISI"]) {
      assert.ok(said.includes(sentence), sentence);
    }
    assert.ok(said.indexOf(SENTENCE) < said.indexOf("We will know more"), "the decider's words follow the waiting list's sentence");
  });

  test("the site adds nothing about places, numbers or chances: every sentence it writes, with no words of the decider's", () => {
    const lines = wordsLib.outcomeLines("waiting-list", { ...wordsLib.OUTCOME_SAMPLE, course: COURSE, firstName: "Bea", message: "" });
    const site = [lines.subject.replace(COURSE, ""), lines.greeting, lines.received, ...lines.paragraphs, lines.signOff];
    assert.equal(site.length, 6, "exactly its lines and no more");
    for (const sentence of site) assert.doesNotMatch(sentence, NO_CAPACITY, sentence);
  });

  test("with no words of the decider's, nothing is left where they would go", () => {
    const lines = wordsLib.outcomeLines("waiting-list", { ...wordsLib.OUTCOME_SAMPLE, course: COURSE, firstName: "", message: "   " });
    assert.equal(lines.greeting, "Hi there,");
    assert.deepEqual(lines.paragraphs, ["If we can offer you one, we’ll email you. You don’t need to do anything.", "If you no longer want a place, reply to this email and tell us."]);
  });
});

describe("2. the waiting list is not final", () => {
  async function onTheList(uid = "bea") {
    await decide("tess", uid, waitList());
    const sent = await send("tess", uid);
    assert.equal(sent.ok, true, JSON.stringify(sent));
    return sent;
  }

  test("a lead offers a place next, with no reversal and no admin: a further entry, and the place is handed over", async () => {
    reset(seed());
    await onTheList();
    assert.equal((await decide("tess", "bea", accept, t(7))).ok, true);
    const offered = await send("tess", "bea", t(8));
    assert.equal(offered.ok, true, JSON.stringify(offered));
    assert.deepEqual(world.db.read(decisionPath("bea")).sent.map((each) => each.outcome), ["waiting-list", "accept"]);
    assert.equal(world.db.read(decisionPath("bea")).reversals.length, 0, "no reversal");
    assert.equal(world.db.read(appPath("bea")).result.outcome, "accept");
    assert.equal(offered.value.handedOver, true);
    // Final now: nothing more is decided here.
    assert.equal((await decide("tess", "bea", notThis, t(9))).status, 409);
  });

  test("or tells them there is no place, again with no reversal", async () => {
    reset(seed());
    await onTheList();
    assert.equal((await decide("tess", "bea", notThis, t(7))).ok, true);
    assert.equal((await send("tess", "bea", t(8))).ok, true);
    assert.deepEqual(world.db.read(decisionPath("bea")).sent.map((each) => each.outcome), ["waiting-list", "not-this-time"]);
    assert.equal(world.db.read(appPath("bea")).result.outcome, "not-this-time");
  });

  test("an admin may decide it again as well", async () => {
    reset(seed());
    await onTheList();
    assert.equal((await decide("zach", "bea", accept, t(7))).ok, true);
    assert.equal((await send("zach", "bea", t(8))).ok, true);
  });

  test("it is not chosen twice, nor followed by a hold or a decline; a clear goes back to the waiting list", async () => {
    reset(seed());
    await onTheList();
    const again = await decide("tess", "bea", waitList(), t(7));
    assert.deepEqual([again.status, again.error], [409, modelLib.ON_THE_WAITING_LIST_ALREADY]);
    assert.equal((await decide("tess", "bea", decline, t(7))).status, 409);
    assert.equal((await decide("tess", "bea", { kind: "hold", reason: "Later", lookAgainOn: null }, t(7))).status, 409);
    assert.equal((await decide("tess", "bea", { kind: "met", notes: "x" }, t(7))).status, 409, "no interview to tick");
    await decide("tess", "bea", accept, t(7));
    const cleared = await decide("tess", "bea", { kind: "clear" }, t(7));
    assert.deepEqual(cleared.value, { outcome: "waiting-list", onHold: false });
    assert.equal((await send("tess", "bea", t(8))).status, 409, "nothing is waiting to be sent");
  });

  test("nobody but a decider of this intake decides it again, and never on their own", async () => {
    reset(seed());
    await onTheList();
    for (const who of ["lloyd", "nadia", "yusuf", "nobody", "bea"]) {
      assert.deepEqual([(await decide(who, "bea", accept, t(7))).status], [404], who);
    }
  });
});

describe("3. somebody on the waiting list holds no place", () => {
  const holdsOn = (uid) => normaliseLib.normaliseIntakeApplication(appPath(uid).split("/")[1], world.db.read(appPath(uid)));

  test("not a place, not counted against the number set, and not on the course", async () => {
    reset(seed());
    await decide("tess", "bea", waitList());
    await send("tess", "bea");
    const app = holdsOn("bea");
    assert.equal(stateLib.holdsAPlace(app), false);
    assert.deepEqual(placesLib.countPlaces(3, [app], { termId: TERM, intakeId: INTAKE }), { places: 3, held: 0, coming: 0 });
    assert.equal((await placesLib.readIntakePlaces(world.db, TERM, INTAKE)).held, 0);
    assert.equal(everybodyLib.intakeSentPlace(app), null, "the People source reads no place");
  });

  test("a lead sends it to somebody who holds a place on another course: it is no second place", async () => {
    const holder = { ...sentApp("bea", INTAKE_TWO), result: { outcome: "accept", sentAt: t(2), message: "", bookingLink: null, suggestedIntake: null } };
    reset(seed({ over: { [appPath("bea", INTAKE_TWO)]: holder } }));
    await decide("tess", "bea", waitList());
    const sent = await send("tess", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(sent.value.secondPlace, false);
  });

  test("and a place on another course of the term is offered to them as a first place, by that course's lead", async () => {
    reset(seed({ over: { [appPath("bea", INTAKE_TWO)]: sentApp("bea", INTAKE_TWO), [settingsPath(INTAKE_TWO)]: testedSettings(INTAKE_TWO) } }));
    await decide("tess", "bea", waitList());
    await send("tess", "bea");
    assert.equal((await storeLib.changeDecision(world.db, as("nadia"), TERM, INTAKE_TWO, "bea", accept, t(7))).ok, true);
    const panel = await readLib.readDecisionPanel(world.db, as("nadia"), TERM, INTAKE_TWO, "bea");
    assert.equal(panel.value.secondPlace, false);
    const row = (await readLib.readReadyToSend(world.db, as("nadia"), TERM, INTAKE_TWO)).value.ready.find((each) => each.uid === "bea");
    assert.deepEqual([row.secondPlace, row.mayPress], [false, true]);
  });
});

describe("4. every reader asks the same functions", () => {
  test("the stage is Decision sent, the list says Waiting list, and a decision after it is Ready to send again", async () => {
    reset(seed());
    await decide("tess", "bea", waitList());
    await send("tess", "bea");
    const list = async () => (await call("tess", listRoute.GET, { roundId: TERM, programmeId: INTAKE }, { query: "?view=all" })).body.view.rows.find((each) => each.uid === "bea");
    let row = await list();
    assert.deepEqual([row.stage, row.decision.label, row.decision.tone], ["decision-sent", "Waiting list", "warn"]);
    // Its Stage says the outcome's own words, as its Decision pill does: "Decision sent" is for a final one.
    assert.equal(row.stageLabel, "Waiting list");
    await decide("tess", "bea", accept, t(7));
    row = await list();
    assert.deepEqual([row.stage, row.decision.label], ["ready-to-send", "Ready to send · Accept"]);
    const ready = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value;
    assert.deepEqual(ready.ready.map((each) => each.uid), ["bea"]);
    assert.deepEqual(ready.interviews, [], "the waiting list is not an interview");
    // Sent, the place is final: "Decision sent".
    await send("tess", "bea", t(8));
    row = await list();
    assert.deepEqual([row.stage, row.stageLabel], ["decision-sent", "Decision sent"]);
  });

  test("the panel says the waiting list is open, since when, and offers an interview", async () => {
    reset(seed());
    await decide("tess", "bea", waitList());
    await send("tess", "bea");
    const panel = (await readLib.readDecisionPanel(world.db, as("tess"), TERM, INTAKE, "bea")).value;
    assert.deepEqual([panel.state, panel.outcome, panel.waitingListOn, panel.mayInvite, panel.meeting], ["waiting-list", "waiting-list", "18 Jan 2027", true, null]);
    assert.match(panel.sentLine, /^Waiting list, /);
  });

  test("the waiting list's order is when each was put on it, earliest first, and only who is on it now", () => {
    const sent = (outcome, at) => ({ at, byUid: "tess", outcome });
    const decision = (sends, outcome = sends.at(-1)?.outcome ?? null) => ({ wasSent: sends.length > 0, unreadable: false, outcome, hold: null, sent: sends });
    const rows = [
      { uid: "late", decision: decision([sent("waiting-list", t(9))]) },
      { uid: "early", decision: decision([sent("waiting-list", t(3))]) },
      { uid: "interviewed", decision: decision([sent("interview", t(2))]) },
      { uid: "nothing", decision: null },
      { uid: "offered-after", decision: decision([sent("waiting-list", t(1)), sent("accept", t(4))]) },
      // A place chosen and not sent yet: still on the list until it goes.
      { uid: "waiting-to-send", decision: decision([sent("waiting-list", t(5))], "accept") },
      // Put on it again after an interview: on it from the later send.
      { uid: "again", decision: decision([sent("waiting-list", t(0)), sent("interview", t(2)), sent("waiting-list", t(7))]) },
      { uid: "same-time-b", decision: decision([sent("waiting-list", t(6))]) },
      { uid: "same-time-a", decision: decision([sent("waiting-list", t(6))]) },
      { uid: "no-time", decision: decision([sent("waiting-list", null)]) },
    ];
    assert.deepEqual(stateLib.waitingListOrder(rows).map((row) => row.uid), ["early", "waiting-to-send", "same-time-a", "same-time-b", "again", "late", "no-time"]);
    assert.equal(stateLib.onWaitingListSince(rows[6].decision).getTime(), t(7).getTime());
    assert.equal(stateLib.onWaitingListSince(rows[4].decision), null);
    assert.deepEqual(stateLib.waitingListOrder([]), []);
  });

  test("not final and open: the state functions agree", () => {
    const read = (stored) => decisionLib.normaliseIntakeDecision(`${TERM}__${INTAKE}__bea`, stored);
    const onList = read({ outcome: "waiting-list", sentAt: t(6), sentByUid: "tess", sent: [{ at: t(6), byUid: "tess", outcome: "waiting-list" }] });
    assert.deepEqual([stateLib.finalWasSent(onList), stateLib.openAfterSend(onList), stateLib.waitingListIsOpen(onList), stateLib.interviewIsOpen(onList)], [false, true, true, false]);
    const unknown = read({ outcome: "accept", sentAt: t(6), sent: [{ at: t(6), byUid: "tess", outcome: "promoted" }] });
    assert.deepEqual([stateLib.finalWasSent(unknown), stateLib.openAfterSend(unknown)], [true, false], "an outcome this build cannot read is final");
    assert.equal(stageLib.stageOf({ applicationStage: "sent", reviewsSubmitted: 0, decision: { outcome: "waiting-list", hold: null, wasSent: true, unreadable: false, pendingSend: false } }), "decision-sent");
  });

  test("the person's own record reads the waiting list back, with nothing to answer", () => {
    const result = outcomeLib.readResult({ outcome: "waiting-list", sentAt: t(6), message: "Words.", bookingLink: null, suggestedIntake: null });
    assert.deepEqual([result.outcome, result.message, result.meeting], ["waiting-list", "Words.", null]);
  });
});

describe("5. an interview with a day, a time and a place or a link", () => {
  test("in person: sent at once, the decision and the result together, one email in its words, in London time", async () => {
    reset(seed());
    world.db.seed("users/tess", { ...world.db.read("users/tess"), profile: { ...(world.db.read("users/tess")?.profile ?? {}), preferredName: "Tessa" } });
    const done = await invite("tess", "bea");
    assert.equal(done.ok, true, JSON.stringify(done));
    const decision = world.db.read(decisionPath("bea"));
    assert.deepEqual([decision.outcome, decision.sentByUid, decision.message, decision.bookingLink], ["interview", "tess", "Come and talk to us.", ""]);
    assert.deepEqual(decision.sent.map((each) => each.outcome), ["interview"]);
    assert.deepEqual(decision.meeting, { at: MEETS_AT, mode: "in-person", place: PLACE, link: "", byUid: "tess" });
    assert.equal(decision.interview.metAt, null);
    const result = world.db.read(appPath("bea")).result;
    assert.deepEqual(result, { outcome: "interview", sentAt: t(6), message: "Come and talk to us.", bookingLink: null, suggestedIntake: null, meeting: { at: MEETS_AT, mode: "in-person", place: PLACE, link: "" } });
    assert.equal(world.mail.length, 0, "the email goes after the commit");
    assert.equal((await deliver("tess", "bea", done)).emailed, true);
    assert.equal(world.mail[0].subject, `Can we meet? ${COURSE}`);
    const said = textOf(world.mail[0]);
    for (const sentence of [
      "Hi Bea,",
      "Thank you for applying. We’d like to talk to you before we decide:",
      "Tue 26 Jan, 3pm",
      "In person",
      PLACE,
      "Come and talk to us.",
      "Tessa",
      "If you can’t make it, reply to this email and we’ll find another time.",
      "NAISI",
    ]) {
      assert.ok(said.includes(sentence), sentence);
    }
    assert.ok(renderToStaticMarkup(world.mail[0].react).includes("<strong>If you can’t make it, reply to this email</strong>"), "its first words in bold");
    assert.doesNotMatch(said, /Book a time/, "no button");
    // Ready to send never had it: it is not waiting there, and it is listed as an interview.
    const ready = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value;
    assert.deepEqual(ready.ready, []);
    assert.deepEqual(ready.interviews.map((row) => [row.uid, row.when, row.metOn]), [["bea", "Tue 26 Jan, 3pm", null]]);
    // The deciders' list reads "Interview" until it is decided, and "Interview done" once they have met.
    const listed = async () => (await call("tess", listRoute.GET, { roundId: TERM, programmeId: INTAKE }, { query: "?view=all" })).body.view.rows.find((each) => each.uid === "bea");
    let row = await listed();
    assert.deepEqual([row.stage, row.decision.label, row.stageLabel], ["decision-sent", "Interview", "Interview"]);
    await decide("tess", "bea", { kind: "met", notes: "Good." }, t(8));
    row = await listed();
    assert.deepEqual([row.stage, row.decision.label, row.stageLabel], ["decision-sent", "Interview done", "Interview done"]);
    await decide("tess", "bea", accept, t(8));
    row = await listed();
    assert.deepEqual([row.stage, row.decision.label], ["ready-to-send", "Ready to send · Accept"]);
  });

  test("an interview still open is changed: the page, the staff list and the history say what is true, and the old time is nowhere the person reads", async () => {
    reset(seed());
    const first = await invite("tess", "bea");
    assert.equal((await deliver("tess", "bea", first)).emailed, true);
    const NEW_AT = new Date("2027-01-28T10:30:00Z");
    const NEW_PLACE = "The seminar room by the cafe";
    const changed = await invite("zach", "bea", { at: NEW_AT, place: NEW_PLACE }, t(7), 1);
    assert.equal(changed.ok, true, JSON.stringify(changed));
    assert.equal(changed.value.moved, true);
    assert.equal((await deliver("zach", "bea", changed)).emailed, true);
    // The person's record holds the new one only.
    const result = world.db.read(appPath("bea")).result;
    assert.deepEqual(result.meeting, { at: NEW_AT, mode: "in-person", place: NEW_PLACE, link: "" });
    // The history keeps both, each with who sent it and when, and the change says it was one.
    const decision = world.db.read(decisionPath("bea"));
    assert.deepEqual(
      decision.sent.map((each) => [each.outcome, each.byUid, each.at.getTime(), each.meeting.at.getTime(), each.meeting.place, each.moved === true]),
      [
        ["interview", "tess", t(6).getTime(), MEETS_AT.getTime(), PLACE, false],
        ["interview", "zach", t(7).getTime(), NEW_AT.getTime(), NEW_PLACE, true],
      ],
    );
    assert.deepEqual(decision.meeting, { at: NEW_AT, mode: "in-person", place: NEW_PLACE, link: "", byUid: "zach" });
    assert.equal(decision.interview.invitedAt.getTime(), t(6).getTime(), "they were first invited when they were first invited");
    assert.equal(decision.reversals.length, 0);
    // The staff list and the panel say the new one.
    const ready = (await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value;
    assert.deepEqual(ready.interviews.map((row) => [row.uid, row.when]), [["bea", "Thu 28 Jan, 10:30am"]]);
    const panel = (await readLib.readDecisionPanel(world.db, as("tess"), TERM, INTAKE, "bea")).value;
    assert.deepEqual([panel.meeting.when, panel.meeting.day, panel.meeting.time, panel.meeting.place, panel.sends, panel.mayInvite, panel.lastEmailWent], ["Thu 28 Jan, 10:30am", "2027-01-28", "10:30", NEW_PLACE, 2, true, true]);
    // The second email says it is a new time, and carries the new one alone.
    const said = textOf(world.mail[1]);
    assert.ok(said.includes("We’ve found a new time for our conversation:"), said);
    assert.ok(said.includes("Thu 28 Jan, 10:30am") && said.includes(NEW_PLACE));
    assert.ok(!said.includes("Tue 26 Jan") && !said.includes(PLACE), "the old time is not in the new email");
    assert.ok(!said.includes("Thank you for applying."), "its first sentence is the new time's");
    // The person's page says the new one and nothing of the old.
    const app = normaliseLib.normaliseIntakeApplication(`${TERM}__${INTAKE}__bea`, world.db.read(appPath("bea")));
    const card = await ownLib.readOutcomeCard(world.db, app, COURSE, null, t(8));
    assert.deepEqual(card.meeting, { when: "Thu 28 Jan, 10:30am", mode: "in-person", place: NEW_PLACE, link: null });
    assert.ok(!JSON.stringify(card).includes("Tue 26 Jan") && !JSON.stringify(card).includes(PLACE));
    // A later outcome keeps the history of every time given.
    await decide("tess", "bea", { kind: "met", notes: "Good." }, t(9));
    await decide("tess", "bea", accept, t(9));
    assert.equal((await send("tess", "bea", t(10))).ok, true);
    assert.deepEqual(world.db.read(decisionPath("bea")).sent.map((each) => each.meeting?.place ?? null), [PLACE, NEW_PLACE, null]);
  });

  test("a double press or two deciders at once email once", async () => {
    reset(seed());
    // Two first invitations from screens that both saw nothing sent: the second is refused.
    const one = await invite("tess", "bea", {}, t(6), 0);
    const two = await invite("zach", "bea", { at: new Date("2027-01-27T15:00:00Z") }, t(6), 0);
    assert.equal(one.ok, true);
    assert.deepEqual([two.status, two.error], [409, modelLib.INTERVIEW_CHANGED_SINCE]);
    // The same change pressed twice: the second press saw one send, and there are two now.
    const change = await invite("tess", "bea", { at: new Date("2027-01-29T15:00:00Z") }, t(7), 1);
    const twice = await invite("tess", "bea", { at: new Date("2027-01-29T15:00:00Z") }, t(7), 1);
    assert.equal(change.ok, true);
    assert.deepEqual([twice.status, twice.error], [409, modelLib.INTERVIEW_CHANGED_SINCE]);
    for (const done of [one, change]) await deliver("tess", "bea", done);
    assert.equal(world.mail.length, 2, "one email a press that went");
    assert.equal(world.db.read(decisionPath("bea")).sent.length, 2);
  });

  test("its test sends both of its forms to the tester, and is recorded only when both went", async () => {
    const testRoute = await formRoute("programmes", "[programmeId]", "decide", "test");
    reset(seed({ kinds: ["accept"] }));
    const done = await call("tess", testRoute.POST, { roundId: TERM, programmeId: INTAKE }, { body: { kind: "interview" } });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(world.mail.length, 2);
    const [inPerson, moved] = world.mail.map(textOf);
    assert.ok(inPerson.includes("Thank you for applying. We’d like to talk to you before we decide:") && inPerson.includes("In person"), inPerson);
    assert.ok(moved.includes("We’ve found a new time for our conversation:") && moved.includes("Remote") && moved.includes("https://example.org/meet"), moved);
    assert.ok(world.mail.every((mail) => mail.subject.startsWith("[Test] ")));
    assert.equal(testLib.outcomeTestIsCurrent("interview", normaliseSettings(world.db.read(settingsPath(INTAKE)))), true);
    // When the second does not go, nothing is recorded.
    reset(seed({ kinds: ["accept"] }));
    let n = 0;
    world.mailFate = () => (n++ === 0 ? "sent" : "suppressed");
    const half = await call("tess", testRoute.POST, { roundId: TERM, programmeId: INTAKE }, { body: { kind: "interview" } });
    assert.equal(half.status, 409);
    assert.equal(world.db.read(settingsPath(INTAKE)).emailTests.interview, undefined);
  });

  test("remote: the Meet link instead of the place, as a link the site's rule opens", async () => {
    reset(seed());
    const done = await invite("zach", "ines", { mode: "remote", place: "", link: LINK });
    assert.equal(done.ok, true, JSON.stringify(done));
    await deliver("zach", "ines", done);
    const html = renderToStaticMarkup(world.mail[0].react);
    assert.ok(html.includes(`href="${LINK}"`));
    assert.ok(textOf(world.mail[0]).includes("Remote"));
    assert.equal(world.db.read(appPath("ines")).result.meeting.link, LINK);
  });

  test("its email needs its own test, as every outcome's does", async () => {
    reset(seed({ kinds: ["accept", "lets-talk"] }));
    const refused = await invite("tess", "bea");
    assert.deepEqual([refused.status, refused.error], [409, "Send yourself the Interview test first. Each kind of email needs one test to yourself per intake."]);
    assert.equal(world.db.read(decisionPath("bea")), undefined);
    assert.equal(world.db.read(appPath("bea")).result, undefined);
  });

  test("a time that has passed is refused; the same again, or a change once they have met, is refused; a final outcome closes it", async () => {
    reset(seed());
    const past = await invite("tess", "bea", { at: t(5) }, t(6));
    assert.deepEqual([past.status, past.error], [400, modelLib.INTERVIEW_HAS_PASSED]);
    assert.equal((await invite("tess", "bea")).ok, true);
    const again = await invite("tess", "bea", {}, t(7));
    assert.deepEqual([again.status, again.error], [409, modelLib.INTERVIEW_SAME_AS_BEFORE]);
    const changedToPast = await invite("tess", "bea", { at: t(6) }, t(7));
    assert.deepEqual([changedToPast.status, changedToPast.error], [400, modelLib.INTERVIEW_HAS_PASSED], "a change is held to every check a first invitation is");
    await decide("tess", "bea", { kind: "met", notes: "Good." }, t(8));
    assert.equal((await readLib.readDecisionPanel(world.db, as("tess"), TERM, INTAKE, "bea")).value.mayInvite, false, "once met, the panel offers no change");
    const afterMet = await invite("tess", "bea", { at: new Date("2027-01-28T15:00:00Z") }, t(8));
    assert.deepEqual([afterMet.status, afterMet.error], [409, modelLib.INTERVIEW_MET_ALREADY]);
    await decide("tess", "bea", accept, t(8));
    await send("tess", "bea", t(9));
    assert.equal((await invite("tess", "bea", {}, t(10))).status, 409, "after a final outcome nothing more is sent");
  });

  test("it replaces whatever was decided and waiting, and takes it off hold", async () => {
    reset(seed());
    await decide("tess", "bea", accept);
    await decide("tess", "ines", { kind: "hold", reason: "Later", lookAgainOn: null });
    assert.equal((await invite("tess", "bea")).ok, true);
    assert.equal((await invite("tess", "ines")).ok, true);
    assert.equal(world.db.read(decisionPath("ines")).hold, null);
    assert.deepEqual((await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE)).value.ready, []);
  });

  test("the door: a day, a time, a place or a link, and a line; neither a place nor a link is refused", () => {
    const body = (over = {}) => ({ uid: "bea", mode: "in-person", day: "2027-02-10", time: "17:30", place: PLACE, link: "", message: "Hello.", ...over });
    const ok = parseLib.parseInterviewInvite(body());
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.value.meeting, { at: new Date("2027-02-10T17:30:00Z"), mode: "in-person", place: PLACE, link: "" });
    assert.equal(parseLib.parseInterviewInvite(body({ link: LINK })).value.meeting.link, "", "a link sent with an in person meeting is dropped");
    assert.equal(parseLib.parseInterviewInvite(body({ mode: "remote", place: PLACE, link: LINK })).value.meeting.place, "", "a place sent with a remote one is dropped");
    for (const [over, error] of [
      [{ place: "" }, modelLib.SAY_WHERE],
      [{ place: "   " }, modelLib.SAY_WHERE],
      [{ mode: "remote", place: "", link: "" }, modelLib.MEET_LINK_NOT_OPENABLE],
      [{ mode: "remote", link: "http://meet.example.org/abc" }, modelLib.MEET_LINK_NOT_OPENABLE],
      [{ mode: "remote", link: "meet.example.org/abc" }, modelLib.MEET_LINK_NOT_OPENABLE],
      [{ mode: "remote", link: "https://localhost/abc" }, modelLib.MEET_LINK_NOT_OPENABLE],
      [{ day: "" }, modelLib.CHOOSE_THE_DAY],
      [{ day: "2027-02-30" }, modelLib.CHOOSE_THE_DAY],
      [{ time: "" }, modelLib.CHOOSE_THE_TIME],
      [{ time: "25:00" }, modelLib.CHOOSE_THE_TIME],
      [{ time: "5pm" }, modelLib.CHOOSE_THE_TIME],
      [{ message: "  " }, modelLib.NEEDS_YOUR_MESSAGE],
    ]) {
      const refused = parseLib.parseInterviewInvite(body(over));
      assert.deepEqual([refused.ok, refused.error], [false, error], JSON.stringify(over));
    }
    for (const bad of [null, "x", {}, body({ uid: "" }), body({ mode: "online" }), body({ mode: undefined }), body({ place: 7 }), body({ message: {} })]) {
      assert.equal(parseLib.parseInterviewInvite(bad).ok, false, JSON.stringify(bad));
    }
    assert.equal(parseLib.parseInterviewInvite(body({ place: "x".repeat(400) })).value.meeting.place.length, modelLib.DECIDE_LIMITS.meetingPlace);
  });

  test("a clock change week: London time on each side, a skipped hour refused, a repeated hour the second time", () => {
    const at = (day, time) => {
      const parsed = parseLib.parseInterviewInvite({ uid: "bea", mode: "in-person", day, time, place: PLACE, message: "Hello." });
      return parsed.ok ? parsed.value.meeting.at : parsed.error;
    };
    // The clocks go forward at 1am on Sun 28 Mar 2027.
    assert.equal(at("2027-03-26", "18:00").toISOString(), "2027-03-26T18:00:00.000Z");
    assert.equal(at("2027-03-29", "18:00").toISOString(), "2027-03-29T17:00:00.000Z");
    assert.equal(at("2027-03-28", "01:30"), modelLib.NOT_A_LONDON_TIME);
    assert.equal(at("2027-03-28", "02:30").toISOString(), "2027-03-28T01:30:00.000Z");
    // They go back at 2am on Sun 31 Oct 2027: 1:30am happens twice, and the second is the one taken.
    assert.equal(at("2027-10-31", "01:30").toISOString(), "2027-10-31T01:30:00.000Z");
    // The email and the page say each in London, with the day of the week.
    assert.equal(outcomeLib.meetingWhen(at("2027-03-26", "18:00")), "Fri 26 Mar, 6pm");
    assert.equal(outcomeLib.meetingWhen(at("2027-03-29", "18:00")), "Mon 29 Mar, 6pm");
    assert.equal(outcomeLib.meetingWhen(at("2027-03-29", "18:45")), "Mon 29 Mar, 6:45pm");
    const lines = wordsLib.outcomeLines("interview", { ...wordsLib.OUTCOME_SAMPLE, meeting: meeting({ at: at("2027-03-29", "09:00") }) });
    assert.equal(lines.card.when, "Mon 29 Mar, 9am");
  });

  test("the person's page reads the day, time and place back, or the link, and nothing of who sent it", async () => {
    reset(seed());
    await invite("tess", "bea");
    const app = normaliseLib.normaliseIntakeApplication(`${TERM}__${INTAKE}__bea`, world.db.read(appPath("bea")));
    const card = await ownLib.readOutcomeCard(world.db, app, COURSE, null, t(7));
    assert.deepEqual(card, { kind: "interview", message: "Come and talk to us.", link: null, meeting: { when: "Tue 26 Jan, 3pm", mode: "in-person", place: PLACE, link: null } });
    await invite("tess", "ines", { mode: "remote", place: "", link: LINK });
    const remote = await ownLib.readOutcomeCard(world.db, normaliseLib.normaliseIntakeApplication(`${TERM}__${INTAKE}__ines`, world.db.read(appPath("ines"))), COURSE, null, t(7));
    assert.deepEqual(remote.meeting, { when: "Tue 26 Jan, 3pm", mode: "remote", place: "", link: { text: LINK, href: LINK, host: "meet.example.org" } });
  });

  test("a stored meeting that cannot be read is no meeting, in both directions", () => {
    for (const bad of [
      { at: "yesterday", mode: "in-person", place: PLACE },
      { at: MEETS_AT, mode: "online", place: PLACE },
      { at: MEETS_AT, mode: "in-person", place: "  " },
      { at: MEETS_AT, mode: "remote", link: "http://meet.example.org/x" },
      { at: MEETS_AT, mode: "remote", link: "javascript:alert(1)" },
      "Tuesday",
      null,
    ]) {
      assert.equal(outcomeLib.readMeeting(bad), null, JSON.stringify(bad));
      assert.equal(outcomeLib.readResult({ outcome: "interview", meeting: bad }).meeting, null);
    }
    assert.equal(outcomeLib.readResult({ outcome: "accept", meeting: { at: MEETS_AT, mode: "in-person", place: PLACE } }).meeting, null, "only an interview carries one");
  });

  test("one sent the older way, with a booking link, reads as it always did and is sent again as the Let’s talk", async () => {
    reset(
      seed({
        over: {
          [decisionPath("bea")]: { termId: TERM, intakeId: INTAKE, uid: "bea", outcome: "interview", message: "Book a slot.", bookingLink: "https://cal.example.org/slot", decidedByUid: "tess", decidedAt: t(5), sentAt: null, sentByUid: null, sent: [], reversals: [], interview: { invitedAt: null, metAt: null, notes: "" } },
        },
      }),
    );
    // A decision chosen that way before, and still waiting, goes as it would have.
    const sent = await send("tess", "bea");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(sent.value.kind, "lets-talk");
    world.mailFate = () => "suppressed";
    assert.equal((await deliver("tess", "bea", sent)).emailed, false);
    world.mailFate = null;
    const again = await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea", t(7));
    assert.equal(again.ok, true, JSON.stringify(again));
    const last = world.mail.at(-1);
    assert.equal(last.subject, `We’d like to talk about ${COURSE}, Spring 2027`);
    assert.ok(renderToStaticMarkup(last.react).includes('href="https://cal.example.org/slot"'));
    const app = normaliseLib.normaliseIntakeApplication(`${TERM}__${INTAKE}__bea`, world.db.read(appPath("bea")));
    const card = await ownLib.readOutcomeCard(world.db, app, COURSE, null, t(7));
    assert.deepEqual(card, { kind: "interview", message: "Book a slot.", link: { href: "https://cal.example.org/slot", host: "cal.example.org" }, meeting: null });
  });

  test("an interview with a day and a time is sent again as the Interview email, signed again", async () => {
    reset(seed());
    world.mailFate = () => "suppressed";
    const done = await invite("tess", "bea");
    assert.equal((await deliver("tess", "bea", done)).emailed, false);
    world.mailFate = null;
    const view = await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE);
    assert.deepEqual(view.value.emailNotSent.map((row) => [row.uid, row.kindLabel]), [["bea", "Interview"]]);
    // Once its time has gone it is not sent again, and says why.
    const late = await resendLib.resendDecisionEmail(world.db, as("zach"), TERM, INTAKE, "bea", new Date(MEETS_AT.getTime() + 60_000));
    assert.deepEqual([late.status, late.error], [409, modelLib.INTERVIEW_TIME_GONE_RESEND]);
    assert.equal(world.mail.length, 1, "nothing more went");
    const again = await resendLib.resendDecisionEmail(world.db, as("zach"), TERM, INTAKE, "bea", t(7));
    assert.deepEqual([again.ok, again.value.emailed], [true, true]);
    const last = world.mail.at(-1);
    assert.equal(last.subject, `Can we meet? ${COURSE}`);
    const said = textOf(last);
    assert.ok(said.includes("Tue 26 Jan, 3pm") && said.includes(PLACE), said);
  });

  test("a change whose email did not go is sent again still saying it is a new time", async () => {
    reset(seed());
    await deliver("tess", "bea", await invite("tess", "bea"));
    world.mailFate = () => "suppressed";
    const changed = await invite("tess", "bea", { at: new Date("2027-01-28T10:30:00Z") }, t(7), 1);
    assert.equal((await deliver("tess", "bea", changed)).emailed, false);
    const panel = (await readLib.readDecisionPanel(world.db, as("tess"), TERM, INTAKE, "bea")).value;
    assert.equal(panel.lastEmailWent, false, "the panel does not say they were emailed");
    world.mailFate = null;
    const again = await resendLib.resendDecisionEmail(world.db, as("tess"), TERM, INTAKE, "bea", t(8));
    assert.equal(again.ok, true, JSON.stringify(again));
    const said = textOf(world.mail.at(-1));
    assert.ok(said.includes("We’ve found a new time for our conversation:") && said.includes("Thu 28 Jan, 10:30am"), said);
    assert.equal((await readLib.readDecisionPanel(world.db, as("tess"), TERM, INTAKE, "bea")).value.lastEmailWent, true);
  });

  test("a change before any email of the interview reached them goes as the first invitation; once one has, it says it is a new time", async () => {
    reset(seed());
    world.mailFate = () => "suppressed";
    assert.equal((await deliver("tess", "bea", await invite("tess", "bea"))).emailed, false);
    world.mailFate = null;
    // Nobody told them of a time, so the change is no new time: the whole first invitation, at the time it gives.
    const changed = await invite("tess", "bea", { at: new Date("2027-01-28T10:30:00Z") }, t(7), 1);
    assert.equal(changed.ok, true, JSON.stringify(changed));
    assert.equal(changed.value.moved, undefined);
    assert.equal(world.db.read(decisionPath("bea")).sent[1].moved, undefined, "the history does not call it a change of time either");
    assert.equal((await deliver("tess", "bea", changed)).emailed, true);
    const first = textOf(world.mail.at(-1));
    for (const sentence of ["Thank you for applying. We’d like to talk to you before we decide:", "Thu 28 Jan, 10:30am", "Come and talk to us.", "If you can’t make it, reply to this email and we’ll find another time."]) {
      assert.ok(first.includes(sentence), sentence);
    }
    assert.ok(!first.includes("new time for our conversation") && !first.includes("Tue 26 Jan"), first);
    // That one reached them: the next change is a new time, and its email says so.
    const again = await invite("tess", "bea", { at: new Date("2027-01-29T10:30:00Z") }, t(8), 2);
    assert.equal(again.value.moved, true);
    assert.equal(world.db.read(decisionPath("bea")).sent[2].moved, true);
    await deliver("tess", "bea", again);
    assert.ok(textOf(world.mail.at(-1)).includes("We’ve found a new time for our conversation:"));
    // A change whose own email did not go leaves them told of an earlier time: the change after it is still a new time.
    world.mailFate = () => "suppressed";
    assert.equal((await deliver("tess", "bea", await invite("tess", "bea", { at: new Date("2027-01-30T10:30:00Z") }, t(9), 3))).emailed, false);
    world.mailFate = null;
    assert.equal((await invite("tess", "bea", { at: new Date("2027-01-31T10:30:00Z") }, t(9), 4)).value.moved, true);
  });
});

describe("6. an interview may follow the waiting list, and the waiting list an interview", () => {
  test("waiting list, then an interview, then met, then the waiting list again, then a place: no reversal anywhere", async () => {
    reset(seed());
    await decide("tess", "bea", waitList());
    assert.equal((await send("tess", "bea", t(6))).ok, true);
    const invited = await invite("tess", "bea", {}, t(7));
    assert.equal(invited.ok, true, JSON.stringify(invited));
    assert.equal((await decide("tess", "bea", waitList(), t(8))).status, 409, "after an interview, met comes first");
    assert.equal((await decide("tess", "bea", { kind: "met", notes: "Strong, and the group is full." }, t(8))).ok, true);
    assert.equal((await decide("tess", "bea", waitList(), t(8))).ok, true);
    assert.equal((await send("tess", "bea", t(9))).ok, true);
    // A second interview starts not met, and keeps the first one's notes.
    assert.equal((await invite("tess", "bea", { at: new Date("2027-02-02T15:00:00Z") }, t(10))).ok, true);
    const decision = world.db.read(decisionPath("bea"));
    assert.deepEqual([decision.interview.metAt, decision.interview.notes], [null, "Strong, and the group is full."]);
    await decide("tess", "bea", { kind: "met", notes: "Strong." }, t(11));
    await decide("tess", "bea", accept, t(11));
    assert.equal((await send("tess", "bea", t(12))).ok, true);
    const after = world.db.read(decisionPath("bea"));
    assert.deepEqual(after.sent.map((each) => each.outcome), ["waiting-list", "interview", "waiting-list", "interview", "accept"]);
    assert.equal(after.reversals.length, 0);
  });
});

describe("7. a decision holds twelve sends", () => {
  test("the thirteenth is refused, from Ready to send and from the interview's dialog", async () => {
    const twelve = Array.from({ length: 12 }, (_, at) => ({ at: t(at), byUid: "tess", outcome: at % 2 === 0 ? "interview" : "waiting-list" }));
    const stored = {
      termId: TERM, intakeId: INTAKE, uid: "bea", outcome: "waiting-list", hold: null, message: "", bookingLink: "", suggestedIntake: null,
      decidedByUid: "tess", decidedAt: t(11), sentAt: t(11), sentByUid: "tess", sent: twelve, reversals: [],
      interview: { invitedAt: t(10), metAt: t(10), notes: "" },
    };
    reset(seed({ over: { [decisionPath("bea")]: stored, [appPath("bea")]: { ...sentApp("bea"), result: { outcome: "waiting-list", sentAt: t(11), message: "", bookingLink: null, suggestedIntake: null } } } }));
    assert.equal((await decide("tess", "bea", accept, t(12))).ok, true);
    const refused = await send("tess", "bea", t(13));
    assert.deepEqual([refused.status, refused.error], [409, modelLib.SENT_TOO_OFTEN]);
    const interview = await invite("tess", "bea", { at: new Date("2027-03-01T15:00:00Z") }, t(13));
    assert.deepEqual([interview.status, interview.error], [409, modelLib.SENT_TOO_OFTEN]);
    assert.equal(world.db.read(appPath("bea")).result.outcome, "waiting-list");
  });
});

describe("8. the older kinds' fingerprints are what they were, but a place's", () => {
  test("so every test recorded for them stays current, and each new kind has its own", () => {
    // The Accepted email is a place's without a group now, so its fingerprint moved on purpose and its old tests are
    // stale; the six others are exactly what they were.
    assert.notEqual(testLib.outcomeWordingFingerprint("accept", { outcomeWording: {} }), "53e27c746d066428163ae552864b705e254ed06f41534d1e04a15119ededa42b");
    const before = {
      "lets-talk": "e1895ef9eb3ff397b482a96a7a8bd5ff301e8ee37fd8605f64fba8605de9c85a",
      "another-course": "a84b6690f10e90082f182a179a535ecbf903ec6414a06ec99d1068e9f87ee1d0",
      invitation: "23ff3edc8d990f8f85657f8705cca48e151fabeaa743369b3db533f135aebd20",
      "not-this-time": "91c8c9bfaf17abd8fd6df4b3fd4fa77ad500d71bf44b39ab3e8e84a55ecc85d7",
      reversal: "a4ac813440a5ac339fee86477632049813d7c453ece95e9a20e29b0940d83e4e",
      "second-place": "b903eec20cd3af373950a26725ea9c43ddfc95bf61c52249cb78e8799fa4d3a4",
    };
    for (const [kind, fingerprint] of Object.entries(before)) {
      assert.equal(testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }), fingerprint, kind);
      const lines = wordsLib.outcomeLines(kind, wordsLib.OUTCOME_SAMPLE, null);
      for (const key of ["greeting", "card", "closing", "signOff"]) assert.equal(key in lines, false, `${kind} has no ${key}`);
    }
    const interview = testLib.outcomeWordingFingerprint("interview", { outcomeWording: {} });
    const remoteDrawn = wordsLib.outcomeLines("interview", wordsLib.OUTCOME_SAMPLE_MOVED, null);
    assert.equal(remoteDrawn.received, "We’ve found a new time for our conversation:");
    // The interview's fingerprint covers its remote form too: taken over the in person form alone, it would be another.
    const inPersonAlone = createHash("sha256").update(JSON.stringify(["interview", "", "", wordsLib.outcomeLines("interview", wordsLib.OUTCOME_SAMPLE, undefined)]), "utf8").digest("hex");
    assert.notEqual(interview, inPersonAlone);
    assert.equal(remoteDrawn.card.how, "Remote");
    assert.ok(!Object.values(before).includes(interview));
    assert.ok(!Object.values(before).includes(testLib.outcomeWordingFingerprint("waiting-list", { outcomeWording: {} })));
  });
});

describe("9. the interview's route, as every kind of caller", () => {
  const P = { roundId: TERM, programmeId: INTAKE };
  /** A London day forty days from now, so the route's own clock always reads it as still to come. */
  const ahead = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + 40 * DAY));
  const body = (uid, over = {}) => ({ uid, mode: "in-person", day: ahead, time: "15:30", place: PLACE, link: "", message: "Come and talk to us.", ...over });
  const post = (who, payload, extra = {}) => call(who, interviewRoute.POST, P, { body: payload, ...extra });

  test("a view-as session and a signed-out caller are refused first, and nothing is written or sent", async () => {
    reset(seed());
    const before = [...world.db.paths()].sort();
    assert.equal((await post("tess", body("bea"), { viewAs: true })).status, 403);
    assert.equal((await post(null, body("bea"))).status, 401);
    assert.deepEqual([...world.db.paths()].sort(), before);
    assert.equal(world.mail.length, 0);
  });

  test("a reviewer, another intake's lead, committee named on nothing, a member and the applicant are told Not found", async () => {
    reset(seed());
    for (const who of ["lloyd", "nadia", "yusuf", "nobody", "bea"]) {
      const answer = await post(who, body("bea"));
      assert.deepEqual([answer.status, answer.body], [404, { error: "Not found" }], who);
    }
    assert.equal(world.db.read(appPath("bea")).result, undefined);
    assert.equal(world.mail.length, 0);
  });

  test("the lead and an admin may, and never on their own application", async () => {
    reset(seed({ over: { [appPath("tess")]: { ...sentApp("bea"), uid: "tess", email: "tess@example.com", displayName: "Tess" } } }));
    assert.equal((await post("tess", body("tess"))).status, 404, "the lead's own");
    const lead = await post("tess", body("bea"));
    assert.deepEqual([lead.status, lead.body.emailed], [200, true]);
    const admin = await post("zach", body("ines", { mode: "remote", place: "", link: LINK }));
    assert.deepEqual([admin.status, admin.body.emailed], [200, true]);
    assert.deepEqual(world.mail.map((each) => each.to).sort(), ["bea@example.com", "ines@example.com"]);
    assert.equal((await post("tess", body("bea"))).status, 409, "the same day, time and place again");
  });

  test("a body that cannot be read is a 400 for every session, and an untested email a 409", async () => {
    reset(seed({ kinds: ["accept"] }));
    for (const who of ["tess", "zach", "bea"]) {
      for (const bad of [{}, body("bea", { place: "" }), body("bea", { day: "soon" }), body("bea", { mode: "remote", link: "http://x.example.org" })]) {
        assert.equal((await post(who, bad)).status, 400, `${who} ${JSON.stringify(bad)}`);
      }
    }
    const untested = await post("tess", body("bea"));
    assert.deepEqual([untested.status, untested.body.error], [409, "Send yourself the Interview test first. Each kind of email needs one test to yourself per intake."]);
    assert.equal((await post("tess", body("bea", { day: "2020-01-07" }))).status, 400, "a day gone by");
    assert.equal(world.mail.length, 0);
  });

  test("a reviewer reads nothing of the interview or the waiting list beyond that something was sent", async () => {
    reset(seed());
    assert.equal((await post("tess", body("bea"))).status, 200);
    await decide("tess", "ines", waitList("Only for Ines."));
    await send("tess", "ines");
    for (const uid of ["bea", "ines"]) {
      const seen = await call("lloyd", oneRoute.GET, { ...P, uid });
      assert.equal(seen.status, 200, uid);
      const text = JSON.stringify(seen.body);
      for (const hidden of [PLACE, "Come and talk to us.", "Only for Ines.", "waiting-list", "Waiting list", "meeting"]) assert.ok(!text.includes(hidden), `${uid}: ${hidden}`);
      assert.equal(seen.body.application.decisionSent, true);
    }
    assert.equal((await call("lloyd", panelRoute.GET, { ...P, uid: "bea" })).status, 404, "the panel, and its action, are a decider's");
  });

  test("the panel tells a decider the meeting, and whether the email is tested", async () => {
    reset(seed());
    assert.equal((await post("tess", body("bea"))).status, 200);
    const panel = await call("tess", panelRoute.GET, { ...P, uid: "bea" });
    assert.equal(panel.status, 200);
    const view = panel.body.panel;
    assert.deepEqual([view.state, view.mayInvite, view.interviewTested, view.meeting.mode, view.meeting.place, view.meeting.time, view.sends, view.lastEmailWent], ["interview-sent", true, true, "in-person", PLACE, "15:30", 1, true]);
    assert.match(view.meeting.when, /, 3:30pm$/);
    // Changed from the panel's own fields, with the number of sends it saw: an out-of-date screen is refused.
    const changed = await post("tess", body("bea", { time: "16:00", seen: view.sends }));
    assert.deepEqual([changed.status, changed.body.emailed], [200, true]);
    const stale = await post("tess", body("bea", { time: "16:30", seen: view.sends }));
    assert.deepEqual([stale.status, stale.body.error], [409, "This application changed since you opened it. Close this and open it again."]);
    for (const bad of [-1, 1.5, "1", 99]) assert.equal((await post("tess", body("bea", { time: "17:00", seen: bad }))).status, 400, String(bad));
  });

  test("a press from an out-of-date panel is refused; closing the dialog reads the panel again, and the next press goes through once", async () => {
    reset(seed());
    const panelOf = async (who) => (await call(who, panelRoute.GET, { ...P, uid: "bea" })).body.panel;
    // The lead opens the dialog on a panel that has seen nothing sent; an admin invites the same person meanwhile.
    const opened = await panelOf("tess");
    assert.deepEqual([opened.sends, opened.meeting], [0, null]);
    assert.equal((await post("zach", body("bea"))).status, 200);
    const stale = await post("tess", body("bea", { time: "16:00", seen: opened.sends }));
    assert.deepEqual([stale.status, stale.body.error], [409, modelLib.INTERVIEW_CHANGED_SINCE]);
    // Closing the dialog reads the panel again: opened again, it shows the interview as it is, and sends its count.
    const reopened = await panelOf("tess");
    assert.deepEqual([reopened.sends, reopened.meeting.time, reopened.meeting.place], [1, "15:30", PLACE]);
    const through = await post("tess", body("bea", { time: "16:00", seen: reopened.sends }));
    assert.deepEqual([through.status, through.body.emailed], [200, true]);
    assert.equal(world.mail.length, 2, "the admin's invitation and the lead's change, one email each");
    assert.deepEqual(world.db.read(decisionPath("bea")).sent.map((each) => each.byUid), ["zach", "tess"]);
  });
});
