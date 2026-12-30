/**
 * CHASING AN OFFER NOBODY HAS ANSWERED (run via `npm test`).
 *
 * The deciding package, its routes, the Offers view's loader, the decide
 * panel's reader and the person's own page run for real against a small
 * in-memory Firestore holding Spring 2027's AGI Strategy intake, with the mail
 * door recording what it is handed and sending nothing. Held here, as the
 * intake's lead AND an admin, and refused as everybody else:
 *
 * 1. REMIND: once, two presses at once (one email), a fourth refused, a failed
 *    email not counted, a day to reply by that has passed kept, a promised
 *    group day that has passed refused, a later offer's own count; the
 *    record's fields (no address, no words), the email's words exactly.
 * 2. GIVE MORE TIME: the day moved on the person's own result and page, who
 *    and when kept on the application and never handed to the person, the
 *    email's words exactly, a place whose email never went, a passed group
 *    day refused, two presses one email, not a reminder.
 * 3. WITHDRAW THE OFFER: the lead and an admin; an answered offer, a seated
 *    person and an offer with no day to reply by refused; the reason and its
 *    quiet line; the email's own test; the run's row closed not deleted, the
 *    counts moved; decided again with no reversal; the pills after; the
 *    person's page; an email that did not go sent again from Ready to send.
 * 4. WHO MAY: every press as a reviewer, a facilitator of the run, the other
 *    intake's lead, a member, the applicant, signed out and in a view-as
 *    session, each refused and writing nothing.
 * 5. NEEDS YOU ON THE OFFERS VIEW: each line, singular and plural, after three
 *    reminders, the count in the row of views, the dialogs' words.
 * 6. REMIND EVERYONE: each window's count, each reason left out, nobody's own,
 *    the count that changed, and only counts from the email log.
 * 7. THE RECORD GOES with the person's account and with the run.
 * 8. THE PEOPLE LIST: a withdrawn place holds nothing and is in no filter.
 * 12. A PERSON WHOSE DECISIONS AN ADMIN MAKES ALONE: Withdraw is refused for
 *    the lead with the marker's words, its showing recorded first, nothing
 *    written and nobody emailed; an admin withdraws; Remind, Give more time
 *    and Remind everyone go; an id with no sent application, or no offer
 *    waiting, answers exactly as for nobody flagged and records nothing; the
 *    Offers view is the same; the dialog waits for the marker's answer and
 *    draws it in place of Withdraw.
 * 13. A PLACE STAFF ENDED awaits no answer: an offer emailed and not answered
 *    whose place is then ended is refused Remind, Give more time and
 *    Withdraw exactly as an answered offer is, as the lead and an admin; it
 *    is in no window of Remind everyone and not among those left out; Needs
 *    you, the Offers view's count and the home's lines never name it; its
 *    pill is Taken off. A withdrawn offer is not on the placing board and
 *    cannot be held back. An ended place's sentence wins on the person's page.
 * 14. AN OFFER A CHASE HAS REACHED: an offer whose email did not go and which
 *    a reminder or a more time then reached is off Ready to send, its resend
 *    is refused, and nobody's own day is written over; an offer that reached
 *    nobody cannot be withdrawn; a reminder asks again at its send; the
 *    places left are one number for every reader; a past day for more time is
 *    asked once the offer is found; the words with no first name; the email
 *    log matched on every address the account has; the lead's dialog asks
 *    the recorded marker request and an admin's asks nothing. A resend after
 *    a more time names the person's own day whether the offer's email told
 *    them nothing or may have gone, keeps it on the send and writes nothing
 *    of it, and once that day has passed is refused pointing to Give more
 *    time; a withdrawal of an offer whose address is held back from sending
 *    says so; Give more time takes only a later day, and its field starts
 *    the day after theirs.
 * 15. REVIEWS AFTER A WITHDRAWN OFFER stay locked, as after the offer: a
 *    reviewer's change is refused, the page draws the locked state, and a
 *    reviewer is handed exactly what they were handed for the offer; the
 *    person can still be decided again; the strip beside All applications
 *    does not count them as not offered a place.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@react-email/render";
import * as ReactModule from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { AGI, CAST, ROUND, RUN, groupDoc, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { KEPT_STAND_IN } from "./lib/keptStandIn.mjs";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const KEY = "__intakeOfferChase";
/** The Admin SDK's sentinels, with the `FieldPath` the account deletion's sweeps ask for. */
const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const made = makeWorld(KEY, [
  ["firebase-admin/firestore", FIRESTORE],
  // The Offers view's row of views asks the menu's kept count, through the minute cache Next keeps.
  KEPT_STAND_IN,
  [
    "@/lib/firebase/impersonation",
    "export async function assertNotImpersonating() {\n" +
      `  return globalThis[${JSON.stringify(KEY)}].viewAs ? globalThis.__intakeOfferChaseNR.json({ error: "view-as" }, { status: 403 }) : null;\n` +
      "}\n" +
      `export async function getImpersonator() { return globalThis[${JSON.stringify(KEY)}].viewAs ? { actorUid: 'zach', actorName: 'Zach' } : null; }\n` +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__intakeOfferChaseHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, reset, call, everything, formRoute, lib } = made;

const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const readLib = await lib("applications", "intakes", "decide", "read.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const wordsLib = await lib("applications", "intakes", "decide", "words.ts");
const chaseWords = await lib("applications", "intakes", "decide", "chaseWords.ts");
const chaseLib = await lib("applications", "intakes", "decide", "chase.ts");
const remindLib = await lib("applications", "intakes", "decide", "remind.ts");
const moreTimeLib = await lib("applications", "intakes", "decide", "moreTime.ts");
const withdrawLib = await lib("applications", "intakes", "decide", "withdraw.ts");
const resendLib = await lib("applications", "intakes", "decide", "resend.ts");
const offersLib = await lib("applications", "intakes", "decide", "offers.ts");
const standsLib = await lib("applications", "intakes", "decide", "offerStands.ts");
const outcomeLib = await lib("applications", "intakes", "apply", "outcome.ts");
const mineLib = await lib("applications", "intakes", "apply", "mine.ts");
const recordLib = await lib("firestore", "offerReminders.ts");
const accountDeletion = await lib("firestore", "accountDeletion.ts");

const remindRoute = await formRoute("programmes", "[programmeId]", "decide", "remind");
const moreTimeRoute = await formRoute("programmes", "[programmeId]", "decide", "more-time");
const withdrawRoute = await formRoute("programmes", "[programmeId]", "decide", "withdraw");
const everyoneRoute = await formRoute("programmes", "[programmeId]", "decide", "remind-everyone");
const resendRoute = await formRoute("programmes", "[programmeId]", "decide", "resend");
const replyRoute = await formRoute("intakes", "[intakeId]", "application", "reply");
const reviewOneRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]");
const reviewMineRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]", "mine");
const reviewListRoute = await formRoute("programmes", "[programmeId]", "review");

{
  world.user = null;
  const probe = await replyRoute
    .POST(new Request("https://naisi.invalid/api", { method: "POST", body: "{}" }), { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) })
    .catch(() => null);
  globalThis.__intakeOfferChaseNR = probe?.constructor;
}

for (const [uid, name] of [["cora", "Cora Hale"], ["dina", "Dina Ward"]]) CAST[uid] = session(uid, "member", false, name);
CAST.nadia ??= session("nadia", "committee", true, "Nadia Hassan");
CAST.yusuf = CAST.yusuf ?? session("yusuf", "committee", true, "Yusuf Demir");
CAST.rahul ??= session("rahul", "member", false, "Rahul Mehta");

const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward", wen: "Wen Zhao" };
const DAY = 24 * 60 * 60 * 1000;
/** The suite's own days: places sent in mid January 2027, the course starting in February. */
const t = (days) => new Date(Date.UTC(2027, 0, 12, 10) + days * DAY);
const SENT_AT = t(5); // Sun 17 Jan
const REPLY_BY = "2027-01-22"; // Fri 22 Jan
const PAST = t(13); // Mon 25 Jan: three days past the day
/** A day to answer by far ahead of the machine's clock, for the routes, which read it. */
const LATER = "2099-01-10";
const P = () => ({ roundId: TERM, programmeId: INTAKE });
const decisionPath = (uid, intakeId = INTAKE) => `intakeDecisions/${TERM}__${intakeId}__${uid}`;
const runPath = (runId = RUN.agiSpring) => `courseRuns/${runId}`;
const SPRING_GROUP = "agi-strategy-spring-2027__grp00021";
const seatPath = (uid, runId = RUN.agiSpring) => `courseEnrolments/${runId}__${uid}`;
const rowPath = (uid, runId = RUN.agiSpring) => `courseApplications/${runId}__${uid}`;
const chasePath = (uid, send = "s0_0") => `courseNudges/${recordLib.offerReminderId(RUN.agiSpring, uid, send)}`;
const as = (uid) => CAST[uid];
/**
 * The marker's answer as a person's dialog is handed it once asked: nothing waits for an admin (an admin's is always
 * this). Until an answer has come the dialog draws no choice (section 12).
 */
const CLEAR = { state: "clear" };

