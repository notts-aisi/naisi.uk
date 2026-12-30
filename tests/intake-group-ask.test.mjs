/**
 * ASKING FOR A DIFFERENT GROUP (run via `npm test`).
 *
 * Somebody Send groups asked to accept their group ticks the other groups of
 * the course they could make, with an optional line; the ask waits under
 * Needs you on the intake's Offers view, emailing nobody; the intake's lead
 * or an admin moves them to a group they ticked (one email, to them) or
 * writes back (one email, the approved words). Run for real against an
 * in-memory world of a spring intake, with the mail door recording and
 * sending nothing. Held here:
 *
 * 1. STORAGE: the ask is a move request with the groups ticked, read by its
 *    own normaliser and by no reader of ordinary move requests, before its
 *    decision or after; an ordinary move request reads as before.
 * 2. THE ASK as every reader: the person asked (once; a full group tickable),
 *    and everybody who may not (a place by hand, an invitation, untold, after
 *    accepting, signed out, a view-as session); nobody emailed.
 * 3. THE PAGE: the rows and their places, the open ask, the person's own
 *    card while open and after each decision.
 * 4. STAFF: the pill, the line under Needs you and the decision, as the lead
 *    and as an admin; everybody else refused with nothing written.
 * 5. MOVE and WRITE BACK: the emails' test first; the seat, the settled
 *    answer, the told stamp, one email; the size warning; the approved words.
 * 6. THE PERSON'S OWN ANSWERS CLOSE AN OPEN ASK; Remind everyone leaves it
 *    out; the removal of an empty group keeps a group an ask ticked.
 * 10. WHILE AN ASK IS OPEN the card keeps Accept and Decline, quiet, under
 *    its sentence; either press, as the card makes it, closes the ask in the
 *    same write. 10b: each press against the lead's Move or Write back at the
 *    same moment, each order: one true state.
 * 11. A MOVE TO THE GROUP ASKED FOR, FROM WEEK 2 ON, tells the group joined
 *    once and the group left nothing.
 * 12. AFTER SUCH A MOVE the group left's facilitators are shown no row for
 *    the week the person was in it, the lead is, the group joined's are from
 *    week 2; and the group joined is told even when the person has no address.
 * 13. THE TREE: every writer that ends a seat or moves a seat between groups
 *    closes (or decides) an ask in its own write, or says why it cannot hold
 *    one, both ways, with a red case.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { KEPT_STAND_IN } from "./lib/keptStandIn.mjs";
import { GROUPS_OUT, INTAKE, TERM, appPath, applySeed } from "./lib/intakeApplyWorld.mjs";
import { CAST, RUN, groupDoc, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const KEY = "__intakeGroupAsk";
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
  [
    "@/lib/firebase/impersonation",
    `export async function assertNotImpersonating() { return ${HANDLE}.viewAs ? globalThis.__intakeGroupAskNR.json({ error: "view-as" }, { status: 403 }) : null; }\n` +
      `export async function getImpersonator() { return ${HANDLE}.viewAs ? { actorUid: 'zach', actorName: 'Zach' } : null; }\n` +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__intakeGroupAskHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
  KEPT_STAND_IN,
]);
const { world, reset, loadTs, call, formRoute, everything } = made;
world.createElement = createElement;

const R = {
  ask: await formRoute("intakes", "[intakeId]", "application", "group", "ask"),
  accept: await formRoute("intakes", "[intakeId]", "application", "group"),
  reply: await formRoute("intakes", "[intakeId]", "application", "reply"),
  decide: await formRoute("programmes", "[programmeId]", "decide", "different-group"),
};
{
  world.user = null;
  const probe = await R.ask.POST(new Request("https://naisi.invalid/api", { method: "POST", body: "{}" }), { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) }).catch(() => null);
  globalThis.__intakeGroupAskNR = probe?.constructor;
}
const requests = await loadTs(join("lib", "firestore", "courseMemberRequests.ts"));
const askLib = await loadTs(join("lib", "applications", "intakes", "apply", "groupAsk.ts"));
const A = await loadTs(join("lib", "applications", "intakes", "apply", "groupAskWords.ts"));
const store = await loadTs(join("lib", "applications", "intakes", "apply", "groupAskStore.ts"));
const mine = await loadTs(join("lib", "applications", "intakes", "apply", "mine.ts"));
const offersLib = await loadTs(join("lib", "applications", "intakes", "decide", "offers.ts"));
const chase = await loadTs(join("lib", "applications", "intakes", "decide", "chase.ts"));
const chaseWords = await loadTs(join("lib", "applications", "intakes", "decide", "chaseWords.ts"));
const emails = await loadTs(join("lib", "applications", "intakes", "decide", "groupAskEmail.ts"));
const removal = await loadTs(join("lib", "courses", "sendGroups", "remove.ts"));
const { default: OutcomeCard } = await loadTs(join("features", "applications", "applyIntake", "OutcomeCard.tsx"));

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const PEOPLE = { ola: "Ola Hart", pip: "Pip Rowe", quin: "Quin Lake", uma: "Uma Reid" };
for (const [uid, name] of Object.entries(PEOPLE)) CAST[uid] ??= session(uid, "member", false, name);

const NOW = new Date("2027-01-25T10:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const SPRING = RUN.agiSpring;
const G = { mon: "agi-spring-mon__grp00191", wed: "agi-spring-wed__grp00192", thu: "agi-spring-thu__grp00193", web: "agi-spring-web__grp00194" };
const PARAMS = { roundId: TERM, intakeId: INTAKE };
const DECIDE = { roundId: TERM, programmeId: INTAKE };
const REPLY_BY = "2027-02-11";
const at = (iso) => new Date(iso);
const slot = (weekday, startTimeLocal, location) => ({ weekday, startTimeLocal, durationMinutes: 120, location, meetingUrl: null, notes: "" });

const RESULT = { outcome: "accept", sentAt: at("2026-12-02T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null, replyBy: null };
const APPS = {
  offer: () => ({ via: "form", result: { ...RESULT, groupsBy: GROUPS_OUT }, reply: { answer: "coming", at: at("2026-12-03T10:00:00Z"), reason: "" } }),
  hand: () => ({ via: "hand", addedByUid: "tess", result: { ...RESULT, groupsBy: null }, reply: null }),
  invitation: () => ({ via: "form", result: { ...RESULT, outcome: "invitation", groupsBy: null }, reply: { answer: "accepted", at: at("2026-12-03T10:00:00Z"), reason: "" } }),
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
const row = (uid) => ({ runId: SPRING, courseId: "c", uid, displayName: PEOPLE[uid], status: "accepted", fromForm: { roundId: TERM, programmeId: INTAKE }, createdAt: at("2026-12-02T10:00:00Z"), updatedAt: at("2026-12-02T10:00:00Z") });

/**
 * Four groups: Mondays at Jubilee (Ola, Pip and Uma), Wednesdays at Jubilee with room, Thursdays full (one place,
 * Quin's), and an online one. Ola (an offer, said yes) is asked about Mondays; Pip (by hand) was told Mondays and Quin
 * (an invitation) Thursdays, each with no question; Uma (an offer) is placed and not told.
 */
function seed(over = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", groupsGoOutOn: GROUPS_OUT, applicationCounts: { accepted: 4, withdrawn: 0 } });
  base[`courseGroups/${G.mon}`] = groupDoc({ runId: SPRING, name: "Group Mon", session: slot(1, "18:00", "Room 1"), campus: "jubilee", facilitatorUids: ["claudia"], capacity: null, memberCount: 3 });
  base[`courseGroups/${G.wed}`] = groupDoc({ runId: SPRING, name: "Group Wed", session: slot(3, "18:00", "Room 2"), campus: "jubilee", facilitatorUids: [], capacity: null, memberCount: 0 });
  base[`courseGroups/${G.thu}`] = groupDoc({ runId: SPRING, name: "Group Thu", session: slot(4, "18:00", "Room 3"), campus: "jubilee", facilitatorUids: [], capacity: 1, memberCount: 1 });
  base[`courseGroups/${G.web}`] = groupDoc({ runId: SPRING, name: "Group Web", session: { ...slot(5, "13:00", ""), meetingUrl: "https://meet.example.com/abc" }, campus: "online", facilitatorUids: [], capacity: null, memberCount: 0 });
  const how = { ola: "offer", pip: "hand", quin: "invitation", uma: "offer" };
  for (const uid of Object.keys(PEOPLE)) {
    base[`users/${uid}`] = userDoc(CAST[uid]);
    base[appPath(uid)] = intakeApp(uid, how[uid]);
    base[`courseApplications/${SPRING}__${uid}`] = row(uid);
  }
  base[`courseEnrolments/${SPRING}__ola`] = toldSeat("ola", G.mon);
  base[`courseEnrolments/${SPRING}__pip`] = toldSeat("pip", G.mon, { asked: false });
  base[`courseEnrolments/${SPRING}__quin`] = toldSeat("quin", G.thu, { asked: false });
  base[`courseEnrolments/${SPRING}__uma`] = { runId: SPRING, uid: "uma", courseId: "c", groupId: G.mon, status: "active", role: "learner" };
  return { ...base, ...over };
}

const fresh = (over) => {
  globalThis.__intakeGroupAskHits?.clear();
  return reset(seed(over), { now: () => new Date() });
};
const seatOf = (uid) => world.db.read(`courseEnrolments/${SPRING}__${uid}`);
const asks = () => world.db.paths().filter((path) => path.startsWith("courseRequests/")).map((path) => ({ id: path.split("/")[1], ...world.db.read(path) }));
const ask = (who = "ola", tickedGroupIds = [G.wed, G.thu], words, options = {}) =>
  call(who, R.ask.POST, PARAMS, { body: { tickedGroupIds, ...(words === undefined ? {} : { words }) }, ...options });
