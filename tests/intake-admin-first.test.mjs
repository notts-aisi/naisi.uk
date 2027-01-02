/**
 * AN ADMIN DECIDES SOME APPLICATIONS ALONE: THE MARKER AND THE REFUSAL ON AN
 * INTAKE'S APPLICATION (run via `npm test`).
 *
 * When the person an application is from holds a Deprioritise flag, each
 * standing lead of the intake (the lead, and every co-lead who meets the
 * lead's bar) is shown "Talk to an admin first" with the admins to ask, and
 * nothing else of the flag; the lead's decision is refused inside each
 * deciding transaction; an admin is never refused and never shown the
 * marker; and a reviewer is never told it, on any page. Who is told is one
 * function (`markerShownAs`, `src/lib/applications/intakes/access.ts`), which
 * the marker asks before it reads anything. Held here, against the real
 * routes and writers on a small in-memory Firestore (`tests/lib/handoverWorld.mjs`):
 *
 *  1. As the intake's lead: the marker's POST records one showing naming the
 *     person and the lead before it answers; every decision, the interview,
 *     the send and "Offer and send now" are refused 403 with the marker's
 *     words, write nothing, email nobody and record a refused showing; "Send
 *     n now" skips the row; the Ready to send marker names the row and records
 *     it. With the record of showings failing, no marker and nothing decided.
 *  2. As a reviewer: every answer about the person, whole, is the one for
 *     nobody flagged, and nothing is recorded; the review saves and submits;
 *     a decision made by hand is "Not found", as it was.
 *  3. As an admin: never the marker, every decision and send goes through,
 *     and the Flags card beside the decision opens as opened from an
 *     application.
 *  4. Prioritise only, For the record only, a flag stored before there were
 *     several and no flag: every answer exactly as for nobody flagged, and
 *     nothing recorded.
 *  5. A flag set between the page and the press, or while the press runs:
 *     the press is refused.
 *  6. Nothing of the flag reaches a lead or a reviewer: not its words, what
 *     it is about, who set it, a kind, a day or a count.
 *  7. The lead of another intake, a facilitator, a member, somebody signed
 *     out, the applicant and a view-as session of the lead: today's answers,
 *     and nothing recorded.
 *  8. The averages, the ranks and the order of the list are the same with
 *     and without flags.
 *  9. On the page: an admin's Flags card beside every decision, closed, the
 *     same for everybody; none for a lead or a reviewer. The decide panel,
 *     loaded, draws no control that decides until the marker's answer has
 *     come, and the marker in their place; a lead's Ready to send draws no
 *     tick, no send, no "Send n now" and no Met until then, and none on a
 *     marked row.
 * 10. An account with no sent application of this intake (none at all, one
 *     on the term's other intake only, a draft, one kept back) and the
 *     caller's own: every press and both marker POSTs answer exactly as for
 *     the same account with no flag, as the lead and as a reviewer, and
 *     nothing is recorded.
 * 11. Every standing lead is told it: a co-lead who meets the lead's bar as
 *     the lead is; a co-lead whose standing has ended is told nothing.
 * 12. THE WALK: who is told is decided in one function, the marker asks it
 *     before it reads, and nothing else reads the marker's flag.
 * 13. A refused press is throttled by account: past the limit, the limiter's
 *     own refusal, and nothing recorded.
 *
 * Every person, reason and day here is made up for this file.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import * as ReactModule from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, rankingPath, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const made = makeWorld("__intakeAdminFirst");
const { world, reset, call, formRoute, lib, loadTs } = made;

const decideRoute = await formRoute("programmes", "[programmeId]", "decide", "applications", "[uid]");
const sendRoute = await formRoute("programmes", "[programmeId]", "decide", "send");
const sendAllRoute = await formRoute("programmes", "[programmeId]", "decide", "send-all");
const interviewRoute = await formRoute("programmes", "[programmeId]", "decide", "interview");
const readyRoute = await formRoute("programmes", "[programmeId]", "decide", "ready");
const readyMarkerRoute = await formRoute("programmes", "[programmeId]", "decide", "ready", "marker");
const listRoute = await formRoute("programmes", "[programmeId]", "review");
const oneRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]");
const markerRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]", "marker");
const mineRoute = await formRoute("programmes", "[programmeId]", "review", "applications", "[uid]", "mine");
const openRecordRoute = await loadTs(join("app", "api", "admin", "members", "[uid]", "conduct-flag", "open", "route.ts"));
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const words = await lib("applications", "intakes", "decide", "adminFirstWords.ts");

// The people. Tess leads the intake and Lloyd reviews it (from the world); Nadia leads the other intake; Yusuf is
// SU-recognised committee named on nothing; Fola facilitates a group; Rowan is a second admin. Bea and the others applied.
for (const [uid, name] of [["cora", "Cora Hale"], ["dina", "Dina Ward"], ["eli", "Eli Moss"], ["fola", "Fola Adeyemi"]]) CAST[uid] = session(uid, "member", false, name);
CAST.rowan = session("rowan", "admin", false, "Rowan Hale");

const P = (extra = {}) => ({ roundId: TERM, programmeId: INTAKE, ...extra });
const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward", eli: "Eli Moss" };
const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12) + days * DAY);
const sentApp = (uid) => ({
  termId: TERM, intakeId: INTAKE, uid, courseId: null, email: `${uid}-zq@example.com`, displayName: NAMES[uid], via: "form",
  stage: "sent", answers: { [OWN_A]: { explain: `zq-${uid}-explain` } }, sharedSnapshot: null, sentAt: t(1),
  afterDeadline: false, createdAt: t(0), updatedAt: t(1),
});
const KINDS = ["accept", "lets-talk", "interview", "another-course", "invitation", "waiting-list", "not-this-time", "reversal", "second-place"];
const tested = () => ({
  termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], questionsLockedAt: null, outcomeWording: {},
  emailTests: Object.fromEntries(KINDS.map((kind) => [kind, { byUid: "zach", at: t(0), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) }])),
});

// What a flag holds, planted so that any of it reaching a lead or a reviewer is found.
const PLANTED_REASON = "Planted words zq7731: missed three sessions in a row.";
const PLANTED_ABOUT = "Planted course zq4410, a term";
const PLANTED_SETTER = "Quill Marsh";
const PLANTED_SET_AT = new Date("2026-11-20T10:00:00Z");
const PLANTED_DAY = "2099-03-17";
const entry = (id, kind) => ({
  id, kind, about: { kind: "other", label: PLANTED_ABOUT }, reason: PLANTED_REASON,
  setByUid: "quill", setByName: PLANTED_SETTER, setAt: PLANTED_SET_AT,
  reasonByUid: "quill", reasonByName: PLANTED_SETTER, reasonAt: PLANTED_SET_AT,
  changedByUid: null, changedByName: null, changedAt: null, lookAgainOn: PLANTED_DAY,
});
/** Each record a person can hold, by name: two entries on the one that marks, so no count can be read off it. */
const RECORDS = {
  none: null,
  deprioritise: (uid) => ({ uid, entries: [entry("plantflag001", "deprioritise"), entry("plantflag002", "record")], updatedAt: PLANTED_SET_AT }),
  prioritise: (uid) => ({ uid, entries: [entry("plantflag001", "prioritise")], updatedAt: PLANTED_SET_AT }),
  record: (uid) => ({ uid, entries: [entry("plantflag001", "record")], updatedAt: PLANTED_SET_AT }),
  earlier: (uid) => ({ uid, flagged: true, reason: PLANTED_REASON, byUid: "quill", byName: PLANTED_SETTER, at: PLANTED_SET_AT }),
};
const flagPath = (uid) => `memberConductFlags/${uid}`;