const sentApp = (uid, intakeId = INTAKE, extra = {}) => ({
  termId: TERM, intakeId, uid, courseId: null, email: `${uid}-zq@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: "something" } },
  sharedSnapshot: null, sentAt: t(1), afterDeadline: false, createdAt: t(0), updatedAt: t(1), ...extra,
});

function testedSettings(intakeId = INTAKE, kinds = wordsLib.OUTCOME_EMAIL_KINDS) {
  const emailTests = {};
  for (const kind of kinds) emailTests[kind] = { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  return { termId: TERM, intakeId, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null };
}

function seed({ replyBy = REPLY_BY, groupsOut = GROUPS_OUT, apps = ["bea", "ines", "cora"], kinds = wordsLib.OUTCOME_EMAIL_KINDS, places = 24 } = {}) {
  const base = applySeed({ intake: { places, week1: "2027-02-15" } });
  for (const uid of apps) base[appPath(uid)] = sentApp(uid);
  base[settingsPath(INTAKE)] = { ...testedSettings(INTAKE, kinds), ...(replyBy ? { offerReplyBy: replyBy } : {}) };
  base[settingsPath(INTAKE_TWO)] = testedSettings(INTAKE_TWO);
  for (const uid of ["cora", "dina", "yusuf", "rahul"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[runPath()] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", ...(groupsOut ? { groupsGoOutOn: groupsOut } : {}) });
  base[`courseGroups/${SPRING_GROUP}`] = groupDoc({ runId: RUN.agiSpring, name: "Group A", facilitatorUids: ["rahul"] });
  base[runPath(RUN_TWO)] = { ...base[runPath(RUN_TWO)], status: "running", groupsGoOutOn: GROUPS_OUT };
  return base;
}
const fresh = (options) => {
  globalThis.__intakeOfferChaseHits?.clear();
  return reset(seed(options));
};

const accept = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };
const decide = (actor, uid, change = accept, now = t(4)) => storeLib.changeDecision(world.db, as(actor), TERM, INTAKE, uid, change, now);

/** A place decided and sent to `uid`, its email delivered, as a lead would. */
async function offer(uid, { by = "tess", now = SENT_AT } = {}) {
  assert.equal((await decide(by, uid, accept, now)).ok, true);
  const sent = await sendLib.sendDecision(world.db, as(by), TERM, INTAKE, uid, { message: "" }, now);
  assert.equal(sent.ok, true, JSON.stringify(sent));
  await sendLib.deliverSentDecision(world.db, as(by), TERM, INTAKE, uid, sent.value);
}

const remind = (who, uid, now = PAST) => remindLib.remindOffer(world.db, as(who), TERM, INTAKE, uid, now);
const moreTime = (who, uid, day, now = PAST) => moreTimeLib.giveMoreTime(world.db, as(who), TERM, INTAKE, uid, day, now);
const withdraw = (who, uid, input = { reason: "No answer after the day and three tries.", message: "Hi Bea, we withdrew it." }, now = PAST) =>
  withdrawLib.withdrawOffer(world.db, as(who), TERM, INTAKE, uid, input, now);
const plain = (mail) => render(mail.react, { plainText: true });
const offers = (who, now = PAST) => offersLib.loadOffersView(world.db, as(who), TERM, INTAKE, now);

// ---------------------------------------------------------------------------
// 1. Remind
// ---------------------------------------------------------------------------

describe("1. Remind", () => {
  test("sends the offer again with its days unchanged and the approved line above it, as the lead and as an admin", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      await offer("bea");
      world.mail.length = 0;
      const done = await remind(who, "bea");
      assert.equal(done.ok, true, JSON.stringify(done));
      assert.deepEqual(done.value, { emailed: true, why: null, reminders: 1 });
      assert.equal(world.mail.length, 1);
      const [mail] = world.mail;
      assert.equal(mail.to, "bea-zq@example.com");
      assert.equal(mail.kind, "offer-reminder");
      assert.equal(mail.subject, "You’re in: AGI Strategy Fellowship, Spring 2027");
      const text = await plain(mail);
      assert.ok(text.includes("Hi Bea,"), text);
      assert.ok(text.indexOf("A reminder: we haven’t had your answer yet.") < text.indexOf("We’d love you to join us."), "the line is above the offer");
      // The day to reply by that has passed is kept in the email.
      assert.ok(text.includes("Please answer by Fri 22 Jan."), text);
      assert.ok(text.includes("Wed 28 Jan"), "the day their group was promised by");
    }
  });

  test("the record: one per person and offer, the count, who and when, never an address or a word of the email", async () => {
    fresh();
    await offer("bea");
    await remind("tess", "bea");
    const stored = world.db.read(chasePath("bea"));
    assert.equal(stored.kind, "offer-remind-by-hand");
    assert.deepEqual([stored.termId, stored.intakeId, stored.runId, stored.uid, stored.send], [TERM, INTAKE, RUN.agiSpring, "bea", "s0_0"]);
    assert.equal(stored.count, 1);
    assert.equal(stored.byUid, "tess");
    assert.equal(stored.at.getTime(), PAST.getTime());
    assert.deepEqual(stored.reminders.map((each) => [each.byUid, each.at.getTime()]), [["tess", PAST.getTime()]]);
    const flat = JSON.stringify(stored);
    assert.doesNotMatch(flat, /@/, "no address");
    assert.doesNotMatch(flat, /reminder: we|join us|Please answer/i, "no words of the email");
  });

  test("two presses at once send one email; a fourth reminder is refused; each press counts once", async () => {
    fresh();
    await offer("bea");
    world.mail.length = 0;
    const [one, two] = await Promise.all([remind("tess", "bea"), remind("zach", "bea")]);
    assert.equal([one, two].filter((each) => each.ok).length, 1, "one went");
    assert.equal([one, two].find((each) => !each.ok).error, chaseWords.JUST_REMINDED);
    assert.equal(world.mail.length, 1);
    // Later presses, past the claim's life: the second and third go, the fourth is refused.
    assert.equal((await remind("tess", "bea", new Date(PAST.getTime() + DAY))).value.reminders, 2);
    assert.equal((await remind("tess", "bea", new Date(PAST.getTime() + 2 * DAY))).value.reminders, 3);
    const fourth = await remind("zach", "bea", new Date(PAST.getTime() + 3 * DAY));
    assert.deepEqual([fourth.ok, fourth.status, fourth.error], [false, 409, chaseWords.REMINDED_THE_MOST]);
    assert.equal(world.mail.length, 3);
    assert.equal(world.db.read(chasePath("bea")).count, 3);
  });

  test("an email that did not go gives its claim back and is not counted", async () => {
    for (const fate of ["fail", "suppressed", "held"]) {
      fresh();
      await offer("bea");
      world.mailFate = () => fate;
      const done = await remind("tess", "bea");
      assert.equal(done.ok, true);
      assert.equal(done.value.emailed, false, fate);
      const stored = world.db.read(chasePath("bea"));
      assert.equal(stored.count ?? 0, 0, fate);
      assert.equal(stored.claimedAt, undefined, `${fate}: the claim is given back`);
      world.mailFate = null;
      assert.equal((await remind("tess", "bea")).value.reminders, 1, `${fate}: the next press goes at once`);
    }
  });

  test("a promised group day that has passed refuses; a later offer to the same person starts its own count", async () => {
    fresh({ groupsOut: "2027-01-26" });
    await offer("bea");
    const gone = await remind("tess", "bea", t(20));
    assert.equal(gone.ok, false);
    assert.match(gone.error, /^Groups were due to go out on Tue 26 Jan/);
    // Withdrawn, then offered again: a new send, a new record, the count afresh.
    fresh();
    await offer("bea");
    for (let n = 0; n < 3; n += 1) assert.equal((await remind("tess", "bea", new Date(PAST.getTime() + n * DAY))).ok, true);
    assert.equal((await withdraw("tess", "bea")).ok, true);
    // A new offer asks for a day still to come.
    world.db.poke(settingsPath(INTAKE), { offerReplyBy: LATER });
    await offer("bea", { now: new Date(PAST.getTime() + 4 * DAY) });
    const again = await remind("tess", "bea", new Date(PAST.getTime() + 5 * DAY));
    assert.equal(again.ok, true, JSON.stringify(again));
    assert.equal(again.value.reminders, 1, "its own count");
    assert.equal(world.db.read(chasePath("bea", "s0_2")).count, 1);
    assert.equal(world.db.read(chasePath("bea", "s0_0")).count, 3, "the first offer's record is kept");
  });

  test("refused for an answered offer, a second place, and while the Accepted email's test is out of date", async () => {
    fresh();
    await offer("bea");
    world.db.poke(appPath("bea"), { reply: { answer: "coming", at: t(6), reason: "" } });
    assert.equal((await remind("tess", "bea")).error, chaseWords.NOT_WAITING_FOR_AN_ANSWER);
    world.db.poke(appPath("bea"), { reply: { answer: "a-thing-this-build-cannot-read" } });
    assert.equal((await remind("tess", "bea")).error, chaseWords.NOT_WAITING_FOR_AN_ANSWER, "an answer nobody can read is an answer");
    fresh();
    await offer("bea");
    const raw = world.db.read(decisionPath("bea"));
    world.db.poke(decisionPath("bea"), { sent: raw.sent.map((each) => ({ ...each, second: true })) });
    // CHANGED ON PURPOSE: a second place never waits for an answer here, and is told so in its own sentence.
    assert.equal((await remind("tess", "bea")).error, chaseWords.NOT_AN_OFFER_HERE, "a second place keeps its own ways");
    fresh({ kinds: [] });
    world.db.poke(settingsPath(INTAKE), { emailTests: testedSettings(INTAKE, ["accept"]).emailTests });
    await offer("bea");
    world.db.poke(settingsPath(INTAKE), { emailTests: {} });
    assert.equal((await remind("tess", "bea")).error, "Send yourself the Accepted test first. Each kind of email needs one test to yourself per intake.");
  });
});

// ---------------------------------------------------------------------------
// 2. Give more time
// ---------------------------------------------------------------------------

describe("2. Give more time", () => {
  test("moves the person's own day, keeps who and when on their application, and sends the offer again with the approved line", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      await offer("bea");
      world.mail.length = 0;
      const done = await moreTime(who, "bea", "2027-02-09");
      assert.equal(done.ok, true, JSON.stringify(done));
      assert.deepEqual(done.value, { replyBy: "Tue 9 Feb", emailed: true, why: null });
      const app = world.db.read(appPath("bea"));
      assert.equal(app.result.replyBy, "2027-02-09");
      assert.equal(app.moreTimeByUid, who);
      assert.equal(app.moreTimeAt.getTime(), PAST.getTime());
      // The send's entry keeps the day it went with: "Read the email" is the email as it went.
      assert.equal(world.db.read(decisionPath("bea")).sent[0].replyBy, REPLY_BY);
      // The history keeps each one.
      assert.deepEqual(world.db.read(chasePath("bea")).moreTime.map((each) => [each.replyBy, each.byUid]), [["2027-02-09", who]]);
      const [mail] = world.mail;
      assert.equal(mail.kind, "offer-more-time");
      const text = await plain(mail);
      assert.ok(text.includes("We’ve given you a little longer: please answer by Tue 9 Feb."), text);
      assert.ok(text.includes("Please answer by Tue 9 Feb."));
      assert.ok(!text.includes("Fri 22 Jan"), "never the old day");
    }
  });

  test("it is not a reminder; two presses with one day send one email; the same day again is refused", async () => {
    fresh();
    await offer("bea");
    world.mail.length = 0;
    const [one, two] = await Promise.all([moreTime("tess", "bea", "2027-02-09"), moreTime("zach", "bea", "2027-02-09")]);
    assert.equal([one, two].filter((each) => each.ok).length, 1);
    assert.equal([one, two].find((each) => !each.ok).error, chaseWords.SAME_REPLY_BY);
    assert.equal(world.mail.length, 1);
    assert.equal(world.db.read(chasePath("bea")).count ?? 0, 0, "no reminder counted");
    // A day not to come, and one that is not a day.
    assert.equal((await moreTime("tess", "bea", "2027-01-21")).error, chaseWords.MORE_TIME_NOT_TO_COME);
    assert.equal((await moreTime("tess", "bea", "soon")).status, 400);
  });

  test("a place whose email never went, or whose mail call threw, is given more time like any other", async () => {
    for (const fate of ["suppressed", "fail"]) {
      fresh();
      world.mailFate = () => fate;
      await offer("bea");
      world.mailFate = null;
      world.mail.length = 0;
      const done = await moreTime("tess", "bea", "2027-02-09");
      assert.equal(done.ok, true, `${fate}: ${JSON.stringify(done)}`);
      assert.equal(done.value.emailed, true, fate);
      assert.equal(world.mail.length, 1);
    }
  });

  test("a promised group day that has passed refuses, and writes nothing", async () => {
    fresh({ groupsOut: "2027-01-26" });
    await offer("bea");
    const before = everything();
    const gone = await moreTime("tess", "bea", "2027-02-09", t(20));
    assert.equal(gone.ok, false);
    assert.match(gone.error, /^Groups were due to go out on Tue 26 Jan/);
    assert.equal(everything(), before);
  });

  test("the person's page says the new day, and nothing the person reads names who gave it", async () => {
    fresh();
    await offer("bea");
    await moreTime("tess", "bea", LATER);
    const lines = await mineLib.listOwnIntakeApplications(world.db, "bea", new Date());
    const page = await mineLib.loadOwnApplicationPage(world.db, as("bea"), TERM, INTAKE, new Date());
    for (const read of [lines, page]) {
      const flat = JSON.stringify(read);
      assert.doesNotMatch(flat, /tess/, "no staff id in the person's own payload");
      assert.doesNotMatch(flat, /moreTime/);
    }
    assert.equal(page.state, "sent");
    assert.equal(page.outcome.kind, "accept");
    assert.equal(page.outcome.offer.replyBy, "Sat 10 Jan", "their own page says the new day");
  });
});

// ---------------------------------------------------------------------------
// 3. Withdraw the offer
// ---------------------------------------------------------------------------

describe("3. Withdraw the offer", () => {
  test("the lead and an admin: one further send, a withdrawn result, the row closed and never deleted, the counts moved", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      await offer("bea");
      const runBefore = world.db.read(runPath()).applicationCounts ?? {};
      world.mail.length = 0;
      const done = await withdraw(who, "bea", { reason: "  Nothing heard after the day.  ", message: "Hi Bea, we offered you a place." });
      assert.equal(done.ok, true, JSON.stringify(done));
      assert.deepEqual(done.value, { emailed: true, why: null, placeGivenBack: true });
      const decision = world.db.read(decisionPath("bea"));
      assert.equal(decision.outcome, "withdrawn");
      assert.equal(decision.sent.length, 2, "nothing in sent is taken away");
      assert.equal(decision.sent[0].outcome, "accept");
      const entry = decision.sent[1];
      assert.deepEqual([entry.outcome, entry.byUid, entry.reason, entry.message, entry.replyBy], ["withdrawn", who, "Nothing heard after the day.", "Hi Bea, we offered you a place.", REPLY_BY]);
      assert.equal(entry.subject, "Your place on AGI Strategy Fellowship");
      const result = world.db.read(appPath("bea")).result;
      assert.deepEqual([result.outcome, result.replyBy, result.offeredOn], ["withdrawn", REPLY_BY, "2027-01-17"]);
      assert.doesNotMatch(JSON.stringify(result), new RegExp(who), "never a staff id on the person's result");
      assert.doesNotMatch(JSON.stringify(result), /Nothing heard/, "the reason never reaches the person's record");
      const row = world.db.read(rowPath("bea"));
      assert.ok(row, "the row is still there");
      assert.equal(row.status, "withdrawn");
      const runAfter = world.db.read(runPath()).applicationCounts;
      assert.equal(runAfter.accepted, (runBefore.accepted ?? 0) - 1 + 0, "accepted moved down");
      assert.equal(runAfter.withdrawn, (runBefore.withdrawn ?? 0) + 1);
      const [mail] = world.mail;
      assert.deepEqual([mail.kind, mail.subject, mail.to], ["offer-withdrawn", "Your place on AGI Strategy Fellowship", "bea-zq@example.com"]);
      const text = await plain(mail);
      assert.ok(text.includes("Hi Bea, we offered you a place."));
      assert.doesNotMatch(text, /Nothing heard/, "the reason is never sent");
    }
  });

  test("refused for an answered offer, a seated person, an offer with no day to reply by, a reason missing or too long, and the email untested", async () => {
    fresh();
    await offer("bea");
    world.db.poke(appPath("bea"), { reply: { answer: "coming", at: t(6), reason: "" } });
    assert.equal((await withdraw("tess", "bea")).error, chaseWords.NOT_WAITING_FOR_AN_ANSWER);
    fresh();
    await offer("bea");
    world.db.seed(seatPath("bea"), { runId: RUN.agiSpring, uid: "bea", courseId: "c", groupId: SPRING_GROUP, status: "active", role: "learner" });
    assert.equal((await withdraw("tess", "bea")).error, chaseWords.SEATED_NO_WITHDRAW);
    fresh({ replyBy: null });
    await offer("bea");
    assert.equal((await withdraw("tess", "bea")).error, chaseWords.NO_REPLY_BY_TO_WITHDRAW);
    fresh();
    await offer("bea");
    assert.equal((await withdraw("tess", "bea", { reason: " ", message: "Hi" })).error, chaseWords.WITHDRAW_NEEDS_REASON);
    assert.equal((await withdraw("tess", "bea", { reason: "x".repeat(501), message: "Hi" })).error, chaseWords.WITHDRAW_REASON_TOO_LONG);
    assert.equal((await withdraw("tess", "bea", { reason: "Why", message: "" })).error, chaseWords.WITHDRAW_NEEDS_MESSAGE);
    world.db.poke(settingsPath(INTAKE), { emailTests: testedSettings(INTAKE, ["accept"]).emailTests });
    assert.equal((await withdraw("tess", "bea")).error, "Send yourself the Offer withdrawn test first. Each kind of email needs one test to yourself per intake.");
    assert.equal(world.db.read(appPath("bea")).result.outcome, "accept", "nothing was written");
  });

  test("not final: decided again with no reversal, and a new place reopens the row", async () => {
    fresh();
    await offer("bea");
    await withdraw("tess", "bea");
    const later = new Date(PAST.getTime() + DAY);
    // A hold and a decline are refused: they were told something.
    assert.equal((await decide("tess", "bea", { kind: "hold", reason: "Later", lookAgainOn: null }, later)).ok, false);
    assert.equal((await decide("tess", "bea", { ...accept, outcome: "decline" }, later)).ok, false);
    assert.equal((await decide("tess", "bea", accept, later)).ok, true);
    world.db.poke(settingsPath(INTAKE), { offerReplyBy: LATER });
    const sent = await sendLib.sendDecision(world.db, as("tess"), TERM, INTAKE, "bea", { message: "" }, later);
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(world.db.read(appPath("bea")).result.outcome, "accept");
    assert.equal(world.db.read(rowPath("bea")).status, "accepted", "the row is reopened");
    assert.equal(world.db.read(decisionPath("bea")).sent.length, 3);
  });

  test("the pills after: Decision Accepted, Place red Withdrawn by whom and when, Group grey with no line; the person's page", async () => {
    fresh();
    await offer("bea");
    await withdraw("tess", "bea");
    for (const who of ["tess", "zach"]) {
      const view = (await offers(who)).view;
      const row = view.rows.find((each) => each.uid === "bea");
      assert.deepEqual([row.pills.decision.label, row.pills.decision.tone], ["Accepted", "success"]);
      assert.deepEqual([row.pills.place.label, row.pills.place.tone, row.pills.place.line], ["Withdrawn", "danger", "By Tess, Mon 25 Jan"]);
      assert.deepEqual([row.pills.group.label, row.pills.group.tone, row.pills.group.line], ["Not emailed", "neutral", null]);
      assert.equal(row.line, "Early decision, Sun 17 Jan");
    }
    const page = await mineLib.loadOwnApplicationPage(world.db, as("bea"), TERM, INTAKE, new Date());
    assert.deepEqual(page.outcome, {
      kind: "withdrawn",
      said: "We offered you a place on AGI Strategy Fellowship on Sun 17 Jan and asked for an answer by Fri 22 Jan. We haven’t heard from you, so we have withdrawn the offer.",
    });
    // The person can answer nothing now.
    const answered = await call("bea", replyRoute.POST, { roundId: TERM, intakeId: INTAKE }, { body: { answer: "coming" } });
    assert.equal(answered.status, 409);
  });

  test("an email that did not go is on Ready to send, and goes again with the message it was sent with", async () => {
    fresh();
    await offer("bea");
    world.mailFate = () => "suppressed";
    const done = await withdraw("tess", "bea", { reason: "Why", message: "Hi Bea, the words as sent." });
    assert.equal(done.value.emailed, false);
    world.mailFate = null;
    const ready = await readLib.readReadyToSend(world.db, as("tess"), TERM, INTAKE);
    assert.deepEqual(ready.value.emailNotSent.map((each) => [each.uid, each.kindLabel, each.notTheirs]), [["bea", "Offer withdrawn", null]]);
    world.mail.length = 0;
    const again = await call("tess", resendRoute.POST, P(), { body: { uid: "bea" } });
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(again.body.emailed, true);
    assert.equal(world.mail[0].kind, "offer-withdrawn");
    assert.ok((await plain(world.mail[0])).includes("Hi Bea, the words as sent."));
  });

  test("the decide panel: the history of the offer, each with who and when, and a withdrawn offer decided again from the panel", async () => {
    fresh();
    await offer("bea");
    await remind("tess", "bea");
    await moreTime("zach", "bea", "2027-02-09", new Date(PAST.getTime() + DAY));
    let panel = (await readLib.readDecisionPanel(world.db, as("tess"), TERM, INTAKE, "bea")).value;
    assert.equal(panel.state, "sent");
    assert.deepEqual(panel.history, ["Reminded Mon 25 Jan by Tess.", "Given until Tue 9 Feb, on Tue 26 Jan by Zach."]);
    await withdraw("tess", "bea", { reason: "Gone quiet.", message: "Hi Bea." }, new Date(PAST.getTime() + 5 * DAY));
    panel = (await readLib.readDecisionPanel(world.db, as("zach"), TERM, INTAKE, "bea")).value;
    assert.equal(panel.state, "withdrawn");
    assert.equal(panel.mayInvite, true);
    assert.ok(panel.offer, "a place can be offered again");
    assert.deepEqual(panel.history.slice(-2), ["Offer withdrawn Sat 30 Jan by Tess.", "Why, for the team: Gone quiet."]);
  });
});

// ---------------------------------------------------------------------------
// 4. Who may
// ---------------------------------------------------------------------------

describe("4. who may press, through the routes", () => {
  test("the lead and an admin may; a reviewer, a facilitator, the other intake's lead, a member, the applicant and nobody are refused, writing nothing; a view-as session first", async () => {
    const presses = [
      [remindRoute, { uid: "bea" }],
      [moreTimeRoute, { uid: "bea", replyBy: LATER }],
      [withdrawRoute, { uid: "bea", reason: "Why", message: "Hi Bea" }],
      [everyoneRoute, { hours: 48, emails: 1 }],
    ];
    for (const [route, body] of presses) {
      fresh();
      await offer("bea");
      for (const who of ["lloyd", "rahul", "nadia", "yusuf", "cora", "bea", null]) {
        const before = everything();
        world.mail.length = 0;
        const refused = await call(who, route.POST, P(), { body });
        assert.ok([401, 403, 404].includes(refused.status), `${who}: ${refused.status} ${JSON.stringify(refused.body)}`);
        assert.equal(everything(), before, `${who} wrote nothing`);
        assert.equal(world.mail.length, 0);
      }
      const viewAs = await call("tess", route.POST, P(), { body, viewAs: true });
      assert.equal(viewAs.status, 403, "a view-as session");
    }
    for (const who of ["tess", "zach"]) {
      fresh();
      await offer("bea");
      assert.equal((await call(who, remindRoute.POST, P(), { body: { uid: "bea" } })).status, 200, who);
      assert.equal((await call(who, moreTimeRoute.POST, P(), { body: { uid: "bea", replyBy: LATER } })).status, 200, who);
      assert.equal((await call(who, withdrawRoute.POST, P(), { body: { uid: "bea", reason: "Why", message: "Hi Bea" } })).status, 200, who);
    }
  });

  test("a programme of Autumn's combined form: every press answers as the deciding routes do there, Not found, for an admin and its own lead, writing nothing", async () => {
    fresh();
    await offer("bea");
    const presses = [
      [remindRoute, { uid: "bea" }],
      [moreTimeRoute, { uid: "bea", replyBy: LATER }],
      [withdrawRoute, { uid: "bea", reason: "Why", message: "Hi Bea" }],
      [everyoneRoute, { hours: 48, emails: 1 }],
    ];
    for (const who of ["zach", "claudia"]) {
      for (const [route, body] of presses) {
        const before = everything();
        world.mail.length = 0;
        const answer = await call(who, route.POST, { roundId: ROUND, programmeId: AGI }, { body });
        assert.equal(answer.status, 404, `${who}: ${answer.status} ${JSON.stringify(answer.body)}`);
        assert.equal(everything(), before);
        assert.equal(world.mail.length, 0);
      }
      assert.deepEqual(await offersLib.loadOffersView(world.db, as(who), ROUND, AGI, PAST), { status: "none" }, who);
    }
  });

  test("never on their own application: the lead's own offer is not theirs to chase", async () => {
    fresh({ apps: ["bea", "tess"] });
    world.db.seed(appPath("tess"), { ...sentApp("bea"), uid: "tess", displayName: "Tess Okoro", email: "tess-zq@example.com" });
    await offer("tess", { by: "zach" });
    for (const press of [() => remind("tess", "tess"), () => moreTime("tess", "tess", LATER), () => withdraw("tess", "tess")]) {
      assert.equal((await press()).status, 404);
    }
    assert.equal((await remind("zach", "tess")).ok, true, "an admin may");
  });
});

// ---------------------------------------------------------------------------
// 5. Needs you on the Offers view
// ---------------------------------------------------------------------------

describe("5. Needs you on the Offers view", () => {
  test("somebody past their day: the line, its three buttons and its dialog; the count in the row of views", async () => {
    fresh();
    await offer("bea");
    const { view } = await offers("tess");
    const person = view.chase.lines.find((each) => each.kind === "person");
    assert.deepEqual(person, {
      kind: "person",
      uid: "bea",
      title: "Bea Lindqvist hasn’t answered, 3 days past the date",
      line: "Offered Sun 17 Jan. The reply was due Fri 22 Jan.",
      choices: ["remind", "more-time", "withdraw"],
    });
    const dialog = view.chase.dialogs.bea;
    assert.equal(dialog.title, "Bea Lindqvist hasn’t answered");
    assert.equal(dialog.sent, "Sun 17 Jan, an offer with the group to follow");
    assert.deepEqual([dialog.replyBy, dialog.replyByAgo], ["Fri 22 Jan", "3 days ago"]);
    assert.deepEqual(dialog.reminders, []);
    assert.equal(dialog.remind.line, "Sends the offer again. The date stays Fri 22 Jan.");
    assert.equal(dialog.withdraw.subject, "Your place on AGI Strategy Fellowship");
    assert.equal(
      dialog.withdraw.message,
      "Hi Bea, we offered you a place on AGI Strategy Fellowship on Sun 17 Jan and asked for an answer by Fri 22 Jan. We haven’t heard from you, so we have withdrawn the offer. If you’d still like a place, reply to this email and tell us.",
    );
    assert.equal(dialog.withdraw.line, "Tells Bea, and the place goes back: 24 left, not 23.");
    // The head and the row of views.
    assert.equal(view.chase.head, `${view.chase.lines.length} ${view.chase.lines.length === 1 ? "thing" : "things"}. Nothing moves or lapses by itself.`);
    assert.equal(view.counts.offers, view.chase.lines.length);
    // One day past: singular.
    const oneDay = (await offers("tess", t(11))).view.chase.lines.find((each) => each.kind === "person");
    assert.equal(oneDay.title, "Bea Lindqvist hasn’t answered, 1 day past the date");
    // Not past: no line.
    assert.equal((await offers("tess", t(9))).view.chase.lines.filter((each) => each.kind === "person").length, 0);
  });

  test("after three reminders: the line without Remind, whether or not the day has passed", async () => {
    fresh({ replyBy: LATER });
    await offer("bea");
    for (let n = 0; n < 3; n += 1) await remind("tess", "bea", new Date(PAST.getTime() + n * DAY));
    const { view } = await offers("tess", new Date(PAST.getTime() + 4 * DAY));
    const person = view.chase.lines.find((each) => each.kind === "person");
    assert.equal(person.title, "Bea Lindqvist hasn’t answered after 3 reminders");
    assert.equal(person.line, "Offered Sun 17 Jan. The reply is due Sat 10 Jan.");
    assert.deepEqual(person.choices, ["more-time", "withdraw"]);
    assert.equal(view.chase.dialogs.bea.remind, null);
    assert.equal(view.chase.dialogs.bea.reminders.length, 3);
    assert.match(view.chase.dialogs.bea.reminders[0], /^Mon 25 Jan, by Tess$/);
  });

  test("a waiting list and no number of places: the withdraw line's two variants", async () => {
    fresh({ places: null });
    await offer("bea");
    let dialog = (await offers("tess")).view.chase.dialogs.bea;
    assert.equal(dialog.withdraw.line, "Tells Bea, and the place goes back.");
    await decide("tess", "ines", { ...accept, outcome: "waiting-list" });
    await sendLib.sendDecision(world.db, as("tess"), TERM, INTAKE, "ines", { message: "" }, SENT_AT);
    dialog = (await offers("tess")).view.chase.dialogs.bea;
    assert.equal(dialog.withdraw.line, "Tells Bea, and the place goes back. Next, you can offer it by hand to Ines Carvalho, first on the waiting list.");
  });

  test("an offer with no day to reply by is never past it, and its dialog offers no withdrawal", async () => {
    fresh({ replyBy: null });
    await offer("bea");
    for (let n = 0; n < 3; n += 1) await remind("tess", "bea", new Date(PAST.getTime() + n * DAY));
    const { view } = await offers("tess", new Date(PAST.getTime() + 4 * DAY));
    const dialog = view.chase.dialogs.bea;
    assert.equal(dialog.withdraw, null);
    assert.equal(dialog.withdrawRefusal, chaseWords.NO_REPLY_BY_TO_WITHDRAW);
    assert.deepEqual(view.chase.lines.find((each) => each.kind === "person").choices, ["more-time"], "no button for a withdrawal it cannot make");
  });
});

// ---------------------------------------------------------------------------
// 6. Remind everyone who hasn't answered
// ---------------------------------------------------------------------------

/** One row of the email log, as the mail door writes it. */
const logRow = (n, uid, at, status = "sent") =>
  world.db.seed(`emailSends/row${n}`, { to: `${uid}-zq@example.com`, sentAt: at, status, kind: "newsletter", subject: "A newsletter", referenceId: "x" });

describe("6. Remind everyone who hasn't answered", () => {
  test("each window's count, each reason left out, and the line under Needs you at 48 hours", async () => {
    fresh({ replyBy: LATER, apps: ["bea", "ines", "cora", "dina"] });
    world.db.seed(appPath("dina"), sentApp("dina"));
    for (const uid of ["bea", "ines", "cora", "dina"]) await offer(uid);
    const NOW = PAST;
    // Bea: last emailed 30 hours ago. Ines: 60 hours ago. Cora: three reminders. Dina: nothing in the log.
    logRow(1, "bea", new Date(NOW.getTime() - 30 * 3_600_000));
    logRow(2, "ines", new Date(NOW.getTime() - 60 * 3_600_000));
    logRow(3, "dina", new Date(NOW.getTime() - 10 * 3_600_000), "suppressed");
    for (let n = 0; n < 3; n += 1) await remind("tess", "cora", new Date(SENT_AT.getTime() + n * DAY));
    const { view } = await offers("tess", NOW);
    const windows = Object.fromEntries(view.chase.everyone.windows.map((each) => [each.hours, each]));
    // Last emailed MORE than the hours ago: Bea (30 hours) is reached at 24 and left out at 48; Ines (60 hours) at 72.
    assert.deepEqual(windows[24].rows.map((each) => each.uid).sort(), ["bea", "dina", "ines"]);
    assert.deepEqual(windows[48].rows.map((each) => each.uid).sort(), ["dina", "ines"]);
    assert.deepEqual(windows[72].rows.map((each) => each.uid).sort(), ["dina"]);
    assert.deepEqual(windows[24].leftOut, { lead: "1 person is left out:", reasons: "1 has already had 3 reminders, the most anybody gets for one offer." });
    assert.deepEqual(windows[48].leftOut, { lead: "2 people are left out:", reasons: "1 was emailed in the last 48 hours and 1 has already had 3 reminders, the most anybody gets for one offer." });
    assert.deepEqual(windows[72].leftOut, { lead: "3 people are left out:", reasons: "2 were emailed in the last 72 hours and 1 has already had 3 reminders, the most anybody gets for one offer." });
    const row = windows[48].rows.find((each) => each.uid === "ines");
    assert.deepEqual(row, { uid: "ines", name: "Ines Carvalho", lastSent: "The offer", when: "Sun 17 Jan", nth: "1st reminder" });
    const line = view.chase.lines.find((each) => each.kind === "everyone");
    assert.deepEqual(line, { kind: "everyone", title: "2 people haven’t answered, and were last emailed over 48 hours ago", line: "2 about their place.", count: 2 });
    assert.equal(view.chase.everyone.first, 48);
  });

  test("only counts leave the server: no address, no subject, no kind and no moment from the log in the view", async () => {
    fresh({ replyBy: LATER });
    await offer("bea");
    logRow(1, "bea", new Date(PAST.getTime() - 30 * 3_600_000));
    world.db.poke("emailSends/row1", { subject: "A secret subject line" });
    const flat = JSON.stringify((await offers("tess")).view);
    assert.doesNotMatch(flat, /@/);
    assert.doesNotMatch(flat, /secret subject|newsletter/);
    assert.ok(!flat.includes(new Date(PAST.getTime() - 30 * 3_600_000).toISOString()));
  });

  test("the press reads everything again: the count it reaches must be the one shown; each person gets Remind's email through Remind's claim", async () => {
    fresh({ replyBy: LATER });
    await offer("bea");
    await offer("ines");
    const press = (body, now = PAST) => remindLib.remindEveryone(world.db, as("tess"), TERM, INTAKE, body, now);
    // Ines was emailed an hour ago since the dialog was opened on two.
    logRow(1, "ines", new Date(PAST.getTime() - 3_600_000));
    const changed = await press({ hours: 48, emails: 2 });
    assert.deepEqual([changed.ok, changed.status, changed.error], [false, 409, remindLib.COUNT_CHANGED]);
    world.mail.length = 0;
    const done = await press({ hours: 48, emails: 1 });
    assert.deepEqual(done.value, { emailed: 1, failed: 0, skipped: 0 });
    assert.deepEqual(world.mail.map((each) => [each.to, each.kind]), [["bea-zq@example.com", "offer-reminder"]]);
    assert.equal(world.db.read(chasePath("bea")).count, 1);
  });

  test("nobody's own: the lead's own offer is in no window for the lead", async () => {
    fresh({ replyBy: LATER, apps: ["bea", "tess"] });
    world.db.seed(appPath("tess"), { ...sentApp("bea"), uid: "tess", displayName: "Tess Okoro", email: "tess-zq@example.com" });
    await offer("bea");
    await offer("tess", { by: "zach" });
    const lead = (await offers("tess")).view.chase.everyone.windows.find((each) => each.hours === 48);
    assert.deepEqual(lead.rows.map((each) => each.uid), ["bea"]);
    const admin = (await offers("zach")).view.chase.everyone.windows.find((each) => each.hours === 48);
    assert.deepEqual(admin.rows.map((each) => each.uid).sort(), ["bea", "tess"]);
  });
});

// ---------------------------------------------------------------------------
// 7. The record goes with the account and with the run
// ---------------------------------------------------------------------------

describe("7. the chase record goes with the person's account and with the run", () => {
  test("the account's sweep takes theirs and nothing else; the run's destroy drains it by its run", async () => {
    fresh();
    await offer("bea");
    await offer("ines");
    await remind("tess", "bea");
    await remind("tess", "ines");
    const removed = await accountDeletion.deleteCourseHandReminders(world.db, "bea");
    assert.equal(removed, 1);
    assert.equal(world.db.read(chasePath("bea")), undefined);
    assert.ok(world.db.read(chasePath("ines")), "another person's is kept");
    const deletion = readFileSync(join(ROOT, "src", "lib", "firestore", "courseDeletion.ts"), "utf8");
    assert.match(deletion, /drainQuery\(db, "courseNudges", byRunId\("courseNudges"\)/, "the run's destroy drains every record by its run");
    assert.equal(world.db.read(chasePath("ines")).runId, RUN.agiSpring, "and the record carries its run");
  });

  test("the run's whole destroy, executed: the chase record goes with the run's other markers", async () => {
    fresh();
    await offer("ines");
    await remind("tess", "ines");
    await moreTime("tess", "ines", "2027-02-09", new Date(PAST.getTime() + DAY));
    assert.ok(world.db.read(chasePath("ines")));
    const courseDeletion = await lib("firestore", "courseDeletion.ts");
    // A run with people on it has to be settled before it can be destroyed, and no course may still lead to it.
    world.db.poke(runPath(), { status: "completed" });
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.runId`]: null });
    const result = await courseDeletion.destroyRunCascade(counting(world.courseDb), null, RUN.agiSpring, { actorUid: "zach", actorName: "Zach Levin" });
    assert.ok(result.deleted.nudgeMarkers >= 1, JSON.stringify(result.deleted));
    assert.equal(world.db.read(chasePath("ines")), undefined, "the record went with the run");
  });
});