const decide = (who, body, options = {}) => call(who, R.decide.POST, DECIDE, { body, ...options });
const tested = async () => assert.equal((await decide("tess", { action: "test" })).status, 200);
const pageOf = (uid) => mine.loadOwnApplicationPage(world.db, { uid, email: `${uid}@example.com`, role: "member", displayName: PEOPLE[uid] }, TERM, INTAKE, new Date());
const offersAs = async (who = "tess") => {
  const outcome = await offersLib.loadOffersView(world.db, made.sessionOf(who), TERM, INTAKE, new Date());
  assert.equal(outcome.status, "ok");
  return outcome.view;
};
const pillOf = async (uid) => (await offersAs()).rows.find((each) => each.uid === uid)?.pills.group ?? null;
const markup = (node) => renderToStaticMarkup(node).replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const textOf = (mail) => renderToStaticMarkup(mail.react).replace(/<br \/>/g, "\n").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------------------
// 1. Storage
// ---------------------------------------------------------------------------

describe("1. storage: one field on a move request, read by its own normaliser alone", () => {
  const stored = (over = {}, change = {}) => ({
    kind: "move",
    runId: SPRING,
    groupId: G.mon,
    subjectUid: "ola",
    askedByUid: "ola",
    status: "waiting",
    reason: "",
    change: { tickedGroupIds: [G.wed], fromWeek: null, recordAsked: "", ...change },
    ...over,
  });

  test("an ask is read by its own normaliser, and never as an ordinary move request, before or after its decision", () => {
    const read = requests.normalizeGroupAsk("r1", stored());
    assert.deepEqual([read.change.tickedGroupIds, read.change.toGroupId, read.groupId], [[G.wed], null, G.mon]);
    assert.equal(requests.normalizeMoveRequest("r1", stored()), null);
    const decided = stored({ status: "approved" }, { toGroupId: G.wed, fromWeek: 1 });
    assert.equal(requests.normalizeMoveRequest("r1", decided), null, "a moved ask is no ordinary request either");
    assert.deepEqual([requests.normalizeGroupAsk("r1", decided).change.toGroupId, requests.normalizeGroupAsk("r1", decided).change.fromWeek], [G.wed, 1]);
  });

  test("ticked ids: their own group, a repeat and a non-id are left out; none left is no ask", () => {
    assert.deepEqual(requests.normalizeGroupAsk("r1", stored({}, { tickedGroupIds: [G.mon, G.wed, G.wed, "a/b", 7, G.thu] })).change.tickedGroupIds, [G.wed, G.thu]);
    assert.equal(requests.normalizeGroupAsk("r1", stored({}, { tickedGroupIds: [G.mon] })), null);
    assert.equal(requests.normalizeGroupAsk("r1", stored({}, { tickedGroupIds: "x" })), null);
  });

  test("an ordinary move request reads exactly as before, and is no ask", () => {
    const ordinary = { ...stored(), change: { toGroupId: G.wed, fromWeek: null, recordAsked: "" }, reason: "Labs moved." };
    assert.equal(requests.normalizeMoveRequest("r2", ordinary).change.toGroupId, G.wed);
    assert.equal(requests.normalizeGroupAsk("r2", ordinary), null);
  });

  test("the body: at least one group, ids only, an optional one-line words field, nothing else", () => {
    assert.deepEqual(askLib.parseGroupAskBody({ tickedGroupIds: [G.wed, G.wed], words: "  Labs  run late. " }), { ok: true, value: { tickedGroupIds: [G.wed], words: "Labs run late." } });
    assert.equal(askLib.parseGroupAskBody({ tickedGroupIds: [] }).error, A.GROUP_ASK_REFUSAL.tickOne);
    assert.equal(askLib.parseGroupAskBody({}).error, A.GROUP_ASK_REFUSAL.tickOne);
    assert.equal(askLib.parseGroupAskBody({ tickedGroupIds: ["a/b"] }).error, A.GROUP_ASK_REFUSAL.notOffered);
    assert.equal(askLib.parseGroupAskBody({ tickedGroupIds: [G.wed], toGroupId: G.wed }).error, A.GROUP_ASK_REFUSAL.body);
    assert.equal(askLib.parseGroupAskBody({ tickedGroupIds: [G.wed], words: "two\nlines" }).ok, false);
  });
});

// ---------------------------------------------------------------------------
// 2. The ask
// ---------------------------------------------------------------------------

