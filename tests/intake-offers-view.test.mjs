/**
 * AN INTAKE'S OFFERS VIEW AND ITS FOUR PILLS (run via `npm test`).
 *
 * `src/lib/applications/intakes/decide/` runs for real against a small
 * in-memory Firestore holding an intake of a per-course term. Nothing is
 * sent: every email door records what it is handed. Held here:
 *
 *  1. THE COURSE REVIEW AND DECISION PILLS, as pure answers beside the Place
 *     and Group pills (`offerStands.ts`): every branch, decided and waiting in
 *     Ready to send, sent, on hold, an interview with and without a day, after
 *     an interview then a decision, a record that cannot be read, and their
 *     words and tones.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { INTAKE, TERM } from "./lib/intakeApplyWorld.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";

const made = makeWorld("__intakeOffersView");
const { lib } = made;

const standsLib = await lib("applications", "intakes", "decide", "offerStands.ts");
const decisionLib = await lib("applications", "intakes", "review", "decision.ts");

const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12, 10) + days * DAY);

/** A decision as its reader reads it, from the shape the writers store. */
const read = (stored) => decisionLib.normaliseIntakeDecision(`${TERM}__${INTAKE}__bea`, stored);
const sent = (outcome, at, extra = {}) => ({ at, byUid: "tess", outcome, ...extra });
const MEETS = new Date("2027-02-04T14:00:00Z");
const MEETING = { at: MEETS, mode: "in-person", place: "Room B12, the library", link: "", byUid: "tess" };

// ---------------------------------------------------------------------------
// 1. The Course review and Decision pills
// ---------------------------------------------------------------------------