// ---------------------------------------------------------------------------
// 8. The People list
// ---------------------------------------------------------------------------

describe("8. the People list", () => {
  test("a withdrawn place holds nothing and is in no filter", async () => {
    fresh();
    await offer("bea");
    await withdraw("tess", "bea");
    const model = await lib("applications", "intakes", "everybody", "model.ts");
    const sent = model.intakeSentPlace({ result: outcomeLib.readResult(world.db.read(appPath("bea")).result), reply: null, keptBack: null });
    assert.equal(sent.status, "withdrawn");
    assert.equal(model.placeHolds(sent), false);
    assert.deepEqual(model.filtersOf([{ kind: "participant", from: "application", place: { ...sent, group: null, marks: { secondPlace: false, byInvitation: false } } }], false), []);
  });
});

// ---------------------------------------------------------------------------
// The words, and what the source promises
// ---------------------------------------------------------------------------

describe("9. the words and the source", () => {
  test("the three emails' approved lines, exactly", () => {
    assert.equal(wordsLib.OFFER_REMINDER_LINE, "A reminder: we haven’t had your answer yet.");
    assert.equal(wordsLib.moreTimeLine("Tue 9 Feb"), "We’ve given you a little longer: please answer by Tue 9 Feb.");
    assert.equal(wordsLib.withdrawnSubject("AGI Strategy"), "Your place on AGI Strategy");
    assert.equal(
      wordsLib.withdrawnMessageTemplate({ firstName: "Bea", course: "AGI Strategy", offeredOn: "Sun 17 Jan", replyBy: "Fri 22 Jan" }),
      "Hi Bea, we offered you a place on AGI Strategy on Sun 17 Jan and asked for an answer by Fri 22 Jan. We haven’t heard from you, so we have withdrawn the offer. If you’d still like a place, reply to this email and tell us.",
    );
  });

  test("nothing the person reads holds a word applicants never see: the withdrawn page's sentences and the three emails' lines", () => {
    const BANNED = /\b(?:waitlist(?:ed|s)?|wait-list(?:ed)?|waiting[\s-]+lists?|rejected|rejection|pool(?:ed|s)?|on hold|held|flagged|review queue|scores?|scored|scoring|leans?|leaning)\b/i;
    for (const said of [
      outcomeLib.withdrawnOfferSaid("AGI Strategy", "Sun 17 Jan", "Fri 22 Jan"),
      wordsLib.OFFER_REMINDER_LINE,
      wordsLib.moreTimeLine("Tue 9 Feb"),
      wordsLib.withdrawnSubject("AGI Strategy"),
      wordsLib.withdrawnMessageTemplate({ firstName: "Bea", course: "AGI Strategy", offeredOn: "Sun 17 Jan", replyBy: "Fri 22 Jan" }),
    ]) {
      assert.doesNotMatch(said, BANNED, said);
    }
  });

  test("the Accepted email's fingerprint is what it was: a chase's line is never in the sample", () => {
    const lines = wordsLib.outcomeLines("accept", wordsLib.OUTCOME_SAMPLE, null);
    assert.equal("above" in lines, false);
    const above = wordsLib.outcomeLines("accept", { ...wordsLib.OUTCOME_SAMPLE, above: wordsLib.OFFER_REMINDER_LINE }, null);
    assert.equal(above.above, wordsLib.OFFER_REMINDER_LINE);
    assert.equal(above.preheader, wordsLib.OFFER_REMINDER_LINE);
  });

  test("the withdrawal's reason box carries the quiet line, and every route asks the view-as guard first", () => {
    const dialog = stripSource(readFileSync(join(ROOT, "src", "features", "applications", "intakeReview", "ChaseDialog.tsx"), "utf8"));
    assert.match(dialog, /<MayReadLine id=/);
    for (const name of ["remind", "more-time", "withdraw", "remind-everyone"]) {
      const source = readFileSync(join(ROOT, "src", "app", "api", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "decide", name, "route.ts"), "utf8");
      const body = source.slice(source.indexOf("export async function POST"));
      assert.ok(body.indexOf("assertNotImpersonating()") < body.indexOf("getCurrentUser()"), name);
    }
  });

  test("the bodies are read before anything else: a wrong one is a 400 for everybody, a reason past its limit refused rather than cut", async () => {
    const parse = await lib("applications", "intakes", "decide", "parse.ts");
    assert.equal(parse.parseRemindEveryone({ hours: 12, emails: 1 }).ok, false);
    assert.equal(parse.parseRemindEveryone({ hours: 48, emails: 0 }).ok, false);
    assert.equal(parse.parseRemindEveryone({ hours: "48", emails: 1 }).ok, false);
    assert.deepEqual(parse.parseRemindEveryone({ hours: 72, emails: 3 }), { ok: true, value: { hours: 72, emails: 3 } });
    assert.equal(parse.parseMoreTime({ uid: "bea", replyBy: "next week" }).ok, false);
    assert.equal(parse.parseMoreTime({ uid: "bea", replyBy: "2027-02-30" }).ok, false);
    assert.deepEqual(parse.parseWithdraw({ uid: "bea", reason: "x".repeat(501), message: "Hi" }), { ok: false, error: chaseWords.WITHDRAW_REASON_TOO_LONG });
    fresh();
    await offer("bea");
    for (const [route, body] of [[remindRoute, {}], [moreTimeRoute, { uid: "bea", replyBy: "soon" }], [withdrawRoute, { uid: "bea", reason: 5 }], [everyoneRoute, { hours: 48 }]]) {
      const before = everything();
      assert.equal((await call("tess", route.POST, P(), { body })).status, 400);
      assert.equal(everything(), before);
    }
  });

  test("the pure answers: a withdrawn place's pill and a withdrawal's Decision", () => {
    const withdrawn = standsLib.placeStandsOf({ result: { outcome: "withdrawn", sentAt: PAST, replyBy: REPLY_BY }, reply: null }, "2027-01-25");
    assert.deepEqual(withdrawn, { state: "withdrawn", tone: "red", on: PAST });
    assert.equal(standsLib.PLACE_PILL.withdrawn, "Withdrawn");
    assert.equal(chaseLib.daysBetween("2027-01-22", "2027-01-25"), 3);
  });
});