describe("2. the ask, as every reader", () => {
  test("the person asked: one request, the groups ticked (a full one among them), their line, no group to move to, nobody emailed", async () => {
    fresh();
    const got = await ask("ola", [G.wed, G.thu], "Labs run late on Mondays.");
    assert.deepEqual([got.status, got.body], [200, { ok: true }]);
    const [stored] = asks();
    assert.deepEqual([stored.kind, stored.status, stored.groupId, stored.subjectUid, stored.reason, stored.change.tickedGroupIds, stored.change.toGroupId], ["move", "waiting", G.mon, "ola", "Labs run late on Mondays.", [G.wed, G.thu], undefined]);
    assert.equal(stored.adminsToldOn, undefined, "the admins are not emailed");
    assert.deepEqual([world.mail.length, world.pushes.length], [0, 0]);
    assert.equal(seatOf("ola").groupId, G.mon, "nothing moves");
  });

  test("a second ask while one is open is refused in a sentence, with nothing written", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const before = everything();
    const again = await ask("ola", [G.web]);
    assert.deepEqual([again.status, again.body.error], [409, A.GROUP_ASK_REFUSAL.alreadyAsked]);
    assert.equal(everything(), before);
  });

  test("refusals, each one sentence and nothing written: their own group, a group of no run, nobody told, a place by hand, an invitation, after accepting", async () => {
    const refused = async (who, groups, status, error, over) => {
      fresh(over);
      const before = everything();
      const got = await ask(who, groups);
      assert.deepEqual([got.status, got.body.error], [status, error], `${who} ${groups}`);
      assert.equal(everything(), before);
    };
    const rules = await loadTs(join("lib", "applications", "intakes", "apply", "replyRules.ts"));
    await refused("ola", [G.mon], 409, A.GROUP_ASK_REFUSAL.notOffered);
    await refused("ola", ["agi-spring-xyz__grp00999"], 409, A.GROUP_ASK_REFUSAL.notOffered);
    await refused("uma", [G.wed], 409, rules.NOTHING_SENT_YET);
    await refused("pip", [G.wed], 409, rules.DOES_NOT_FIT);
    await refused("quin", [G.wed], 409, rules.DOES_NOT_FIT);
    await refused("ola", [G.wed], 409, rules.DOES_NOT_FIT, { [`courseEnrolments/${SPRING}__ola`]: toldSeat("ola", G.mon, { over: { groupAcceptedAt: NOW, groupAcceptedGroupId: G.mon } }) });
    await refused("ola", [], 400, A.GROUP_ASK_REFUSAL.tickOne);
  });

  test("signed out and a view-as session are refused before anything is read", async () => {
    fresh();
    const before = everything();
    assert.equal((await ask(null)).status, 401);
    assert.equal((await ask("ola", [G.wed], undefined, { viewAs: true })).status, 403);
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 3. The page
// ---------------------------------------------------------------------------

describe("3. the page and the person's own card", () => {
  test("every other group that still meets, with its places; a full one is Full and can be ticked; counts only", async () => {
    fresh();
    const page = await store.loadGroupAskPage(world.db, "ola", TERM, INTAKE, new Date());
    assert.equal(page.state, "ask");
    assert.deepEqual(page.given, { name: "Group Mon", when: "Mondays 6pm to 8pm" });
    assert.deepEqual(
      page.rows.map((each) => [each.name, each.when, each.campus, each.places]),
      [["Group Wed", "Wednesdays, 6pm to 8pm", "Jubilee", 15], ["Group Thu", "Thursdays, 6pm to 8pm", "Jubilee", 0], ["Group Web", "Fridays, 1pm to 3pm", "Online", 15]],
    );
    assert.equal(A.weGaveYou(page.given.name, page.given.when), "We gave you Group Mon, Mondays 6pm to 8pm. Tick every other one that works.");
    assert.deepEqual(page.leads.length, 1, "the intake's lead, by the name they go by");
    assert.equal((await store.loadGroupAskPage(world.db, "pip", TERM, INTAKE, new Date())).state, "missing");
    assert.equal((await store.loadGroupAskPage(world.db, "uma", TERM, INTAKE, new Date())).state, "missing");
  });

  test("once asked: the page and the person's own card say so, with Accept and Decline under it and no way to ask again", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const page = await store.loadGroupAskPage(world.db, "ola", TERM, INTAKE, new Date());
    assert.deepEqual([page.state, page.askedOn], ["open", "Mon 25 Jan"]);
    assert.equal(A.askedOn(page.askedOn), "You asked for a different group on Mon 25 Jan. Your place is safe while we sort it out, and one of us will email you.");
    const own = await pageOf("ola");
    assert.deepEqual(own.outcome.group.asking, { on: "Mon 25 Jan" });
    const html = markup(createElement(OutcomeCard, { card: own.outcome, termId: TERM, intakeId: INTAKE }));
    assert.match(html, /You asked for a different group on Mon 25 Jan\./);
    // CHANGED ON PURPOSE: the two choices stay under the sentence (section 10 holds them); never a way to ask again.
    assert.match(html, /Accept this group/);
    assert.doesNotMatch(html, /I’d like a different group/);
  });

  test("the note on who an ask goes to: the lead by name, two, or the admins alone", () => {
    assert.equal(A.groupAskNote(["Rae Moss"]), "Your place is safe while we sort out the group. Your ask goes to Rae Moss, who leads the course, and NAISI’s admins. One of them will email you.");
    assert.equal(A.groupAskNote(["Rae Moss", "Kit Lowe"]), "Your place is safe while we sort out the group. Your ask goes to Rae Moss and Kit Lowe, who lead the course, and NAISI’s admins. One of them will email you.");
    assert.equal(A.groupAskNote([]), "Your place is safe while we sort out the group. Your ask goes to NAISI’s admins. One of them will email you.");
  });
});

// ---------------------------------------------------------------------------
// 4. Staff
// ---------------------------------------------------------------------------

describe("4. the pill, the line under Needs you and the decision", () => {
  test("Asked to move from the group, the line and the decision, as the lead and as an admin", async () => {
    fresh();
    assert.equal((await ask("ola", [G.wed, G.thu], "Labs run late.")).status, 200);
    const pill = await pillOf("ola");
    assert.deepEqual([pill.label, pill.tone, pill.line, pill.sub], ["Asked to move", "warning", "From Group Mon", "Jubilee"]);
    for (const who of ["tess", "zach"]) {
      const view = await offersAs(who);
      const line = view.chase.lines.find((each) => each.kind === "ask");
      assert.equal(line.title, "Ola Hart asked for a different group");
      // CHANGED ON PURPOSE: the closed line alone while the decision is closed, "Asked …" alone in its place while open.
      assert.equal(line.line, "Given Group Mon, Jubilee. Could make Group Wed, Jubilee, or Group Thu, Jubilee. One has places.");
      assert.equal(line.asked, "Asked today, Mon 25 Jan");
      const decision = view.chase.asks.ola;
      assert.deepEqual(decision.choices.map((each) => [each.name, each.places, each.full]), [["Group Wed", "15 places left", false], ["Group Thu", "Full", true]]);
      assert.deepEqual([decision.given.name, decision.words, decision.tested], ["Group Mon", "Labs run late.", false]);
    }
    assert.equal(A.moveAndEmail("Group Wed", "Ola"), "Move to Group Wed and email Ola");
    assert.equal(A.keepsThePlace("Ola"), "Ola keeps the place either way.");
    assert.equal(A.havePlacesWords(2, 2), "Both have places.");
    assert.equal(A.havePlacesWords(0, 3), "None has places.");
    assert.equal(A.havePlacesWords(3, 4), "3 have places.");
  });

  test("everybody else is refused, with nothing written: a member, signed out, another committee member, a view-as session, the person", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    const before = everything();
    for (const [who, status, options] of [["pip", 403], [null, 401], ["claudia", 404], ["zach", 403, { viewAs: true }], ["ola", 403]]) {
      const got = await decide(who, { action: "move", requestId: stored.id, groupId: G.wed }, options ?? {});
      assert.equal(got.status, status, String(who));
    }
    assert.equal(everything(), before);
  });
});

// ---------------------------------------------------------------------------
// 5. Move and Write back
// ---------------------------------------------------------------------------

describe("5. Move and Write back", () => {
  test("neither goes before the two emails' test; the test goes to the caller alone and is recorded", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    const refused = await decide("tess", { action: "move", requestId: stored.id, groupId: G.wed });
    assert.deepEqual([refused.status, refused.body.error], [409, A.DECIDE_REFUSAL.test]);
    await tested();
    assert.deepEqual([...new Set(world.mail.map((mail) => mail.to))], [CAST.tess.email]);
    assert.equal(world.mail.length, 2);
    assert.equal(world.db.read(`intakeSettings/${TERM}__${INTAKE}`).emailTests["different-group"].wording, emails.groupAskFingerprint());
  });

  test("Move: the seat moves and is told and settled for the new group, the ask is decided, ONE email to the person, no facilitator", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    await tested();
    world.mail.length = 0;
    const got = await decide("tess", { action: "move", requestId: stored.id, groupId: G.wed });
    assert.deepEqual([got.status, got.body], [200, { ok: true, emailed: "sent" }]);
    const seat = seatOf("ola");
    assert.deepEqual([seat.groupId, seat.toldGroupId, seat.groupAcceptedGroupId, seat.groupReplyBy], [G.wed, G.wed, G.wed, REPLY_BY]);
    assert.ok(seat.groupAcceptedAt instanceof Date && seat.allocatedEmailAt instanceof Date && seat.allocatedEmailAt.getTime() > at("2027-01-21T10:00:00Z").getTime());
    const decided = world.db.read(`courseRequests/${stored.id}`);
    assert.deepEqual([decided.status, decided.decidedByUid, decided.change.toGroupId, decided.change.fromWeek], ["approved", "tess", G.wed, 1]);
    assert.deepEqual(world.mail.map((mail) => [mail.to, mail.subject]), [["ola@example.com", "You’re now in Group Wed"]]);
    assert.equal(
      textOf(world.mail[0]).replace(/^.*?Hi /, "Hi ").replace(/ Nottingham AI Safety Initiative · .*$/, ""),
      "Hi Ola, You asked for a different group, and we’ve moved you. This is your group now: Group Wed Wednesdays, 6pm to 8pm Room 2, Jubilee campus First session: Wed 17 Feb It’s settled: you don’t need to do anything. If your plans change later, you can ask on your course page to swap for one week or to move for good. NAISI",
    );
    assert.deepEqual([world.db.read(`courseGroups/${G.mon}`).memberCount, world.db.read(`courseGroups/${G.wed}`).memberCount], [2, 1]);
    const pill = await pillOf("ola");
    assert.deepEqual([pill.label, pill.line], ["Accepted", "Group Wed, Wednesdays 6pm"]);
    const own = await pageOf("ola");
    assert.equal(own.outcome.group.settledBy, "moving");
    assert.match(markup(createElement(OutcomeCard, { card: own.outcome, termId: TERM, intakeId: INTAKE })), /You asked for a different group, and we moved you to this one on Mon 25 Jan\./);
  });

  test("a full group asks the placing board's size warning, writing nothing; the same press naming it goes on", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    await tested();
    const before = everything();
    const asked = await decide("tess", { action: "move", requestId: stored.id, groupId: G.thu });
    assert.equal(asked.status, 409);
    assert.deepEqual(asked.body.warnings, ["size"]);
    assert.equal(everything(), before);
    const named = await decide("tess", { action: "move", requestId: stored.id, groupId: G.thu, warningsSeen: ["size"] });
    assert.equal(named.status, 200, JSON.stringify(named.body));
    assert.equal(seatOf("ola").groupId, G.thu);
  });

  test("a group they did not tick is refused, and a settled ask cannot be decided again", async () => {
    fresh();
    assert.equal((await ask("ola", [G.wed])).status, 200);
    const [stored] = asks();
    await tested();
    assert.deepEqual([(await decide("tess", { action: "move", requestId: stored.id, groupId: G.web })).body.error], [A.DECIDE_REFUSAL.notTicked]);
    assert.equal((await decide("zach", { action: "move", requestId: stored.id, groupId: G.wed })).status, 200);
    const again = await decide("tess", { action: "write-back", requestId: stored.id, words: "Sorry." });
    assert.deepEqual([again.status, again.body.error], [409, A.DECIDE_REFUSAL.notOpen]);
  });

  test("Write back: the ask declined with the words, the seat unchanged and asked again, ONE email in the approved words", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    await tested();
    world.mail.length = 0;
    const seatBefore = JSON.stringify(seatOf("ola"));
    const got = await decide("tess", { action: "write-back", requestId: stored.id, words: "Both are full of first years, sorry." });
    assert.deepEqual([got.status, got.body], [200, { ok: true, emailed: "sent" }]);
    assert.equal(JSON.stringify(seatOf("ola")), seatBefore, "nothing on the seat");
    const decided = world.db.read(`courseRequests/${stored.id}`);
    assert.deepEqual([decided.status, decided.reply, decided.change.toGroupId], ["declined", "Both are full of first years, sorry.", undefined]);
    assert.deepEqual(world.mail.map((mail) => [mail.to, mail.subject]), [["ola@example.com", `Your group for ${world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].name}`]]);
    assert.match(
      textOf(world.mail[0]),
      /Hi Ola, you asked for a different group\. Both are full of first years, sorry\. Your place is safe, and your group is still Group Mon, Mondays 6pm to 8pm, Jubilee\. Please open your page and tell us whether you can make it\. Open my page/,
    );
    assert.deepEqual([(await pillOf("ola")).label, (await pageOf("ola")).outcome.group.asking], ["Emailed, no answer", null]);
    assert.equal((await ask("ola", [G.web])).status, 200, "and may ask again");
  });
});

// ---------------------------------------------------------------------------
// 6. The person's own answers, Remind everyone, the removal of an empty group
// ---------------------------------------------------------------------------