/** Spring with its people; `bea` holds `record` (a name in RECORDS). */
function seed(record = "deprioritise") {
  const base = applySeed();
  for (const uid of Object.keys(NAMES)) base[appPath(uid)] = sentApp(uid);
  base[settingsPath(INTAKE)] = tested();
  for (const uid of ["cora", "dina", "eli", "fola", "rowan"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-01", groupsGoOutOn: GROUPS_OUT });
  base["courseGroups/afz-group-one"] = { runId: RUN.agiSpring, facilitatorUids: ["fola"], name: "Group one" };
  base[rankingPath("bea")] = { termId: TERM, uid: "bea", order: { [INTAKE]: 1 } };
  if (RECORDS[record]) base[flagPath("bea")] = RECORDS[record]("bea");
  return base;
}

const ADMINS = ["Rowan Hale", "Zach Levin"];
const REFUSAL = "An admin decides this one. To talk about it, ask Rowan Hale or Zach Levin.";
/** A press refused because an admin decides it: the marker's words, and the marker itself, so the screen turns to it. */
const REFUSED = { error: REFUSAL, marker: { admins: ADMINS } };
const { createElement } = ReactModule;

const showings = () =>
  world.db
    .paths()
    .filter((path) => path.startsWith("recordOpenings/"))
    .map((path) => world.db.read(path))
    .filter((row) => row.kind === "conduct-flag-marker")
    .map((row) => ({ actorUid: row.actorUid, actorName: row.actorName, subjectUids: row.subjectUids, where: row.where }));
const openingRows = () => world.db.paths().filter((path) => path.startsWith("recordOpenings/"));
/** Everything in the database but the record of openings: what a refused press may not change. */
const allButOpenings = () =>
  JSON.stringify(world.db.paths().filter((path) => !path.startsWith("recordOpenings/")).sort().map((path) => [path, world.db.read(path)]));

const accept = { kind: "decide", outcome: "accept" };
const decide = (who, uid, body, extra = {}) => call(who, decideRoute.PUT, P({ uid }), { body, ...extra });
const marker = (who, uid, extra = {}) => call(who, markerRoute.POST, P({ uid }), extra);
const readyMarker = (who, extra = {}) => call(who, readyMarkerRoute.POST, P(), extra);
const meeting = (uid) => ({ uid, mode: "in-person", day: "2099-02-04", time: "14:00", place: "A room on campus", link: "", message: "Come and talk to us." });

/** Every query of the accounts fails, as a database that will not answer one would: the admins cannot be read. */
function adminsUnreadable() {
  const real = world.db.collection;
  world.db.collection = (name) => (name === "users" ? { ...real(name), where: () => ({ get: async () => { throw new Error("the accounts could not be read"); } }) } : real(name));
}

/** The record of showings refuses every write, as a database that will not take them would. */
function logFails() {
  world.db.batch = () => ({ create: () => {}, set: () => {}, update: () => {}, delete: () => {}, commit: async () => { throw new Error("the record of openings refused the write"); } });
}

// ---------------------------------------------------------------------------
describe("1. as the intake's lead, on an application an admin decides alone", () => {
  test("the marker's POST records one showing naming the person and the lead, then answers the admins to ask", async () => {
    reset(seed());
    const shown = await marker("tess", "bea");
    assert.deepEqual([shown.status, shown.body], [200, { marker: { admins: ADMINS } }]);
    assert.deepEqual(showings(), [{ actorUid: "tess", actorName: "Tess Okoro", subjectUids: ["bea"], where: "application" }]);
    const row = world.db.read(openingRows()[0]);
    assert.deepEqual(Object.keys(row).sort(), ["actorName", "actorUid", "kind", "openedAt", "subjectUids", "where"], "a showing keeps something more than who, whom, where and when");
    // Each showing is recorded: asked again, it is recorded again.
    await marker("tess", "bea");
    assert.equal(showings().length, 2);
    // The words the page draws from it.
    assert.equal(words.adminFirstLine(shown.body.marker.admins), "You can still read it and add your review. To talk about it, ask Rowan Hale or Zach Levin.");
    assert.equal(words.AN_ADMIN_DECIDES, "An admin decides this one.");
    assert.equal(words.TALK_TO_AN_ADMIN_FIRST, "Talk to an admin first");
  });

  test("every decision, the interview, a send and Offer and send now are refused with the marker's words, and nothing else happens", async () => {
    reset(seed());
    // An admin decided a place earlier, so there is something waiting for the lead to send.
    assert.equal((await decide("zach", "bea", accept)).status, 200);
    const before = allButOpenings();
    const presses = [
      ["an outcome", () => decide("tess", "bea", accept)],
      ["on hold", () => decide("tess", "bea", { kind: "hold", reason: "Waiting for the reading", lookAgainOn: "2027-02-02" })],
      ["clear", () => decide("tess", "bea", { kind: "clear" })],
      ["met", () => decide("tess", "bea", { kind: "met", notes: "Met them." })],
      ["the interview", () => call("tess", interviewRoute.POST, P(), { body: meeting("bea") })],
      ["a send", () => call("tess", sendRoute.POST, P(), { body: { uid: "bea", message: "" } })],
      ["Offer and send now", () => call("tess", sendRoute.POST, P(), { body: { uid: "bea", message: "", offerNow: true } })],
    ];
    for (const [what, press] of presses) {
      const refused = await press();
      assert.deepEqual([refused.status, refused.body], [403, REFUSED], what);
    }
    assert.equal(allButOpenings(), before, "a refused press wrote something");
    assert.equal(world.mail.length, 0);
    assert.deepEqual(showings(), presses.map(() => ({ actorUid: "tess", actorName: "Tess Okoro", subjectUids: ["bea"], where: "refused" })));
  });

  test("Send n now skips the row with the marker's sentence and sends the rest; the Ready to send marker names that row alone", async () => {
    reset(seed());
    assert.equal((await decide("zach", "bea", accept)).status, 200);
    assert.equal((await decide("tess", "eli", accept)).status, 200);
    assert.equal((await decide("tess", "ines", { kind: "decide", outcome: "not-this-time" })).status, 200);
    const marks = await readyMarker("tess");
    assert.deepEqual([marks.status, marks.body], [200, { marker: { uids: ["bea"], admins: ADMINS } }]);
    assert.deepEqual(showings(), [{ actorUid: "tess", actorName: "Tess Okoro", subjectUids: ["bea"], where: "ready-to-send" }]);
    // The list's own GET is what it was: nothing in it says which row waits for an admin.
    const list = await call("tess", readyRoute.GET, P());
    assert.deepEqual(list.body.ready.map((row) => row.uid).sort(), ["bea", "eli", "ines"]);
    assert.equal(list.body.sendable, 3);
    const all = await call("tess", sendAllRoute.POST, P(), { body: { uids: ["bea", "eli", "ines"] } });
    assert.equal(all.status, 200);
    assert.deepEqual([all.body.sent, all.body.skipped, all.body.firstRefusal], [2, 1, REFUSAL]);
    assert.equal(world.db.read(appPath("bea")).result, undefined, "the row that waits for an admin was sent");
    assert.equal(world.db.read(appPath("eli")).result.outcome, "accept");
    assert.deepEqual(world.mail.map((mail) => mail.to).sort(), ["eli-zq@example.com", "ines-zq@example.com"], "the two the lead may send were emailed, and nobody else");
    assert.deepEqual(showings().map((each) => each.where), ["ready-to-send", "refused"]);
  });

  test("the Ready to send marker names a marked person on the Interviews list too, and Met there is refused with the marker", async () => {
    reset(seed());
    // An admin invited Bea to interview: she is on the lead's Interviews list, and on nothing else of the page.
    assert.equal((await call("zach", interviewRoute.POST, P(), { body: meeting("bea") })).status, 200);
    const list = await call("tess", readyRoute.GET, P());
    assert.deepEqual([list.body.ready.map((row) => row.uid), list.body.interviews.map((row) => row.uid)], [[], ["bea"]]);
    const marks = await readyMarker("tess");
    assert.deepEqual([marks.status, marks.body], [200, { marker: { uids: ["bea"], admins: ADMINS } }]);
    assert.deepEqual(showings(), [{ actorUid: "tess", actorName: "Tess Okoro", subjectUids: ["bea"], where: "ready-to-send" }]);
    const before = allButOpenings();
    for (const notes of ["", "Met them."]) {
      const met = await decide("tess", "bea", { kind: "met", notes });
      assert.deepEqual([met.status, met.body], [403, REFUSED]);
    }
    assert.equal(allButOpenings(), before);
    assert.deepEqual(showings().map((each) => each.where), ["ready-to-send", "refused", "refused"]);
  });

  test("with the record of showings failing: no marker, the usual failure, and nothing decided or sent", async () => {
    reset(seed());
    assert.equal((await decide("zach", "bea", accept)).status, 200);
    logFails();
    const before = allButOpenings();
    const shown = await marker("tess", "bea");
    assert.deepEqual([shown.status, shown.body], [500, { error: words.MARKER_NOT_LOADED }]);
    const marks = await readyMarker("tess");
    assert.deepEqual([marks.status, marks.body], [500, { error: words.MARKER_NOT_LOADED }]);
    assert.deepEqual([(await decide("tess", "bea", accept)).status, (await decide("tess", "bea", accept)).body], [500, { error: "We could not save that. Try again in a moment." }]);
    const sent = await call("tess", sendRoute.POST, P(), { body: { uid: "bea", message: "" } });
    assert.deepEqual([sent.status, sent.body], [500, { error: "We could not send that. Try again in a moment." }]);
    const invited = await call("tess", interviewRoute.POST, P(), { body: meeting("bea") });
    assert.deepEqual([invited.status, invited.body], [500, { error: "We could not send that. Try again in a moment." }]);
    assert.equal(allButOpenings(), before);
    assert.deepEqual(openingRows(), []);
    assert.equal(world.mail.length, 0);
    // Nobody flagged is untouched by a record that cannot be written: nothing is recorded for them.
    assert.deepEqual([(await marker("tess", "eli")).status, (await marker("tess", "eli")).body], [200, { marker: null }]);
  });

  test("Send n now with the record failing: the marked row alone is skipped, said as a send that failed, and the rest are sent", async () => {
    reset(seed());
    assert.equal((await decide("zach", "bea", accept)).status, 200);
    assert.equal((await decide("tess", "eli", accept)).status, 200);
    assert.equal((await decide("tess", "ines", { kind: "decide", outcome: "not-this-time" })).status, 200);
    logFails();
    // Bea is first, so the rows after her are what a press thrown away would have lost.
    const all = await call("tess", sendAllRoute.POST, P(), { body: { uids: ["bea", "eli", "ines"] } });
    assert.equal(all.status, 200);
    assert.deepEqual([all.body.sent, all.body.skipped, all.body.firstRefusal], [2, 1, "We could not send that. Try again in a moment."]);
    assert.equal(world.db.read(appPath("bea")).result, undefined, "the row that waits for an admin was sent");
    assert.equal(world.db.read(appPath("eli")).result.outcome, "accept");
    assert.deepEqual(world.mail.map((mail) => mail.to).sort(), ["eli-zq@example.com", "ines-zq@example.com"]);
    assert.deepEqual(openingRows(), [], "a showing was recorded");
    assert.ok(!JSON.stringify(all.body).includes(REFUSAL), "the marker was answered with its showing unrecorded");
  });

  test("with the admins unreadable: Send n now skips the marked row alone and sends the rest; a single press and the marker POSTs answer their usual failure", async () => {
    reset(seed());
    assert.equal((await decide("zach", "bea", accept)).status, 200);
    assert.equal((await decide("tess", "eli", accept)).status, 200);
    assert.equal((await decide("tess", "ines", { kind: "decide", outcome: "not-this-time" })).status, 200);
    adminsUnreadable();
    const all = await call("tess", sendAllRoute.POST, P(), { body: { uids: ["bea", "eli", "ines"] } });
    assert.equal(all.status, 200);
    assert.deepEqual([all.body.sent, all.body.skipped, all.body.firstRefusal], [2, 1, "We could not send that. Try again in a moment."]);
    assert.equal(world.db.read(appPath("bea")).result, undefined, "the row that waits for an admin was sent");
    assert.deepEqual(world.mail.map((mail) => mail.to).sort(), ["eli-zq@example.com", "ines-zq@example.com"]);
    const before = allButOpenings();
    assert.deepEqual([(await decide("tess", "bea", { kind: "clear" })).status, (await decide("tess", "bea", { kind: "clear" })).body], [500, { error: "We could not save that. Try again in a moment." }]);
    for (const response of [await marker("tess", "bea"), await readyMarker("tess")]) {
      assert.deepEqual([response.status, response.body], [500, { error: words.MARKER_NOT_LOADED }]);
    }
    assert.equal(allButOpenings(), before);
    assert.ok(!JSON.stringify(all.body).includes(REFUSAL));
  });
});

// ---------------------------------------------------------------------------
describe("2. as a reviewer: told nothing of it", () => {
  // CHANGED ON PURPOSE: a reviewer was shown the marker, with each showing recorded. It is now the intake's standing
  // leads' alone (and the admins' flags): a reviewer's browser is sent nothing of it, as an answer, a count or an order.
  /** Every answer a reviewer has about Bea, in order, bodies whole; the stamps of a save are this moment's, so said as "at". */
  async function reviewerAnswers() {
    const out = [];
    const keep = async (what, response) => out.push([what, response.status, response.body]);
    await keep("marker", await marker("lloyd", "bea"));
    await keep("application", await call("lloyd", oneRoute.GET, P({ uid: "bea" })));
    await keep("queue", await call("lloyd", listRoute.GET, P(), { query: "?view=queue" }));
    await keep("all", await call("lloyd", listRoute.GET, P(), { query: "?view=all" }));
    await keep("ready", await call("lloyd", readyRoute.GET, P()));
    await keep("ready marker", await readyMarker("lloyd"));
    await keep("an outcome", await decide("lloyd", "bea", accept));
    await keep("a send", await call("lloyd", sendRoute.POST, P(), { body: { uid: "bea", message: "" } }));
    await keep("the interview", await call("lloyd", interviewRoute.POST, P(), { body: meeting("bea") }));
    const review = { scores: {}, notes: {}, sectionNotes: {}, candidateNote: "Clear reasons for coming.", lean: "accept", flag: null };
    await keep("save", await call("lloyd", mineRoute.PUT, P({ uid: "bea" }), { body: { ...review, submit: false } }));
    await keep("submit", await call("lloyd", mineRoute.PUT, P({ uid: "bea" }), { body: { ...review, submit: true } }));
    await keep("application after", await call("lloyd", oneRoute.GET, P({ uid: "bea" })));
    return JSON.parse(JSON.stringify(out).replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g, "at"));
  }

  test("every answer about the person, whole, is the one for nobody flagged; nothing is recorded; the review saves and submits", async () => {
    reset(seed("none"));
    const plain = await reviewerAnswers();
    reset(seed());
    const flagged = await reviewerAnswers();
    assert.deepEqual(flagged, plain, "a reviewer's answer differs when the person holds a Deprioritise flag");
    assert.deepEqual(openingRows(), [], "a showing was recorded for a reviewer");
    assert.equal(world.mail.length, 0);
    const byWhat = Object.fromEntries(flagged.map(([what, status, body]) => [what, [status, body]]));
    assert.deepEqual(byWhat.marker, [200, { marker: null }]);
    assert.deepEqual([byWhat.submit[0], byWhat.submit[1].submitted], [200, true]);
    for (const what of ["an outcome", "a send", "the interview", "ready marker"]) assert.deepEqual(byWhat[what], [404, { error: "Not found" }], what);
    const text = JSON.stringify(flagged);
    for (const said of [words.TALK_TO_AN_ADMIN_FIRST, words.AN_ADMIN_DECIDES, REFUSAL, "To talk about it"]) assert.ok(!text.includes(said), `a reviewer was sent ${said}`);
  });

  test("the same for a reviewer with only Prioritise, For the record or an older flag, and for a flag set while the page is open", async () => {
    reset(seed("none"));
    const plain = await reviewerAnswers();
    for (const record of ["prioritise", "record", "earlier"]) {
      reset(seed(record));
      assert.deepEqual(await reviewerAnswers(), plain, record);
    }
    // The page drawn, then the flag set, then the reviewer asks and presses: still nothing.
    reset(seed("none"));
    assert.equal((await call("lloyd", oneRoute.GET, P({ uid: "bea" }))).status, 200);
    world.db.seed(flagPath("bea"), RECORDS.deprioritise("bea"));
    assert.deepEqual((await marker("lloyd", "bea")).body, { marker: null });
    assert.deepEqual(openingRows(), []);
  });
});

// ---------------------------------------------------------------------------
describe("3. as an admin", () => {
  test("never the marker, nothing recorded, and every decision and send goes through", async () => {
    reset(seed());
    assert.deepEqual([(await marker("zach", "bea")).status, (await marker("zach", "bea")).body], [200, { marker: null }]);
    assert.deepEqual([(await readyMarker("zach")).status, (await readyMarker("zach")).body], [200, { marker: null }]);
    assert.equal((await decide("zach", "bea", { kind: "hold", reason: "Waiting for the reading", lookAgainOn: "2027-02-02" })).status, 200);
    assert.equal((await decide("zach", "bea", { kind: "clear" })).status, 200);
    assert.equal((await decide("zach", "bea", accept)).status, 200);
    const sent = await call("zach", sendRoute.POST, P(), { body: { uid: "bea", message: "" } });
    assert.deepEqual([sent.status, sent.body.emailed], [200, true]);
    assert.equal(world.db.read(appPath("bea")).result.outcome, "accept");
    // Another applicant with the same record: invited to interview and offered a place at once, by the second admin.
    world.db.seed(flagPath("ines"), RECORDS.deprioritise("ines"));
    assert.equal((await call("rowan", interviewRoute.POST, P(), { body: meeting("ines") })).status, 200);
    world.db.seed(flagPath("cora"), RECORDS.deprioritise("cora"));
    assert.equal((await call("rowan", sendRoute.POST, P(), { body: { uid: "cora", message: "", offerNow: true } })).status, 200);
    assert.deepEqual(openingRows(), [], "an admin's press or read recorded a showing");
  });

  test("the Flags card beside the decision opens as opened from an application; any other body is refused; the record lists who was shown the marker", async () => {
    reset(seed());
    await marker("tess", "bea");
    await marker("tess", "bea");
    // CHANGED ON PURPOSE: the reviewer's asking is no showing (the marker is not theirs), so the record lists the lead alone.
    await marker("lloyd", "bea");
    const opened = await call("zach", openRecordRoute.POST, { uid: "bea" }, { body: { where: "application" } });
    assert.equal(opened.status, 200);
    const recorded = openingRows().map((path) => world.db.read(path)).filter((row) => row.kind === "conduct-flag");
    assert.deepEqual(recorded.map((row) => [row.actorUid, row.subjectUid, row.where]), [["zach", "bea", "application"]]);
    // Who was shown the marker, apart from the admins' openings, by person and day.
    assert.deepEqual(opened.body.shown.map((each) => [each.byName, each.count]).sort(), [["Tess Okoro", 2]]);
    assert.deepEqual(opened.body.openings.map((each) => each.where), [["application"]]);
    // No body is the record itself; anything but exactly { where: "application" } is a 400, with nothing recorded.
    assert.equal((await call("zach", openRecordRoute.POST, { uid: "bea" })).status, 200);
    assert.equal(world.db.read(openingRows().find((path) => world.db.read(path).kind === "conduct-flag" && world.db.read(path).where === "record")).where, "record");
    const count = openingRows().length;
    for (const body of [{ where: "record" }, { where: "list" }, { where: "application", more: true }, ["application"], "application", { where: "x".repeat(300) }]) {
      assert.equal((await call("zach", openRecordRoute.POST, { uid: "bea" }, { body })).status, 400, JSON.stringify(body));
    }
    assert.equal(openingRows().length, count);
    // A made-up id is "no member" whatever is sent with it: the member is asked for before the body is read.
    for (const body of [undefined, { where: "application" }, { where: "list" }, {}]) {
      const answer = await call("zach", openRecordRoute.POST, { uid: "nobody-by-this-id" }, body === undefined ? {} : { body });
      assert.equal(answer.status, 404, JSON.stringify(body));
    }
    assert.equal(openingRows().length, count);
    // A lead may not open it at all, from an application or anywhere.
    assert.equal((await call("tess", openRecordRoute.POST, { uid: "bea" }, { body: { where: "application" } })).status, 403);
  });
});

// ---------------------------------------------------------------------------
describe("4. Prioritise only, For the record only, a flag from before there were several, and none", () => {
  /** Every answer a lead and a reviewer can have about Bea, and an admin's sends, in order: bodies whole. */
  async function journey() {
    const answers = [];
    const keep = async (what, response) => answers.push([what, response.status, response.body]);
    await keep("marker as lead", await marker("tess", "bea"));
    await keep("marker as reviewer", await marker("lloyd", "bea"));
    await keep("application as lead", await call("tess", oneRoute.GET, P({ uid: "bea" })));
    await keep("application as reviewer", await call("lloyd", oneRoute.GET, P({ uid: "bea" })));
    await keep("panel as lead", await call("tess", decideRoute.GET, P({ uid: "bea" })));
    await keep("hold", await decide("tess", "bea", { kind: "hold", reason: "Waiting for the reading", lookAgainOn: "2027-02-02" }));
    await keep("clear", await decide("tess", "bea", { kind: "clear" }));
    await keep("accept", await decide("tess", "bea", accept));
    await keep("ready", await call("tess", readyRoute.GET, P()));
    await keep("ready marker", await readyMarker("tess"));
    await keep("send", await call("tess", sendRoute.POST, P(), { body: { uid: "bea", message: "" } }));
    await keep("panel after", await call("tess", decideRoute.GET, P({ uid: "bea" })));
    return answers;
  }

  test("every answer is exactly as for nobody flagged, and nothing is recorded", async () => {
    reset(seed("none"));
    const plain = await journey();
    assert.deepEqual(openingRows(), []);
    for (const record of ["prioritise", "record", "earlier"]) {
      reset(seed(record));
      assert.deepEqual(await journey(), plain, record);
      assert.deepEqual(openingRows(), [], `${record}: something was recorded`);
    }
  });
});

// ---------------------------------------------------------------------------
describe("5. a flag set after the page was drawn", () => {
  test("between the page and the press, the press is refused", async () => {
    reset(seed("none"));
    assert.equal((await call("tess", decideRoute.GET, P({ uid: "bea" }))).status, 200);
    assert.deepEqual((await marker("tess", "bea")).body, { marker: null });
    world.db.seed(flagPath("bea"), RECORDS.deprioritise("bea"));
    assert.deepEqual([(await decide("tess", "bea", accept)).status, (await decide("tess", "bea", accept)).body], [403, REFUSED]);
  });

  test("while the press runs, the transaction reads it again and refuses", async () => {
    reset(seed("none"));
    // The flag lands after the transaction has read the record and before it commits: it runs again, and meets it.
    world.db.beforeCommit = () => world.db.seed(flagPath("bea"), RECORDS.deprioritise("bea"));
    const refused = await decide("tess", "bea", accept);
    assert.deepEqual([refused.status, refused.body], [403, REFUSED]);
    assert.equal(world.db.read(`intakeDecisions/${TERM}__${INTAKE}__bea`), undefined);
  });
});

// ---------------------------------------------------------------------------
describe("6. nothing of the flag reaches a lead or a reviewer", () => {
  test("not its words, what it is about, who set it, a kind, a day or a count, in any answer about the intake", async () => {
    reset(seed());
    assert.equal((await decide("zach", "bea", accept)).status, 200);
    const answers = [
      await marker("tess", "bea"),
      await marker("lloyd", "bea"),
      await readyMarker("tess"),
      await call("tess", oneRoute.GET, P({ uid: "bea" })),
      await call("lloyd", oneRoute.GET, P({ uid: "bea" })),
      await call("tess", decideRoute.GET, P({ uid: "bea" })),
      await call("tess", readyRoute.GET, P()),
      await call("tess", listRoute.GET, P(), { query: "?view=all" }),
      await call("lloyd", listRoute.GET, P(), { query: "?view=queue" }),
      await decide("tess", "bea", accept),
      await call("tess", sendRoute.POST, P(), { body: { uid: "bea", message: "" } }),
      await call("tess", interviewRoute.POST, P(), { body: meeting("bea") }),
      await call("tess", sendAllRoute.POST, P(), { body: { uids: ["bea"] } }),
    ];
    const text = JSON.stringify(answers.map((answer) => answer.body));
    const NOTHING = [
      "zq7731", "missed three sessions", "zq4410", "Planted", PLANTED_SETTER, "Quill", "quill", "Deprioritise", "deprioritise",
      "Prioritise", "For the record", PLANTED_DAY, "17 Mar", PLANTED_SET_AT.toISOString(), "20 Nov", "plantflag", "entries", "lookAgainOn",
    ];
    for (const words of NOTHING) assert.ok(!text.includes(words), `a lead or a reviewer was sent ${words}`);
    // The only thing of it anywhere: the marker, by its own words, in the refusals.
    assert.ok(text.includes(REFUSAL));
  });
});

// ---------------------------------------------------------------------------
describe("7. everybody else", () => {
  test("the lead of another intake, a facilitator, committee on nothing, a member, the applicant, signed out and a view-as session: today's answers, nothing recorded", async () => {
    reset(seed());
    for (const who of ["nadia", "fola", "yusuf", "nobody", "bea"]) {
      for (const response of [await marker(who, "bea"), await readyMarker(who), await decide(who, "bea", accept)]) {
        assert.deepEqual([response.status, response.body], [404, { error: "Not found" }], who);
      }
    }
    assert.equal((await marker(null, "bea")).status, 401);
    assert.equal((await readyMarker(null)).status, 401);
    const viewAs = await marker("tess", "bea", { viewAs: true });
    assert.deepEqual([viewAs.status, viewAs.body], [403, { error: "view-as" }]);
    assert.deepEqual([(await readyMarker("tess", { viewAs: true })).status], [403]);
    assert.deepEqual([(await decide("tess", "bea", accept, { viewAs: true })).status], [403]);
    assert.deepEqual(openingRows(), []);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
describe("8. a flag changes no average, rank or order", () => {
  test("the deciders' list and a reviewer's queue are the same with and without flags", async () => {
    const draw = async (record) => {
      reset(seed(record));
      for (const uid of ["ines", "cora", "dina", "eli"]) {
        if (RECORDS[record]) world.db.seed(flagPath(uid), RECORDS[record](uid));
      }
      for (const [uid, lean] of [["bea", "accept"], ["ines", "not-this-time"], ["eli", "accept"]]) {
        await call("lloyd", mineRoute.PUT, P({ uid }), { body: { scores: {}, notes: {}, sectionNotes: {}, candidateNote: "", lean, flag: null, submit: true } });
      }
      return [
        (await call("tess", listRoute.GET, P(), { query: "?view=all" })).body,
        (await call("zach", listRoute.GET, P(), { query: "?view=all" })).body,
        (await call("lloyd", listRoute.GET, P(), { query: "?view=queue" })).body,
      ];
    };
    const plain = await draw("none");
    for (const record of ["deprioritise", "prioritise", "record", "earlier"]) assert.deepEqual(await draw(record), plain, record);
  });
});

// ---------------------------------------------------------------------------
describe("9. on the page", () => {
  const STYLES = [
    "./intakeReview.module.css", "./decide.module.css", "./AnswerText.module.css", "./AnswerLink.module.css", "./Select.module.css", "./Button.module.css",
    "./MemberText.module.css", "./parts.module.css", "./ReviewScreen.module.css", "./AccessRequirementsBlock.module.css", "./kit.module.css",
    "@/features/applications/kit/kit.module.css", "./Modal.module.css", "./OptionRow.module.css", "./TimeField.module.css", "./Chip.module.css",
    "./Notice.module.css", "./AdminsOnly.module.css", "./ConfirmDialog.module.css", "./Dropdown.module.css", "./EmptyState.module.css",
    "./FlagForm.module.css", "./FlagsCard.module.css", "./Input.module.css", "./MayReadLine.module.css", "./ResponsiveSelect.module.css",
  ];
  /**
   * React itself, with one door: `useState` hands back the value a test sets for the Nth call of one render
   * (`globalThis.__adminFirstPreset`), so a client screen is drawn on the server as it stands once its own request
   * has answered. Every other export is React's own, and with no preset `useState` is React's too.
   */
  const REAL_REACT = ReactModule.default ?? ReactModule;
  globalThis.__adminFirstReact = REAL_REACT;
  const REACT_NAMES = Object.keys(REAL_REACT).filter((name) => /^[A-Za-z_$][\w$]*$/.test(name) && name !== "useState" && name !== "default");
  const REACT_STUB = [
    "const R = globalThis.__adminFirstReact;",
    "export default R;",
    `export const { ${REACT_NAMES.join(", ")} } = R;`,
    "export function useState(init) {",
    "  const real = R.useState(init);",
    "  const preset = globalThis.__adminFirstPreset;",
    "  if (!preset) return real;",
    "  const at = preset.calls++;",
    "  return Object.prototype.hasOwnProperty.call(preset.values, at) ? [preset.values[at], real[1]] : real;",
    "}",
  ].join("\n");
  const { loadTs: loadScreen } = createLoader({
    stubs: new Map([
      ["server-only", "export {};"],
      ["react", REACT_STUB],
      ["next/link", "export default ({ href, className, children }) => globalThis.__adminFirstH('a', { href, className }, children);"],
      ...STYLES.map((path) => [path, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
    ]),
  });
  globalThis.__adminFirstH = createElement;
  const view = (uid, name) => ({ uid, name });

  /** `element` drawn on the server with the Nth `useState` of the render handed `values[N]`. */
  function drawWith(values, element) {
    globalThis.__adminFirstPreset = { calls: 0, values };
    try {
      return renderToStaticMarkup(element);
    } finally {
      globalThis.__adminFirstPreset = null;
    }
  }
  /** Everything in some markup a person can press, tick or type into: each as its tag and its words or its label. */
  const controlsIn = (html) =>
    [...html.matchAll(/<(button)\b[^>]*>([\s\S]*?)<\/button>|<(input|select|textarea)\b([^>]*)>/g)].map((m) =>
      m[1] ? `button: ${m[2].replace(/<[^>]*>/g, "").trim()}` : `${m[3]}: ${(/aria-label="([^"]*)"/.exec(m[4]) ?? [])[1] ?? /type="([^"]*)"/.exec(m[4])?.[1] ?? ""}`,
    );

  test("an admin's Flags card is beside every decision, closed, and the same whether a flag exists or not", async () => {
    const Slot = (await loadScreen("features/applications/intakeReview/DecidePanelSlot.tsx")).default;
    const draw = (uid, name) => renderToStaticMarkup(createElement(Slot, { application: view(uid, name), api: "/api/x/review", admin: true, adminFirst: { state: "clear" } }));
    const html = draw("bea", "Bea Lindqvist");
    for (const words of ["Flags", "Admins only", "Add a flag", ">Open<", "Closed until you press Open. Each opening is recorded, with your name and the time.", "Open Bea’s record", 'href="/admin/members/bea"']) {
      assert.ok(html.includes(words), `the strip lacks ${words}`);
    }
    // Drawing it says nothing: two people's strips differ only by their names and addresses.
    assert.equal(draw("eli", "Eli Moss").replaceAll("eli", "X").replaceAll("Eli Moss", "Y").replaceAll("Eli", "Z"), html.replaceAll("bea", "X").replaceAll("Bea Lindqvist", "Y").replaceAll("Bea", "Z"));
  });

  // CHANGED ON PURPOSE: this was "the first paint is the same for everybody", which held only because a panel drawn
  // on the server has not loaded, whatever the marker's answer. What it held of the Flags card stays here; the
  // waiting itself is held by the next test, which draws the panel loaded.
  test("a lead's and a reviewer's page draws no Flags card, whatever the marker's answer", async () => {
    const Slot = (await loadScreen("features/applications/intakeReview/DecidePanelSlot.tsx")).default;
    for (const adminFirst of [{ state: "asking" }, { state: "marked", admins: ADMINS }, { state: "clear" }, { state: "failed", error: words.MARKER_NOT_LOADED }]) {
      const html = renderToStaticMarkup(createElement(Slot, { application: view("bea", "Bea Lindqvist"), api: "/api/x/review", admin: false, adminFirst }));
      assert.ok(!/Flags|Admins only|Add a flag|members\/bea/.test(html), JSON.stringify(adminFirst));
      assert.ok(html.includes("Loading."), "drawn before its own request, the panel says it is loading");
    }
  });

  test("the panel, loaded, draws no control that decides until the marker's answer has come, and with the marker draws it in their place", async () => {
    // Three panels as the lead is sent them: nothing decided, a place waiting in Ready to send, an interview open.
    reset(seed("none"));
    assert.equal((await decide("zach", "bea", accept)).status, 200);
    assert.equal((await call("zach", interviewRoute.POST, P(), { body: meeting("cora") })).status, 200);
    const panels = {};
    for (const uid of ["ines", "bea", "cora"]) panels[uid] = (await call("tess", decideRoute.GET, P({ uid }))).body.panel;
    assert.deepEqual([panels.ines.state, panels.bea.waiting, panels.cora.state], ["open", true, "interview-sent"]);
    const Panel = (await loadScreen("features/applications/intakeReview/DecidePanel.tsx")).default;
    // The panel's first state is what its own request loaded.
    const draw = (panel, adminFirst) => drawWith({ 0: panel }, createElement(Panel, { api: "/api/x/review", uid: panel.name, adminFirst, retryAdminFirst: () => {} }));
    for (const [uid, panel] of Object.entries(panels)) {
      // Answered, nothing waits for an admin: the panel decides (the control that shows the test can fail).
      const clear = controlsIn(draw(panel, { state: "clear" }));
      assert.ok(clear.length >= 2, `${uid}: the panel draws nothing that decides when nothing waits for an admin`);
      if (uid === "cora") assert.ok(clear.includes("input: checkbox"), "Met is not drawn on an open interview");
      // Not answered yet, or never asked: nothing at all to press.
      for (const adminFirst of [{ state: "asking" }, undefined]) {
        const html = draw(panel, adminFirst);
        assert.deepEqual(controlsIn(html), [], `${uid}, ${JSON.stringify(adminFirst)}: a control was drawn before the marker's answer`);
        assert.ok(html.includes("Loading."));
      }
      // The answer failed: its failure and Try again, and nothing else.
      const failed = draw(panel, { state: "failed", error: words.MARKER_NOT_LOADED });
      assert.deepEqual(controlsIn(failed), ["button: Try again"], `${uid}: something but Try again was drawn when the answer failed`);
      assert.ok(failed.includes(words.MARKER_NOT_LOADED));
      // The marker: drawn in place of every control that decides, and nothing to press.
      const marked = draw(panel, { state: "marked", admins: ADMINS });
      assert.deepEqual(controlsIn(marked), [], `${uid}: a control that decides was drawn beside the marker`);
      assert.ok(marked.includes(words.AN_ADMIN_DECIDES) && marked.includes("To talk about it, ask Rowan Hale or Zach Levin."));
    }
  });

  test("a lead's Ready to send draws nothing that sends or ticks Met until the marker's answer, and none on a marked row", async () => {
    reset(seed("none"));
    assert.equal((await decide("zach", "bea", accept)).status, 200);
    assert.equal((await decide("tess", "eli", accept)).status, 200);
    assert.equal((await call("zach", interviewRoute.POST, P(), { body: meeting("cora") })).status, 200);
    const ready = (await call("tess", readyRoute.GET, P())).body;
    assert.deepEqual([ready.ready.map((row) => row.uid).sort(), ready.interviews.map((row) => row.uid)], [["bea", "eli"], ["cora"]]);
    const Screen = (await loadScreen("features/applications/intakeReview/ReadyToSendScreen.tsx")).default;
    const paths = { api: "/api/x/review", page: "/admin/x/ready" };
    const SENDS = /^button: (Send( \d+ now)?|Nothing to send|Nobody is ticked|Save notes)$|^input: (Send .* now|.* met)$/;
    // An admin's, as it always was: the ticks, the sends, "Send 2 now" and Met (the control that shows the test can fail).
    const admin = controlsIn(renderToStaticMarkup(createElement(Screen, { paths, initial: { ...ready, role: "admin" } })));
    for (const control of ["input: Send Bea Lindqvist now", "input: Send Eli Moss now", "button: Send", "button: Send 2 now", "input: Cora Hale met"]) {
      assert.ok(admin.includes(control), `an admin's page lacks ${control}`);
    }
    // The lead's, before the marker's answer: nothing that sends, no count, no Met.
    const asking = renderToStaticMarkup(createElement(Screen, { paths, initial: ready }));
    assert.deepEqual(controlsIn(asking).filter((control) => SENDS.test(control)), [], "a control that sends was drawn before the marker's answer");
    assert.ok(!/Send \d+ now|Nothing to send|Nobody is ticked/.test(asking), "a count was drawn before the marker's answer");
    assert.ok(asking.includes("Loading."));
    // The lead's, with Bea's row and Cora's interview marked and Eli's not (the screen's twelfth state is what it
    // knows of the marker's answers, row by row).
    const known = (rows) => ({ rows: new Map(rows), admins: ADMINS, answered: true, failed: null });
    const marked = drawWith({ 11: known([["bea", true], ["cora", true], ["eli", false]]) }, createElement(Screen, { paths, initial: ready }));
    const controls = controlsIn(marked);
    for (const gone of ["input: Send Bea Lindqvist now", "input: Cora Hale met", "input: Interview notes for Cora Hale"]) assert.ok(!controls.includes(gone), `${gone} is drawn on a marked row`);
    assert.ok(!marked.includes("Send Bea Lindqvist’s decision") && !marked.includes("Save Cora Hale’s notes"));
    for (const there of ["input: Send Eli Moss now", "button: Send 1 now"]) assert.ok(controls.includes(there), `${there} is missing for the row that can go`);
    assert.equal(marked.split(words.TALK_TO_AN_ADMIN_FIRST).length - 1, 2, "the pill is not on each marked row");
    assert.equal(marked.split(REFUSAL).length - 1, 2, "the line is not on each marked row");
    // Read again after a press: the rows already answered for keep their controls while it is asked again, and only
    // a row not yet answered for waits, drawing nothing that sends and no pill. Nobody flagged: nothing moves.
    const reread = drawWith({ 11: known([["eli", false], ["cora", false]]) }, createElement(Screen, { paths, initial: ready }));
    const kept = controlsIn(reread);
    for (const there of ["input: Send Eli Moss now", "button: Send 1 now", "input: Cora Hale met"]) assert.ok(kept.includes(there), `${there} went while the list was asked again`);
    assert.ok(!kept.includes("input: Send Bea Lindqvist now") && !reread.includes("Send Bea Lindqvist’s decision"), "a row not answered for has a send");
    assert.ok(!reread.includes(words.TALK_TO_AN_ADMIN_FIRST));
    // The ask for this list failed: nothing that sends or decides, the failure and Try again.
    const failedAsk = drawWith({ 11: { ...known([["eli", false], ["cora", false]]), failed: { view: ready, asks: 0, error: words.MARKER_NOT_LOADED } } }, createElement(Screen, { paths, initial: ready }));
    assert.deepEqual(controlsIn(failedAsk).filter((control) => SENDS.test(control)), [], "a control that sends was drawn while the ask failed");
    assert.ok(failedAsk.includes(words.MARKER_NOT_LOADED) && controlsIn(failedAsk).includes("button: Try again"));
  });

  test("the panel waits for the marker's answer and draws it in place of every control that decides", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(join(process.cwd(), "src", "features", "applications", "intakeReview", "DecidePanel.tsx"), "utf8").replace(/\s+/g, " ");
    // Before anything is drawn: asking or failed is "Loading." or the failure and Try again, nothing else.
    assert.match(source, /if \(adminFirst\?\.state !== "clear" && adminFirst\?\.state !== "marked"\) \{ return \(/);
    assert.match(source, /const decides = adminFirst\.state === "clear";/);
    // The marker, and every control that decides behind `decides`: the outcomes, hold, decline, Clear, Met, the interview, the offer.
    assert.match(source, /\{adminFirst\.state === "marked" \? \( <Notice tone="warning" title=\{AN_ADMIN_DECIDES\}> \{askAbout\(adminFirst\.admins\)\} <\/Notice> \) : null\} \{decides \? \( <> <div className=\{styles\.outcomes\}>/);
    const gated = source.slice(source.indexOf("{decides ? ( <> <div className={styles.outcomes}>"), source.indexOf("{inviting ? ("));
    for (const control of ["Put on hold", "OUTCOME_LABEL.decline", "Clear this decision", "OFFER_PLACE.sendNow", "OFFER_PLACE.addToReady", "INTERVIEW_DIALOG.changeButton", "Add to Ready to send"]) {
      assert.ok(gated.includes(control), `${control} is drawn outside the controls the marker takes the place of`);
    }
    assert.match(source, /\{panel\.state === "interview-sent" && decides \? \(/, "Met and its notes are drawn with the marker");
  });

  test("a press refused with the marker turns the panel and the Ready to send row to it, with no error drawn above controls", async () => {
    const { readFileSync } = await import("node:fs");
    const read = (name) => readFileSync(join(process.cwd(), "src", "features", "applications", "intakeReview", name), "utf8").replace(/\s+/g, " ");
    const panel = read("DecidePanel.tsx");
    // The panel: the refusal's marker goes to the page (which turns the panel to it), nothing is picked, and no error.
    assert.match(panel, /function turnedToMarker\(err: unknown\): boolean \{ if \(!\(err instanceof DecideError\) \|\| !err\.adminFirst \|\| !onAdminFirst\) return false; setPicked\(null\); setConfirming\(false\); onAdminFirst\(err\.adminFirst\.admins\); return true; \}/);
    assert.equal(panel.split("if (!turnedToMarker(err)) setError(").length - 1, 2, "a press of the panel refused with the marker draws an error");
    assert.match(panel, /onAdminFirst=\{ onAdminFirst \? \(admins\) => \{/, "the interview's dialog cannot turn the panel");
    // The page: what the panel is told turns the whole page, the pill and the line included.
    assert.match(read("OneApplication.tsx"), /const \{ adminFirst, retry, marked \} = useAdminFirst\(api, application\.uid, admin\);/);
    assert.match(read("OneApplication.tsx"), /onAdminFirst=\{marked\}/);
    assert.match(read("useAdminFirst.ts"), /if \(!admin\) setAdminFirst\(\{ state: "marked", admins \}\);/);
    // Ready to send: a refused Send, Met or Save notes turns that row, and no error is drawn.
    const ready = read("ReadyToSendScreen.tsx");
    assert.match(ready, /else if \(about && err instanceof DecideError && err\.adminFirst\) markRow\(about, err\.adminFirst\.admins\);/);
    assert.equal(ready.split(", undefined, row.uid)").length - 1, 2, "Met or Save notes does not say which row it is about");
    assert.match(ready, /\(over\) => setAsking\(\{ kind: "one", uid: row\.uid, name: row\.name, message: "", over \}\), undefined, row\.uid, \)/);
    // The yes to "Send anyway?" for one row is a press of that row too.
    assert.match(ready, /const told = toldOf\(await sendOne\(paths\.api, yes\.uid, yes\.message, true\), "Sent", yes\.name\); if \(second\?\.uid === yes\.uid\) setSecond\(null\); return told; \}, undefined, undefined, yes\.uid, \)/);
  });
});

// ---------------------------------------------------------------------------
describe("10. an account with no sent application of this intake, and the caller's own", () => {
  /** Who each case is, in Spring: Nell has no application, Omar applied to the term's other intake only. */
  const SUBJECTS = [["no application", "nobody"], ["the other intake only", "omar"], ["a draft", "dina"], ["kept back", "eli"]];

  /** Spring with those four as they are, and the caller's own sent application; all flagged with Deprioritise, or none. */
  function seedSubjects(caller, flagged) {
    const base = seed("none");
    base["users/omar"] = userDoc(CAST.omar);
    base[appPath("omar", INTAKE_TWO)] = { ...sentApp("omar"), intakeId: INTAKE_TWO, displayName: CAST.omar.displayName };
    base[appPath("dina")] = { ...base[appPath("dina")], stage: "started", sentAt: null };
    base[appPath("eli")] = { ...base[appPath("eli")], keptBack: { reason: "unconfirmed-email", email: "unconfirmed", at: t(1) } };
    base[appPath(caller)] = { ...sentApp(caller), displayName: CAST[caller].displayName };
    if (flagged) for (const uid of [...SUBJECTS.map(([, each]) => each), caller]) base[flagPath(uid)] = RECORDS.deprioritise(uid);
    return base;
  }

  /** Every press about `uid` and both marker POSTs, as `who`: whole bodies. */
  async function everyAnswer(who, uid) {
    const answers = [
      ["marker", await marker(who, uid)],
      ["an outcome", await decide(who, uid, accept)],
      ["on hold", await decide(who, uid, { kind: "hold", reason: "Waiting for the reading", lookAgainOn: "2027-02-02" })],
      ["clear", await decide(who, uid, { kind: "clear" })],
      ["met", await decide(who, uid, { kind: "met", notes: "Met them." })],
      ["decline", await decide(who, uid, { kind: "decide", outcome: "decline" })],
      ["the interview", await call(who, interviewRoute.POST, P(), { body: meeting(uid) })],
      ["a send", await call(who, sendRoute.POST, P(), { body: { uid, message: "" } })],
      ["Offer and send now", await call(who, sendRoute.POST, P(), { body: { uid, message: "", offerNow: true } })],
      ["Send n now", await call(who, sendAllRoute.POST, P(), { body: { uids: [uid] } })],
      ["the Ready to send marker", await readyMarker(who)],
    ];
    return answers.map(([what, response]) => [what, response.status, response.body]);
  }

  test("as the lead and as a reviewer, every press and both marker POSTs answer exactly as for the account with no flag, and nothing is recorded", async () => {
    const seen = {};
    for (const who of ["tess", "lloyd"]) {
      for (const [kind, uid] of [...SUBJECTS, ["the caller's own", who]]) {
        reset(seedSubjects(who, false));
        const plain = await everyAnswer(who, uid);
        reset(seedSubjects(who, true));
        assert.deepEqual(await everyAnswer(who, uid), plain, `${who} on ${kind}`);
        assert.deepEqual(openingRows(), [], `${who} on ${kind}: something was recorded`);
        assert.equal(world.mail.length, 0, `${who} on ${kind}: somebody was emailed`);
        seen[`${who} ${kind}`] = Object.fromEntries(plain.map(([what, status, body]) => [what, [status, body.error ?? body.marker ?? null]]));
      }
    }
    // What they are, so the sameness is not two refusals of something else: the lead reaches each application's own
    // answer (not sent; a draft opens with no marker; Not found for one kept back and for their own).
    const NOT_SENT = "That application has not been sent, so it cannot be decided.";
    for (const kind of ["no application", "the other intake only", "a draft", "kept back"]) {
      for (const what of ["an outcome", "on hold", "clear", "met", "decline", "the interview", "a send", "Offer and send now"]) {
        assert.deepEqual(seen[`tess ${kind}`][what], [409, NOT_SENT], `tess on ${kind}: ${what}`);
      }
    }
    assert.deepEqual(seen["tess a draft"].marker, [200, null]);
    for (const kind of ["no application", "the other intake only", "kept back", "the caller's own"]) assert.deepEqual(seen[`tess ${kind}`].marker, [404, "Not found"], kind);
    for (const what of ["an outcome", "a send", "the interview"]) assert.deepEqual(seen["tess the caller's own"][what], [404, "Not found"], what);
    // A reviewer decides nothing, whoever it is about.
    for (const kind of ["no application", "the other intake only", "a draft", "kept back", "the caller's own"]) {
      assert.deepEqual(seen[`lloyd ${kind}`]["an outcome"], [404, "Not found"], kind);
      assert.deepEqual(seen[`lloyd ${kind}`].marker, [404, "Not found"], kind);
    }
  });
});

// ---------------------------------------------------------------------------
describe("11. every standing lead of the intake is told it, and only they", () => {
  /** Spring with Bea flagged, and two co-leads beside Tess: Yusuf, who meets the lead's bar, and Cole, who no longer does. */
  function withCoLeads() {
    const base = seed();
    base[`admissionRounds/${TERM}`].programmes[INTAKE].coLeadUids = ["yusuf", "cole"];
    base["users/cole"] = userDoc(CAST.cole);
    return base;
  }
  // Cole is committee and not recognised by the union: below the bar a lead and a reviewer stand behind.
  CAST.cole = session("cole", "committee", false, "Cole Whitaker");

  test("a co-lead who meets the lead's bar is shown the marker and refused as the lead is, each showing recorded in their name", async () => {
    reset(withCoLeads());
    assert.equal((await decide("zach", "bea", accept)).status, 200);
    const shown = await marker("yusuf", "bea");
    assert.deepEqual([shown.status, shown.body], [200, { marker: { admins: ADMINS } }]);
    const marks = await readyMarker("yusuf");
    assert.deepEqual([marks.status, marks.body], [200, { marker: { uids: ["bea"], admins: ADMINS } }]);
    const refused = await call("yusuf", sendRoute.POST, P(), { body: { uid: "bea", message: "" } });
    assert.deepEqual([refused.status, refused.body], [403, REFUSED]);
    assert.deepEqual(showings(), ["application", "ready-to-send", "refused"].map((where) => ({ actorUid: "yusuf", actorName: "Yusuf Demir", subjectUids: ["bea"], where })));
    assert.equal(world.db.read(appPath("bea")).result, undefined, "the co-lead sent a decision an admin decides alone");
  });

  test("a co-lead whose standing has ended, the lead of the term's other intake and committee named on nothing: Not found, nothing read of a flag, nothing recorded", async () => {
    reset(withCoLeads());
    assert.equal((await decide("zach", "bea", accept)).status, 200);
    for (const who of ["cole", "nadia", "yusuf-as-nobody"]) {
      const caller = who === "yusuf-as-nobody" ? "yusuf" : who;
      if (who === "yusuf-as-nobody") reset(seed());
      if (who === "yusuf-as-nobody") assert.equal((await decide("zach", "bea", accept)).status, 200);
      for (const response of [await marker(caller, "bea"), await readyMarker(caller), await decide(caller, "bea", accept), await call(caller, sendRoute.POST, P(), { body: { uid: "bea", message: "" } })]) {
        assert.deepEqual([response.status, response.body], [404, { error: "Not found" }], who);
      }
    }
    assert.deepEqual(openingRows(), []);
  });

  test("the one function: an admin reads the flags, a standing lead is told the marker, and nobody else is told anything", async () => {
    const access = await lib("applications", "intakes", "access.ts");
    assert.deepEqual(["admin", "lead", "reviewer", null, undefined, "facilitator"].map((role) => access.markerShownAs(role)), ["flags", "marker", null, null, null, null]);
    // Who gets each role is the intake's one reader of leads (`roleOnIntake`, through `leadsWithStanding`).
    const intake = { termId: TERM, intakeId: INTAKE, leadUid: "tess", coLeadUids: ["yusuf", "cole"], reviewerUids: ["lloyd", "cole"] };
    const told = Object.fromEntries(["zach", "tess", "yusuf", "cole", "lloyd", "nadia", "fola", "bea"].map((uid) => [uid, access.markerShownAs(access.roleOnIntake(CAST[uid], intake))]));
    assert.deepEqual(told, { zach: "flags", tess: "marker", yusuf: "marker", cole: null, lloyd: null, nadia: null, fola: null, bea: null });
  });
});

// ---------------------------------------------------------------------------
describe("12. THE WALK: who is told is one function, and nothing else reads the marker's flag", () => {
  const SRC_DIR = join(process.cwd(), "src");
  /** The one function that says who is told, and its one home. */
  const ONE = { file: "lib/applications/intakes/access.ts", name: "markerShownAs" };
  /** The marker's own file: the only one that asks who is told, and asks it before it reads anything. */
  const MARKER = "lib/firestore/conductFlagMarker.ts";
  /**
   * EVERY CALL OF THE MARKER, by file, with exactly what each hands it as the caller's role: a role the intake's one
   * reader of leads answered (`roleOnIntake`, directly or as the reader of the page returned it). Both ways.
   */
  const CALLS = new Map([
    ["lib/applications/intakes/decide/adminFirst.ts", { hands: ["roleOnIntake(actor, access)"], why: "a deciding transaction's question, with the caller's role on the intake that transaction read" }],
    ["lib/applications/intakes/decide/adminFirstMarkers.ts", { hands: ["read.value.role", "view.value.role"], why: "the marker on one application and on Ready to send, with the role the page's own reader answered (readIntakeApplication, readReadyToSend, each through roleOnIntake)" }],
  ]);

  /** The arguments of a call whose "(" ends just before `from`, split at the commas outside any brackets. */
  function argumentsAt(code, from) {
    const args = [];
    let depth = 0;
    let part = "";
    for (let at = from; at < code.length; at += 1) {
      const c = code[at];
      if (depth === 0 && (c === "," || c === ")")) {
        args.push(part.trim());
        part = "";
        if (c === ")") break;
        continue;
      }
      if ("([{".includes(c)) depth += 1;
      if (")]}".includes(c)) depth -= 1;
      part += c;
    }
    return args;
  }

  /** What the walk finds wrong in `files` (path under src to code with comments stripped). */
  function problemsIn(files) {
    const problems = [];
    const found = new Map();
    for (const [path, code] of files) {
      if (path !== ONE.file && new RegExp(`\\bfunction\\s+${ONE.name}\\b|\\b(?:const|let|var)\\s+${ONE.name}\\s*=`).test(code)) problems.push(`${path} says who is told a second time`);
      if (path !== ONE.file && path !== MARKER && new RegExp(`\\b${ONE.name}\\(`).test(code)) problems.push(`${path} asks who is told itself, beside the marker`);
      // A second copy of the rule: anything outside the one function that picks the lead out of a role for the marker.
      if (path !== ONE.file && /\bneedsAnAdminFirst\b/.test(code) && /role\s*[!=]==\s*"(?:lead|reviewer)"/.test(code)) problems.push(`${path} decides who is told beside the one function`);
      const calls = [...code.matchAll(/\bneedsAnAdminFirst\(/g)].map((m) => argumentsAt(code, m.index + m[0].length));
      if (calls.length > 0 && path !== MARKER) found.set(path, calls);
    }
    for (const [path, calls] of found) {
      const listed = CALLS.get(path);
      if (!listed) {
        problems.push(`${path} reads the marker and is not listed`);
        continue;
      }
      for (const args of calls) {
        if (args[0] !== "db" || !listed.hands.includes(args[1])) problems.push(`${path} hands the marker ${args.slice(0, 2).join(", ")}, not a role the intake's reader of leads answered`);
      }
    }
    for (const path of CALLS.keys()) if (!found.has(path)) problems.push(`${path} is listed and no longer reads the marker`);
    const marker = files.get(MARKER) ?? "";
    const asks = marker.indexOf(`if (${ONE.name}(role) !== "marker") return false;`);
    const reads = marker.search(/\.get\(/);
    if (asks < 0 || reads < 0 || asks > reads) problems.push(`${MARKER} reads a flag before it asks who is told`);
    if (!new RegExp(`export function ${ONE.name}\\(role: IntakeRole \\| null\\)`).test(files.get(ONE.file) ?? "")) problems.push(`${ONE.file} no longer holds the one function`);
    return problems;
  }

  async function readSrc() {
    const { walkSource } = await import("./lib/functionScan.mjs");
    const { stripSource } = await import("./lib/stripSource.mjs");
    const { readFileSync } = await import("node:fs");
    const files = new Map();
    for (const full of walkSource(SRC_DIR)) files.set(full.slice(SRC_DIR.length + 1).split("\\").join("/"), stripSource(readFileSync(full, "utf8"), { keepStrings: true }));
    return files;
  }

  test("the tree: every reader of the marker is listed, hands it the caller's role, and the marker asks who is told first", async () => {
    const files = await readSrc();
    assert.ok(files.size > 1000, `read ${files.size} files: the walk reached too little of the tree`);
    assert.deepEqual(problemsIn(files), []);
    for (const [path, { why }] of CALLS) assert.ok(why.length >= 40, `${path}: a reason is missing`);
  });

  test("the walk fails on a new reader, a role it did not get from the reader of leads, a second rule and a listed reader gone", async () => {
    const files = await readSrc();
    const red = (change, expected) => {
      const copy = new Map(files);
      change(copy);
      const found = problemsIn(copy);
      assert.ok(found.some((problem) => problem.includes(expected)), `the walk missed: ${expected} (found ${JSON.stringify(found)})`);
    };
    red((copy) => copy.set("lib/applications/intakes/review/newList.ts", 'const waits = await needsAnAdminFirst(db, role, uid);'), "newList.ts reads the marker and is not listed");
    red((copy) => copy.set("lib/applications/intakes/decide/adminFirstMarkers.ts", copy.get("lib/applications/intakes/decide/adminFirstMarkers.ts").replace("needsAnAdminFirst(db, read.value.role, uid)", 'needsAnAdminFirst(db, "lead", uid)')), 'hands the marker db, "lead"');
    red((copy) => copy.set("features/applications/intakeReview/shown.ts", 'export function markerShownAs(role) { return role === "reviewer" ? "marker" : null; }'), "says who is told a second time");
    red((copy) => copy.set("lib/applications/intakes/decide/adminFirst.ts", copy.get("lib/applications/intakes/decide/adminFirst.ts").replace("return needsAnAdminFirst(db, roleOnIntake(actor, access), uid, tx);", "return false;")), "adminFirst.ts is listed and no longer reads the marker");
    red((copy) => copy.set(MARKER, copy.get(MARKER).replace('if (markerShownAs(role) !== "marker") return false;', "")), "reads a flag before it asks who is told");
    red((copy) => copy.set("lib/applications/intakes/decide/adminFirstMarkers.ts", copy.get("lib/applications/intakes/decide/adminFirstMarkers.ts") + '\nconst told = view.value.role === "reviewer" || (await needsAnAdminFirst(db, view.value.role, uid));'), "decides who is told beside the one function");
  });
});

// ---------------------------------------------------------------------------
// LAST IN THIS FILE: the limiter counts in memory for the whole process, and this fills the lead's count for Bea.
describe("13. a refused press is throttled, for one person at a time", () => {
  test("past the limit on one person, the limiter's own refusal and nothing recorded; a press about anybody else answers as always, its showing recorded", async () => {
    reset(seed());
    world.db.seed(flagPath("cora"), RECORDS.deprioritise("cora"));
    assert.equal((await decide("zach", "bea", accept)).status, 200);
    // What a press on somebody with no flag answers, before any limit: the same after it.
    const metOnInes = await decide("tess", "ines", { kind: "met", notes: "" });
    const realNow = Date.now;
    // A window of its own, an hour on: the refused presses made above were counted in an earlier one.
    Date.now = () => realNow() + 60 * 60 * 1000;
    try {
      const LIMIT = 30; // refused presses one caller makes about one person in ten minutes (`decide/adminFirst.ts`)
      for (let at = 0; at < LIMIT; at += 1) {
        const refused = await decide("tess", "bea", { kind: "clear" });
        assert.deepEqual([refused.status, refused.body], [403, REFUSED], `press ${at + 1}`);
      }
      assert.equal(showings().length, LIMIT);
      const before = allButOpenings();
      // The next press on Bea, by any route: the limiter's own refusal, and nothing recorded.
      const TOO_MANY = { error: "Too many attempts. Please wait a few minutes and try again." };
      for (const press of [
        () => decide("tess", "bea", accept),
        () => call("tess", sendRoute.POST, P(), { body: { uid: "bea", message: "" } }),
        () => call("tess", interviewRoute.POST, P(), { body: meeting("bea") }),
      ]) {
        const throttled = await press();
        assert.deepEqual([throttled.status, throttled.body], [429, TOO_MANY]);
      }
      assert.equal(showings().length, LIMIT, "a throttled press recorded a showing");
      // Cora, flagged too: refused in the marker's words, the showing naming her recorded first.
      const onCora = await decide("tess", "cora", { kind: "clear" });
      assert.deepEqual([onCora.status, onCora.body], [403, REFUSED]);
      assert.deepEqual(showings().slice(LIMIT), [{ actorUid: "tess", actorName: "Tess Okoro", subjectUids: ["cora"], where: "refused" }]);
      // Ines, with no flag: what she always answers, and nothing recorded.
      assert.deepEqual(await decide("tess", "ines", { kind: "met", notes: "" }), metOnInes);
      assert.equal(showings().length, LIMIT + 1);
      assert.equal(allButOpenings(), before);
      assert.equal(world.mail.length, 0);
      // An admin is never refused.
      assert.equal((await call("zach", sendRoute.POST, P(), { body: { uid: "bea", message: "" } })).status, 200);
    } finally {
      Date.now = realNow;
    }
  });
});