// ---------------------------------------------------------------------------
// 10. The screens, drawn
// ---------------------------------------------------------------------------

describe("10. Needs you and its dialogs, drawn", () => {
  globalThis.__chaseH = createElement;
  const pressed = { buttons: [] };
  globalThis.__chaseScreens = pressed;
  const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
  const { loadTs: loadScreen } = createLoader({
    stubs: new Map([
      ["server-only", "export {};"],
      ["next/navigation", "export function useRouter() { return { refresh() {} }; }"],
      [
        "@/components/ui/Modal",
        "export default ({ ariaLabel, onClose, children }) => globalThis.__chaseH('section', { 'data-dialog': ariaLabel }, typeof children === 'function' ? children(() => onClose()) : children);",
      ],
      [
        "@/components/ui/Hydrated",
        "const words = (children) => [].concat(children).filter((each) => typeof each === 'string').join('');\n" +
          "export function HydratedButton({ children, ...rest }) { globalThis.__chaseScreens.buttons.push({ words: words(children), disabled: rest.disabled === true, press: rest.onClick }); return globalThis.__chaseH('button', { type: 'button', disabled: rest.disabled }, children); }\n" +
          "export function HydratedUiButton({ children, trailing, variant, size, ...rest }) { globalThis.__chaseScreens.buttons.push({ words: words(children), disabled: rest.disabled === true, press: rest.onClick, variant }); return globalThis.__chaseH('button', { type: 'button', disabled: rest.disabled }, children, trailing); }",
      ],
      ...["./decide.module.css", "./chase.module.css", "./groupAskDecision.module.css", "./Modal.module.css", "./ChoiceCards.module.css", "./OptionRow.module.css", "./Input.module.css", "./MayReadLine.module.css", "./Chip.module.css", "./Button.module.css", "./Notice.module.css"].map((path) => [path, CLASS_NAMES]),
    ]),
  });
  const textOf = (html) => html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "’").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const API = `/api/admissions/forms/${TERM}/programmes/${INTAKE}/decide`;

  async function chaseView(now = PAST) {
    fresh();
    await offer("bea");
    return (await offers("tess", now)).view;
  }

  test("the box: Needs you, how many things, each line with its dot and its buttons; nothing drawn with nothing to say", async () => {
    const view = await chaseView();
    const Box = (await loadScreen("features/applications/intakeReview/OffersNeedsYou.tsx")).default;
    pressed.buttons = [];
    const html = renderToStaticMarkup(createElement(Box, { chase: view.chase, api: view.api }));
    const plain = textOf(html);
    for (const words of ["Needs you", view.chase.head, "Bea Lindqvist hasn’t answered, 3 days past the date", "Offered Sun 17 Jan. The reply was due Fri 22 Jan."]) {
      assert.ok(plain.includes(words), `the box lacks ${words}`);
    }
    assert.deepEqual(
      pressed.buttons.map((each) => each.words).filter((words) => ["Remind", "Give more time", "Withdraw the offer"].includes(words)),
      ["Remind", "Give more time", "Withdraw the offer"],
    );
    assert.match(html, /class="dot" aria-hidden="true"/, "the amber dot, beside the words that say the same");
    const none = renderToStaticMarkup(createElement(Box, { chase: { ...view.chase, lines: [], head: null }, api: view.api }));
    assert.equal(none, "");
  });

  test("the dialog: its box, the three cards with their lines, the stand line, and a main button that follows the choice", async () => {
    const view = await chaseView();
    const Dialog = (await loadScreen("features/applications/intakeReview/ChaseDialog.tsx")).default;
    const draw = (first) => {
      pressed.buttons = [];
      const html = renderToStaticMarkup(
        createElement(Dialog, { open: true, onClose() {}, api: API, dialog: view.chase.dialogs.bea, first, untested: view.chase.untested, onDone() {}, adminFirst: CLEAR }),
      );
      return { html, plain: textOf(html) };
    };
    const remind = draw("remind");
    for (const words of [
      "Bea Lindqvist hasn’t answered",
      "Sent", "Sun 17 Jan, an offer with the group to follow", "Read the email",
      "Reply by", "Fri 22 Jan", "3 days ago",
      "Reminders", "None yet",
      "Remind", "Sends the offer again. The date stays Fri 22 Jan.",
      "Give more time", "Sends the offer again with the new date.",
      "Withdraw the offer", "Tells Bea, and the place goes back: 24 left, not 23.",
      "Until you choose, the offer stands.",
      "Leave it for now", "Remind and email Bea",
    ]) assert.ok(remind.plain.includes(words), `the dialog lacks ${words}`);
    assert.match(remind.html, /data-dialog="Bea Lindqvist hasn’t answered"/);
    assert.equal(pressed.buttons.find((each) => each.words === "Remind and email Bea").disabled, false);
    // Give more time: the day to choose, from today (Bea's own day has passed), and nothing pressable until one is chosen.
    const more = draw("more-time");
    assert.ok(more.plain.includes("New date"));
    const from = view.chase.dialogs.bea.moreTimeFrom;
    assert.equal(from, PAST.toISOString().slice(0, 10), "her day has passed, so from today");
    assert.match(more.html, new RegExp(`type="date"[^>]*min="${from}"|min="${from}"[^>]*type="date"`));
    assert.equal(pressed.buttons.find((each) => each.words === "Give more time and email Bea").disabled, true);
    // Withdraw: the reason with the quiet line beside it, the email from the approved words, and its test first.
    const withdrawn = draw("withdraw");
    for (const words of [
      "Why, for the team",
      "Write this as if the person may read it.",
      "Kept with the decision and read by this course’s lead and admins. It is never sent.",
      "Subject", "Your place on AGI Strategy Fellowship",
      "Your message to them",
      "Withdraw the offer and email Bea",
    ]) assert.ok(withdrawn.plain.includes(words), `the withdrawal lacks ${words}`);
    assert.ok(withdrawn.html.includes("Hi Bea, we offered you a place on AGI Strategy Fellowship on Sun 17 Jan"), "the message box starts from the approved words");
    assert.match(withdrawn.html, /aria-describedby="chase-reason-bea-quiet chase-reason-bea-hint"/);
    assert.equal(pressed.buttons.find((each) => each.words === "Withdraw the offer and email Bea").disabled, true, "no reason yet");
  });

  test("the withdrawal's email untested: the dialog says so and offers the test, and the press waits for it", async () => {
    fresh();
    await offer("bea");
    world.db.poke(settingsPath(INTAKE), { emailTests: testedSettings(INTAKE, ["accept"]).emailTests });
    const view = (await offers("tess")).view;
    const Dialog = (await loadScreen("features/applications/intakeReview/ChaseDialog.tsx")).default;
    pressed.buttons = [];
    const plain = textOf(
      renderToStaticMarkup(
        createElement(Dialog, { open: true, onClose() {}, api: API, dialog: view.chase.dialogs.bea, first: "withdraw", untested: view.chase.untested, onDone() {}, adminFirst: CLEAR }),
      ),
    );
    assert.ok(plain.includes("Send yourself the Offer withdrawn test first. Each kind of email needs one test to yourself per intake."));
    assert.ok(pressed.buttons.some((each) => each.words === "Send me the Offer withdrawn test"));
  });

  test("for the lead the dialog draws no choice until the marker's answer, and with the marker draws it in place of Withdraw", async () => {
    const view = await chaseView();
    const { MARKER_NOT_LOADED } = await lib("applications", "intakes", "decide", "adminFirstWords.ts");
    const Dialog = (await loadScreen("features/applications/intakeReview/ChaseDialog.tsx")).default;
    const draw = (adminFirst, first = "withdraw") => {
      pressed.buttons = [];
      const html = renderToStaticMarkup(
        createElement(Dialog, { open: true, onClose() {}, api: API, dialog: view.chase.dialogs.bea, first, untested: view.chase.untested, onDone() {}, adminFirst, retryAdminFirst() {} }),
      );
      return { html, plain: textOf(html), buttons: pressed.buttons.map((each) => each.words) };
    };
    const BOX = ["Bea Lindqvist hasn’t answered", "Sun 17 Jan, an offer with the group to follow", "Fri 22 Jan", "3 days ago", "None yet", "Until you choose, the offer stands."];
    // Not answered yet, or never asked: the box, "Loading." and nothing to choose; only Read the email and Leave it for now.
    for (const adminFirst of [{ state: "asking" }, undefined]) {
      const asking = draw(adminFirst);
      for (const words of [...BOX, "Loading."]) assert.ok(asking.plain.includes(words), `${JSON.stringify(adminFirst)}: the dialog lacks ${words}`);
      assert.doesNotMatch(asking.html, /type="radio"|<textarea|type="date"/, `${JSON.stringify(adminFirst)}: a choice was drawn before the marker's answer`);
      assert.deepEqual(asking.buttons, ["Read the email", "Leave it for now"]);
    }
    // The answer failed: its failure and Try again, and still nothing to choose.
    const failed = draw({ state: "failed", error: MARKER_NOT_LOADED });
    assert.ok(failed.plain.includes(MARKER_NOT_LOADED));
    assert.doesNotMatch(failed.html, /type="radio"|<textarea/);
    assert.deepEqual(failed.buttons, ["Read the email", "Try again", "Leave it for now"]);
    // The marker, opened on Withdraw: Remind and Give more time stay, Withdraw is not drawn, the marker is in its place,
    // and nothing is picked, so there is no main button.
    const marked = draw({ state: "marked", admins: ["Zach Levin"] });
    for (const words of [...BOX, "An admin decides this one.", "To talk about it, ask Zach Levin.", "Sends the offer again. The date stays Fri 22 Jan.", "Sends the offer again with the new date."]) {
      assert.ok(marked.plain.includes(words), `with the marker, the dialog lacks ${words}`);
    }
    assert.ok(!marked.plain.includes("Tells Bea, and the place goes back") && !marked.plain.includes("Why, for the team"), "Withdraw is drawn beside the marker");
    assert.equal((marked.html.match(/type="radio"/g) ?? []).length, 2);
    assert.doesNotMatch(marked.html, /checked=""|<textarea/);
    assert.deepEqual(marked.buttons, ["Read the email", "Leave it for now"]);
    // Opened on Remind, with the marker: Remind is picked and goes.
    assert.ok(draw({ state: "marked", admins: ["Zach Levin"] }, "remind").buttons.includes("Remind and email Bea"));
    // Nothing waits for an admin: Withdraw is there, and no marker.
    const clear = draw(CLEAR);
    assert.ok(clear.buttons.includes("Withdraw the offer and email Bea") && clear.plain.includes("Tells Bea, and the place goes back"));
    assert.ok(!clear.plain.includes("An admin decides this one."));
  });

  test("Remind everyone, drawn: the three windows with their counts, 48 chosen, the table, who is left out and why, and the button's count", async () => {
    fresh({ replyBy: LATER });
    await offer("bea");
    await offer("ines");
    logRow(1, "bea", new Date(PAST.getTime() - 30 * 3_600_000));
    const view = (await offers("tess")).view;
    const Dialog = (await loadScreen("features/applications/intakeReview/RemindEveryoneDialog.tsx")).default;
    pressed.buttons = [];
    const html = renderToStaticMarkup(createElement(Dialog, { open: true, onClose() {}, api: API, everyone: view.chase.everyone, untested: null, onDone() {} }));
    const plain = textOf(html);
    for (const words of [
      "Remind everyone who hasn’t answered",
      "Last emailed more than",
      "24 hours ago", "2 people", "48 hours ago", "1 person", "72 hours ago",
      "Who gets it", "Last sent", "When", "This will be",
      "Ines Carvalho", "The offer", "Sun 17 Jan", "1st reminder",
      "1 person is left out:", "1 was emailed in the last 48 hours.",
      "Each person gets their own offer again, with one line above it: “A reminder: we haven’t had your answer yet.”",
      "Each person’s button opens their own page.",
      "Cancel", "Remind 1 person",
    ]) assert.ok(plain.includes(words), `the dialog lacks ${words}`);
    assert.ok(!plain.includes("Bea Lindqvist"), "Bea was emailed in the last 48 hours: not in the table at 48");
    // It opens on 48 hours: that window's radio, and no other, is ticked.
    assert.equal((html.match(/checked=""/g) ?? []).length, 1);
    assert.match(html, /name="remind-everyone-hours" checked=""\/>(?:(?!<label).)*48 hours ago/);
  });
});