describe("6. what an open ask stops, and what stops it", () => {
  test("accepting their group with an ask open closes the ask in the same write", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    assert.equal((await call("ola", R.accept.POST, PARAMS, { body: { answer: "accept", groupId: G.mon } })).status, 200);
    const [stored] = asks();
    assert.deepEqual([stored.status, stored.history.at(-1).what], ["withdrawn", "withdrawn"]);
    assert.equal((await offersAs()).chase.lines.filter((each) => each.kind === "ask").length, 0);
  });

  test("declining the place with an ask open closes the ask in the same write", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    assert.equal((await call("ola", R.reply.POST, PARAMS, { body: { answer: "cannot", reason: "" } })).status, 200);
    const [stored] = asks();
    assert.equal(stored.status, "withdrawn");
    assert.equal(seatOf("ola").status, "withdrawn");
  });

  test("Remind everyone leaves out an open ask, under a fourth reason", () => {
    const now = NOW;
    const people = [
      { uid: "a", reminders: 0, gone: false, lastEmailedAt: null, asking: true },
      { uid: "b", reminders: 0, gone: false, lastEmailedAt: null },
    ];
    const { reached, leftOut } = chase.remindEveryoneAt(people, 48, now);
    assert.deepEqual([reached.map((each) => each.uid), leftOut.asking], [["b"], 1]);
    assert.deepEqual(chaseWords.leftOutLine(leftOut, 48), { lead: "1 person is left out:", reasons: "1 asked for a different group and is waiting for an answer." });
    assert.equal(chaseWords.leftOutLine({ emailed: 0, most: 0, gone: 0, asking: 2 }, 48).reasons, "2 asked for a different group and are waiting for an answer.");
  });

  test("a group an ask ticked is kept from removal; with no ask it goes", async () => {
    fresh();
    assert.equal((await removal.removalOf(world.db, G.web)).kind, "deleted");
    assert.equal((await ask("ola", [G.web])).status, 200);
    assert.equal((await removal.removalOf(world.db, G.web)).kind, "kept");
  });

  test("an ordinary request to change group, by somebody whose group is accepted, still names one group, needs a reason, and is not this path", async () => {
    const model = await loadTs(join("lib", "courses", "moveRequest", "model.ts"));
    assert.deepEqual(model.parseMoveAsk({ toGroupId: G.wed, reason: "Labs." }), { ok: true, value: { toGroupId: G.wed, reason: "Labs." } });
    assert.equal(model.parseMoveAsk({ toGroupId: G.wed }).ok, false);
    assert.equal(model.parseMoveAsk({ tickedGroupIds: [G.wed], reason: "Labs." }).ok, false);
    // Somebody who accepted their group is refused here, and asks on the course page as before.
    fresh({ [`courseEnrolments/${SPRING}__ola`]: toldSeat("ola", G.mon, { over: { groupAcceptedAt: NOW, groupAcceptedGroupId: G.mon } }) });
    assert.equal((await ask()).status, 409);
  });

  test("the account sweep deletes an ask with every request about the person", () => {
    const code = readFileSync(join(SRC, "lib", "firestore", "accountDeletion.ts"), "utf8");
    assert.match(code, /deleteOwnedCourseRows\(db, COURSE_REQUESTS_COLLECTION, uid, "subjectUid"\)/);
    assert.match(code, /deleteOwnedCourseRows\(db, COURSE_REQUESTS_COLLECTION, uid, "askedByUid"\)/);
  });
});

// ---------------------------------------------------------------------------
// 7. An ask that ended without a write never comes back; a decision says what became of its email
// ---------------------------------------------------------------------------

const staffSave = await loadTs(join("lib", "courses", "staffMove", "save.ts"));
const allocate = await made.courseRoute("runs", "[runId]", "allocate");

/** The People tab's move for good, as its press makes it: the week and the count of emails worked out, then sent. */
async function staffMoveOf(uid, toGroupId, who = "tess") {
  const input = { runId: SPRING, uid, toGroupId, weekNumber: 1, emailCount: 0, reason: "", actor: made.sessionOf(who), now: new Date(), warningsSeen: ["size"] };
  let got = await staffSave.saveMove(world.db, input);
  if (!got.ok && typeof got.emails === "number" && typeof got.weekNumber === "number") got = await staffSave.saveMove(world.db, { ...input, weekNumber: got.weekNumber, emailCount: got.emails });
  return got;
}
/** A move on the allocation board, before the course meets. */
const boardMoveOf = (uid, groupId, who = "tess") => call(who, allocate.POST, { runId: SPRING }, { body: { placements: [{ uid, groupId }] }, course: true });

/** Nothing of an old ask is left anywhere: the card offers its three choices, Needs you and Remind everyone see none, a new ask is taken. */
async function noAskLeft(uid) {
  const own = await pageOf(uid);
  assert.deepEqual([own.outcome.group.state, own.outcome.group.asking, own.outcome.group.anotherGroup], ["asked", null, true]);
  const html = markup(createElement(OutcomeCard, { card: own.outcome, termId: TERM, intakeId: INTAKE }));
  assert.match(html, /Accept this group/);
  assert.match(html, /I’d like a different group/);
  assert.equal((await offersAs()).chase.lines.filter((each) => each.kind === "ask").length, 0, "Needs you shows no old ask");
  assert.equal((await store.openGroupAsksOn(world.db, SPRING, [uid])).size, 0, "Remind everyone counts them");
  assert.equal((await ask(uid, [G.web])).status, 200, "a new ask is taken");
}

describe("7. an ask that ended without a write never comes back", () => {
  test("a move by staff on the People tab closes the ask in its own write, by them; moved back, it stays closed", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    const away = await staffMoveOf("ola", G.wed);
    assert.equal(away.ok, true, JSON.stringify(away));
    const closed = world.db.read(`courseRequests/${stored.id}`);
    assert.deepEqual([closed.status, closed.history.at(-1).what, closed.history.at(-1).byUid], ["withdrawn", "withdrawn", "tess"]);
    const back = await staffMoveOf("ola", G.mon);
    assert.equal(back.ok, true, JSON.stringify(back));
    assert.equal(seatOf("ola").groupId, G.mon);
    await noAskLeft("ola");
  });

  test("a move on the allocation board closes the ask in its own write, by them; moved back, it stays closed", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    const away = await boardMoveOf("ola", G.wed);
    assert.equal(away.status, 200, JSON.stringify(away.body));
    assert.deepEqual(away.body.rejected, []);
    assert.deepEqual([world.db.read(`courseRequests/${stored.id}`).status, world.db.read(`courseRequests/${stored.id}`).history.at(-1).byUid], ["withdrawn", "tess"]);
    assert.equal((await boardMoveOf("ola", G.mon)).status, 200);
    assert.equal(seatOf("ola").groupId, G.mon);
    await noAskLeft("ola");
  });

  // CHANGED ON PURPOSE: the predicate pinned "an ask made before the seat was last told is over" (a told moment after
  // the ask closed it with no write). A "You’ve moved" from Send groups tells a seat again without ending the question
  // it asked, so every writer that ends an ask now closes it in its own write, and the predicate asks no instant.
  test("the one predicate: stored as waiting, and the person still asked, on an active learner's seat, in the group asked from", () => {
    const seat = (over = {}) => ({ uid: "ola", runId: SPRING, role: "learner", status: "active", groupId: G.mon, asked: true, ...over });
    const waiting = { status: "waiting", runId: SPRING, subjectUid: "ola", groupId: G.mon, askedAt: at("2027-01-25T10:00:00Z") };
    assert.equal(askLib.groupAskIsOpen(waiting, seat()), true);
    assert.equal(askLib.groupAskIsOpen({ ...waiting, askedAt: null }, seat()), true, "when it was asked is not asked");
    for (const [why, over] of [
      ["moved to another group", { groupId: G.wed }],
      ["accepted their group", { asked: false }],
      ["taken off", { status: "removed" }],
      ["left", { status: "withdrawn" }],
      ["a facilitator's row", { role: "facilitator" }],
      ["another run's seat", { runId: RUN.agi }],
      ["somebody else's seat", { uid: "pip" }],
    ]) {
      assert.equal(askLib.groupAskIsOpen(waiting, seat(over)), false, why);
    }
    assert.equal(askLib.groupAskIsOpen(waiting, null), false, "no seat");
    for (const status of ["withdrawn", "approved", "declined"]) assert.equal(askLib.groupAskIsOpen({ ...waiting, status }, seat()), false, status);
  });
});