describe("1. the Course review and Decision pills", () => {
  const { courseReviewStandsOf, decisionStandsOf, COURSE_REVIEW_PILL, DECISION_PILL } = standsLib;
  const state = (stands) => [stands.state, stands.tone];

  test("Course review: grey Not read until a review is submitted, a review saved for later included; green Read after", () => {
    assert.deepEqual(state(courseReviewStandsOf([])), ["not-read", "grey"]);
    assert.deepEqual(state(courseReviewStandsOf([{ submittedAt: null }, { submittedAt: null }])), ["not-read", "grey"]);
    assert.deepEqual(state(courseReviewStandsOf([{ submittedAt: null }, { submittedAt: t(3) }])), ["read", "green"]);
    assert.deepEqual(COURSE_REVIEW_PILL, { "not-read": "Not read", read: "Read" });
  });

  test("the words of the Decision pill, one each, and no fifth pill's", () => {
    assert.deepEqual(DECISION_PILL, { none: "None yet", "waiting-list": "Waiting list", interview: "Interview", accepted: "Accepted", "turned-down": "Turned down" });
  });

  test("nothing decided, on hold, and a record that cannot be read: grey None yet", () => {
    assert.deepEqual(state(decisionStandsOf(null)), ["none", "grey"]);
    assert.deepEqual(state(decisionStandsOf(read({ outcome: null }))), ["none", "grey"]);
    assert.deepEqual(state(decisionStandsOf(read({ outcome: null, hold: { reason: "Ask about their week", lookAgainOn: null } }))), ["none", "grey"]);
    // An outcome this build does not know, and a document that is not an object.
    assert.deepEqual(state(decisionStandsOf(read({ outcome: "lapsed" }))), ["none", "grey"]);
    assert.deepEqual(state(decisionStandsOf(read("not a record"))), ["none", "grey"]);
    // A send this build cannot read is not drawn as anything decided.
    assert.deepEqual(state(decisionStandsOf(read({ outcome: null, sentAt: t(5), sent: [sent("lapsed", t(5))] }))), ["none", "grey"]);
  });

  test("decided and waiting in Ready to send: drawn as what was decided, and said to be unsent", () => {
    const cases = [
      ["accept", "accepted", "green"],
      ["waiting-list", "waiting-list", "amber"],
      ["not-this-time", "turned-down", "red"],
      ["suggest", "turned-down", "red"],
      ["decline", "turned-down", "red"],
      // A Let’s talk decided the older way and not yet sent: an interview, with no day.
      ["interview", "interview", "amber"],
    ];
    for (const [outcome, want, tone] of cases) {
      const stands = decisionStandsOf(read({ outcome, decidedByUid: "tess", decidedAt: t(4) }));
      assert.deepEqual(state(stands), [want, tone], outcome);
      assert.equal(stands.sent, false, outcome);
    }
    assert.equal(decisionStandsOf(read({ outcome: "interview" })).at, null);
    // Declined as spam or not eligible emails nobody; the other two turned down are emailed.
    assert.equal(decisionStandsOf(read({ outcome: "decline" })).emailed, false);
    assert.equal(decisionStandsOf(read({ outcome: "not-this-time" })).emailed, true);
  });

  test("sent: a place, the waiting list still open, and turned down", () => {
    const place = decisionStandsOf(read({ outcome: "accept", sentAt: t(5), sentByUid: "tess", sent: [sent("accept", t(5))] }));
    assert.deepEqual([...state(place), place.sent], ["accepted", "green", true]);
    const waiting = decisionStandsOf(read({ outcome: "waiting-list", sentAt: t(5), sent: [sent("waiting-list", t(5))] }));
    assert.deepEqual([...state(waiting), waiting.sent], ["waiting-list", "amber", true]);
    const told = decisionStandsOf(read({ outcome: "not-this-time", sentAt: t(5), sent: [sent("not-this-time", t(5))] }));
    assert.deepEqual([...state(told), told.sent, told.emailed], ["turned-down", "red", true, true]);
    const declined = decisionStandsOf(read({ outcome: "decline", sentAt: t(5), sent: [sent("decline", t(5))] }));
    assert.deepEqual([...state(declined), declined.emailed], ["turned-down", "red", false]);
    // A record of the older shape that says it was sent with no list of sends reads its chosen outcome.
    assert.deepEqual(state(decisionStandsOf(read({ outcome: "accept", sentAt: t(5), sentByUid: "tess" }))), ["accepted", "green"]);
  });

  test("an interview: amber Interview with its moment from the invitation until something is decided; none for one sent with a booking link", () => {
    const invited = decisionStandsOf(read({ outcome: "interview", sentAt: t(5), sent: [sent("interview", t(5), { meeting: MEETING })], interview: { invitedAt: t(5) }, meeting: MEETING }));
    assert.deepEqual([...state(invited), invited.sent], ["interview", "amber", true]);
    assert.equal(invited.at.getTime(), MEETS.getTime());
    const older = decisionStandsOf(read({ outcome: "interview", bookingLink: "https://example.org/book", sentAt: t(5), sent: [sent("interview", t(5))], interview: { invitedAt: t(5) } }));
    assert.deepEqual(state(older), ["interview", "amber"]);
    assert.equal(older.at, null, "an interview sent with a booking link has no day");
    // Met, and nothing chosen yet: still the interview.
    const met = decisionStandsOf(read({ outcome: "interview", sentAt: t(5), sent: [sent("interview", t(5), { meeting: MEETING })], interview: { invitedAt: t(5), metAt: t(9) }, meeting: MEETING }));
    assert.deepEqual(state(met), ["interview", "amber"]);
  });

  test("after an interview, then a decision: the decision, waiting and then sent; the waiting list after one, then a place", () => {
    const base = { sentAt: t(5), interview: { invitedAt: t(5), metAt: t(9) }, meeting: MEETING };
    const chosen = decisionStandsOf(read({ ...base, outcome: "accept", sent: [sent("interview", t(5), { meeting: MEETING })] }));
    assert.deepEqual([...state(chosen), chosen.sent], ["accepted", "green", false]);
    const gone = decisionStandsOf(read({ ...base, outcome: "accept", sent: [sent("interview", t(5), { meeting: MEETING }), sent("accept", t(10))] }));
    assert.deepEqual([...state(gone), gone.sent], ["accepted", "green", true]);
    const listed = decisionStandsOf(read({ ...base, outcome: "waiting-list", sent: [sent("interview", t(5), { meeting: MEETING }), sent("waiting-list", t(10))] }));
    assert.deepEqual(state(listed), ["waiting-list", "amber"]);
    const thenNo = decisionStandsOf(read({ ...base, outcome: "not-this-time", sent: [sent("interview", t(5), { meeting: MEETING }), sent("not-this-time", t(10))] }));
    assert.deepEqual(state(thenNo), ["turned-down", "red"]);
    // The waiting list, then a place decided and waiting, then sent.
    const offered = decisionStandsOf(read({ sentAt: t(5), outcome: "accept", sent: [sent("waiting-list", t(5))] }));
    assert.deepEqual([...state(offered), offered.sent], ["accepted", "green", false]);
  });

  test("each answer is a union with its own words: every state a function can answer has a word", () => {
    const { PLACE_PILL, GROUP_PILL } = standsLib;
    for (const table of [COURSE_REVIEW_PILL, DECISION_PILL, PLACE_PILL, GROUP_PILL]) {
      for (const word of Object.values(table)) assert.match(word, /^[A-Z][a-z ,]+$/, word);
    }
  });
});