describe("10b. the dialogs' presses", () => {
  const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
  const pressed = { buttons: [], dismissed: 0 };
  globalThis.__chasePress = pressed;
  globalThis.__chasePressH = createElement;
  const { loadTs: loadScreen } = createLoader({
    stubs: new Map([
      ["server-only", "export {};"],
      ["next/navigation", "export function useRouter() { return { refresh() {} }; }"],
      [
        "@/components/ui/Modal",
        "export default ({ ariaLabel, onClose, children }) => globalThis.__chasePressH('section', { 'data-dialog': ariaLabel }, typeof children === 'function' ? children(() => { globalThis.__chasePress.dismissed += 1; onClose(); }) : children);",
      ],
      [
        "@/components/ui/Hydrated",
        "const words = (children) => [].concat(children).filter((each) => typeof each === 'string').join('');\n" +
          "export function HydratedButton({ children, ...rest }) { globalThis.__chasePress.buttons.push({ words: words(children), press: rest.onClick }); return globalThis.__chasePressH('button', { type: 'button' }, children); }\n" +
          "export function HydratedUiButton({ children, trailing, variant, size, ...rest }) { globalThis.__chasePress.buttons.push({ words: words(children), disabled: rest.disabled === true, press: rest.onClick }); return globalThis.__chasePressH('button', { type: 'button' }, children, trailing); }",
      ],
      ...["./decide.module.css", "./chase.module.css", "./groupAskDecision.module.css", "./Modal.module.css", "./ChoiceCards.module.css", "./OptionRow.module.css", "./Input.module.css", "./MayReadLine.module.css", "./Chip.module.css", "./Button.module.css", "./Notice.module.css"].map((path) => [path, CLASS_NAMES]),
    ]),
  });
  const API = `/api/admissions/forms/${TERM}/programmes/${INTAKE}/decide`;

  /** Presses `button`, with the route stood in answering `answer`, and says what was asked of it and what was told. */
  async function press(button, answer) {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      calls.push({ url, method: init.method, body: JSON.parse(init.body) });
      return { ok: answer.status === 200, status: answer.status, json: async () => answer.body };
    };
    try {
      button.press();
      for (let tick = 0; tick < 6; tick += 1) await new Promise((resolve) => setImmediate(resolve));
    } finally {
      globalThis.fetch = real;
    }
    return calls;
  }

  test("Remind presses its route with the person, and tells what happened; a refusal is said in the server's words", async () => {
    fresh();
    await offer("bea");
    const view = (await offers("tess")).view;
    const Dialog = (await loadScreen("features/applications/intakeReview/ChaseDialog.tsx")).default;
    const told = [];
    pressed.buttons = [];
    pressed.dismissed = 0;
    renderToStaticMarkup(
      createElement(Dialog, { open: true, onClose() {}, api: API, dialog: view.chase.dialogs.bea, first: "remind", untested: view.chase.untested, onDone: (words) => told.push(words), adminFirst: CLEAR }),
    );
    const button = pressed.buttons.find((each) => each.words === "Remind and email Bea");
    const calls = await press(button, { status: 200, body: { ok: true, emailed: true, why: null, reminders: 1 } });
    assert.deepEqual(calls, [{ url: `${API}/remind`, method: "POST", body: { uid: "bea" } }]);
    assert.deepEqual(told, ["Bea was reminded by email."]);
    assert.equal(pressed.dismissed, 1);
  });

  test("a withdrawal refused because an admin decides it turns the dialog to the marker: nothing told, nothing closed", async () => {
    fresh();
    await offer("bea");
    const view = (await offers("tess")).view;
    const Dialog = (await loadScreen("features/applications/intakeReview/ChaseDialog.tsx")).default;
    for (const [answer, turnedTo] of [
      [{ status: 403, body: { error: "An admin decides this one. To talk about it, ask Zach Levin.", marker: { admins: ["Zach Levin"] } } }, [["Zach Levin"]]],
      [{ status: 409, body: { error: "This place is no longer an offer waiting for their answer." } }, []],
    ]) {
      const told = [];
      const turned = [];
      pressed.buttons = [];
      pressed.dismissed = 0;
      renderToStaticMarkup(
        createElement(Dialog, {
          open: true, onClose() {}, api: API, dialog: view.chase.dialogs.bea, first: "withdraw", untested: view.chase.untested,
          onDone: (words) => told.push(words), adminFirst: CLEAR, onAdminFirst: (admins) => turned.push(admins),
        }),
      );
      const button = pressed.buttons.find((each) => each.words === "Withdraw the offer and email Bea");
      const calls = await press(button, answer);
      assert.deepEqual(calls.map((each) => each.url), [`${API}/withdraw`]);
      assert.deepEqual(turned, turnedTo, `a ${answer.status}`);
      assert.deepEqual([told, pressed.dismissed], [[], 0]);
    }
  });

  test("Remind everyone presses its route with the hours and the count it showed, and says how many were reminded", async () => {
    fresh({ replyBy: LATER });
    await offer("bea");
    const view = (await offers("tess")).view;
    const Dialog = (await loadScreen("features/applications/intakeReview/RemindEveryoneDialog.tsx")).default;
    const told = [];
    pressed.buttons = [];
    renderToStaticMarkup(createElement(Dialog, { open: true, onClose() {}, api: API, everyone: view.chase.everyone, untested: null, onDone: (words) => told.push(words) }));
    const button = pressed.buttons.find((each) => each.words === "Remind 1 person");
    const calls = await press(button, { status: 200, body: { ok: true, emailed: 1, failed: 0, skipped: 0 } });
    assert.deepEqual(calls, [{ url: `${API}/remind-everyone`, method: "POST", body: { hours: 48, emails: 1 } }]);
    assert.deepEqual(told, ["1 person was reminded by email."]);
  });
});

// ---------------------------------------------------------------------------
// 11. The intake's home
// ---------------------------------------------------------------------------

describe("11. the home's Needs you lines about offers", () => {
  const offerLines = async () => (await lib("applications", "intakes", "home", "offerLines.ts")).offerLinesOf;
  const person = (uid, name, replyBy, offeredOn = { key: "2027-01-17", words: "Sun 17 Jan" }, status = "offered") => ({
    uid,
    name,
    email: null,
    isAdmin: false,
    filters: [],
    roles: [{ kind: "participant", from: "application", place: { status, offeredOn, replyBy, saidYesOn: null, group: null, endedOn: null, marks: { secondPlace: false, byInvitation: false }, placeWithoutOffer: false, noApplication: false, applicationKeptBack: false } }],
  });
  const day = (key, words) => ({ key, words });
  const HREF = "/x/offers";

  test("past the date as the Offers view says it; due tomorrow; and the rest in one line, singular and plural, each to the Offers view", async () => {
    const lines = (await offerLines())(
      [
        person("bea", "Bea Lindqvist", day("2027-01-22", "Fri 22 Jan")),
        person("ines", "Ines Carvalho", day("2027-01-26", "Tue 26 Jan")),
        person("cora", "Cora Hale", day("2027-02-09", "Tue 9 Feb")),
        person("dina", "Dina Ward", day("2027-02-09", "Tue 9 Feb")),
        person("wen", "Wen Zhao", day("2027-02-09", "Tue 9 Feb"), undefined, "coming"),
        person("tess", "Tess Okoro", day("2027-01-19", "Tue 19 Jan")),
      ],
      "tess",
      "2027-01-25",
      HREF,
    );
    assert.deepEqual(lines, [
      { key: "offer-past:bea", tone: "warning", title: "Bea Lindqvist hasn’t answered, 3 days past the date", detail: "Offered Sun 17 Jan. The reply was due Fri 22 Jan.", action: { href: HREF, label: "See the offer" } },
      { key: "offer-tomorrow:ines", tone: "warning", title: "Ines Carvalho’s reply is due tomorrow", detail: "Offered a place early on Sun 17 Jan. No answer yet.", action: { href: HREF, label: "See the offer" } },
      { key: "offers-waiting", tone: "warning", title: "2 offers are waiting for a reply", detail: "Cora Hale and Dina Ward have until Tue 9 Feb.", action: { href: HREF, label: "See both" } },
    ]);
    const one = (await offerLines())([person("cora", "Cora Hale", day("2027-02-09", "Tue 9 Feb"))], "tess", "2027-01-25", HREF);
    assert.deepEqual([one[0].title, one[0].detail, one[0].action.label], ["1 offer is waiting for a reply", "Cora Hale has until Tue 9 Feb.", "See the offer"]);
    const many = (await offerLines())(
      ["a", "b", "c", "d"].map((uid, at) => person(uid, `Person ${uid}`, at < 3 ? day("2027-02-09", "Tue 9 Feb") : day("2027-03-18", "Thu 18 Mar"))),
      "tess",
      "2027-01-25",
      HREF,
    );
    assert.deepEqual([many[0].title, many[0].detail, many[0].action.label], ["4 offers are waiting for a reply", "The first reply is due Tue 9 Feb.", "See the 4"]);
    const same = (await offerLines())(["a", "b", "c"].map((uid) => person(uid, `Person ${uid}`, day("2027-02-09", "Tue 9 Feb"))), "tess", "2027-01-25", HREF);
    assert.equal(same[0].detail, "Person a, Person b and 1 more have until Tue 9 Feb.");
    const none = (await offerLines())([person("a", "Person a", null)], "tess", "2027-01-25", HREF);
    assert.equal(none[0].detail, "No day to reply by was set.");
    assert.deepEqual((await offerLines())([], "tess", "2027-01-25", HREF), []);
  });

  test("on the home itself, for the lead and an admin, from the list it already reads", async () => {
    fresh();
    await offer("bea");
    const home = await lib("applications", "intakes", "home", "load.ts");
    for (const who of ["tess", "zach"]) {
      const answer = await home.loadIntakeHome(world.db, as(who), TERM, INTAKE, PAST);
      assert.equal(answer.status, "ok", `${who}: ${answer.status}`);
      const line = answer.home.needsYou.find((each) => each.key === "offer-past:bea");
      assert.ok(line, `${who}: ${JSON.stringify(answer.home.needsYou.map((each) => each.key))}`);
      assert.equal(line.title, "Bea Lindqvist hasn’t answered, 3 days past the date");
      assert.equal(line.action.href, `/admin/admissions/forms/${TERM}/programmes/${INTAKE}/offers`);
    }
  });
});

// ---------------------------------------------------------------------------
// 12. A person whose decisions an admin makes alone
// ---------------------------------------------------------------------------