describe("8. a decision says what became of its one email", () => {
  test("the panel's lines: sent, held, stopped, failed, no address, for Move and for Write back", () => {
    assert.equal(chaseWords.movedTold("Ola", "Group Wed", "sent"), "Ola was moved to Group Wed, and was emailed.");
    assert.equal(chaseWords.movedTold("", "Group Wed", "sent"), "They were moved to Group Wed, and were emailed.");
    assert.equal(chaseWords.movedTold("Ola", "Group Wed", "held"), "Ola was moved to Group Wed. The email did not go: mail is held on this copy of the site.");
    assert.equal(chaseWords.movedTold("Ola", "Group Wed", "suppressed"), "Ola was moved to Group Wed. The email did not go: that address is suppressed.");
    assert.equal(chaseWords.movedTold("Ola", "Group Wed", "failed"), "Ola was moved to Group Wed. The email did not go: the mail service refused it.");
    assert.equal(chaseWords.movedTold("Ola", "Group Wed", "no-address"), "Ola was moved to Group Wed. The email did not go: their account has no address.");
    assert.equal(chaseWords.writtenBackTold("Ola", "Group Mon", "sent"), "Ola keeps Group Mon, and was emailed.");
    assert.equal(chaseWords.writtenBackTold("", "Group Mon", "failed"), "They keep Group Mon. The email did not go: the mail service refused it.");
    // Never the button's own words as the line.
    assert.notEqual(chaseWords.movedTold("Ola", "Group Wed", "sent"), A.moveAndEmail("Group Wed", "Ola"));
  });

  test("Move whose email fails: moved and settled, the ask decided, the seat NOT told the new group; the answer says it did not go", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    await tested();
    const toldBefore = seatOf("ola").allocatedEmailAt.getTime();
    world.mailFate = () => "fail";
    try {
      const got = await decide("tess", { action: "move", requestId: stored.id, groupId: G.wed });
      assert.deepEqual([got.status, got.body], [200, { ok: true, emailed: "failed" }]);
    } finally {
      world.mailFate = null;
    }
    const seat = seatOf("ola");
    assert.deepEqual([seat.groupId, seat.toldGroupId, seat.groupAcceptedGroupId, seat.allocatedEmailAt.getTime()], [G.wed, G.mon, G.wed, toldBefore]);
    assert.equal(world.db.read(`courseRequests/${stored.id}`).status, "approved");
    assert.equal(world.db.read(`courseNudges/publishing__${SPRING}`), undefined, "the run is given back");
  });

  test("Move whose person somebody else moves again while its email goes: its told stamp is not written over the later move", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    await tested();
    const toldBefore = seatOf("ola").allocatedEmailAt.getTime();
    // A People-tab move to Group Thu lands between the Move's commit and its stamp, told about Thu by its own emails.
    world.mailFate = (args) => {
      if (args.to === "ola@example.com") world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupId: G.thu, toldGroupId: G.thu });
      return "sent";
    };
    try {
      const got = await decide("tess", { action: "move", requestId: stored.id, groupId: G.wed });
      assert.deepEqual([got.status, got.body], [200, { ok: true, emailed: "sent" }]);
    } finally {
      world.mailFate = null;
    }
    const seat = seatOf("ola");
    assert.deepEqual([seat.groupId, seat.toldGroupId, seat.allocatedEmailAt.getTime()], [G.thu, G.thu, toldBefore], "the later move's, untouched");
    assert.equal(world.db.read(`courseRequests/${stored.id}`).status, "approved");
  });

  test("Move whose email is held: told, as Send groups records a held email, with what became of it", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    await tested();
    world.mailFate = () => "held";
    try {
      const got = await decide("tess", { action: "move", requestId: stored.id, groupId: G.wed });
      assert.deepEqual(got.body, { ok: true, emailed: "held" });
    } finally {
      world.mailFate = null;
    }
    assert.deepEqual([seatOf("ola").toldGroupId, seatOf("ola").allocatedEmailDelivery], [G.wed, "held"]);
  });

  test("while Send groups holds the run, Move is refused with nothing written; after the course has met, the told moment is kept", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    await tested();
    world.db.seed(`courseNudges/publishing__${SPRING}`, { kind: "allocation-press", runId: SPRING, byUid: "zach", token: "t", claimedAtMs: Date.now() });
    const before = everything();
    const held = await decide("tess", { action: "move", requestId: stored.id, groupId: G.wed });
    assert.deepEqual([held.status, held.body.error], [409, (await loadTs(join("lib", "applications", "intakes", "placing", "sendWords.ts"))).SEND_GROUPS_HELD]);
    assert.equal(everything(), before);
  });

  test("the told moment is written again only while none of their sessions has begun; after that it is kept, and the group is told", async () => {
    try {
      // Thu 18 Feb: both groups have met in week 1, so the move is from week 2.
      mock.timers.setTime(at("2027-02-18T10:00:00Z").getTime());
      fresh();
      assert.equal((await ask()).status, 200);
      const [stored] = asks();
      await tested();
      const toldBefore = seatOf("ola").allocatedEmailAt.getTime();
      const got = await decide("tess", { action: "move", requestId: stored.id, groupId: G.wed });
      assert.deepEqual([got.status, got.body.emailed], [200, "sent"]);
      const seat = seatOf("ola");
      assert.deepEqual([seat.toldGroupId, seat.allocatedEmailAt.getTime(), world.db.read(`courseRequests/${stored.id}`).change.fromWeek], [G.wed, toldBefore, 2]);
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });
});

describe("9. the rest of the review", () => {
  test("moved by an ask, taken off, put back, asked again and accepting the same group themselves: no sentence about a move", async () => {
    fresh();
    assert.equal((await ask("ola", [G.wed])).status, 200);
    const [stored] = asks();
    await tested();
    assert.equal((await decide("tess", { action: "move", requestId: stored.id, groupId: G.wed })).status, 200);
    assert.equal((await pageOf("ola")).outcome.group.settledBy, "moving");
    // Later, as the seat reads after being put back and sent their group again, and their own yes to the same group.
    mock.timers.tick(86_400_000);
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { ...seatOf("ola"), allocatedEmailAt: new Date(), groupReplyBy: REPLY_BY, groupAcceptedAt: undefined, groupAcceptedGroupId: undefined });
    mock.timers.tick(60_000);
    assert.equal((await call("ola", R.accept.POST, PARAMS, { body: { answer: "accept", groupId: G.wed } })).status, 200);
    const own = await pageOf("ola");
    assert.equal(own.outcome.group.settledBy, "accepting");
    const html = markup(createElement(OutcomeCard, { card: own.outcome, termId: TERM, intakeId: INTAKE }));
    assert.doesNotMatch(html, /we moved you/);
    mock.timers.setTime(NOW.getTime());
  });

  test("the removal of an empty group: an ask that ticked another group does not keep this one", async () => {
    fresh();
    assert.equal((await ask("ola", [G.wed])).status, 200);
    assert.equal((await removal.removalOf(world.db, G.web)).kind, "deleted");
  });

  test("none of the groups they ticked still meets: the closed line says so, and the decision offers Write back alone", async () => {
    fresh();
    assert.equal((await ask("ola", [G.web])).status, 200);
    world.db.poke(`courseGroups/${G.web}`, { ...world.db.read(`courseGroups/${G.web}`), archived: true });
    const view = await offersAs();
    assert.equal(view.chase.lines.find((each) => each.kind === "ask").line, "Given Group Mon, Jubilee. None of the groups they ticked still meets.");
    assert.deepEqual(view.chase.asks.ola.choices, []);
  });

  // CHANGED ON PURPOSE: the page reached by its address with no other group pinned "missing" (the application pages'
  // "nothing here"); it now says, where the form would be, that there is no other group to ask for, with the way back.
  test("a course with no other group: the page says there is none to ask for, with the way back, and the card offers no way there", async () => {
    fresh();
    for (const id of [G.wed, G.thu, G.web]) world.db.poke(`courseGroups/${id}`, { ...world.db.read(`courseGroups/${id}`), archived: true });
    const page = await store.loadGroupAskPage(world.db, "ola", TERM, INTAKE, new Date());
    assert.deepEqual([page.state, page.back, "rows" in page], ["none", `/applications/${TERM}/${INTAKE}`, false]);
    assert.equal(A.NO_OTHER_GROUP, "There’s no other group of this course to ask for.");
    const drawn = readFileSync(join(SRC, "app", "(public)", "applications", "[roundId]", "[intakeId]", "different-group", "page.tsx"), "utf8");
    assert.equal(drawn.split("A.NO_OTHER_GROUP").length - 1, 1, "said in one place, under the one state");
    const own = await pageOf("ola");
    assert.equal(own.outcome.group.anotherGroup, false);
    const html = markup(createElement(OutcomeCard, { card: own.outcome, termId: TERM, intakeId: INTAKE }));
    assert.match(html, /Accept this group/);
    assert.doesNotMatch(html, /different group/);
    assert.match(html, /Declining gives it back\./);
  });

  test("the lead of another intake learns nothing of the ask, with nothing written", async () => {
    fresh();
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    const before = everything();
    // The lead of another intake of the term, as the seed names one: refused as not found, both by this intake and by their own.
    const other = Object.entries(world.db.read(`admissionRounds/${TERM}`).programmes).find(([id, entry]) => id !== INTAKE && entry.leadUid && entry.leadUid !== "tess");
    assert.ok(other, "the seeded term has another intake with a lead");
    const [otherIntake, entry] = other;
    for (const params of [DECIDE, { roundId: TERM, programmeId: otherIntake }]) {
      const got = await call(entry.leadUid, R.decide.POST, params, { body: { action: "move", requestId: stored.id, groupId: G.wed } });
      assert.equal(got.status, 404, JSON.stringify(got.body));
    }
    assert.equal(everything(), before);
  });

  test("an ordinary request to change group, by somebody whose group is accepted, is written and emails exactly as for somebody never asked", async () => {
    const changeRoute = await made.courseRoute("runs", "[runId]", "requests", "move");
    const asked = async (uid, over) => {
      fresh(over);
      world.mail.length = 0;
      const got = await call(uid, changeRoute.POST, { runId: SPRING }, { body: { toGroupId: G.wed, reason: "Labs moved." }, course: true });
      const stored = asks().find((each) => each.subjectUid === uid);
      return { status: got.status, ordinary: requests.normalizeMoveRequest(stored?.id ?? "", stored ?? {})?.change.toGroupId ?? null, mail: world.mail.map((mail) => [mail.to, mail.subject]) };
    };
    // Ola, asked and then accepting her group; Pip, placed by hand and never asked.
    const ola = await asked("ola", { [`courseEnrolments/${SPRING}__ola`]: toldSeat("ola", G.mon, { over: { groupAcceptedAt: NOW, groupAcceptedGroupId: G.mon } }) });
    const pip = await asked("pip");
    assert.deepEqual([ola.status, ola.ordinary], [200, G.wed]);
    assert.deepEqual([pip.status, pip.ordinary], [200, G.wed]);
    assert.equal(pip.mail.length, 1, "the admins are told, as for any request");
    assert.deepEqual(ola.mail.map(([to, subject]) => [to, subject.replace(/Ola Hart|Pip Rowe/g, "NAME")]), pip.mail.map(([to, subject]) => [to, subject.replace(/Ola Hart|Pip Rowe/g, "NAME")]));
  });

  test("the test press hands each email to the mail door under its own kind (the name an unfilled email is refused by)", () => {
    // The door logs every test as a test; the kind it is handed names the email in a refusal. Held at the source:
    // both kinds in the test's list, each beside its own composer.
    const code = readFileSync(join(SRC, "lib", "applications", "intakes", "decide", "groupAsks.ts"), "utf8");
    assert.match(code, /\{ kind: "moved-as-asked", composed: composeMovedAsAsked\(MOVED_AS_ASKED_SAMPLES\[0\]\) \}/);
    assert.match(code, /\{ kind: "written-back", composed: composeWrittenBack\(WRITTEN_BACK_SAMPLE\) \}/);
  });
});

