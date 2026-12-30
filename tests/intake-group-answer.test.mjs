/**
 * A PERSON'S ANSWER TO THE GROUP SEND GROUPS ASKED THEM TO ACCEPT (run via
 * `npm test`).
 *
 * Somebody who accepted an offer that named no group is asked by Send groups
 * to accept the group they were placed in. Their own application page shows
 * the group, with three choices; accepting is a route of its own; declining
 * is the reply route's "cannot", which for them also ends the seat. Run for
 * real against an in-memory world of Spring 2027's AGI Strategy intake, with
 * the mail door recording and sending nothing. Held here:
 *
 * 1. THE FACTS: where an answer stands for every state of a place and a seat
 *    (asked, accepted, moved since asked, moved after accepting, given back,
 *    ended, a place by hand with a group, an invitation, no seat, untold,
 *    left); where the group meets; the body; the addresses; the page's own
 *    reader, field by field.
 * 2. THE CARD AND THE ONE COMPONENT, drawn: every word, an online group, a
 *    group with no facilitator, the card once accepted, the page's heading.
 * 3. THE ACCEPT ROUTE as every reader: the person (accepts, once), another
 *    member, signed out, a view-as session, the intake's lead, an admin; each
 *    refusal with nothing written; the day passed refuses nothing; nobody is
 *    emailed or pushed.
 * 4. DECLINE FOR AN ASKED SEAT through the reply route: the place given back,
 *    the row closed, the seat ended, the counts moved, the reason on the
 *    reply, off the course's list, nobody emailed; refused while groups are
 *    being sent; an accepted seat and a seat never asked keep today's
 *    refusal and its link; a seat nobody told keeps its own.
 * 5. THE PILL AND THE PAGE AFTER EACH ANSWER; a staff move after accepting
 *    and before; "You’ve moved" asks no second question of an asked seat; a
 *    first email clears what an earlier telling left on the seat.
 * 6. A COURSE ON THE COMBINED FORM: its reply route reaches none of this.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { KEPT_STAND_IN } from "./lib/keptStandIn.mjs";
import { GROUPS_OUT, INTAKE, TERM, appPath, applySeed } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, groupDoc, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const KEY = "__intakeGroupAnswer";
const HANDLE = `globalThis[${JSON.stringify(KEY)}]`;

const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const STYLESHEETS = new Set();
for (const file of walkSource(SRC)) {
  for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) STYLESHEETS.add(specifier);
}
const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const made = makeWorld(KEY, [
  ["firebase-admin/firestore", FIRESTORE],
  ...[...STYLESHEETS].map((path) => [path, CLASS_NAMES]),
  ["next/link", `export default function Link({ href, children, className }) { return ${HANDLE}.createElement('a', { href, className }, children); }`],
  ["next/navigation", "export const useRouter = () => ({ refresh() {}, push() {}, replace() {} });\nexport function redirect(to) { throw new Error('redirect to ' + to); }\nexport function notFound() { throw new Error('not found'); }"],
  // A view-as session is refused with a real response, as the route's own gate hands back.
  [
    "@/lib/firebase/impersonation",
    `export async function assertNotImpersonating() { return ${HANDLE}.viewAs ? globalThis.__intakeGroupAnswerNR.json({ error: "view-as" }, { status: 403 }) : null; }\n` +
      `export async function getImpersonator() { return ${HANDLE}.viewAs ? { actorUid: 'zach', actorName: 'Zach' } : null; }\n` +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  // Each test starts the limiter afresh.
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__intakeGroupAnswerHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
  KEPT_STAND_IN,
]);
const { world, reset, loadTs, call, formRoute, courseRoute, everything } = made;
world.createElement = createElement;

const R = {
  group: await formRoute("intakes", "[intakeId]", "application", "group"),
  reply: await formRoute("intakes", "[intakeId]", "application", "reply"),
  allocate: await courseRoute("runs", "[runId]", "allocate"),
  publish: await courseRoute("runs", "[runId]", "allocation", "publish"),
  board: await courseRoute("runs", "[runId]", "allocation"),
};
{
  world.user = null;
  const probe = await R.group.POST(new Request("https://naisi.invalid/api", { method: "POST", body: "{}" }), { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) }).catch(() => null);
  globalThis.__intakeGroupAnswerNR = probe?.constructor;
}
const facts = await loadTs(join("lib", "applications", "intakes", "apply", "groupAnswer.ts"));
const rules = await loadTs(join("lib", "applications", "intakes", "apply", "replyRules.ts"));
const mine = await loadTs(join("lib", "applications", "intakes", "apply", "mine.ts"));
const enrolments = await loadTs(join("lib", "firestore", "courseEnrolments.ts"));
const names = await loadTs(join("lib", "names", "staffName.ts"));
const W = await loadTs(join("features", "applications", "applyIntake", "outcomeWords.ts"));
const outcomeLib = await loadTs(join("lib", "applications", "intakes", "apply", "outcome.ts"));
const answerEmail = await loadTs(join("lib", "courses", "sendGroups", "answerEmail.ts"));
const offersLib = await loadTs(join("lib", "applications", "intakes", "decide", "offers.ts"));
const plan = await loadTs(join("lib", "courses", "allocationPublish.ts"));
const subs = await loadTs(join("lib", "firestore", "subscriptions.ts"));
const coursesLib = await loadTs(join("lib", "firestore", "courses.ts"));
const { default: OutcomeCard } = await loadTs(join("features", "applications", "applyIntake", "OutcomeCard.tsx"));
const { default: Page } = await loadTs(join("app", "(public)", "applications", "[roundId]", "[intakeId]", "page.tsx"));

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const PEOPLE = { ola: "Ola Hart", pip: "Pip Rowe", quin: "Quin Lake", uma: "Uma Reid" };
for (const [uid, name] of Object.entries(PEOPLE)) CAST[uid] ??= session(uid, "member", false, name);

const NOW = new Date("2027-01-25T10:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const SPRING = RUN.agiSpring;
/** Ola's row on the course's mailing list, which Send groups made. */
const OLA_ON_THE_LIST = `subscriptions/${subs.subscriptionDocId({ email: "ola@example.com", channel: coursesLib.courseRunChannel(RUN.agiSpring) })}`;
const G = { mon: "agi-spring-mon__grp00091", wed: "agi-spring-wed__grp00092", web: "agi-spring-web__grp00093" };
const PARAMS = { roundId: TERM, intakeId: INTAKE };
const REPLY_BY = "2027-02-11";
const at = (iso) => new Date(iso);
const slot = (weekday, startTimeLocal, location) => ({ weekday, startTimeLocal, durationMinutes: 120, location, meetingUrl: null, notes: "" });