describe("12. a person whose decisions an admin makes alone", () => {
  const FLAG_AT = new Date("2026-11-20T10:00:00Z");
  /** A Deprioritise flag on each of `uids`: the kind that means an admin decides their applications alone. Made up. */
  const flag = (...uids) => {
    for (const uid of uids) {
      world.db.seed(`memberConductFlags/${uid}`, {
        uid,
        entries: [
          {
            id: "chaseflag001", kind: "deprioritise", about: { kind: "other", label: "Made up for this file" }, reason: "Made-up words zq5521.",
            setByUid: "zach", setByName: "Zach Levin", setAt: FLAG_AT, reasonByUid: "zach", reasonByName: "Zach Levin", reasonAt: FLAG_AT,
            changedByUid: null, changedByName: null, changedAt: null, lookAgainOn: "2099-03-17",
          },
        ],
        updatedAt: FLAG_AT,
      });
    }
  };
  const openings = () => world.db.paths().filter((path) => path.startsWith("recordOpenings/"));
  const showings = () =>
    openings()
      .map((path) => world.db.read(path))
      .filter((row) => row.kind === "conduct-flag-marker")
      .map((row) => ({ actorUid: row.actorUid, subjectUids: row.subjectUids, where: row.where }));
  /** Everything but the record of openings: what a refused press may not change. */
  const allButOpenings = () => JSON.stringify(world.db.paths().filter((path) => !path.startsWith("recordOpenings/")).sort().map((path) => [path, world.db.read(path)]));
  const ADMINS = ["Zach Levin"];
  const BODY = { uid: "bea", reason: "No answer after the day.", message: "Hi Bea, we withdrew it." };

  test("Withdraw is refused for the lead with the marker's words, its showing recorded first; nothing written, nobody emailed; an admin withdraws", async () => {
    const words = await lib("applications", "intakes", "decide", "adminFirstWords.ts");
    fresh();
    await offer("bea");
    // Flagged after the offer went: the lead's withdrawal is a change to a decision that was sent.
    flag("bea");
    world.mail.length = 0;
    const before = allButOpenings();
    const refused = await call("tess", withdrawRoute.POST, P(), { body: BODY });
    assert.deepEqual([refused.status, refused.body], [403, { error: words.adminFirstRefusal(ADMINS), marker: { admins: ADMINS } }]);
    assert.deepEqual(showings(), [{ actorUid: "tess", subjectUids: ["bea"], where: "refused" }]);
    assert.equal(allButOpenings(), before, "a refused withdrawal wrote something");
    assert.equal(world.mail.length, 0);
    assert.equal(world.db.read(appPath("bea")).result.outcome, "accept", "the offer still stands");
    // The function itself answers the same, and records the showing again.
    const again = await withdraw("tess", "bea", BODY);
    assert.deepEqual([again.ok, again.status, again.error, again.marker], [false, 403, words.adminFirstRefusal(ADMINS), { admins: ADMINS }]);
    assert.equal(showings().length, 2);
    // A reviewer is told "Not found", as always, and nothing is recorded for it.
    const reviewer = await call("lloyd", withdrawRoute.POST, P(), { body: BODY });
    assert.deepEqual([reviewer.status, reviewer.body.error], [404, "Not found"]);
    assert.equal(showings().length, 2);
    // An admin is never refused and never shown it: the offer is withdrawn and the person emailed.
    const admin = await call("zach", withdrawRoute.POST, P(), { body: BODY });
    assert.equal(admin.status, 200, JSON.stringify(admin.body));
    assert.deepEqual(world.mail.map((each) => each.kind), ["offer-withdrawn"]);
    assert.equal(world.db.read(appPath("bea")).result.outcome, "withdrawn");
    assert.equal(showings().length, 2);
  });

  test("Remind and Give more time go for them as the lead, and Remind everyone reaches them; nothing is recorded", async () => {
    fresh();
    await offer("bea");
    flag("bea");
    world.mail.length = 0;
    assert.equal((await call("tess", remindRoute.POST, P(), { body: { uid: "bea" } })).status, 200);
    assert.equal((await call("tess", moreTimeRoute.POST, P(), { body: { uid: "bea", replyBy: LATER } })).status, 200);
    assert.deepEqual(world.mail.map((each) => [each.to, each.kind]), [["bea-zq@example.com", "offer-reminder"], ["bea-zq@example.com", "offer-more-time"]]);
    assert.deepEqual(openings(), []);
    fresh({ replyBy: LATER });
    await offer("bea");
    await offer("ines");
    flag("bea");
    world.mail.length = 0;
    const everyone = await remindLib.remindEveryone(world.db, as("tess"), TERM, INTAKE, { hours: 48, emails: 2 }, PAST);
    assert.deepEqual(everyone.value, { emailed: 2, failed: 0, skipped: 0 });
    assert.deepEqual(world.mail.map((each) => each.to).sort(), ["bea-zq@example.com", "ines-zq@example.com"]);
    assert.deepEqual(openings(), []);
  });

  test("an id with no sent application, or with no offer waiting: the withdrawal answers exactly as for nobody flagged, and nothing is recorded", async () => {
    /** Who each case is: nobody applied; Wen applied to the term's other intake only; Dina's is a draft; Cora's is kept back; Ines's is sent with nothing offered. */
    const SUBJECTS = [["no application", "nobody"], ["the other intake only", "wen"], ["a draft", "dina"], ["kept back", "cora"], ["nothing offered", "ines"]];
    const seedSubjects = (caller, flagged) => {
      fresh();
      world.db.seed(appPath("wen", INTAKE_TWO), sentApp("wen", INTAKE_TWO));
      world.db.seed(appPath("dina"), sentApp("dina", INTAKE, { stage: "started", sentAt: null }));
      world.db.seed(appPath("cora"), sentApp("cora", INTAKE, { keptBack: { reason: "unconfirmed-email", email: "unconfirmed", at: t(1) } }));
      world.db.seed(appPath(caller), { ...sentApp("bea"), uid: caller, displayName: CAST[caller].displayName, email: `${caller}-zq@example.com` });
      if (flagged) flag(...SUBJECTS.map(([, uid]) => uid), caller);
    };
    const seen = {};
    for (const who of ["tess", "lloyd", "zach"]) {
      for (const [kind, uid] of [...SUBJECTS, ["the caller's own", who]]) {
        seedSubjects(who, false);
        const plain = await call(who, withdrawRoute.POST, P(), { body: { ...BODY, uid } });
        seedSubjects(who, true);
        world.mail.length = 0;
        const flagged = await call(who, withdrawRoute.POST, P(), { body: { ...BODY, uid } });
        assert.deepEqual([flagged.status, flagged.body], [plain.status, plain.body], `${who} on ${kind}`);
        assert.deepEqual(openings(), [], `${who} on ${kind}: something was recorded`);
        assert.equal(world.mail.length, 0, `${who} on ${kind}: somebody was emailed`);
        seen[`${who} ${kind}`] = [plain.status, plain.body.error];
      }
    }
    // What they are, so the sameness is not two refusals of something else.
    const NOT_SENT = "That application has not been sent, so it cannot be decided.";
    for (const who of ["tess", "zach"]) {
      for (const kind of ["no application", "the other intake only", "a draft", "kept back"]) assert.deepEqual(seen[`${who} ${kind}`], [409, NOT_SENT], `${who} on ${kind}`);
      // CHANGED ON PURPOSE: nothing offered is told so in its own sentence, not as an offer answered.
      assert.deepEqual(seen[`${who} nothing offered`], [409, chaseWords.NOT_AN_OFFER_HERE], `${who}: nothing offered`);
      assert.deepEqual(seen[`${who} the caller's own`], [404, "Not found"], `${who}: their own`);
    }
    for (const kind of [...SUBJECTS.map(([each]) => each), "the caller's own"]) assert.deepEqual(seen[`lloyd ${kind}`], [404, "Not found"], `a reviewer on ${kind}`);
  });

  test("the Offers view is the same for them, records nothing, and says only whether the reader is an admin", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      await offer("bea", { by: "zach" });
      const plain = await offers(who);
      fresh();
      await offer("bea", { by: "zach" });
      flag("bea");
      const flagged = await offers(who);
      assert.equal(JSON.stringify(flagged), JSON.stringify(plain), `${who}: the Offers view differs for a flagged person`);
      assert.deepEqual(openings(), [], `${who}: loading the Offers view recorded something`);
      assert.equal(flagged.view.chase.admin, who === "zach");
      assert.deepEqual(flagged.view.chase.lines.find((each) => each.kind === "person").choices, ["remind", "more-time", "withdraw"]);
    }
  });

  test("the guard's order holds in the source: the marker after readChaseFacts, answered through the recorded refusal", () => {
    const source = stripSource(readFileSync(join(ROOT, "src", "lib", "applications", "intakes", "decide", "withdraw.ts"), "utf8"));
    const reads = source.indexOf("if (!read.ok) return read;");
    const asks = source.indexOf("if (await waitsForAnAdmin(db, tx, actor, facts.access, uid)) return WAITS_FOR_AN_ADMIN;");
    const firstCheck = source.indexOf("if (!app?.result || !decision) return refuse(409, NOT_WAITING_FOR_AN_ANSWER);");
    assert.ok(reads > -1 && asks > reads && firstCheck > asks, "the marker is asked before the chase's own checks have answered, or after the withdrawal's");
    for (const name of ["remind.ts", "moreTime.ts", "chaseFacts.ts"]) {
      const other = stripSource(readFileSync(join(ROOT, "src", "lib", "applications", "intakes", "decide", name), "utf8"));
      assert.doesNotMatch(other, /waitsForAnAdmin|needsAnAdminFirst|refuseForAnAdmin/, `${name} asks the marker`);
    }
  });
});

// ---------------------------------------------------------------------------
// 13. A place staff ended, and placing
// ---------------------------------------------------------------------------

describe("13. a place staff ended awaits no answer; a withdrawn offer is not placed", () => {
  /** Staff end `uid`'s place as the base's own suite seeds it: the mark on their application. */
  const endPlace = (uid, how = "taken-off") => world.db.poke(appPath(uid), { placeEnded: { how, at: PAST, byUid: "tess" } });

  test("Remind, Give more time and Withdraw on an ended place are refused exactly as on an answered offer, as the lead and an admin, writing nothing", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      await offer("bea");
      await offer("ines");
      // Ines answered: the refusal every chase gives an offer that no longer waits.
      world.db.poke(appPath("ines"), { reply: { answer: "coming", at: PAST } });
      const answered = [await remind(who, "ines"), await moreTime(who, "ines", LATER), await withdraw(who, "ines")].map((done) => [done.ok, done.status, done.error]);
      assert.deepEqual(answered, Array(3).fill([false, 409, chaseWords.NOT_WAITING_FOR_AN_ANSWER]), who);
      endPlace("bea");
      world.mail.length = 0;
      const before = everything();
      const ended = [await remind(who, "bea"), await moreTime(who, "bea", LATER), await withdraw(who, "bea")].map((done) => [done.ok, done.status, done.error]);
      assert.deepEqual(ended, answered, `${who}: an ended place is refused as an answered offer is`);
      assert.equal(everything(), before, `${who}: something was written`);
      assert.equal(world.mail.length, 0);
      // Through the route, the same sentence.
      const route = await call(who, withdrawRoute.POST, P(), { body: { uid: "bea", reason: "Why", message: "Hi Bea" } });
      assert.deepEqual([route.status, route.body], [409, { error: chaseWords.NOT_WAITING_FOR_AN_ANSWER }]);
    }
    // The pure question, through the one function that says whether a place is held.
    const app = { result: { outcome: "accept", sentAt: SENT_AT, replyBy: REPLY_BY }, reply: null, replyWasGiven: false };
    const decision = { sent: [{ at: SENT_AT, byUid: "tess", outcome: "accept" }], reversals: [], unreadable: false };
    assert.notEqual(chaseLib.offerAwaitingAnswer(app, decision), null);
    assert.equal(chaseLib.offerAwaitingAnswer({ ...app, placeEnded: { how: "left", at: PAST, byUid: "zach" } }, decision), null);
  });

  test("Needs you, the Offers view's count and Remind everyone never name it, nor count it as left out; its pill is the base's", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      await offer("bea");
      await offer("ines");
      const before = (await offers(who)).view;
      assert.deepEqual(before.chase.lines.filter((each) => each.kind === "person").map((each) => each.uid).sort(), ["bea", "ines"]);
      endPlace("bea");
      const { view } = await offers(who);
      // Needs you: Ines alone, and the line for Remind everyone counts her alone.
      assert.deepEqual(view.chase.lines.filter((each) => each.kind === "person").map((each) => each.uid), ["ines"]);
      assert.equal(view.chase.dialogs.bea, undefined);
      assert.deepEqual(view.chase.lines.find((each) => each.kind === "everyone")?.count, 1);
      assert.equal(view.counts.offers, view.chase.lines.length);
      assert.equal(before.chase.lines.find((each) => each.kind === "everyone")?.count, 2);
      assert.equal(view.counts.offers, before.counts.offers - 1, `${who}: Bea's own line is still counted`);
      // Remind everyone: Bea is in no window and is not among those left out.
      for (const window of view.chase.everyone.windows) {
        assert.deepEqual(window.rows.map((each) => each.uid), ["ines"], `${who}, ${window.hours} hours`);
        assert.equal(window.leftOut, null, `${who}, ${window.hours} hours: somebody was counted as left out`);
      }
      // The press reaches Ines alone.
      world.mail.length = 0;
      const pressed = await remindLib.remindEveryone(world.db, as(who), TERM, INTAKE, { hours: 48, emails: 1 }, PAST);
      assert.deepEqual(pressed.value, { emailed: 1, failed: 0, skipped: 0 });
      assert.deepEqual(world.mail.map((each) => each.to), ["ines-zq@example.com"]);
      // The pill: the base's own, red, with who and when.
      const row = view.rows.find((each) => each.uid === "bea");
      assert.deepEqual([row.pills.place.label, row.pills.place.tone], ["Taken off", "danger"]);
    }
  });

  test("the home's lines never name it: the take-off's own write, the mark and the seat ended", async () => {
    const home = await lib("applications", "intakes", "home", "load.ts");
    for (const who of ["tess", "zach"]) {
      fresh();
      await offer("bea");
      await offer("ines");
      const keys = async () => (await home.loadIntakeHome(world.db, as(who), TERM, INTAKE, PAST)).home.needsYou.map((each) => each.key);
      assert.ok((await keys()).includes("offer-past:bea"), who);
      // A take-off ends the seat and marks the application in one transaction; nothing writes the mark alone.
      world.db.seed(seatPath("bea"), { runId: RUN.agiSpring, uid: "bea", courseId: "c", groupId: null, status: "removed", role: "learner", removedByUid: "tess", droppedOutAt: PAST });
      endPlace("bea");
      const after = await keys();
      assert.ok(!after.some((key) => key.endsWith(":bea")), `${who}: ${JSON.stringify(after)}`);
      assert.ok(after.includes("offer-past:ines"), who);
    }
  });

  test("a withdrawn offer is not on the placing board, among those not placed or the offers waiting, and cannot be held back", async () => {
    const placing = await lib("applications", "intakes", "whenFree", "read.ts");
    const hold = await lib("applications", "intakes", "placing", "holdBack.ts");
    const words = await lib("applications", "intakes", "placing", "words.ts");
    fresh();
    await offer("bea");
    const waiting = await placing.readPlacingWeeks(world.db, as("tess"), TERM, INTAKE, PAST);
    assert.equal(waiting.status, "ok", JSON.stringify(waiting));
    assert.ok(waiting.reading.offered.some((each) => each.uid === "bea"), "an offer waiting for its answer is named on the board");
    await withdraw("tess", "bea");
    for (const who of ["tess", "zach"]) {
      const read = await placing.readPlacingWeeks(world.db, as(who), TERM, INTAKE, PAST);
      assert.equal(read.status, "ok");
      assert.ok(!read.reading.people.some((each) => each.uid === "bea"), `${who}: among the people holding a place`);
      assert.ok(!read.reading.offered.some((each) => each.uid === "bea"), `${who}: among the offers waiting for a reply`);
      const before = everything();
      assert.deepEqual(await hold.setHeldBack(world.db, as(who), TERM, INTAKE, "bea", true, PAST), { ok: false, status: 409, error: words.HOLD_REFUSAL.notHolding });
      assert.equal(everything(), before);
    }
  });

  test("the person's page: an ended place's sentence wins over a withdrawn offer's, were both on one application", async () => {
    const own = await lib("applications", "intakes", "apply", "ownOutcome.ts");
    fresh();
    await offer("bea");
    await withdraw("tess", "bea");
    const app = (await mineLib.loadOwnApplicationPage(world.db, as("bea"), TERM, INTAKE, new Date())).outcome;
    assert.equal(app.kind, "withdrawn");
    const stored = world.db.read(appPath("bea"));
    const normalise = await lib("applications", "intakes", "apply", "normalise.ts");
    const both = normalise.normaliseIntakeApplication(`${TERM}__${INTAKE}__bea`, { ...stored, placeEnded: { how: "taken-off", at: PAST, byUid: "tess" } });
    assert.deepEqual(await own.readOutcomeCard(world.db, both, "AGI Strategy Fellowship", RUN.agiSpring, PAST, null, "AGI Strategy"), {
      kind: "withdrawn",
      said: "Your place on AGI Strategy has ended.",
    });
  });
});

// ---------------------------------------------------------------------------
// 14. An offer a chase has reached, and the rest
// ---------------------------------------------------------------------------