// ---------------------------------------------------------------------------
// 10. While an ask is open: Accept and Decline, quiet, under its sentence
// ---------------------------------------------------------------------------

/** The choices the card hands its group answer (its buttons' routes and bodies), or null with none. */
function choicesOf(card) {
  const walk = (node) => {
    if (Array.isArray(node)) {
      for (const each of node) {
        const found = walk(each);
        if (found !== undefined) return found;
      }
      return undefined;
    }
    if (!node || typeof node !== "object" || !node.props) return undefined;
    if ("box" in node.props && "choices" in node.props) return node.props.choices;
    return walk(node.props.children);
  };
  return walk(OutcomeCard({ card, termId: TERM, intakeId: INTAKE })) ?? null;
}

/** Ola's press as her card makes it, from the card drawn now: Accept posts its own body to its route; Decline, once confirmed, posts "cannot". */
async function pressOnCard(which) {
  const choices = choicesOf((await pageOf("ola")).outcome);
  assert.ok(choices, "the card offers its choices");
  assert.equal(choices.differentHref, null, "never a way to ask again");
  if (which === "accept") {
    assert.equal(choices.accept.route, `/api/admissions/forms/${TERM}/intakes/${INTAKE}/application/group`);
    return () => call("ola", R.accept.POST, PARAMS, { body: choices.accept.body });
  }
  assert.equal(choices.declineRoute, `/api/admissions/forms/${TERM}/intakes/${INTAKE}/application/reply`);
  return () => call("ola", R.reply.POST, PARAMS, { body: { answer: "cannot", reason: "" } });
}

const WRITES = new Set(["update", "create", "set", "delete"]);

/**
 * Runs `press` and logs the paths each of its transactions wrote, as committed. With `hold`, the first of its
 * transactions to write `hold.path` waits after its reads, before its commit, while `hold.meanwhile()` runs whole:
 * two presses that read the same moment, the other's write landing first.
 */
async function pressed(press, hold = null) {
  const db = world.db;
  const original = db.runTransaction;
  const log = [];
  let waiting = hold;
  let aside = false;
  let other = null;
  db.runTransaction = async (fn) => {
    if (aside) return original(fn);
    let wrote = [];
    const result = await original(async (tx) => {
      wrote = [];
      const spy = new Proxy(tx, { get: (target, key) => (WRITES.has(key) ? (ref, ...rest) => (wrote.push(ref.path), target[key](ref, ...rest)) : target[key]) });
      const out = await fn(spy);
      if (waiting && wrote.includes(waiting.path)) {
        const { meanwhile } = waiting;
        waiting = null;
        aside = true;
        const user = world.user;
        try {
          other = await meanwhile();
        } finally {
          aside = false;
          world.user = user;
        }
      }
      return out;
    });
    log.push(wrote);
    return result;
  };
  try {
    const got = await press();
    if (hold) assert.ok(other !== null, "the other press ran between this one's reads and its commit");
    return { got, other, log };
  } finally {
    db.runTransaction = original;
  }
}

/** An open ask of Ola's, the emails' test done, the mail door empty: the ask's stored id. */
async function askedAndTested() {
  fresh();
  assert.equal((await ask()).status, 200);
  await tested();
  world.mail.length = 0;
  return asks()[0].id;
}

/** Nothing of the ask is left for the lead: no line under Needs you, none open for Remind everyone. */
async function needsYouShowsNoAsk() {
  assert.equal((await offersAs()).chase.lines.filter((each) => each.kind === "ask").length, 0, "Needs you shows no ask");
  assert.equal((await store.openGroupAsksOn(world.db, SPRING, ["ola"])).size, 0);
}

describe("10. while an ask is open, the card keeps Accept and Decline, quietly, under its sentence", () => {
  test("the sentence, then Accept this group and Decline at the secondary weight, the line on declining, no way to ask again, no day to answer by", async () => {
    fresh();
    const before = markup(createElement(OutcomeCard, { card: (await pageOf("ola")).outcome, termId: TERM, intakeId: INTAKE }));
    assert.match(before, /<button type="button" class="primary"[^>]*>Accept this group<\/button>/, "before an ask, Accept is the primary");
    assert.equal((await ask()).status, 200);
    const own = await pageOf("ola");
    assert.equal(own.outcome.group.replyBy, null, "no day to answer by while the ask is open");
    const html = markup(createElement(OutcomeCard, { card: own.outcome, termId: TERM, intakeId: INTAKE }));
    const sentence = html.indexOf("You asked for a different group on Mon 25 Jan. Your place is safe while we sort it out, and one of us will email you.");
    const accept = html.search(/<button type="button" class="secondary"[^>]*>Accept this group<\/button>/);
    const decline = html.search(/<button type="button" class="secondary"[^>]*>Decline<\/button>/);
    const note = html.indexOf(">Declining gives it back.<");
    assert.ok(sentence > html.indexOf("Your group: Group Mon") && sentence < accept && accept < decline && decline < note, html);
    assert.doesNotMatch(html, /class="primary"/, "nothing at the primary weight");
    assert.doesNotMatch(html, /I’d like a different group|Please answer by|Asking for a different group/);
    // Decline keeps its own confirming step: the same dialog, closed until pressed.
    assert.doesNotMatch(html, /Give your place back\?/);
    const choices = choicesOf(own.outcome);
    assert.deepEqual(choices.accept.body, { answer: "accept", groupId: G.mon });
    assert.equal(choices.openAsk, A.askedOn("Mon 25 Jan"));
  });

  test("Accept, as the card makes it: the acceptance and the ask closed in ONE write, and Needs you shows it no more", async () => {
    const id = await askedAndTested();
    const { got, log } = await pressed(await pressOnCard("accept"));
    assert.deepEqual([got.status, got.body], [200, { ok: true, changed: true }]);
    const seatPath = `courseEnrolments/${SPRING}__ola`;
    assert.ok(log.some((wrote) => wrote.includes(seatPath) && wrote.includes(`courseRequests/${id}`)), JSON.stringify(log));
    const closed = world.db.read(`courseRequests/${id}`);
    assert.deepEqual([closed.status, closed.history.at(-1).what, closed.history.at(-1).byUid], ["withdrawn", "withdrawn", "ola"]);
    assert.deepEqual([seatOf("ola").groupAcceptedGroupId, seatOf("ola").groupId], [G.mon, G.mon]);
    await needsYouShowsNoAsk();
    assert.equal((await pillOf("ola")).label, "Accepted");
    assert.deepEqual([(await pageOf("ola")).outcome.group.state, world.mail.length], ["accepted", 0]);
  });

  test("Decline, as the card makes it: the place given back, the seat ended and the ask closed in ONE write, and Needs you shows it no more", async () => {
    const id = await askedAndTested();
    const { got, log } = await pressed(await pressOnCard("decline"));
    assert.equal(got.status, 200, JSON.stringify(got.body));
    const one = log.find((wrote) => wrote.includes(`courseRequests/${id}`));
    assert.ok(one && one.includes(`courseEnrolments/${SPRING}__ola`) && one.includes(appPath("ola")), JSON.stringify(log));
    assert.deepEqual([world.db.read(`courseRequests/${id}`).status, seatOf("ola").status, world.db.read(appPath("ola")).reply.answer], ["withdrawn", "withdrawn", "cannot"]);
    await needsYouShowsNoAsk();
    assert.equal(world.mail.length, 0, "nobody emailed");
  });
});