const APPS = {
  /** An offer that named no group, said yes to: Send groups asks them to accept their group. */
  offer: () => ({
    via: "form",
    result: { outcome: "accept", sentAt: at("2026-12-02T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: GROUPS_OUT },
    reply: { answer: "coming", at: at("2026-12-03T10:00:00Z"), reason: "" },
  }),
  hand: () => ({
    via: "hand",
    addedByUid: "tess",
    result: { outcome: "accept", sentAt: at("2026-12-02T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: null },
    reply: null,
  }),
  invitation: () => ({
    via: "form",
    result: { outcome: "invitation", sentAt: at("2026-12-02T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: null },
    reply: { answer: "accepted", at: at("2026-12-03T10:00:00Z"), reason: "" },
  }),
};
const intakeApp = (uid, how) => ({
  termId: TERM,
  intakeId: INTAKE,
  uid,
  courseId: null,
  email: `${uid}@example.com`,
  displayName: PEOPLE[uid],
  stage: "sent",
  answers: {},
  sharedSnapshot: null,
  sentAt: at("2026-12-01T10:00:00Z"),
  afterDeadline: false,
  createdAt: at("2026-12-01T10:00:00Z"),
  updatedAt: at("2026-12-02T10:00:00Z"),
  ...APPS[how](),
});
/** A seat told its group by Send groups: asked by a day when `asked`. */
const toldSeat = (uid, groupId, { asked = true, over = {} } = {}) => ({
  runId: SPRING,
  uid,
  courseId: "c",
  groupId,
  status: "active",
  role: "learner",
  allocatedEmailAt: at("2027-01-21T10:00:00Z"),
  toldGroupId: groupId,
  ...(asked ? { groupReplyBy: REPLY_BY } : {}),
  ...over,
});
const row = (uid) => ({
  runId: SPRING,
  courseId: "c",
  uid,
  displayName: PEOPLE[uid],
  status: "accepted",
  fromForm: { roundId: TERM, programmeId: INTAKE },
  createdAt: at("2026-12-02T10:00:00Z"),
  updatedAt: at("2026-12-02T10:00:00Z"),
});

/**
 * Two groups at Jubilee with rooms, Claudia facilitating Mondays and nobody Wednesdays, and an online one. Ola (an
 * offer, said yes) asked about Mondays, Pip (by hand) and Quin (an invitation) told Mondays with no question, Uma (an
 * offer, said yes) placed on Mondays and not told yet.
 */
function seed(over = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", groupsGoOutOn: GROUPS_OUT, applicationCounts: { accepted: 4, withdrawn: 0 } });
  base[`courseGroups/${G.mon}`] = groupDoc({ runId: SPRING, name: "Group Mon", session: slot(1, "18:00", "Room 1"), campus: "jubilee", facilitatorUids: ["claudia"], capacity: null, memberCount: 4 });
  base[`courseGroups/${G.wed}`] = groupDoc({ runId: SPRING, name: "Group Wed", session: slot(3, "18:00", "Room 2"), campus: "jubilee", facilitatorUids: [], capacity: null, memberCount: 0 });
  base[`courseGroups/${G.web}`] = groupDoc({ runId: SPRING, name: "Group Web", session: { ...slot(4, "13:00", ""), meetingUrl: "https://meet.example.com/abc" }, campus: "online", facilitatorUids: [], capacity: null, memberCount: 0 });
  const how = { ola: "offer", pip: "hand", quin: "invitation", uma: "offer" };
  for (const uid of Object.keys(PEOPLE)) {
    base[`users/${uid}`] = userDoc(CAST[uid]);
    base[appPath(uid)] = intakeApp(uid, how[uid]);
    base[`courseApplications/${SPRING}__${uid}`] = row(uid);
  }
  base[`courseEnrolments/${SPRING}__ola`] = toldSeat("ola", G.mon);
  base[`courseEnrolments/${SPRING}__pip`] = toldSeat("pip", G.mon, { asked: false });
  base[`courseEnrolments/${SPRING}__quin`] = toldSeat("quin", G.mon, { asked: false });
  base[`courseEnrolments/${SPRING}__uma`] = { runId: SPRING, uid: "uma", courseId: "c", groupId: G.mon, status: "active", role: "learner" };
  // Send groups put the people it told on the course's mailing list.
  base[OLA_ON_THE_LIST] = {
    email: "ola@example.com",
    channel: coursesLib.courseRunChannel(SPRING),
    audience: "user",
    audienceId: "ola",
    confirmed: true,
    subscribed: true,
    source: "course-allocation",
  };
  return { ...base, ...over };
}

const fresh = (over) => {
  globalThis.__intakeGroupAnswerHits?.clear();
  return reset(seed(over), { now: () => new Date() });
};
const seatOf = (uid) => world.db.read(`courseEnrolments/${SPRING}__${uid}`);
const appOf = (uid) => world.db.read(appPath(uid));
const accept = (who, groupId = G.mon, options = {}) => call(who, R.group.POST, PARAMS, { body: { answer: "accept", groupId }, ...options });
const decline = (who, reason = "") => call(who, R.reply.POST, PARAMS, { body: { answer: "cannot", reason } });
const pageOf = (uid) =>
  mine.loadOwnApplicationPage(world.db, { uid, email: `${uid}@example.com`, role: "member", displayName: PEOPLE[uid] }, TERM, INTAKE, new Date());
/** Everything but one seat's two answer fields and its `updatedAt`, to prove the accept wrote those alone. */
const allBut = (uid) => {
  const seatPath = `courseEnrolments/${SPRING}__${uid}`;
  return JSON.stringify(
    world.db
      .paths()
      .sort()
      .map((path) => {
        const doc = world.db.read(path);
        if (path !== seatPath) return [path, doc];
        const { groupAcceptedAt: _a, groupAcceptedGroupId: _b, updatedAt: _c, ...rest } = doc;
        return [path, rest];
      }),
  );
};
const claudiaGoesBy = () => names.goByNameOf(world.db.read("users/claudia"));
const markup = (node) => renderToStaticMarkup(node).replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

// ---------------------------------------------------------------------------
// 1. The facts
// ---------------------------------------------------------------------------

describe("1. the facts: where an answer stands, the group, the body, the addresses", () => {
  const app = (how, over = {}) => ({ ...intakeApp("ola", how), placeEnded: null, ...over });
  const seat = (over = {}) => {
    const doc = enrolments.normalizeCourseEnrolment(`${SPRING}__ola`, { ...toldSeat("ola", G.mon), ...over });
    return { ...doc, told: enrolments.placementIsTold(doc) };
  };
  const accepted = { groupAcceptedAt: at("2027-01-22T09:00:00Z"), groupAcceptedGroupId: G.mon };

  test("every state of a place and a seat", () => {
    const of = facts.groupAnswerStateOf;
    assert.equal(of(app("offer"), seat()), "asked");
    assert.equal(of(app("offer"), seat(accepted)), "accepted");
    assert.equal(of(app("offer"), seat({ groupId: G.wed })), "asked", "moved since asked: asked about the group they are in now");
    assert.equal(of(app("offer"), seat({ ...accepted, groupId: G.wed })), "accepted", "moved after accepting: not asked again");
    assert.equal(of(app("offer", { reply: { answer: "cannot", at: NOW, reason: "" } }), seat()), null, "given back");
    assert.equal(of(app("offer", { placeEnded: { how: "taken-off", at: NOW, byUid: "tess" } }), seat()), null, "ended");
    assert.equal(of(app("hand"), seat()), null, "a place by hand with a group is never asked");
    assert.equal(of(app("invitation"), seat()), null, "an invitation is never asked");
    assert.equal(of(app("offer"), null), null, "no seat");
    assert.equal(of(null, seat()), null, "no application");
    assert.equal(of(app("offer"), seat({ allocatedEmailAt: null })), null, "nobody has told the seat");
    assert.equal(of(app("offer"), seat({ groupReplyBy: null })), null, "told with no question");
    assert.equal(of(app("offer"), seat({ status: "withdrawn" })), null, "left");
    assert.equal(of(app("offer"), seat({ status: "removed" })), null, "taken off");
    assert.equal(of(app("offer"), seat({ groupId: null })), null, "in no group");
    assert.equal(of(app("offer", { reply: null }), seat()), null, "an offer not answered yet");
    assert.equal(of(app("offer"), seat({ ...accepted, groupReplyBy: null })), "accepted", "an acceptance with no day to answer by is one");
  });

  test("an acceptance counts whether or not the seat holds a day to answer by", () => {
    const read = (over) => enrolments.normalizeCourseEnrolment(`${SPRING}__ola`, { ...toldSeat("ola", G.mon, { asked: false }), ...over });
    assert.equal(enrolments.groupAcceptedIs(read(accepted), G.mon), true);
    assert.equal(enrolments.groupAcceptedIs(read(accepted), G.wed), false);
    assert.equal(enrolments.groupAcceptedIs(read({}), G.mon), false);
  });

  test("where the group meets: the campus over the room, Online alone, a room nobody may print left out", () => {
    assert.deepEqual(facts.groupWhereOf({ kind: "room", room: "Room 9" }, "university-park"), { campus: "University Park", room: "Room 9" });
    assert.deepEqual(facts.groupWhereOf({ kind: "online", linkOnPage: true }, null), { campus: "Online", room: null });
    assert.deepEqual(facts.groupWhereOf({ kind: "room", room: "Room 1" }, "online"), { campus: "Online", room: null });
    assert.deepEqual(facts.groupWhereOf({ kind: "on-page" }, "jubilee"), { campus: "Jubilee", room: null });
    assert.deepEqual(facts.groupWhereOf(null, null), { campus: null, room: null });
    assert.deepEqual(facts.groupWhereOf({ kind: "room", room: "Room 1" }, null), { campus: null, room: "Room 1" });
  });

  test("the body: accept and the group shown, nothing else", () => {
    assert.deepEqual(facts.parseGroupAnswerBody({ answer: "accept", groupId: G.mon }), { ok: true, groupId: G.mon });
    for (const bad of [null, [], "accept", {}, { answer: "coming", groupId: G.mon }, { answer: "accept" }, { answer: "accept", groupId: "" }, { answer: "accept", groupId: "a/b" }, { answer: "accept", groupId: 7 }, { answer: "accept", groupId: " x" }, { answer: "accept", groupId: "x".repeat(201) }]) {
      assert.deepEqual(facts.parseGroupAnswerBody(bad), { ok: false, error: rules.NOT_AN_ANSWER }, JSON.stringify(bad));
    }
  });

  test("the addresses: the ask page in one constant, the accept route, the reply route", () => {
    assert.equal(facts.groupAskHref(TERM, INTAKE), `/applications/${TERM}/${INTAKE}/different-group`);
    assert.equal(facts.groupAnswerRoute(TERM, INTAKE), `/api/admissions/forms/${TERM}/intakes/${INTAKE}/application/group`);
    assert.equal(facts.replyRoute(TERM, INTAKE), `/api/admissions/forms/${TERM}/intakes/${INTAKE}/application/reply`);
    assert.equal(facts.groupAskHref("a b", "c/d"), "/applications/a%20b/c%2Fd/different-group");
  });

  test("the page's reader: the group they are in, every field, for Ola alone", async () => {
    fresh();
    const page = await pageOf("ola");
    assert.deepEqual(page.outcome.group, {
      state: "asked",
      groupId: G.mon,
      box: { name: "Group Mon", when: "Mondays, 6pm to 8pm", campus: "Jubilee", room: "Room 1", facilitators: [claudiaGoesBy()], firstSession: "Mon 15 Feb" },
      replyBy: "Thu 11 Feb",
      acceptedOn: null,
      // CHANGED ON PURPOSE (asking for a different group): an open ask, and how the group was settled, each said once.
      asking: null,
      // CHANGED ON PURPOSE (another group to ask for): whether one still meets, so the card offers the way to ask.
      anotherGroup: true,
      settledBy: null,
    });
    // Pip (by hand) and Quin (an invitation) read their own cards; Uma (not told yet) the place's own card.
    assert.equal((await pageOf("pip")).outcome.kind, "hand");
    assert.equal((await pageOf("quin")).outcome.kind, "invitation");
    assert.equal((await pageOf("uma")).outcome.group, null);
  });

  test("the reader: the day to answer by only while it is to come; a group that no longer meets shows nothing", async () => {
    fresh();
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupReplyBy: "2027-01-24" });
    assert.equal((await pageOf("ola")).outcome.group.replyBy, null);
    world.db.poke(`courseGroups/${G.mon}`, { archived: true });
    assert.equal((await pageOf("ola")).outcome.group, null);
  });
});

// ---------------------------------------------------------------------------
// 2. The card and the one component
// ---------------------------------------------------------------------------

describe("2. the card and the one component, drawn", () => {
  const card = (group, reply = { answer: "coming", label: "Thu 3 Dec", on: "Thu 3 Dec", placeGone: null }) => ({
    kind: "accept",
    course: "AGI Strategy",
    reply,
    offer: { firstName: "Ola", week1: "Mon 15 Feb", groupsBy: null, replyBy: null, inAGroup: true, checkFree: null },
    ended: null,
    group,
  });
  const BOX = { name: "Group Mon", when: "Mondays, 6pm to 8pm", campus: "Jubilee", room: "Room 1", facilitators: ["Claudia", "Sam"], firstSession: "Mon 15 Feb" };
  // CHANGED ON PURPOSE (another group to ask for): the card offers a different group only while another one meets.
  const asked = { state: "asked", groupId: G.mon, box: BOX, replyBy: "Thu 11 Feb", acceptedOn: null, anotherGroup: true };

  test("asked: every word of the board, in order, and the three choices' addresses", () => {
    const html = markup(OutcomeCard({ card: card(asked), termId: TERM, intakeId: INTAKE }));
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    assert.equal(
      text,
      "You accepted your place on Thu 3 Dec. This is when and where you’d meet. Your group: Group Mon Mondays, 6pm to 8pm Campus Jubilee Room 1 Facilitator Claudia and Sam First session Mon 15 Feb Please answer by Thu 11 Feb . Accept this group I’d like a different group Decline Asking for a different group doesn’t risk your place. Declining gives it back.",
    );
    assert.match(html, new RegExp(`href="/applications/${TERM}/${INTAKE}/different-group"`));
    assert.equal((html.match(/<button/g) ?? []).length, 2, "accept and decline are buttons; a different group is a link");
  });

  test("an online group reads Online with no link and no room; a group with no facilitator leaves the row out", () => {
    const online = { ...asked, box: { ...BOX, campus: "Online", room: null, facilitators: [] } };
    const html = markup(OutcomeCard({ card: card(online), termId: TERM, intakeId: INTAKE }));
    assert.match(html, />Online</);
    assert.doesNotMatch(html, /Room 1|meet\.example|https?:/);
    assert.doesNotMatch(html, /Facilitator/);
  });

  test("accepted: the day they accepted their group and the box, with no choices", () => {
    // CHANGED ON PURPOSE (asking for a different group): the sentence follows how the group was settled, here their own yes.
    const done = { ...asked, state: "accepted", replyBy: null, acceptedOn: "Mon 11 Jan", settledBy: "accepting" };
    const html = markup(OutcomeCard({ card: card(done), termId: TERM, intakeId: INTAKE }));
    assert.match(html, /You accepted your group on Mon 11 Jan\./);
    assert.match(html, /Your group: Group Mon/);
    assert.doesNotMatch(html, /<button|Please answer by|different group|Decline/);
  });

  test("the words are the board's and live in one place each", () => {
    assert.equal(W.GROUP_READY, "Your group is ready");
    assert.equal(W.groupReadyLead("Fri 8 Jan"), "You accepted your place on Fri 8 Jan. This is when and where you’d meet.");
    assert.equal(W.acceptedGroupOn("Mon 11 Jan"), "You accepted your group on Mon 11 Jan.");
    // With no day on record: each sentence still said once, the lead's first sentence the place's own (`acceptedOn`).
    assert.equal(W.groupReadyLead(null), "You accepted your place. This is when and where you’d meet.");
    assert.equal(W.groupReadyLead(null), `${W.acceptedOn(null)} This is when and where you’d meet.`);
    assert.equal(W.acceptedGroupOn(null), "You accepted your group.");
    assert.deepEqual([W.namesInARow(["Ada"]), W.namesInARow(["Ada", "Ben"]), W.namesInARow(["Ada", "Ben", "Cy"])], ["Ada", "Ada and Ben", "Ada, Ben and Cy"]);
    const words = readFileSync(join(SRC, "features", "applications", "applyIntake", "outcomeWords.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/^[ \t]*\/\/.*$/gm, " ");
    for (const sentence of ["This is when and where you’d meet.", "You accepted your group.", "You accepted your place."]) {
      assert.equal(words.split(sentence).length - 1, 1, `${sentence} is written once`);
    }
    assert.equal(W.GROUP_CHOICES_NOTE, "Asking for a different group doesn’t risk your place. Declining gives it back.");
    assert.equal(rules.GROUP_CHANGED, "Your group has changed since this page was drawn. Reload it to see your group now.");
    // The email's buttons and push title are the page's own words, not a second copy.
    // CHANGED ON PURPOSE (the owner, Wed 30 Dec 2026): "Accept this group"; the offer that names a group keeps its own.
    assert.equal(answerEmail.GROUP_ANSWER_ACCEPT, W.ACCEPT_THIS_GROUP);
    assert.equal(W.ACCEPT_THIS_GROUP, "Accept this group");
    assert.equal(outcomeLib.OFFER_ACCEPT_PLACE_AND_GROUP, "Accept my place and this group");
    assert.equal(answerEmail.GROUP_ANSWER_DIFFERENT, W.DIFFERENT_GROUP);
    assert.equal(answerEmail.GROUP_ANSWER_PUSH_TITLE, W.GROUP_READY);
  });

  test("the page: \"Your group is ready\" over the card for Ola; Pip's and Uma's pages as before", async () => {
    fresh();
    const pageHtml = async (uid) => {
      world.user = made.sessionOf(uid);
      return markup(await Page({ params: Promise.resolve(PARAMS) }));
    };
    const ola = await pageHtml("ola");
    assert.match(ola, /<h1[^>]*>Your group is ready<\/h1>/);
    assert.match(ola, /Accept this group/);
    assert.doesNotMatch(await pageHtml("uma"), /Your group is ready/);
    assert.doesNotMatch(await pageHtml("pip"), /Your group is ready|Accept this group/);
  });
});

// ---------------------------------------------------------------------------
// 3. The accept route
// ---------------------------------------------------------------------------

describe("3. accepting the group, as every reader", () => {
  test("the person: the two fields on their own seat and nothing else; once only; nobody emailed", async () => {
    fresh();
    const before = allBut("ola");
    const done = await accept("ola");
    assert.deepEqual([done.status, done.body], [200, { ok: true, changed: true }]);
    const seat = enrolments.normalizeCourseEnrolment(`${SPRING}__ola`, seatOf("ola"));
    assert.ok(seat.groupAcceptedAt instanceof Date);
    assert.equal(seat.groupAcceptedGroupId, G.mon);
    assert.equal(allBut("ola"), before, "nothing else written");
    const after = everything();
    const again = await accept("ola");
    assert.deepEqual([again.status, again.body], [200, { ok: true, changed: false }]);
    assert.equal(everything(), after, "a second press writes nothing");
    assert.deepEqual([world.mail.length, world.pushes.length], [0, 0]);
  });

  test("nobody answers for anybody else: another member, signed out, a view-as session, the lead, an admin", async () => {
    fresh();
    const before = everything();
    const reads = world.db.stats.reads;
    const viewAs = await accept("ola", G.mon, { viewAs: true });
    assert.equal(viewAs.status, 403);
    assert.equal(world.db.stats.reads, reads, "a view-as session is refused before anything is read");
    assert.equal((await accept(null)).status, 401);
    // Their own applications: Pip's place by hand asks nothing; Bea, the lead and an admin have none here.
    assert.deepEqual([(await accept("pip")).body.error], [rules.DOES_NOT_FIT]);
    for (const who of ["bea", "tess", "zach"]) assert.equal((await accept(who)).status, 404, who);
    assert.equal(everything(), before, "nothing written");
    assert.deepEqual([world.mail.length, world.pushes.length], [0, 0]);
  });

  test("refused, with nothing written: given back, ended, never asked, not told, moved since the page", async () => {
    const refusedWith = async (who, error, over = {}, groupId = G.mon) => {
      fresh(over);
      const before = everything();
      const got = await accept(who, groupId);
      assert.deepEqual([got.status, got.body.error], [409, error], JSON.stringify(over).slice(0, 120));
      assert.equal(everything(), before);
    };
    await refusedWith("ola", rules.PLACE_NOT_OPEN, { [appPath("ola")]: { ...intakeApp("ola", "offer"), reply: { answer: "cannot", at: NOW, reason: "" } } });
    await refusedWith("ola", rules.PLACE_NOT_OPEN, { [appPath("ola")]: { ...intakeApp("ola", "offer"), placeEnded: { how: "taken-off", at: NOW, byUid: "tess" } } });
    await refusedWith("ola", rules.PLACE_NOT_OPEN, { [`courseEnrolments/${SPRING}__ola`]: toldSeat("ola", G.mon, { over: { status: "withdrawn" } }) });
    await refusedWith("quin", rules.DOES_NOT_FIT);
    await refusedWith("ola", rules.DOES_NOT_FIT, { [`courseEnrolments/${SPRING}__ola`]: toldSeat("ola", G.mon, { asked: false }) });
    await refusedWith("uma", rules.NOTHING_SENT_YET);
    await refusedWith("ola", rules.NOTHING_SENT_YET, { [`courseEnrolments/${SPRING}__ola`]: undefined });
    await refusedWith("ola", rules.GROUP_CHANGED, { [`courseEnrolments/${SPRING}__ola`]: toldSeat("ola", G.wed, { over: { toldGroupId: G.mon } }) });
    await refusedWith("ola", rules.GROUP_CHANGED, { [`courseGroups/${G.mon}`]: undefined });
  });

  test("a body that is not an answer is refused before anything is read", async () => {
    fresh();
    for (const body of [{}, { answer: "coming", groupId: G.mon }, { answer: "accept", groupId: "a/b" }]) {
      const got = await call("ola", R.group.POST, PARAMS, { body });
      assert.deepEqual([got.status, got.body.error], [400, rules.NOT_AN_ANSWER]);
    }
  });

  test("the day to answer by having passed refuses nothing", async () => {
    fresh({ [`courseEnrolments/${SPRING}__ola`]: toldSeat("ola", G.mon, { over: { groupReplyBy: "2027-01-20" } }) });
    assert.equal((await accept("ola")).status, 200);
  });

  test("moved since asked: the page shows the group they are in now, and that is the one accepted", async () => {
    fresh({ [`courseEnrolments/${SPRING}__ola`]: toldSeat("ola", G.wed, { over: { toldGroupId: G.mon } }) });
    assert.equal((await pageOf("ola")).outcome.group.groupId, G.wed);
    assert.equal((await accept("ola", G.wed)).status, 200);
    assert.equal(seatOf("ola").groupAcceptedGroupId, G.wed);
  });
});

// ---------------------------------------------------------------------------
// 4. Decline for an asked seat
// ---------------------------------------------------------------------------

describe("4. declining the group gives the place back and ends the seat, emailing nobody", () => {
  test("Ola declines: the reply and its reason, the row closed, the seat ended, the counts moved, off the list", async () => {
    fresh();
    const done = await decline("ola", "My timetable changed.");
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const app = appOf("ola");
    assert.deepEqual([app.reply.answer, app.reply.reason], ["cannot", "My timetable changed."]);
    assert.equal("placeEnded" in app, false, "the reply is what gives the place back");
    assert.equal(world.db.read(`courseApplications/${SPRING}__ola`).status, "withdrawn");
    const seat = seatOf("ola");
    assert.equal(seat.status, "withdrawn");
    assert.ok(seat.droppedOutAt instanceof Date);
    assert.equal(seat.dropOutReason, null, "the reason is on the reply alone");
    assert.deepEqual([seat.groupId, seat.toldGroupId], [G.mon, G.mon], "the group stays as the seat's record");
    assert.equal(world.db.read(`courseGroups/${G.mon}`).memberCount, 3);
    const run = world.db.read(`courseRuns/${SPRING}`);
    assert.deepEqual([run.applicationCounts.accepted, run.applicationCounts.withdrawn], [3, 1]);
    assert.equal(world.db.read(OLA_ON_THE_LIST).subscribed, false);
    assert.deepEqual([world.mail.length, world.pushes.length], [0, 0]);
    // Their page now says what they told us, and that the place went back.
    const page = await pageOf("ola");
    assert.deepEqual([page.outcome.reply.answer, page.outcome.reply.placeGone, page.outcome.group], ["cannot", true, null]);
    assert.equal(rules.holdsAPlace(app), false);
  });

  test("refused while Send groups is sending for the run, with nothing written", async () => {
    fresh({ [`courseNudges/publishing__${SPRING}`]: { kind: "allocation-press", runId: SPRING, byUid: "tess", token: "t", claimedAtMs: Date.now() - 1000 } });
    const before = everything();
    const got = await decline("ola");
    assert.deepEqual([got.status, got.body.error], [409, rules.COULD_NOT_RECORD_REPLY]);
    assert.equal(everything(), before);
    // A hold left over from a press that stopped (five minutes) holds nothing.
    world.db.poke(`courseNudges/publishing__${SPRING}`, { claimedAtMs: Date.now() - 6 * 60_000 });
    assert.equal((await decline("ola")).status, 200);
  });

  test("an accepted group and a seat never asked keep today's refusal and the way to Leave; an untold seat its own", async () => {
    const leave = `/learn/${encodeURIComponent(SPRING)}/leave`;
    const refused = async (who, over, error, leaveHref) => {
      fresh(over);
      const before = everything();
      const got = await decline(who);
      assert.deepEqual([got.status, got.body.error, got.body.leaveHref], [409, error, leaveHref], who);
      assert.equal(everything(), before);
    };
    const inAGroup = rules.inAGroup("AGI Strategy Fellowship");
    await refused("ola", { [`courseEnrolments/${SPRING}__ola`]: toldSeat("ola", G.mon, { over: { groupAcceptedAt: at("2027-01-22T09:00:00Z"), groupAcceptedGroupId: G.mon } }) }, inAGroup, leave);
    await refused("ola", { [`courseEnrolments/${SPRING}__ola`]: toldSeat("ola", G.mon, { asked: false }) }, inAGroup, leave);
    await refused("pip", {}, inAGroup, leave);
    await refused("uma", {}, rules.PLACEMENT_IN_HAND, undefined);
  });
});

// ---------------------------------------------------------------------------
// 5. The pill, and the page after each answer
// ---------------------------------------------------------------------------

describe("5. the Group pill and the page after each answer; staff moves; the press's stamp", () => {
  const pillOf = async (uid) => {
    const outcome = await offersLib.loadOffersView(world.db, made.sessionOf("tess"), TERM, INTAKE, new Date());
    assert.equal(outcome.status, "ok");
    return outcome.view.rows.find((each) => each.uid === uid)?.pills.group ?? null;
  };

  test("amber while asked, green with the group's line once accepted; a staff move after keeps it green, naming the new group", async () => {
    fresh();
    assert.deepEqual([(await pillOf("ola")).label, (await pillOf("ola")).tone], ["Emailed, no answer", "warning"]);
    assert.equal((await accept("ola")).status, 200);
    const green = await pillOf("ola");
    assert.deepEqual([green.label, green.tone, green.line], ["Accepted", "success", "Group Mon, Mondays 6pm"]);
    const page = await pageOf("ola");
    assert.equal(page.outcome.group.state, "accepted");
    assert.equal(page.outcome.group.acceptedOn, "Mon 25 Jan");
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupId: G.wed });
    const moved = await pillOf("ola");
    assert.deepEqual([moved.label, moved.line], ["Accepted", "Group Wed, Wednesdays 6pm"]);
    assert.equal((await pageOf("ola")).outcome.group.state, "accepted", "not asked again");
  });

  test("a staff move of somebody asked leaves them asked about the group they are in now", async () => {
    fresh();
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupId: G.wed });
    assert.deepEqual([(await pillOf("ola")).label, (await pillOf("ola")).line], ["Emailed, no answer", "Group Wed, Wednesdays 6pm"]);
    assert.equal((await pageOf("ola")).outcome.group.box.name, "Group Wed");
  });

  test("a declined place reads Declined, and its group not emailed", async () => {
    fresh();
    assert.equal((await decline("ola")).status, 200);
    const outcome = await offersLib.loadOffersView(world.db, made.sessionOf("tess"), TERM, INTAKE, new Date());
    const pills = outcome.view.rows.find((each) => each.uid === "ola")?.pills ?? null;
    assert.equal(pills?.place.label, "Declined", "the Place pill");
    // The Group pill of an ended place: "Not emailed", though the group email went (the owner's word to choose).
    assert.equal(pills?.group.label, "Not emailed");
  });

  test("\"You’ve moved\" asks no second question of somebody still asked about their group, and still asks everybody else", () => {
    const code = readFileSync(join(SRC, "lib", "courses", "allocationPublish.ts"), "utf8");
    assert.match(code, /asks: !group\.facilitatorUids\.includes\(row\.uid\) && !\(seat !== undefined && groupAnswerAsked\(seat\)\)/);
    assert.equal(typeof plan.loadPublishPlan, "function");
  });

  test("wherever the told stamp is cleared (taking off, putting back, re-placing, appointing, a session changed by its owner), the day and the answer go with it, but the day of somebody asked who never accepted, which taking off and putting back keep", () => {
    const CLEARS_STAMP = /allocatedEmailAt: FieldValue\.delete\(\)|\.allocatedEmailAt = FieldValue\.delete\(\)/g;
    const found = {};
    for (const file of walkSource(SRC)) {
      const code = readFileSync(file, "utf8");
      for (const m of code.matchAll(CLEARS_STAMP)) {
        const near = code.slice(m.index, m.index + 900);
        const path = file.slice(SRC.length + 1);
        found[path] = (found[path] ?? 0) + 1;
        for (const field of ["groupReplyBy", "groupAcceptedAt", "groupAcceptedGroupId"]) {
          assert.match(near, new RegExp(`\\b${field}(: | = )FieldValue\\.delete\\(\\)`), `${path}: clears the told stamp and not ${field} beside it`);
        }
      }
    }
    // Taking somebody off keeps the day of somebody asked who never accepted, and only that: it is what keeps them
    // never named to the group's facilitators as having left (`placementIsNamedTo`).
    const removal = readFileSync(join(SRC, "app", "api", "courses", "runs", "[runId]", "enrolments", "[uid]", "remove", "route.ts"), "utf8");
    assert.match(removal, /\.\.\.\(stored\.groupReplyBy !== undefined && stored\.groupAcceptedAt === undefined\s*\?\s*\{\}\s*:\s*\{ groupReplyBy: FieldValue\.delete\(\) \}\)/);
    // CHANGED ON PURPOSE: putting them back keeps that day too, on the board (through its move and its put back) and
    // through reinstate, so somebody asked who never accepted stays unnamed until they accept or Publish asks again.
    // Every other clearing of the stamp takes the day with it, as the walk above holds.
    const allocate = readFileSync(join(SRC, "app", "api", "courses", "runs", "[runId]", "allocate", "route.ts"), "utf8");
    assert.match(allocate, /const keepsAskedDay = enrolment\.groupReplyBy !== undefined && enrolment\.groupAcceptedAt === undefined;/);
    assert.equal(allocate.match(/if \(!keepsAskedDay\) patch\.groupReplyBy = FieldValue\.delete\(\);/g)?.length, 2, "the board's move of an untold seat and its put back each keep the day");
    assert.equal(allocate.match(/patch\.groupReplyBy = FieldValue\.delete\(\);/g)?.length, 2, "the board clears the day somewhere it does not keep the asked day");
    const reinstate = readFileSync(join(SRC, "app", "api", "courses", "runs", "[runId]", "enrolments", "[uid]", "reinstate", "route.ts"), "utf8");
    assert.match(reinstate, /\.\.\.\(row\.groupReplyBy !== undefined && row\.groupAcceptedAt === undefined \? \{\} : \{ groupReplyBy: FieldValue\.delete\(\) \}\)/);
    // Each path, by name: a new writer that clears the stamp is held to the same rule by the walk above.
    assert.deepEqual(found, {
      "app/api/courses/runs/[runId]/allocate/route.ts": 2,
      "app/api/courses/runs/[runId]/enrol/route.ts": 1,
      "app/api/courses/runs/[runId]/enrolments/[uid]/reinstate/route.ts": 1,
      "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts": 1,
      "lib/courses/groupFacilitators.ts": 1,
    });
  });

  test("a first email clears any day or answer an earlier telling left on the seat, in the told stamp's own write", () => {
    const code = readFileSync(join(SRC, "app", "api", "courses", "runs", "[runId]", "allocation", "publish", "route.ts"), "utf8");
    const stamp = code.slice(code.indexOf("allocatedEmailAt: FieldValue.serverTimestamp(),"), code.indexOf("toldNow.add(who.uid);"));
    assert.match(stamp, /groupReplyBy: letter\.who\.asks\?\.replyBy \? letter\.who\.asks\.replyBy : FieldValue\.delete\(\)/);
    assert.match(stamp, /groupAcceptedAt: FieldValue\.delete\(\)/);
    assert.match(stamp, /groupAcceptedGroupId: FieldValue\.delete\(\)/);
  });
});

// ---------------------------------------------------------------------------
// 6. A course on the combined form
// ---------------------------------------------------------------------------

describe("6. a course on the combined form reaches none of this", () => {
  test("its reply route and what it writes import nothing of the group's answer, and stand where they stood", () => {
    const route = readFileSync(join(SRC, "app", "api", "admissions", "forms", "[roundId]", "application", "reply", "route.ts"), "utf8");
    assert.doesNotMatch(route, /intakes\/apply\/(replyStore|groupAnswer)/);
    assert.doesNotMatch(route, /groupAnswer|groupReplyBy|groupAccepted/);
  });
});