describe("14. an offer a chase has reached, and the rest", () => {
  const modelLib = { NOTHING_TO_SEND_AGAIN: "There is no email waiting to be sent again for this application." };
  const rowOf = async (who = "tess") => (await readLib.readReadyToSend(world.db, as(who), TERM, INTAKE)).value.emailNotSent.map((each) => each.uid);
  const resendNow = (who, uid, now = PAST) => resendLib.resendDecisionEmail(world.db, as(who), TERM, INTAKE, uid, now);
  /** An offer to `uid` whose own email did not go: the address was suppressed. */
  async function offerNotGone(uid) {
    world.mailFate = () => "suppressed";
    await offer(uid);
    world.mailFate = null;
    world.mail.length = 0;
  }
  /**
   * The addresses this copy of the site writes to, as the mail door's own setting says them (null: nobody, which is
   * how the world starts). Only a withdrawal's refusal asks it here: the world's mail door is a stand-in.
   */
  const writesTo = (address) => {
    if (address) process.env.EMAIL_AUDIENCE = address;
    else delete process.env.EMAIL_AUDIENCE;
  };

  test("the offer's email did not go, then Give more time went: off Ready to send, the resend refused, and their own day stands on their page and under Needs you, the intake's day moved or not", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      await offerNotGone("bea");
      assert.deepEqual(await rowOf(who), ["bea"], "before the chase the email waits to go again");
      const given = await moreTime(who, "bea", "2027-02-09");
      assert.deepEqual([given.ok, given.value?.emailed], [true, true]);
      assert.deepEqual(await rowOf(who), [], `${who}: the row is still listed`);
      for (const offerReplyBy of [REPLY_BY, "2027-03-05"]) {
        world.db.poke(settingsPath(INTAKE), { offerReplyBy });
        world.mail.length = 0;
        const before = everything();
        const again = await resendNow(who, "bea");
        assert.deepEqual([again.ok, again.status, again.error], [false, 409, modelLib.NOTHING_TO_SEND_AGAIN], `${who}, intake's day ${offerReplyBy}`);
        assert.equal(everything(), before);
        assert.equal(world.mail.length, 0);
      }
      assert.equal(world.db.read(appPath("bea")).result.replyBy, "2027-02-09");
      const page = await mineLib.loadOwnApplicationPage(world.db, as("bea"), TERM, INTAKE, PAST);
      assert.equal(page.outcome.offer.replyBy, "Tue 9 Feb");
      const line = (await offers(who, t(30))).view.chase.lines.find((each) => each.kind === "person" && each.uid === "bea");
      assert.equal(line.line, "Offered Sun 17 Jan. The reply was due Tue 9 Feb.");
    }
  });

  test("the same after a reminder went: off Ready to send, the resend refused, their day unchanged", async () => {
    fresh();
    await offerNotGone("bea");
    const reminded = await remind("tess", "bea");
    assert.equal(reminded.value.emailed, true);
    assert.deepEqual(await rowOf(), []);
    const again = await resendNow("zach", "bea");
    assert.deepEqual([again.status, again.error], [409, modelLib.NOTHING_TO_SEND_AGAIN]);
    assert.equal(world.db.read(appPath("bea")).result.replyBy, REPLY_BY);
  });

  test("a more time whose own email did not go: the row stays, and the resend sends their own day and never writes over it", async () => {
    fresh();
    await offerNotGone("bea");
    world.mailFate = () => "suppressed";
    assert.equal((await moreTime("tess", "bea", "2027-02-09")).value.emailed, false);
    world.mailFate = null;
    assert.deepEqual(await rowOf(), ["bea"], "nothing reached them, so the offer's email waits to go again");
    world.db.poke(settingsPath(INTAKE), { offerReplyBy: "2027-03-05" });
    world.mail.length = 0;
    const again = await resendNow("tess", "bea");
    assert.deepEqual([again.ok, again.value?.emailed], [true, true], JSON.stringify(again));
    assert.ok((await plain(world.mail[0])).includes("Please answer by Tue 9 Feb."), "the email names their own day");
    assert.equal(world.db.read(appPath("bea")).result.replyBy, "2027-02-09", "their day is not written over with the intake's");
    // With no more time on the record, the resend keeps today's rule: the intake's day, kept on their result.
    fresh();
    await offerNotGone("ines");
    world.db.poke(settingsPath(INTAKE), { offerReplyBy: "2027-03-05" });
    assert.equal((await resendNow("tess", "ines")).ok, true);
    assert.equal(world.db.read(appPath("ines")).result.replyBy, "2027-03-05");
  });

  test("Withdraw on an offer that reached nobody is refused, nothing written and nothing recorded of a marker; after a reminder went, it goes", async () => {
    const OFFER_NOT_REACHED = "The email with this offer did not go, so it can’t be withdrawn. Send it again from Ready to send.";
    assert.equal(chaseWords.OFFER_NOT_REACHED, OFFER_NOT_REACHED);
    // CHANGED ON PURPOSE: this sentence is said where the offer's email can still be sent from Ready to send, so the
    // copy of the site here writes to Bea's address (the next test holds an address held back from sending).
    writesTo("bea-zq@example.com");
    try {
      for (const who of ["tess", "zach"]) {
        fresh();
        await offerNotGone("bea");
        // A Deprioritise flag on Bea: the marker is still asked only where a withdrawal would be written.
        world.db.seed("memberConductFlags/bea", { uid: "bea", entries: [{ id: "chaseflag002", kind: "deprioritise", about: { kind: "other", label: "Made up" }, reason: "Made-up words.", setByUid: "zach", setByName: "Zach Levin", setAt: PAST, lookAgainOn: "2099-03-17" }], updatedAt: PAST });
        const before = everything();
        const refused = await call(who, withdrawRoute.POST, P(), { body: { uid: "bea", reason: "No answer.", message: "Hi Bea" } });
        assert.deepEqual([refused.status, refused.body], [409, { error: OFFER_NOT_REACHED }], who);
        assert.equal(everything(), before, `${who}: something was written or recorded`);
        assert.equal(world.mail.length, 0);
      }
    } finally {
      writesTo(null);
    }
    fresh();
    await offerNotGone("bea");
    assert.equal((await remind("tess", "bea")).value.emailed, true);
    const done = await withdraw("tess", "bea");
    assert.equal(done.ok, true, JSON.stringify(done));
    // An email that may have gone (the mail call threw) has reached them as far as anybody can say: it goes too.
    fresh();
    world.mailFate = () => "fail";
    await offer("bea");
    world.mailFate = null;
    assert.equal((await withdraw("tess", "bea")).ok, true);
  });

  test("an offer whose email may have gone, then a more time whose email did not go: the resend names their own day, the send keeps it, nothing writes it, and their page and Needs you say the same", async () => {
    for (const [who, fate] of [["tess", "suppressed"], ["zach", "fail"]]) {
      fresh();
      world.mailFate = () => "fail";
      await offer("bea");
      world.mailFate = () => fate;
      assert.equal((await moreTime("tess", "bea", "2027-02-09")).value.emailed, false, fate);
      world.mailFate = null;
      assert.deepEqual(await rowOf(who), ["bea"], `${fate}: nothing is known to have reached them, so the offer's email waits to go again`);
      const application = JSON.stringify(world.db.read(appPath("bea")));
      world.mail.length = 0;
      // The day the first send stored, Fri 22 Jan, has passed: their own day has not.
      const again = await resendNow(who, "bea");
      assert.deepEqual([again.ok, again.value?.emailed], [true, true], `${fate}: ${JSON.stringify(again)}`);
      const text = await plain(world.mail[0]);
      assert.ok(text.includes("Please answer by Tue 9 Feb."), text);
      assert.ok(!text.includes("Fri 22 Jan"), "never the day the first send stored");
      const entry = world.db.read(decisionPath("bea")).sent[0];
      assert.equal(entry.replyBy, "2027-02-09", "the send's entry keeps the day it went with");
      assert.ok(entry.text.includes("Please answer by Tue 9 Feb."), "Read the email is the email as it went");
      assert.equal(JSON.stringify(world.db.read(appPath("bea"))), application, "their own day is never written");
      const page = await mineLib.loadOwnApplicationPage(world.db, as("bea"), TERM, INTAKE, PAST);
      assert.equal(page.outcome.offer.replyBy, "Tue 9 Feb");
      const line = (await offers(who, t(30))).view.chase.lines.find((each) => each.kind === "person" && each.uid === "bea");
      assert.equal(line.line, "Offered Sun 17 Jan. The reply was due Tue 9 Feb.");
    }
  });

  test("an offer whose email may have gone and no more time: as before, the days its send stored, whatever the intake's day, and refused once they have passed", async () => {
    fresh();
    world.mailFate = () => "fail";
    await offer("bea");
    world.mailFate = null;
    world.db.poke(settingsPath(INTAKE), { offerReplyBy: LATER });
    const before = everything();
    world.mail.length = 0;
    const late = await resendNow("tess", "bea");
    assert.deepEqual([late.ok, late.status, late.error], [false, 409, "That offer’s day to reply by, Fri 22 Jan, has passed, so its email is not sent again."]);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
    const early = await resendNow("tess", "bea", t(6));
    assert.deepEqual([early.ok, early.value?.emailed], [true, true], JSON.stringify(early));
    assert.ok((await plain(world.mail[0])).includes("Please answer by Fri 22 Jan."));
    assert.equal(world.db.read(appPath("bea")).result.replyBy, REPLY_BY);
    assert.equal(world.db.read(decisionPath("bea")).sent[0].replyBy, REPLY_BY);
  });

  test("their own day, from a more time, has passed: the resend is refused pointing to Give more time, whatever the intake's day; with no more time, today's sentences", async () => {
    const OWN_DAY_GONE = "Their own day to reply by, Tue 9 Feb, has passed. Give more time from Offers instead, which sends the offer again with the new date.";
    assert.equal(chaseWords.ownReplyByGone("Tue 9 Feb"), OWN_DAY_GONE);
    // The offer's own email did not go, or may have gone; either way a more time whose email did not go gave them their own day.
    for (const first of ["suppressed", "fail"]) {
      for (const who of ["tess", "zach"]) {
        fresh();
        world.mailFate = () => first;
        await offer("bea");
        world.mailFate = () => "suppressed";
        assert.equal((await moreTime("tess", "bea", "2027-02-09")).value.emailed, false);
        world.mailFate = null;
        for (const offerReplyBy of [REPLY_BY, LATER]) {
          world.db.poke(settingsPath(INTAKE), { offerReplyBy });
          const before = everything();
          world.mail.length = 0;
          const refused = await resendNow(who, "bea", t(30));
          assert.deepEqual([refused.ok, refused.status, refused.error], [false, 409, OWN_DAY_GONE], `${first}, ${who}, the intake's day ${offerReplyBy}`);
          assert.equal(everything(), before);
          assert.equal(world.mail.length, 0);
        }
      }
    }
    // Nobody with their own day: the email that told them nothing points to the intake's day, the one that may have gone says its own.
    fresh();
    await offerNotGone("bea");
    assert.equal((await resendNow("tess", "bea")).error, "The day to reply by, Fri 22 Jan, has passed. Change it on Ready to send, then send this again.");
    fresh();
    world.mailFate = () => "fail";
    await offer("bea");
    world.mailFate = null;
    assert.equal((await resendNow("tess", "bea")).error, "That offer’s day to reply by, Fri 22 Jan, has passed, so its email is not sent again.");
  });

  test("Withdraw on an offer that reached nobody and whose address is held back from sending says so, and that an admin can change the decision; never a resend that would be refused", async () => {
    const HELD_BACK = "The email with this offer could not be sent to their address, so the offer can’t be withdrawn. An admin can change the decision.";
    assert.equal(chaseWords.OFFER_NOT_REACHABLE, HELD_BACK);
    assert.doesNotMatch(HELD_BACK, /Ready to send/);
    const address = "bea-zq@example.com";
    const cases = [
      // On the do-not-email list, on a copy of the site that writes to the address.
      ["suppressed", () => {
        writesTo(address);
        world.db.seed(`suppressedEmails/${address}`, { email: address, reason: "bounce", source: "manual", addedAt: PAST });
      }],
      // A copy of the site that does not write to the address (as the world's own copy writes to nobody it is not told of).
      ["held", () => writesTo(null)],
    ];
    try {
      for (const [how, setUp] of cases) {
        for (const who of ["tess", "zach"]) {
          fresh();
          await offerNotGone("bea");
          setUp();
          const before = everything();
          const refused = await call(who, withdrawRoute.POST, P(), { body: { uid: "bea", reason: "No answer.", message: "Hi Bea" } });
          assert.deepEqual([refused.status, refused.body], [409, { error: HELD_BACK }], `${how}, ${who}`);
          assert.equal(everything(), before, `${how}, ${who}: something was written`);
          assert.equal(world.mail.length, 0);
        }
      }
    } finally {
      writesTo(null);
    }
  });

  test("Give more time takes only a later day than the one they have: an earlier one and the same refused, a later one given; with no day, any day from today; the dialog's field starts the day after theirs", async () => {
    fresh();
    await offer("bea");
    assert.equal((await moreTime("tess", "bea", "2027-02-09")).ok, true);
    const NOT_LATER = "Choose a day to reply by that is later than Tue 9 Feb, the day they have now.";
    assert.equal(chaseWords.moreTimeNotLater("Tue 9 Feb"), NOT_LATER);
    for (const who of ["tess", "zach"]) {
      const before = everything();
      world.mail.length = 0;
      const earlier = await moreTime(who, "bea", "2027-02-07");
      assert.deepEqual([earlier.ok, earlier.status, earlier.error], [false, 400, NOT_LATER], who);
      const viaRoute = await call(who, moreTimeRoute.POST, P(), { body: { uid: "bea", replyBy: "2027-02-07" } });
      assert.deepEqual([viaRoute.status, viaRoute.body], [400, { error: NOT_LATER }], `${who}, through the route`);
      const same = await moreTime(who, "bea", "2027-02-09");
      assert.deepEqual([same.ok, same.status, same.error], [false, 409, chaseWords.SAME_REPLY_BY], who);
      assert.equal(everything(), before, `${who}: something was written`);
      assert.equal(world.mail.length, 0);
    }
    const later = await moreTime("zach", "bea", "2027-03-18");
    assert.deepEqual([later.ok, later.value?.replyBy], [true, "Thu 18 Mar"]);
    assert.equal(world.db.read(appPath("bea")).result.replyBy, "2027-03-18");
    // An offer that named no day to reply by takes any day from today, today itself among them.
    fresh({ replyBy: null });
    await offer("bea");
    const today = PAST.toISOString().slice(0, 10);
    const given = await moreTime("tess", "bea", today);
    assert.equal(given.ok, true, JSON.stringify(given));
    // The dialog's day: from the day after theirs while it is to come, from today once it has passed.
    fresh({ replyBy: LATER });
    await offer("bea");
    for (let n = 0; n < 3; n += 1) assert.equal((await remind("tess", "bea", new Date(PAST.getTime() + n * DAY))).ok, true);
    const ahead = (await offers("tess", new Date(PAST.getTime() + 3 * DAY))).view.chase.dialogs.bea;
    assert.equal(ahead.moreTimeFrom, "2099-01-11", "the day after their own");
    fresh();
    await offer("bea");
    assert.equal((await offers("tess")).view.chase.dialogs.bea.moreTimeFrom, today, "their day has passed: from today");
  });

  test("a reminder is asked again at its send: a withdrawal between the claim and the email gives the claim back, sends nothing and counts nothing", async () => {
    fresh();
    await offer("bea");
    world.mail.length = 0;
    const real = world.db.runTransaction;
    world.db.runTransaction = async (...args) => {
      const out = await real.apply(world.db, args);
      // The claim's transaction has committed: an admin withdraws the offer before the reminder's email goes.
      world.db.runTransaction = real;
      assert.equal((await withdraw("zach", "bea")).ok, true);
      return out;
    };
    let reminded;
    try {
      reminded = await remind("tess", "bea");
    } finally {
      world.db.runTransaction = real;
    }
    assert.deepEqual([reminded.ok, reminded.status, reminded.error], [false, 409, chaseWords.NOT_WAITING_FOR_AN_ANSWER]);
    assert.deepEqual(world.mail.map((each) => each.kind), ["offer-withdrawn"], "the reminder went after the withdrawal");
    const record = world.db.read(chasePath("bea"));
    assert.equal(record.count ?? 0, 0);
    assert.equal(record.claimedAt, undefined, "the claim was not given back");
  });

  test("the places left are one number for the intake's lead, whose own place waits to be sent, and for an admin: the head and the withdraw card", async () => {
    fresh({ apps: ["bea", "tess"] });
    world.db.seed(appPath("tess"), { ...sentApp("bea"), uid: "tess", displayName: "Tess Okoro", email: "tess-zq@example.com" });
    await offer("bea");
    assert.equal((await decide("zach", "tess")).ok, true, "an admin decides the lead's own application as a place, not yet sent");
    const left = (head) => Number(/(\d+) places? (?:are|is) left/.exec(head)?.[1]);
    const lead = (await offers("tess")).view;
    const admin = (await offers("zach")).view;
    assert.ok(Number.isInteger(left(lead.head)), lead.head);
    assert.equal(left(lead.head), left(admin.head), `${lead.head} / ${admin.head}`);
    assert.equal(lead.chase.dialogs.bea.withdraw.line, admin.chase.dialogs.bea.withdraw.line);
    // The number said ready to send is each reader's own: the lead's leaves out their own application.
    assert.ok(!lead.head.includes("ready to send") && admin.head.includes("counting the 1 ready to send"), `${lead.head} / ${admin.head}`);
  });

  test("Give more time asks whether the day is to come only once the offer is found: a made-up course or person answers as for any day", async () => {
    fresh();
    await offer("bea");
    const past = "2027-01-21";
    for (const who of ["tess", "zach"]) {
      const nowhere = await moreTimeLib.giveMoreTime(world.db, as(who), TERM, "made-up-intake", "bea", past, PAST);
      assert.deepEqual([nowhere.status, nowhere.error], [404, "Not found"], who);
      const nobody = [await moreTime(who, "nobody", past), await moreTime(who, "nobody", LATER)].map((done) => [done.status, done.error]);
      assert.deepEqual(nobody[0], nobody[1], `${who}: a made-up person answers as for any day`);
      assert.deepEqual([(await moreTime(who, "bea", past)).status, (await moreTime(who, "bea", past)).error], [400, chaseWords.MORE_TIME_NOT_TO_COME]);
    }
  });

  test("the words with no first name, an offer that never waits here, and the most more time one offer can be given", () => {
    assert.equal(chaseWords.remindedTold("", true, null), "They were reminded by email.");
    assert.equal(chaseWords.remindedTold("Bea", true, null), "Bea was reminded by email.");
    assert.equal(chaseWords.moreTimeTold("", "Tue 9 Feb", true, null), "They have until Tue 9 Feb, and were emailed.");
    assert.equal(chaseWords.moreTimeTold(" ", "Tue 9 Feb", false, "that address is suppressed"), "They have until Tue 9 Feb. The email did not go: that address is suppressed.");
    assert.equal(chaseWords.moreTimeTold("Bea", "Tue 9 Feb", true, null), "Bea has until Tue 9 Feb, and was emailed.");
    assert.equal(chaseWords.withdrawnTold("", true, null), "The offer was withdrawn, and they were emailed.");
    assert.equal(chaseWords.withdrawnTold("Bea", true, null), "The offer was withdrawn, and Bea was emailed.");
    assert.equal(chaseWords.NOT_AN_OFFER_HERE, "This is not an offer of a place that waits for their answer here: nothing was offered, or it is an invitation or a second place.");
    assert.equal(chaseWords.MORE_TIME_TOO_OFTEN, "This offer has already been given more time twelve times, the most one offer can be given.");
    assert.doesNotMatch(chaseWords.MORE_TIME_TOO_OFTEN, /Ask an admin/);
    const accept = { result: { outcome: "accept" } };
    const sent = (second) => ({ sent: [{ outcome: "accept", ...(second ? { second: true } : {}) }] });
    assert.deepEqual(
      [
        chaseLib.neverAnOfferHere({ result: null }, null),
        chaseLib.neverAnOfferHere({ result: { outcome: "invitation" } }, null),
        chaseLib.neverAnOfferHere(accept, sent(true)),
        chaseLib.neverAnOfferHere(accept, sent(false)),
        chaseLib.neverAnOfferHere({ result: { outcome: "withdrawn" } }, null),
      ],
      [true, true, true, false, false],
    );
  });

  test("Remind everyone counts an email to any address the account has on file, not only the one the offer went to; nothing of either leaves", async () => {
    fresh({ replyBy: LATER });
    await offer("bea");
    await offer("ines");
    // Bea changed her account's address since she applied, and has a university address on file too.
    world.db.poke("users/bea", { email: "bea.later-zq@example.com", profile: { universityEmail: "bea.uni-zq@example.ac.uk" } });
    world.db.seed("emailSends/other1", { to: "Bea.Later-zq@example.com", sentAt: new Date(PAST.getTime() - 30 * 3_600_000), status: "sent", kind: "newsletter", subject: "A newsletter", referenceId: "x" });
    world.db.seed("emailSends/other2", { to: "ines.unknown-zq@example.com", sentAt: new Date(PAST.getTime() - 30 * 3_600_000), status: "sent", kind: "newsletter", subject: "A newsletter", referenceId: "x" });
    const { view } = await offers("tess");
    const windows = Object.fromEntries(view.chase.everyone.windows.map((each) => [each.hours, each]));
    assert.deepEqual(windows[24].rows.map((each) => each.uid).sort(), ["bea", "ines"]);
    assert.deepEqual(windows[48].rows.map((each) => each.uid), ["ines"], "Bea was emailed at her account's address 30 hours ago");
    assert.deepEqual(windows[48].leftOut, { lead: "1 person is left out:", reasons: "1 was emailed in the last 48 hours." });
    const flat = JSON.stringify(view);
    assert.doesNotMatch(flat, /bea\.later|bea\.uni|@/);
    // The university address counts the same way.
    world.db.poke("emailSends/other1", { to: "bea.uni-zq@example.ac.uk" });
    const again = (await offers("tess")).view.chase.everyone.windows.find((each) => each.hours === 48);
    assert.deepEqual(again.rows.map((each) => each.uid), ["ines"]);
  });
});