describe("10b. the lead's decision and the person's own press at the same moment end in one true state", () => {
  const MOVE = (id) => () => decide("tess", { action: "move", requestId: id, groupId: G.wed });
  const BACK = (id) => () => decide("tess", { action: "write-back", requestId: id, words: "Both are full, sorry." });
  const LOCK = `courseNudges/publishing__${SPRING}`;
  const moved = ["ola@example.com", "You’re now in Group Wed"];
  const wroteBack = () => ["ola@example.com", `Your group for ${world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].name}`];
  const notOpen = [409, A.DECIDE_REFUSAL.notOpen];
  const course = () => world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].name;

  /** Where everything stands afterwards: the seat, the ask, the place, and who was emailed what. */
  const standing = (id) => ({
    seat: [seatOf("ola").status, seatOf("ola").groupId, seatOf("ola").groupAcceptedGroupId ?? null],
    ask: world.db.read(`courseRequests/${id}`).status,
    reply: world.db.read(appPath("ola")).reply.answer,
    mail: world.mail.map((mail) => [mail.to, mail.subject]),
  });

  test("Accept and Move: whichever lands first stands; the other changes nothing", async () => {
    // Move lands first (Accept had read and not committed): moved and settled for Group Wed, as asked; Accept re-reads, finds it settled, writes nothing.
    let id = await askedAndTested();
    let run = await pressed(await pressOnCard("accept"), { path: `courseRequests/${id}`, meanwhile: MOVE(id) });
    assert.deepEqual([run.other.status, run.other.body], [200, { ok: true, emailed: "sent" }]);
    assert.deepEqual([run.got.status, run.got.body], [200, { ok: true, changed: false }]);
    assert.deepEqual(standing(id), { seat: ["active", G.wed, G.wed], ask: "approved", reply: "coming", mail: [moved] });
    assert.equal((await pageOf("ola")).outcome.group.settledBy, "moving", "her page shows the move");
    await needsYouShowsNoAsk();

    // Accept lands first (Move had read inside its own transaction): accepted in Group Mon, the ask withdrawn by her; Move is refused, nobody emailed.
    id = await askedAndTested();
    run = await pressed(MOVE(id), { path: `courseRequests/${id}`, meanwhile: await pressOnCard("accept") });
    assert.deepEqual([run.other.status, run.other.body], [200, { ok: true, changed: true }]);
    assert.deepEqual([run.got.status, run.got.body.error], notOpen);
    assert.deepEqual(standing(id), { seat: ["active", G.mon, G.mon], ask: "withdrawn", reply: "coming", mail: [] });
    assert.equal(world.db.read(LOCK), undefined, "the run is given back");
    await needsYouShowsNoAsk();
  });

  test("Decline and Move: whichever lands first stands; while Move holds the run, Decline writes nothing", async () => {
    // Move lands first: Decline re-reads, finds them in a group they accepted by the move, and is refused in the sentence that names the course page's leave.
    let id = await askedAndTested();
    let run = await pressed(await pressOnCard("decline"), { path: `courseRequests/${id}`, meanwhile: MOVE(id) });
    assert.equal(run.other.status, 200);
    assert.deepEqual([run.got.status, run.got.body.error, run.got.body.leaveHref], [409, run.got.body.error, `/learn/${encodeURIComponent(SPRING)}/leave`]);
    assert.match(run.got.body.error, new RegExp(`^You’re already in a group on ${course()}\\.`));
    assert.deepEqual(standing(id), { seat: ["active", G.wed, G.wed], ask: "approved", reply: "coming", mail: [moved] });
    await needsYouShowsNoAsk();

    // Decline pressed while Move holds the run (Move had read inside its own transaction): refused, nothing written; the move stands.
    id = await askedAndTested();
    run = await pressed(MOVE(id), { path: `courseRequests/${id}`, meanwhile: await pressOnCard("decline") });
    assert.deepEqual([run.other.status, run.other.body.error], [409, "We could not record that. Try again in a moment."]);
    assert.equal(run.got.status, 200);
    assert.deepEqual(standing(id), { seat: ["active", G.wed, G.wed], ask: "approved", reply: "coming", mail: [moved] });

    // Decline lands before Move holds the run: the place given back and the ask withdrawn; Move is refused, nobody emailed.
    id = await askedAndTested();
    run = await pressed(MOVE(id), { path: LOCK, meanwhile: await pressOnCard("decline") });
    assert.equal(run.other.status, 200);
    assert.deepEqual([run.got.status, run.got.body.error], [409, "Something changed while you were looking. Check the page, then press again."]);
    assert.deepEqual(standing(id), { seat: ["withdrawn", G.mon, null], ask: "withdrawn", reply: "cannot", mail: [] });
    assert.equal(world.db.read(LOCK), undefined, "the run is given back");
    await needsYouShowsNoAsk();
  });

  test("Accept or Decline and Write back: the lead's write landing first leaves the person's press to go on; theirs landing first refuses Write back", async () => {
    for (const which of ["accept", "decline"]) {
      // Write back lands first: the ask declined and its one email sent; the person's press re-reads and goes on, the ask staying declined.
      let id = await askedAndTested();
      let run = await pressed(await pressOnCard(which), { path: `courseRequests/${id}`, meanwhile: BACK(id) });
      assert.deepEqual([run.other.status, run.other.body], [200, { ok: true, emailed: "sent" }]);
      assert.equal(run.got.status, 200, which);
      assert.deepEqual(standing(id), {
        seat: which === "accept" ? ["active", G.mon, G.mon] : ["withdrawn", G.mon, null],
        ask: "declined",
        reply: which === "accept" ? "coming" : "cannot",
        mail: [wroteBack()],
      });
      await needsYouShowsNoAsk();

      // The person's press lands first: the ask withdrawn by them; Write back is refused and emails nobody.
      id = await askedAndTested();
      run = await pressed(BACK(id), { path: `courseRequests/${id}`, meanwhile: await pressOnCard(which) });
      assert.equal(run.other.status, 200, which);
      assert.deepEqual([run.got.status, run.got.body.error], notOpen);
      assert.deepEqual(standing(id), {
        seat: which === "accept" ? ["active", G.mon, G.mon] : ["withdrawn", G.mon, null],
        ask: "withdrawn",
        reply: which === "accept" ? "coming" : "cannot",
        mail: [],
      });
      await needsYouShowsNoAsk();
    }
  });
});

// ---------------------------------------------------------------------------
// 11. A move to the group asked for, from week 2 on, tells the group joined once
// ---------------------------------------------------------------------------

describe("11. a move to the group somebody asked for, from week 2 on", () => {
  test("tells the new group's facilitators once, in the People tab's move's words, and the old group's nothing; a second press sends nothing more", async () => {
    try {
      // Thu 18 Feb: both groups have met in week 1, so the move is from week 2. Lloyd facilitates Wednesdays, Claudia Mondays.
      mock.timers.setTime(at("2027-02-18T10:00:00Z").getTime());
      fresh();
      world.db.poke(`courseGroups/${G.wed}`, { facilitatorUids: ["lloyd"] });
      assert.equal((await ask()).status, 200);
      const [stored] = asks();
      await tested();
      world.mail.length = 0;
      const got = await decide("tess", { action: "move", requestId: stored.id, groupId: G.wed });
      assert.deepEqual([got.status, got.body.emailed], [200, "sent"]);
      assert.deepEqual(
        world.mail.map((mail) => [mail.to, mail.subject]),
        [
          ["ola@example.com", "You’re now in Group Wed"],
          [CAST.lloyd.email, "Ola joins Group Wed from week 2"],
        ],
      );
      assert.match(textOf(world.mail[1]), /Ola is moving to Group Wed from week 2, starting Wed 24 Feb\./);
      assert.equal(world.mail.filter((mail) => mail.to === CAST.claudia.email).length, 0, "the old group's facilitator is told nothing");
      // A second press of Move: the ask is settled, so it is refused, and nothing more goes.
      const again = await decide("tess", { action: "move", requestId: stored.id, groupId: G.wed });
      assert.deepEqual([again.status, again.body.error], [409, A.DECIDE_REFUSAL.notOpen]);
      assert.equal(world.mail.length, 2);
      // Send groups reads this claim and announces Ola to Lloyd no more.
      const marker = world.db.paths().filter((path) => path.startsWith("courseNudges/") && path.includes("lloyd") && path.includes("ola"));
      assert.equal(marker.length, 1, JSON.stringify(world.db.paths().filter((path) => path.startsWith("courseNudges/"))));
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });
});

// ---------------------------------------------------------------------------
// 12. After a move to the group asked for, from week 2 on: who of each group is shown them, and the group joined told
//     whatever became of the person's own email
// ---------------------------------------------------------------------------

describe("12. a week-2 move to the group somebody asked for, as each group's register and the group joined read it", () => {
  const register = loadTs(join("lib", "courses", "registerAccess.ts"));
  const enrolments = loadTs(join("lib", "firestore", "courseEnrolments.ts"));
  const settledLib = loadTs(join("lib", "courses", "settledOutOf.ts"));
  const seatDoc = async (uid) => (await enrolments).normalizeCourseEnrolment(`${SPRING}__${uid}`, seatOf(uid));
  const rowsOf = async (groupId, week, staff) =>
    (await (await register).loadRegisterMembers(world.db, SPRING, groupId, { isAdmin: false, staff }, week)).members.map((member) => member.uid);

  /** Thu 18 Feb: both groups met in week 1; Ola, asked in Group Mon, is moved to Group Wed from week 2 and settled there. */
  async function settled({ email, fate } = {}) {
    mock.timers.setTime(at("2027-02-18T10:00:00Z").getTime());
    fresh();
    // What becomes of each email from here on (a fresh world forgets any set before it).
    if (fate) world.mailFate = fate;
    world.db.poke(`courseGroups/${G.wed}`, { facilitatorUids: ["lloyd"] });
    if (email !== undefined) world.db.poke("users/ola", { email });
    assert.equal((await ask()).status, 200);
    const [stored] = asks();
    await tested();
    world.mail.length = 0;
    return decide("tess", { action: "move", requestId: stored.id, groupId: G.wed });
  }

  test("the group left's facilitators see no row for the week Ola was in it; the lead does; the group joined's see Ola from week 2", async () => {
    try {
      const got = await settled();
      assert.deepEqual([got.status, got.body.emailed], [200, "sent"]);
      assert.ok(!(await rowsOf(G.mon, 1, false)).includes("ola"), "Group Mon's facilitators were shown somebody never named to them");
      assert.ok((await rowsOf(G.mon, 1, true)).includes("ola"), "the lead lost a row");
      assert.ok((await rowsOf(G.wed, 2, false)).includes("ola"), "Group Wed's facilitators cannot see who joined them");
      // The group the move took them out of, told from the ask: the one group they were never named in.
      const out = await (await settledLib).settledOutOfByAsk(world.db, [await seatDoc("ola")]);
      assert.deepEqual([...out], [["ola", G.mon]]);
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });

  test("with no address on Ola's account, the group joined is still told, once", async () => {
    try {
      const got = await settled({ email: "" });
      assert.deepEqual([got.status, got.body.emailed], [200, "no-address"]);
      assert.deepEqual(world.mail.map((mail) => [mail.to, mail.subject]), [[CAST.lloyd.email, "Ola joins Group Wed from week 2"]]);
    } finally {
      mock.timers.setTime(NOW.getTime());
    }
  });

  test("when Ola's own email fails, the group joined is still told, once; moved on in the seconds since, it is told nothing", async () => {
    try {
      const got = await settled({ fate: (args) => (args.to === "ola@example.com" ? "fail" : "sent") });
      assert.deepEqual([got.status, got.body.emailed], [200, "failed"]);
      assert.deepEqual(world.mail.filter((mail) => mail.to !== "ola@example.com").map((mail) => [mail.to, mail.subject]), [[CAST.lloyd.email, "Ola joins Group Wed from week 2"]]);
      // The same, with somebody moving Ola on (the People tab, back to Group Mon) while the email was going.
      const again = await settled({
        fate: (args) => {
          if (args.to !== "ola@example.com") return "sent";
          world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupId: G.mon, toldGroupId: G.mon });
          return "fail";
        },
      });
      assert.deepEqual([again.status, again.body.emailed], [200, "failed"]);
      assert.deepEqual(world.mail.filter((mail) => mail.to !== "ola@example.com").map((mail) => mail.to), [], "Group Wed was told of somebody no longer in it");
    } finally {
      world.mailFate = null;
      mock.timers.setTime(NOW.getTime());
    }
  });

  test("an acceptance of their own is no move's: nobody is settled out of a group", async () => {
    fresh();
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupAcceptedAt: at("2027-01-20T10:00:00Z"), groupAcceptedGroupId: G.mon });
    const out = await (await settledLib).settledOutOfByAsk(world.db, [await seatDoc("ola")]);
    assert.equal(out.size, 0);
  });
});

