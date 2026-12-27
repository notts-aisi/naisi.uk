/**
 * AN ADMIN DECIDES SOME APPLICATIONS ALONE: THE MARKER AND THE REFUSAL ON AN
 * INTAKE'S APPLICATION (run via `npm test`).
 *
 * When the person an application is from holds a Deprioritise flag, the
 * intake's lead and its reviewers are shown "Talk to an admin first" with the
 * admins to ask, and nothing else of the flag; a decision by anybody who is
 * not an admin is refused inside each deciding transaction; and an admin is
 * never refused and never shown the marker. Held here, against the real
 * routes and writers on a small in-memory Firestore (`tests/lib/handoverWorld.mjs`):
 *
 *  1. As the intake's lead: the marker's POST records one showing naming the
 *     person and the lead before it answers; every decision, the interview,
 *     the send and "Offer and send now" are refused 403 with the marker's
 *     words, write nothing, email nobody and record a refused showing; "Send
 *     n now" skips the row; the Ready to send marker names the row and records
 *     it. With the record of showings failing, no marker and nothing decided.
 *  2. As a reviewer: the marker, recorded; the review saves and submits; a
 *     decision made by hand is "Not found", as it was.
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
 *     same for everybody; none for a lead or a reviewer.
 *
 * Every person, reason and day here is made up for this file.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GROUPS_OUT, INTAKE, OWN_A, TERM, appPath, applySeed, rankingPath, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const made = makeWorld("__intakeAdminFirst");
const { world, reset, call, formRoute, lib, loadTs, everything } = made;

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
      assert.deepEqual([refused.status, refused.body], [403, { error: REFUSAL }], what);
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
});

// ---------------------------------------------------------------------------
describe("2. as a reviewer", () => {
  test("the marker, recorded; the review saves and submits; a decision made by hand is Not found, recording nothing", async () => {
    reset(seed());
    const shown = await marker("lloyd", "bea");
    assert.deepEqual([shown.status, shown.body], [200, { marker: { admins: ADMINS } }]);
    assert.deepEqual(showings(), [{ actorUid: "lloyd", actorName: "Lloyd Brandon", subjectUids: ["bea"], where: "application" }]);
    const review = { scores: {}, notes: {}, sectionNotes: {}, candidateNote: "Clear reasons for coming.", lean: "accept", flag: null };
    assert.equal((await call("lloyd", mineRoute.PUT, P({ uid: "bea" }), { body: { ...review, submit: false } })).status, 200);
    const submitted = await call("lloyd", mineRoute.PUT, P({ uid: "bea" }), { body: { ...review, submit: true } });
    assert.deepEqual([submitted.status, submitted.body.submitted], [200, true]);
    for (const press of [
      () => decide("lloyd", "bea", accept),
      () => call("lloyd", sendRoute.POST, P(), { body: { uid: "bea", message: "" } }),
      () => call("lloyd", interviewRoute.POST, P(), { body: meeting("bea") }),
    ]) {
      assert.deepEqual([(await press()).status, (await press()).body], [404, { error: "Not found" }]);
    }
    assert.equal(showings().length, 1, "a refusal that is Not found records a showing");
    // Ready to send is the deciders': the reviewer is told Not found there too, and nothing is recorded.
    assert.deepEqual([(await readyMarker("lloyd")).status, (await readyMarker("lloyd")).body], [404, { error: "Not found" }]);
    assert.equal(showings().length, 1);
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
    await marker("lloyd", "bea");
    const opened = await call("zach", openRecordRoute.POST, { uid: "bea" }, { body: { where: "application" } });
    assert.equal(opened.status, 200);
    const recorded = openingRows().map((path) => world.db.read(path)).filter((row) => row.kind === "conduct-flag");
    assert.deepEqual(recorded.map((row) => [row.actorUid, row.subjectUid, row.where]), [["zach", "bea", "application"]]);
    // Who was shown the marker, apart from the admins' openings, by person and day.
    assert.deepEqual(opened.body.shown.map((each) => [each.byName, each.count]).sort(), [["Lloyd Brandon", 1], ["Tess Okoro", 2]]);
    assert.deepEqual(opened.body.openings.map((each) => each.where), [["application"]]);
    // No body is the record itself; anything but exactly { where: "application" } is a 400, with nothing recorded.
    assert.equal((await call("zach", openRecordRoute.POST, { uid: "bea" })).status, 200);
    assert.equal(world.db.read(openingRows().find((path) => world.db.read(path).kind === "conduct-flag" && world.db.read(path).where === "record")).where, "record");
    const count = openingRows().length;
    for (const body of [{ where: "record" }, { where: "list" }, { where: "application", more: true }, ["application"], "application", { where: "x".repeat(300) }]) {
      assert.equal((await call("zach", openRecordRoute.POST, { uid: "bea" }, { body })).status, 400, JSON.stringify(body));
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
    assert.deepEqual([(await decide("tess", "bea", accept)).status, (await decide("tess", "bea", accept)).body], [403, { error: REFUSAL }]);
  });

  test("while the press runs, the transaction reads it again and refuses", async () => {
    reset(seed("none"));
    // The flag lands after the transaction has read the record and before it commits: it runs again, and meets it.
    world.db.beforeCommit = () => world.db.seed(flagPath("bea"), RECORDS.deprioritise("bea"));
    const refused = await decide("tess", "bea", accept);
    assert.deepEqual([refused.status, refused.body], [403, { error: REFUSAL }]);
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
  const { loadTs: loadScreen } = createLoader({
    stubs: new Map([
      ["server-only", "export {};"],
      ["next/link", "export default ({ href, className, children }) => globalThis.__adminFirstH('a', { href, className }, children);"],
      ...STYLES.map((path) => [path, "export default new Proxy({}, { get: (_, name) => String(name) });"]),
    ]),
  });
  globalThis.__adminFirstH = createElement;
  const view = (uid, name) => ({ uid, name });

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

  test("a lead's and a reviewer's page draws no Flags card, and the first paint is the same for everybody", async () => {
    const Slot = (await loadScreen("features/applications/intakeReview/DecidePanelSlot.tsx")).default;
    for (const adminFirst of [{ state: "asking" }, { state: "marked", admins: ADMINS }, { state: "clear" }]) {
      const html = renderToStaticMarkup(createElement(Slot, { application: view("bea", "Bea Lindqvist"), api: "/api/x/review", admin: false, adminFirst }));
      assert.ok(!/Flags|Admins only|Add a flag|members\/bea/.test(html), JSON.stringify(adminFirst));
      // Drawn on the server the panel has not loaded: nothing decides until it has, and its marker's answer.
      assert.ok(html.includes("Loading."));
    }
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
});