describe("14b. who asks the marker as a person's dialog opens", () => {
  const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
  /**
   * React itself, with one door: `useState` hands back the value a test sets for the Nth call of one render, so the
   * Needs you box is drawn with a person's dialog already open. Every other export is React's own.
   */
  const REAL_REACT = ReactModule.default ?? ReactModule;
  globalThis.__chaseAskReact = REAL_REACT;
  globalThis.__chaseAskH = createElement;
  const asked = [];
  globalThis.__chaseAsked = asked;
  const NAMES = Object.keys(REAL_REACT).filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && name !== "useState" && name !== "default");
  const REACT_STUB = [
    "const R = globalThis.__chaseAskReact;",
    "export default R;",
    `export const { ${NAMES.join(", ")} } = R;`,
    "export function useState(init) {",
    "  const real = R.useState(init);",
    "  const preset = globalThis.__chaseAskPreset;",
    "  if (!preset) return real;",
    "  const at = preset.calls++;",
    "  return Object.prototype.hasOwnProperty.call(preset.values, at) ? [preset.values[at], real[1]] : real;",
    "}",
  ].join("\n");
  const { loadTs: loadScreen } = createLoader({
    stubs: new Map([
      ["server-only", "export {};"],
      ["react", REACT_STUB],
      ["next/navigation", "export function useRouter() { return { refresh() {} }; }"],
      ["@/components/ui/Modal", "export default ({ ariaLabel, onClose, children }) => globalThis.__chaseAskH('section', { 'data-dialog': ariaLabel }, typeof children === 'function' ? children(() => onClose()) : children);"],
      // The marker's hook, recording what each dialog asks it: the review routes' address, the person and whether the reader is an admin.
      [
        "./useAdminFirst",
        "export function useAdminFirst(api, uid, admin) { globalThis.__chaseAsked.push({ api, uid, admin }); return { adminFirst: admin ? { state: 'clear' } : { state: 'asking' }, retry() {}, marked() {} }; }",
      ],
      ...["./decide.module.css", "./chase.module.css", "./groupAskDecision.module.css", "./Modal.module.css", "./ChoiceCards.module.css", "./OptionRow.module.css", "./Input.module.css", "./MayReadLine.module.css", "./Chip.module.css", "./Button.module.css", "./Notice.module.css"].map((path) => [path, CLASS_NAMES]),
    ]),
  });
  test("the lead's dialog asks the recorded marker request for that person, an admin's says it is an admin's and asks nothing", async () => {
    const Box = (await loadScreen("features/applications/intakeReview/OffersNeedsYou.tsx")).default;
    for (const [who, admin] of [["tess", false], ["zach", true]]) {
      fresh();
      await offer("bea");
      const { view } = await offers(who);
      asked.length = 0;
      // The box's first state is which dialog is open: Bea's, opened on Withdraw.
      globalThis.__chaseAskPreset = { calls: 0, values: { 0: { uid: "bea", choice: "withdraw" } } };
      let html;
      try {
        html = renderToStaticMarkup(createElement(Box, { chase: view.chase, api: view.api }));
      } finally {
        globalThis.__chaseAskPreset = null;
      }
      assert.deepEqual(asked, [{ api: `/api/admissions/forms/${TERM}/programmes/${INTAKE}/review`, uid: "bea", admin }], who);
      assert.ok(html.includes('data-dialog="Bea Lindqvist hasn’t answered"'), `${who}: the dialog is not open`);
      // The lead's dialog waits for the answer; an admin's offers Withdraw at once.
      assert.equal(html.includes("Loading."), !admin, who);
      assert.equal(html.includes("Tells Bea, and the place goes back"), admin, who);
    }
  });
});

/**
 * The store, with `count()` on every query it hands out, answered by counting what the query returns, for the run's
 * destroy, whose manifest counts. Everything else is the store's own.
 */
function counting(target) {
  return new Proxy(target, {
    get(object, property) {
      const value = object[property];
      if (property === "count" && object.isQuery) {
        return () => ({
          get: async () => {
            const snap = await object.get();
            return { data: () => ({ count: snap.docs.length }) };
          },
        });
      }
      if (typeof value === "function" && ["collection", "doc", "where", "limit", "select"].includes(property)) {
        return (...args) => counting(value.apply(object, args));
      }
      return typeof value === "function" ? value.bind(object) : value;
    },
  });
}

// ---------------------------------------------------------------------------
// 15. Reviews after a withdrawn offer
// ---------------------------------------------------------------------------

describe("15. reviews after a withdrawn offer stay locked, as after the offer", () => {
  const STYLES = ["./intakeReview.module.css", "./decide.module.css", "./stageEmail.module.css", "./AnswerText.module.css", "./AnswerLink.module.css", "./Select.module.css", "./Button.module.css", "./MemberText.module.css", "./parts.module.css", "./ReviewScreen.module.css", "./AccessRequirementsBlock.module.css", "./kit.module.css", "@/features/applications/kit/kit.module.css", "./Modal.module.css", "./OptionRow.module.css", "./TimeField.module.css", "./Chip.module.css", "./Notice.module.css", "./AdminsOnly.module.css", "./ConfirmDialog.module.css", "./Dropdown.module.css", "./EmptyState.module.css", "./FlagForm.module.css", "./FlagsCard.module.css", "./Input.module.css", "./MayReadLine.module.css", "./ResponsiveSelect.module.css", "./CourseFlags.module.css", "./adminList.module.css"];
  globalThis.__chaseReviewH = createElement;
  const { loadTs: loadPage } = createLoader({
    stubs: new Map([
      ["server-only", "export {};"],
      ["next/link", "export default ({ href, className, children }) => globalThis.__chaseReviewH('a', { href, className }, children);"],
      ...STYLES.map((path) => [path, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
    ]),
  });
  const LOCKED = "A decision on this application has been sent, so reviews of it can no longer change.";
  const at = (uid) => ({ ...P(), uid });
  const review = (candidateNote) => ({ scores: {}, notes: {}, sectionNotes: {}, candidateNote, lean: "accept", flag: null, submit: true });
  /** All a reviewer of the intake is handed about one person: their page, their queue and the menu's number. */
  const handed = async (who, uid) => ({
    page: (await call(who, reviewOneRoute.GET, at(uid))).body,
    queue: (await call(who, reviewListRoute.GET, P())).body,
    waiting: await (await lib("applications", "intakes", "review", "read.ts")).readIntakeWaiting(world.db, as(who), TERM, INTAKE),
  });

  test("a reviewer's change is refused after the withdrawal as after the offer, the page draws the locked state, and the person can still be decided again", async () => {
    fresh();
    const first = await call("lloyd", reviewMineRoute.PUT, at("bea"), { body: review("Read before any decision.") });
    assert.deepEqual([first.status, first.body], [200, { ok: true, submitted: true }], JSON.stringify(first.body));
    await offer("bea");
    const change = () => call("lloyd", reviewMineRoute.PUT, at("bea"), { body: review("Changed after the decision.") });
    let before = everything();
    const afterOffer = await change();
    assert.deepEqual([afterOffer.status, afterOffer.body], [409, { error: LOCKED }], "after the offer");
    assert.equal(everything(), before);
    assert.equal((await withdraw("zach", "bea")).ok, true);
    before = everything();
    const afterWithdrawal = await change();
    assert.deepEqual([afterWithdrawal.status, afterWithdrawal.body], [409, { error: LOCKED }], "after the withdrawal");
    assert.equal(everything(), before, "the review was written");
    // The page draws the locked state: the review shut, today's sentence, no line above it.
    const page = (await call("lloyd", reviewOneRoute.GET, at("bea"))).body.application;
    assert.deepEqual([page.canChange, page.decisionSent], [false, true]);
    const OneApplication = (await loadPage("features/applications/intakeReview/OneApplication.tsx")).default;
    const html = renderToStaticMarkup(createElement(OneApplication, { application: page, api: "/api/x", back: "/admin/x" }));
    assert.ok(html.includes(LOCKED), "the locked sentence is not drawn");
    assert.ok(!html.includes("You can still add to your review or change it."));
    // The intake's lead reads the same lock and no line, beside the decision they already read.
    const lead = (await call("tess", reviewOneRoute.GET, at("bea"))).body.application;
    assert.deepEqual([lead.canChange, lead.openOutcome, lead.decision?.label], [false, null, "Offer withdrawn"]);
    // Not final: decided again by any decider, with no reversal; the reviews stay locked while nothing more is sent.
    assert.equal((await decide("tess", "bea")).ok, true);
    assert.deepEqual([(await change()).status, (await change()).body], [409, { error: LOCKED }]);
  });

  test("a reviewer is handed exactly what they were handed for the offer: their page, their queue and the menu's number", async () => {
    fresh();
    assert.equal((await call("lloyd", reviewMineRoute.PUT, at("bea"), { body: review("Read before any decision.") })).status, 200);
    await offer("bea");
    const offered = await handed("lloyd", "bea");
    assert.equal((await withdraw("tess", "bea")).ok, true);
    const withdrawn = await handed("lloyd", "bea");
    assert.deepEqual(withdrawn, offered);
    assert.doesNotMatch(JSON.stringify(withdrawn), /ithdraw/);
  });

  test("after the waiting list and an interview, reviews stay open as the line has them; the strip does not count a withdrawn offer", async () => {
    const stateLib = await lib("applications", "intakes", "decide", "state.ts");
    const decisionLib = await lib("applications", "intakes", "review", "decision.ts");
    const read = (stored) => decisionLib.normaliseIntakeDecision(`${TERM}__${INTAKE}__bea`, stored);
    const sentOf = (...outcomes) => ({ termId: TERM, intakeId: INTAKE, uid: "bea", outcome: outcomes.at(-1), sentAt: t(5), sentByUid: "tess", sent: outcomes.map((each, n) => ({ at: t(5 + n), byUid: "tess", outcome: each })) });
    assert.deepEqual([stateLib.reviewsLocked(read(sentOf("waiting-list"))), stateLib.reviewsLocked(read(sentOf("interview")))], [false, false]);
    assert.deepEqual([stateLib.reviewsLocked(read(sentOf("accept"))), stateLib.reviewsLocked(read(sentOf("accept", "withdrawn")))], [true, true]);
    // Still not final for deciding: a withdrawal is open after its send, and nothing final has gone.
    assert.deepEqual([stateLib.withdrawalIsOpen(read(sentOf("accept", "withdrawn"))), stateLib.finalWasSent(read(sentOf("accept", "withdrawn")))], [true, false]);
    fresh();
    await offer("bea");
    assert.equal((await withdraw("tess", "bea")).ok, true);
    const readLib2 = await lib("applications", "intakes", "review", "read.ts");
    const answer = await readLib2.readAllWithOpenDecisions(world.db, as("zach"), TERM, INTAKE);
    assert.equal(answer.ok, true);
    assert.ok(answer.value.view.rows.some((row) => row.uid === "bea"), "Bea is on the list");
    assert.equal(answer.value.stillOpen.has("bea"), false, "a withdrawn offer is counted as still open on the strip");
  });
});