// ---------------------------------------------------------------------------
// 13. The tree: whatever ends a seat or moves it closes an ask in its own write
// ---------------------------------------------------------------------------

/**
 * EVERY FILE THAT ENDS A SEAT OR MOVES A SEAT BETWEEN GROUPS, found by what
 * its code does: it names the seats' collection and writes, and writes an
 * ended status (`withdrawn`, `removed`, `completed`) or the fields beside a
 * place's group (`toldGroupId`, `groupsByWeek`); or it calls the one writer
 * of a move (`moveFromWeek`). Since an ask is open only while it is stored as
 * waiting (`groupAskIsOpen` asks no instant), each either CLOSES the ask in
 * its own write (`closeOwnAsk`, after `openAskBeforeStaffMove`,
 * `openOwnAskIn` or `waitingAsksIn` read it in the same transaction),
 * DECIDES it there (approved or declined), or says why it can hold none.
 */
const SEAT_ENDERS = {
  "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts": {
    closes: true,
    why: "taking somebody off, and \"they’ve left\" recorded by staff, end the seat: every ask of theirs still waiting closes in the same write, withdrawn by whoever pressed",
  },
  "lib/courses/leaveRun.ts": {
    closes: true,
    why: "their own leave ends the seat: every ask of theirs still waiting closes in that write, withdrawn by them",
  },
  "app/api/courses/runs/[runId]/allocate/route.ts": {
    closes: true,
    why: "a move of a told seat on the board closes its open ask, and putting back somebody who left closes any ask still waiting, each in the placement's own write, by whoever placed them",
  },
  "lib/courses/staffMove/save.ts": {
    closes: true,
    why: "a move on the People tab (and an ordinary request approved) closes the open ask in the move's own write, by whoever moved them",
  },
  "lib/courses/staffMove/board.ts": {
    closes: true,
    why: "a move on the allocation board once term has begun closes the open ask in the move's own write, by whoever moved them",
  },
  "lib/applications/intakes/apply/replyStore.ts": {
    closes: true,
    why: "declining the place ends the seat and closes their open ask in the same write, by them",
  },
  "lib/applications/intakes/decide/groupAsks.ts": {
    decides: true,
    why: "the lead's Move and Write back decide the ask itself, approved or declined, in their own transaction",
  },
  "lib/applications/intakes/apply/groupAskStore.ts": {
    why: "the home of the closing write itself (`closeOwnAsk`); the only seat it writes is a first seat (`writeOfferSeat`, a create), born in the group the offer named, which no ask can be about before it exists",
  },
  "lib/courses/moveFromWeek.ts": {
    why: "the one writer of a move's group and its record, called only by movers listed here that close or decide the ask in the same transaction (checked below)",
  },
  "app/api/courses/runs/[runId]/allocation/publish/route.ts": {
    why: "Send groups tells and asks seats; it ends none and moves none (\"You’ve moved\" tells a seat again where it already is, and the question it asked stays open)",
  },
  "app/api/courses/runs/[runId]/enrol/route.ts": {
    why: "a seat somebody took for themselves on an open run, changing its session: Send groups never asks such a seat to accept a group",
  },
  "app/api/courses/runs/[runId]/enrolments/[uid]/reinstate/route.ts": {
    why: "puts back only a seat its owner took for themselves on an open run and left, which Send groups never asks to accept a group",
  },
  "lib/applications/intakes/byHand/add.ts": {
    why: "a place given by hand writes a first seat (`writeFirstPlacement`, a create), which no ask can be about before it exists",
  },
  "lib/courses/groupFacilitators.ts": {
    why: "a facilitator's own row (never a learner's seat, which is all an ask is made from), or a learner's seat in no group placed in the group they facilitate: a seat in no group is never asked",
  },
  "lib/applications/intakes/decide/withdraw.ts": {
    why: "the status it writes is the offer's row on the run's list, never a seat's, and it refuses anybody seated (`SEATED_NO_WITHDRAW`)",
  },
  "lib/courses/excused/decide.ts": {
    why: "the status it writes is a week's excusal on a register, never a seat's",
  },
  "lib/courses/moveRequest/decide.ts": {
    why: "the status it writes is an ordinary move request's own; approving one moves the seat through staffMove/save.ts, which closes",
  },
  "lib/courses/visitRequest/decide.ts": {
    why: "the status it writes is a visit request's own; a one-week visit moves no seat between groups",
  },
  "lib/firestore/courseDeletion.ts": {
    why: "a course's destroy, never called to tidy up: its `withdrawn` is an admission application's, and the run's requests go with the run",
  },
};

const NAMES_SEATS = /["'`]courseEnrolments["'`]/;
const WRITES_ANYTHING = /\.update\(|\b(?:tx|writer|batch|transaction)\.(?:set|create)\(/;
const ENDS_A_SEAT = /\bstatus\s*:\s*"(?:withdrawn|removed|completed)"/;
const BESIDE_A_GROUP = /\b(?:toldGroupId|groupsByWeek)(?:\s*:|\s*=(?!=))/;
const CALLS_THE_MOVER = /(?<!function\s)\bmoveFromWeek(?:<[^>()]*>)?\(/;
const READS_THE_ASK = /\b(?:openAskBeforeStaffMove|openOwnAskIn|waitingAsksIn)\(/;
const CLOSES_THE_ASK = /(?<!function\s)\bcloseOwnAsk\(/;
const DECIDES_THE_ASK = [/\bstatus\s*:\s*"approved"/, /\bstatus\s*:\s*"declined"/, /\bwithMemberEvent\(/];

/** What is wrong with these files against the registry, as sentences; none when every writer is held. */
function seatEnderProblems(files, registry) {
  const problems = [];
  const found = files
    .filter(([, code]) => (NAMES_SEATS.test(code) && WRITES_ANYTHING.test(code) && (ENDS_A_SEAT.test(code) || BESIDE_A_GROUP.test(code))) || CALLS_THE_MOVER.test(code))
    .map(([file]) => file)
    .sort();
  for (const file of found) if (!registry[file]) problems.push(`${file} ends or moves a seat and is not listed: close the ask in its write, or say why it holds none`);
  for (const file of Object.keys(registry)) if (!found.includes(file)) problems.push(`${file} is listed but ends or moves no seat now: take it off`);
  const code = new Map(files);
  for (const [file, entry] of Object.entries(registry)) {
    const text = code.get(file);
    if (text === undefined) continue;
    if (entry.why.length < 40) problems.push(`${file} needs its reason written down`);
    if (entry.closes && !(READS_THE_ASK.test(text) && CLOSES_THE_ASK.test(text))) problems.push(`${file} is listed as closing an ask, and reads or closes none in its write`);
    if (entry.decides && !DECIDES_THE_ASK.every((pattern) => pattern.test(text))) problems.push(`${file} is listed as deciding an ask, and decides none`);
    // A mover that only calls the move writer is held by what it does with the ask, never by the writer's own entry.
    if (CALLS_THE_MOVER.test(text) && !entry.closes && !entry.decides) problems.push(`${file} moves a seat and neither closes nor decides an ask`);
  }
  return problems;
}

describe("13. the tree: whatever ends a seat or moves it closes an ask in its own write", () => {
  const files = [...walkSource(SRC)].map((file) => [relative(SRC, file).split(sep).join("/"), stripSource(readFileSync(file, "utf8"), { keepStrings: true })]);

  test("every writer that ends a seat or moves one between groups closes or decides an ask, or says why it holds none", () => {
    assert.deepEqual(seatEnderProblems(files, SEAT_ENDERS), []);
  });

  test("red: a new ender, a closer that stops closing and a mover that stops deciding are each caught", () => {
    const ender = 'tx.update(db.collection("courseEnrolments").doc(id), { status: "removed" });';
    assert.deepEqual(seatEnderProblems([...files, ["lib/courses/somebodyNew.ts", ender]], SEAT_ENDERS), [
      "lib/courses/somebodyNew.ts ends or moves a seat and is not listed: close the ask in its write, or say why it holds none",
    ]);
    const remove = "app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts";
    const stopped = files.map(([file, text]) => [file, file === remove ? text.replace(/\bcloseOwnAsk\(/g, "forgetAsk(") : text]);
    assert.deepEqual(seatEnderProblems(stopped, SEAT_ENDERS), [`${remove} is listed as closing an ask, and reads or closes none in its write`]);
    const decider = "lib/applications/intakes/decide/groupAsks.ts";
    const undecided = files.map(([file, text]) => [file, file === decider ? text.replace(/\bstatus\s*:\s*"declined"/g, 'status: "waiting"') : text]);
    assert.deepEqual(seatEnderProblems(undecided, SEAT_ENDERS), [`${decider} is listed as deciding an ask, and decides none`]);
    const gone = Object.fromEntries(Object.entries(SEAT_ENDERS).filter(([file]) => file !== remove));
    assert.ok(seatEnderProblems(files, gone).some((line) => line.startsWith(`${remove} ends or moves a seat and is not listed`)));
  });
});
