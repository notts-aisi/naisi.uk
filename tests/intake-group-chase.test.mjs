/**
 * CHASING A GROUP ANSWER (run via `npm test`).
 *
 * Somebody Send groups asked to accept their group who has not answered
 * keeps their place, is flagged on the intake's Offers view, goes under
 * Needs you once their day to answer by has passed, can be reminded by hand
 * (the group email again with the approved line above it, at most three),
 * and is counted by "Remind everyone who hasn't answered" beside the people
 * who have not answered about their place. Run for real against an in-memory
 * world of a spring intake, with the mail door recording and sending
 * nothing. Held here:
 *
 * 1. THE WAITING FACT, every case: asked; an ask open; answered; given back;
 *    ended; by hand; an invitation; untold; told with no question; left; a
 *    facilitator's seat; no seat.
 * 2. THE FLAG on the row: "Accepted" over "Place kept"; "Emailed, no answer"
 *    with "{n} days past the day to answer" above the group's line once the
 *    day has gone.
 * 3. REMIND, through the route, as the lead and as an admin; every other
 *    reader refused with nothing written; the claim (two presses, one email;
 *    an email that did not go is not counted; the fourth refused); the seat
 *    untouched, so an ask made after it is open; asked again at the send; a
 *    record per telling; every refusal, a seat moved since it was told among
 *    them; and "Send me a test", which reaches the presser alone and lets
 *    Remind go.
 * 4. NEEDS YOU: the lines, the dialog, drawn.
 * 5. REMIND EVERYONE at 24, 48 and 72 hours over place answers and group
 *    answers: the counts, the two lines, who is left out and why; the press
 *    sends each their own email once; an untested group email leaves the
 *    group answers out and reminds the rest, never refusing the press.
 * 6. THE RECORD goes with the account; AUTUMN's combined form answers as today.
 * 7. THE SOURCE: one facts builder for the press and the reminder.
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
import { stripSource } from "./lib/stripSource.mjs";
import { GROUPS_OUT, INTAKE, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { AGI, CAST, ROUND, RUN, groupDoc, makeWorld, runDoc } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const KEY = "__intakeGroupChase";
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
    `export async function assertNotImpersonating() { return ${HANDLE}.viewAs ? globalThis.__intakeGroupChaseNR.json({ error: "view-as" }, { status: 403 }) : null; }\n` +
      `export async function getImpersonator() { return ${HANDLE}.viewAs ? { actorUid: 'zach', actorName: 'Zach' } : null; }\n` +
      "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
  ],
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__intakeGroupChaseHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
  // The dialog, drawn where it stands so its words can be read (the kit's own opens in a layer of its own).
  ["@/components/ui/Modal", `export default ({ ariaLabel, onClose, children }) => ${HANDLE}.createElement('section', { 'data-dialog': ariaLabel }, typeof children === 'function' ? children(() => onClose()) : children);`],
  KEPT_STAND_IN,
]);
const { world, reset, loadTs, call, formRoute, everything } = made;
world.createElement = createElement;

const R = {
  remind: await formRoute("programmes", "[programmeId]", "decide", "remind"),
  everyone: await formRoute("programmes", "[programmeId]", "decide", "remind-everyone"),
  ask: await formRoute("intakes", "[intakeId]", "application", "group", "ask"),
};
{
  world.user = null;
  const probe = await R.remind.POST(new Request("https://naisi.invalid/api", { method: "POST", body: "{}" }), { params: Promise.resolve({ roundId: TERM, programmeId: INTAKE }) }).catch(() => null);
  globalThis.__intakeGroupChaseNR = probe?.constructor;
}
const lib = (...parts) => loadTs(join("lib", ...parts));
const waiting = await lib("applications", "intakes", "decide", "groupWaiting.ts");
const W = await lib("applications", "intakes", "decide", "groupChaseWords.ts");
const groupRemind = await lib("applications", "intakes", "decide", "groupRemind.ts");
const chaseWords = await lib("applications", "intakes", "decide", "chaseWords.ts");
const decideWords = await lib("applications", "intakes", "decide", "words.ts");
const remindLib = await lib("applications", "intakes", "decide", "remind.ts");
const offersLib = await lib("applications", "intakes", "decide", "offers.ts");
const storeLib = await lib("applications", "intakes", "decide", "store.ts");
const sendLib = await lib("applications", "intakes", "decide", "sendOne.ts");
const testLib = await lib("applications", "intakes", "decide", "outcomeTest.ts");
const askStore = await lib("applications", "intakes", "apply", "groupAskStore.ts");
const plan = await lib("courses", "allocationPublish.ts");
const records = await lib("firestore", "groupReminders.ts");
const accountDeletion = await lib("firestore", "accountDeletion.ts");
const { default: OffersNeedsYou } = await loadTs(join("features", "applications", "intakeReview", "OffersNeedsYou.tsx"));
const { default: GroupChaseDialog } = await loadTs(join("features", "applications", "intakeReview", "GroupChaseDialog.tsx"));
const { default: RemindEveryoneDialog } = await loadTs(join("features", "applications", "intakeReview", "RemindEveryoneDialog.tsx"));

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const PEOPLE = { ola: "Ola Hart", pip: "Pip Rowe", quin: "Quin Lake", rue: "Rue Park", sol: "Sol Grey", tam: "Tam Fox", uma: "Uma Reid" };
for (const [uid, name] of Object.entries(PEOPLE)) CAST[uid] ??= session(uid, "member", false, name);

/** Sat 13 Feb 2027: two days past the day to answer by. */
const NOW = new Date("2027-02-13T10:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const SPRING = RUN.agiSpring;
const G = { mon: "agi-spring-mon__grp00291", wed: "agi-spring-wed__grp00292" };
const DECIDE = { roundId: TERM, programmeId: INTAKE };
const ASK = { roundId: TERM, intakeId: INTAKE };
const REPLY_BY = "2027-02-11";
const TOLD = new Date("2027-01-21T10:00:00Z");
const at = (iso) => new Date(iso);
const HOUR = 3_600_000;
const slot = (weekday, startTimeLocal, location) => ({ weekday, startTimeLocal, durationMinutes: 120, location, meetingUrl: null, notes: "" });

const RESULT = { outcome: "accept", sentAt: at("2026-12-02T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: GROUPS_OUT };
const APPS = {
  offer: () => ({ via: "form", result: { ...RESULT }, reply: { answer: "coming", at: at("2026-12-03T10:00:00Z"), reason: "" } }),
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
  answers: { [OWN_A]: { explain: "something" } },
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
  allocatedEmailAt: TOLD,
  toldGroupId: groupId,
  ...(asked ? { groupReplyBy: REPLY_BY } : {}),
  ...over,
});
const row = (uid) => ({ runId: SPRING, courseId: "c", uid, displayName: PEOPLE[uid], status: "accepted", fromForm: { roundId: TERM, programmeId: INTAKE }, createdAt: TOLD, updatedAt: TOLD });

function testedSettings() {
  const emailTests = {};
  for (const kind of decideWords.OUTCOME_EMAIL_KINDS) emailTests[kind] = { byUid: "zach", at: at("2027-01-01T10:00:00Z"), wording: testLib.outcomeWordingFingerprint(kind, { outcomeWording: {} }) };
  return { termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests, outcomeWording: {}, questionsLockedAt: null, offerReplyBy: "2027-01-22" };
}

/**
 * Two groups at Jubilee. Ola (an offer, said yes) is asked about Mondays, two days past the day to answer by. Pip (by hand) and
 * Quin (an invitation) were told with no question. The publish test of the group email is current.
 */
function seed({ people = { ola: "offer", pip: "hand", quin: "invitation" }, over = {} } = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[settingsPath(INTAKE)] = testedSettings();
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", groupsGoOutOn: GROUPS_OUT, applicationCounts: { accepted: 4, withdrawn: 0 } });
  base[`courseGroups/${G.mon}`] = groupDoc({ runId: SPRING, name: "Group Mon", session: slot(1, "18:00", "Room 1"), campus: "jubilee", facilitatorUids: ["claudia"], capacity: null, memberCount: 3 });
  base[`courseGroups/${G.wed}`] = groupDoc({ runId: SPRING, name: "Group Wed", session: slot(3, "18:00", "Room 2"), campus: "jubilee", facilitatorUids: [], capacity: null, memberCount: 0 });
  base[`courseNudges/publishtest__${SPRING}`] = { kind: "allocation-test", runId: SPRING, byUid: "tess", at: TOLD, wording: "w", answerWording: plan.groupAnswerFingerprint() };
  for (const [uid, how] of Object.entries(people)) {
    base[`users/${uid}`] = userDoc(CAST[uid]);
    base[appPath(uid)] = intakeApp(uid, how);
    base[`courseApplications/${SPRING}__${uid}`] = row(uid);
    base[`courseEnrolments/${SPRING}__${uid}`] = toldSeat(uid, G.mon, { asked: how === "offer" });
  }
  return { ...base, ...over };
}
const fresh = (options) => {
  globalThis.__intakeGroupChaseHits?.clear();
  return reset(seed(options), { now: () => new Date() });
};
const seatOf = (uid) => world.db.read(`courseEnrolments/${SPRING}__${uid}`);
const recordPath = (uid, told = TOLD) => `courseNudges/${records.groupReminderId(SPRING, uid, told)}`;
const remind = (who, uid = "ola", options = {}) => call(who, R.remind.POST, DECIDE, { body: { uid, about: "group" }, ...options });
const remindAt = (who, now, uid = "ola") => groupRemind.remindGroupAnswer(world.db, made.sessionOf(who), TERM, INTAKE, uid, now);
/** "Send me a test" in the group Remind's dialog. */
const remindTest = (who, uid = "ola", options = {}) => call(who, R.remind.POST, DECIDE, { body: { uid, about: "group", test: true }, ...options });
const testRecord = () => world.db.read(`courseNudges/publishtest__${SPRING}`);
const offersAs = async (who = "tess", now = NOW) => {
  const outcome = await offersLib.loadOffersView(world.db, made.sessionOf(who), TERM, INTAKE, now);
  assert.equal(outcome.status, "ok");
  return outcome.view;
};
const rowOf = async (uid, now) => (await offersAs("tess", now)).rows.find((each) => each.uid === uid);
const textOf = (mail) => renderToStaticMarkup(mail.react).replace(/<br \/>/g, "\n").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const markup = (node) => renderToStaticMarkup(node).replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const intakeName = () => world.db.read(`admissionRounds/${TERM}`).programmes[INTAKE].name;

// ---------------------------------------------------------------------------
// 1. The waiting fact
// ---------------------------------------------------------------------------

describe("1. the waiting fact: asked by Send groups, not answered, the place held, and no ask open", () => {
  const app = (how, over = {}) => ({ ...intakeApp("ola", how), ...over });
  const seat = (over = {}) => ({ role: "learner", status: "active", groupId: G.mon, groupReplyBy: REPLY_BY, groupAcceptedAt: undefined, told: true, ...over });
  const cases = [
    ["asked, no ask open", app("offer"), seat(), false, true],
    ["asked, an ask open", app("offer"), seat(), true, false],
    ["accepted their group", app("offer"), seat({ groupAcceptedAt: TOLD }), false, false],
    ["gave the place back", app("offer", { reply: { answer: "cannot", at: TOLD, reason: "" } }), seat(), false, false],
    ["their place ended by staff", app("offer", { placeEnded: { how: "taken-off", at: TOLD, byUid: "tess" } }), seat(), false, false],
    ["a place given by hand", app("hand"), seat(), false, false],
    ["an invitation", app("invitation"), seat(), false, false],
    ["an offer not answered yet", app("offer", { reply: null }), seat(), false, false],
    ["a seat nobody has told", app("offer"), seat({ told: false }), false, false],
    ["told with no question", app("offer"), seat({ groupReplyBy: undefined }), false, false],
    ["a seat they left", app("offer"), seat({ status: "withdrawn" }), false, false],
    ["a facilitator's own seat", app("offer"), seat({ role: "facilitator" }), false, false],
    ["in no group", app("offer"), seat({ groupId: null }), false, false],
    ["no seat", app("offer"), null, false, false],
    ["no application", null, seat(), false, false],
  ];
  for (const [what, application, answerSeat, askOpen, expected] of cases) {
    test(what, () => assert.equal(waiting.waitsForGroupAnswer(application, answerSeat, askOpen), expected));
  }

  test("Needs you's question: past the day, or three reminders whether or not; nothing before", () => {
    assert.deepEqual(waiting.groupNeedsYouWhy(REPLY_BY, 0, "2027-02-13"), { kind: "past-due", daysPast: 2 });
    assert.deepEqual(waiting.groupNeedsYouWhy(REPLY_BY, 3, "2027-02-10"), { kind: "most-reminded", daysPast: null });
    assert.equal(waiting.groupNeedsYouWhy(REPLY_BY, 2, "2027-02-11"), null, "the day itself is not past");
  });

  test("which answer a press of Remind chases: the offer as before, the group email on asking, anything else refused", () => {
    assert.equal(waiting.remindAbout({ uid: "ola" }), "offer");
    assert.equal(waiting.remindAbout({ uid: "ola", about: "group" }), "group");
    assert.equal(waiting.remindAbout({ uid: "ola", about: "offer" }), null);
    assert.equal(waiting.remindAbout({ uid: "ola", about: 1 }), null);
    // "Send me a test" in a group Remind's dialog: only beside the group's `about`, and only `true`.
    assert.equal(waiting.remindAbout({ uid: "ola", about: "group", test: true }), "group-test");
    assert.equal(waiting.remindAbout({ uid: "ola", test: true }), null);
    assert.equal(waiting.remindAbout({ uid: "ola", about: "group", test: false }), null);
    assert.equal(waiting.remindAbout({ uid: "ola", about: "group", test: "yes" }), null);
  });
});

// ---------------------------------------------------------------------------
// 2. The flag
// ---------------------------------------------------------------------------

describe("2. the flag on the Offers view", () => {
  test("Place reads Accepted over \"Place kept\"; Group reads Emailed, no answer with \"{n} days past the day to answer\" above the group's line once the day has gone", async () => {
    fresh();
    const ola = await rowOf("ola");
    assert.deepEqual([ola.pills.place.label, ola.pills.place.line, ola.pills.place.tone], ["Accepted", "Place kept", "success"]);
    assert.deepEqual(
      [ola.pills.group.label, ola.pills.group.tone, ola.pills.group.lead, ola.pills.group.line, ola.pills.group.sub],
      ["Emailed, no answer", "warning", "2 days past the day to answer", "Group Mon, Mondays 6pm", "Jubilee"],
    );
    const dayAfter = await rowOf("ola", at("2027-02-12T10:00:00Z"));
    assert.equal(dayAfter.pills.group.lead, "1 day past the day to answer");
    const onTheDay = await rowOf("ola", at("2027-02-11T10:00:00Z"));
    assert.deepEqual([onTheDay.pills.place.line, onTheDay.pills.group.lead ?? null], ["Place kept", null], "the day itself: kept, and no line of days");
    // Told with no question: no flag.
    for (const uid of ["pip", "quin"]) {
      const other = await rowOf(uid);
      assert.deepEqual([other.pills.place.line ?? null, other.pills.group.label, other.pills.group.lead ?? null], [null, "Accepted", null], uid);
    }
  });

  test("with an ask open, the ask's pill and no flag; after accepting, green with no flag", async () => {
    fresh();
    assert.equal((await call("ola", R.ask.POST, ASK, { body: { tickedGroupIds: [G.wed] } })).status, 200);
    const asking = await rowOf("ola");
    assert.deepEqual([asking.pills.place.line ?? null, asking.pills.group.label, asking.pills.group.lead ?? null], [null, "Asked to move", null]);
    fresh();
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupAcceptedAt: at("2027-02-12T10:00:00Z"), groupAcceptedGroupId: G.mon });
    const accepted = await rowOf("ola");
    assert.deepEqual([accepted.pills.place.line ?? null, accepted.pills.group.label, accepted.pills.group.lead ?? null], [null, "Accepted", null]);
  });

  test("the Offers table draws the line above strongly, above the group's line, for every reader of the pill", () => {
    const screen = readFileSync(join(SRC, "features", "applications", "intakeReview", "OffersScreen.tsx"), "utf8");
    const lead = screen.indexOf("pill.lead ?");
    assert.ok(lead > 0 && lead < screen.indexOf("pill.line ?"), "drawn above the line");
    assert.match(screen, /pill\.lead \? <span className=\{`\$\{styles\.line\} \$\{styles\.lineStrong\}`\}>/);
    const readers = [...walkSource(SRC)].filter((file) => /\bOfferPill\b/.test(readFileSync(file, "utf8"))).map((file) => file.slice(SRC.length + 1)).sort();
    assert.deepEqual(readers, ["features/applications/intakeReview/OffersScreen.tsx", "lib/applications/intakes/decide/offers.ts"]);
  });
});

// ---------------------------------------------------------------------------
// 3. Remind
// ---------------------------------------------------------------------------

describe("3. Remind one person about their group", () => {
  for (const who of ["tess", "zach"]) {
    test(`as ${who === "tess" ? "the intake's lead" : "an admin"}: the group email as it now reads, with the approved line above it and the day kept`, async () => {
      fresh();
      const got = await remind(who);
      assert.deepEqual([got.status, got.body], [200, { ok: true, emailed: true, why: null, reminders: 1 }]);
      assert.equal(world.mail.length, 1);
      const [mail] = world.mail;
      assert.deepEqual([mail.to, mail.kind, mail.subject, mail.fromName, mail.referenceId], ["ola@example.com", "group-reminder", `Your group for ${intakeName()}`, undefined, SPRING]);
      const text = textOf(mail);
      const body = text.slice(text.indexOf("A reminder: we haven’t had your answer yet. Hi Ola,"));
      assert.ok(body.startsWith("A reminder: we haven’t had your answer yet. Hi Ola, Thank you for accepting your place. This is your group: Group Mon Mondays, 6pm to 8pm Room 1, Jubilee campus First session: Mon 15 Feb Please answer by Thu 11 Feb. Accept this group I’d like a different group Decline If you ask for a different group, your place is safe while we sort it out. Declining gives your place back. NAISI"), body);
      const stored = world.db.read(recordPath("ola"));
      assert.deepEqual(
        [stored.kind, stored.termId, stored.intakeId, stored.runId, stored.uid, stored.told, stored.count, stored.byUid, stored.claimedByUid],
        ["group-remind-by-hand", TERM, INTAKE, SPRING, "ola", `t${TOLD.getTime()}`, 1, who, who],
      );
      assert.deepEqual(stored.reminders.map((each) => each.byUid), [who]);
      assert.equal(Object.keys(stored).some((key) => /mail|address|to$/i.test(key)), false, "never an address");
      assert.equal(chaseWords.remindedTold("Ola", true, null), "Ola was reminded by email.");
    });
  }

  test("the seat is untouched: its told moment and group stay, and an ask made after the Remind is open", async () => {
    fresh();
    const before = seatOf("ola");
    assert.equal((await remind("tess")).status, 200);
    assert.deepEqual(seatOf("ola"), before);
    assert.equal(seatOf("ola").allocatedEmailAt.getTime(), TOLD.getTime());
    assert.equal((await call("ola", R.ask.POST, ASK, { body: { tickedGroupIds: [G.wed] } })).status, 200);
    assert.equal((await askStore.openGroupAsksOn(world.db, SPRING, ["ola"])).has("ola"), true);
  });

  test("everybody else is refused before anything is written: a member, the person, signed out, another intake's lead, a reviewer, a facilitator, a view-as session", async () => {
    fresh();
    const before = everything();
    for (const [who, status, options] of [["pip", 404], ["ola", 404], [null, 401], ["nadia", 404], ["claudia", 404], ["lloyd", 404], ["zach", 403, { viewAs: true }]]) {
      const got = await remind(who, "ola", options ?? {});
      assert.equal(got.status, status, `${who}: ${JSON.stringify(got.body)}`);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("two presses send one email; the fourth is refused after three", async () => {
    fresh();
    assert.equal((await remindAt("tess", NOW)).value.emailed, true);
    const second = await remindAt("tess", new Date(NOW.getTime() + 60_000));
    assert.deepEqual([second.status, second.error], [409, chaseWords.JUST_REMINDED]);
    assert.equal(world.mail.length, 1);
    assert.equal((await remindAt("zach", new Date(NOW.getTime() + HOUR))).value.reminders, 2);
    assert.equal((await remindAt("tess", new Date(NOW.getTime() + 2 * HOUR))).value.reminders, 3);
    const fourth = await remindAt("tess", new Date(NOW.getTime() + 3 * HOUR));
    assert.deepEqual([fourth.status, fourth.error], [409, W.GROUP_REMINDED_THE_MOST]);
    assert.equal(world.mail.length, 3);
    assert.equal(W.GROUP_REMINDED_THE_MOST, "They have already had 3 reminders about their group, the most anybody gets.");
  });

  test("an email that did not go gives its claim back and is not counted, said in the decision panel's words", async () => {
    for (const [fate, why] of [["held", "mail is held on this copy of the site"], ["suppressed", "that address is suppressed"], ["fail", "the mail service refused it"]]) {
      fresh();
      world.mailFate = () => fate;
      const got = await remind("tess");
      assert.deepEqual([got.status, got.body], [200, { ok: true, emailed: false, why, reminders: 0 }], fate);
      const stored = world.db.read(recordPath("ola"));
      assert.deepEqual([stored.count ?? 0, "claimedAt" in stored], [0, false], fate);
      world.mailFate = null;
      assert.equal((await remind("tess")).body.emailed, true, `${fate}: pressed again, it goes`);
    }
    assert.equal(chaseWords.remindedTold("Ola", false, "that address is suppressed"), "The email did not go: that address is suppressed. It was not counted as a reminder.");
  });

  test("refused, with nothing sent: an ask open, an accepted group, a place by hand or an invitation, a stale test of the group email, no week 1", async () => {
    const tries = [
      ["an ask open", async () => assert.equal((await call("ola", R.ask.POST, ASK, { body: { tickedGroupIds: [G.wed] } })).status, 200), "ola", W.ASK_OPEN_NO_REMIND],
      ["accepted", () => world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupAcceptedAt: TOLD, groupAcceptedGroupId: G.mon }), "ola", W.NOT_WAITING_FOR_A_GROUP_ANSWER],
      ["by hand", () => null, "pip", W.NOT_WAITING_FOR_A_GROUP_ANSWER],
      ["an invitation", () => null, "quin", W.NOT_WAITING_FOR_A_GROUP_ANSWER],
      ["a stale test", () => world.db.poke(`courseNudges/publishtest__${SPRING}`, { answerWording: "an older version of the site" }), "ola", W.GROUP_EMAIL_TEST_FIRST],
      ["no test", () => world.db.poke(`courseNudges/publishtest__${SPRING}`, { answerWording: null }), "ola", W.GROUP_EMAIL_TEST_FIRST],
      // Moved on the board since they were told: still told about Group Mon, in Group Wed now.
      ["moved since told", () => world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupId: G.wed }), "ola", W.GROUP_MOVED_SINCE_TOLD],
      ["a group with no name", () => world.db.poke(`courseGroups/${G.mon}`, { name: "" }), "ola", W.GROUP_EMAIL_UNWRITTEN],
      [
        "no week 1",
        () => {
          const term = world.db.read(`admissionRounds/${TERM}`);
          world.db.poke(`admissionRounds/${TERM}`, { programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], week1: null } } });
        },
        "ola",
        W.GROUP_REMIND_WAITS_FOR_WEEK_ONE,
      ],
    ];
    for (const [what, setUp, uid, error] of tries) {
      fresh();
      await setUp();
      world.mail.length = 0;
      const got = await remind("tess", uid);
      assert.deepEqual([got.status, got.body.error], [409, error], what);
      assert.equal(world.mail.length, 0, what);
      assert.equal(world.db.read(recordPath(uid)), undefined, what);
    }
    assert.equal(W.GROUP_MOVED_SINCE_TOLD, "They were moved since they were told. Send groups tells them first.");
  });

  test("asked again at the send: an answer given between the claim and the email stops it, and the claim goes back", async () => {
    fresh();
    let first = true;
    // Ola accepts their group the moment the claim's transaction has committed, before the email goes.
    const db = new Proxy(world.db, {
      get(target, key) {
        if (key !== "runTransaction") return Reflect.get(target, key);
        return async (fn) => {
          const result = await target.runTransaction(fn);
          if (first) {
            first = false;
            target.poke(`courseEnrolments/${SPRING}__ola`, { groupAcceptedAt: NOW, groupAcceptedGroupId: G.mon });
          }
          return result;
        };
      },
    });
    const got = await groupRemind.remindGroupAnswer(db, made.sessionOf("tess"), TERM, INTAKE, "ola", NOW);
    assert.deepEqual([got.status, got.error], [409, W.NOT_WAITING_FOR_A_GROUP_ANSWER]);
    assert.equal(world.mail.length, 0);
    const stored = world.db.read(recordPath("ola"));
    assert.deepEqual([stored.count ?? 0, "claimedAt" in stored], [0, false], "claimed, then given back, never counted");
  });

  test("a record per telling: told again, the new group email has its own count of three", async () => {
    fresh();
    for (const hours of [0, 1, 2]) assert.equal((await remindAt("tess", new Date(NOW.getTime() + hours * HOUR))).value.emailed, true);
    assert.equal((await remindAt("tess", new Date(NOW.getTime() + 3 * HOUR))).error, W.GROUP_REMINDED_THE_MOST);
    const toldAgain = at("2027-02-13T13:30:00Z");
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { allocatedEmailAt: toldAgain });
    const got = await remindAt("tess", new Date(NOW.getTime() + 4 * HOUR));
    assert.deepEqual([got.ok, got.value?.emailed, got.value?.reminders], [true, true, 1]);
    assert.ok(records.groupReminderId(SPRING, "ola", toldAgain).endsWith(`__t${toldAgain.getTime()}`));
    assert.equal(world.db.read(recordPath("ola", toldAgain)).count, 1);
    assert.equal(world.db.read(recordPath("ola")).count, 3, "the earlier telling's record keeps its three");
  });

  test("Send me a test: the reminder as it would go to Ola, to the presser alone, recorded by merge as a test of the group email; then Remind goes", async () => {
    fresh();
    world.db.poke(`courseNudges/publishtest__${SPRING}`, { answerWording: "an older version of the site" });
    assert.equal((await remind("zach")).body.error, W.GROUP_EMAIL_TEST_FIRST);
    const seatBefore = seatOf("ola");
    const got = await remindTest("zach");
    assert.deepEqual([got.status, got.body], [200, { ok: true, emailed: true, why: null, reminders: 0 }]);
    assert.equal(world.mail.length, 1);
    const [mail] = world.mail;
    assert.deepEqual([mail.to, mail.kind, mail.subject], [world.db.read("users/zach").email, "course-test", `[TEST] Your group for ${intakeName()}`]);
    const text = textOf(mail);
    assert.ok(text.includes("A reminder: we haven’t had your answer yet. Hi Ola, Thank you for accepting your place. This is your group: Group Mon"), text);
    // CHANGED ON PURPOSE: who and when were Send groups' tester's and kept; a test somebody else sent no longer leaves
    // that name on the record, so the record names who sent this test and when. Send groups' own wording stays.
    const record = testRecord();
    assert.deepEqual(
      [record.answerWording, record.wording, record.byUid, record.at instanceof Date && record.at.getTime() > TOLD.getTime(), record.kind, record.runId],
      [plan.groupAnswerFingerprint(), "w", "zach", true, "allocation-test", SPRING],
    );
    assert.deepEqual(seatOf("ola"), seatBefore);
    assert.equal(world.db.read(recordPath("ola")), undefined, "a test is no reminder: nothing of Ola's record");
    const reminded = await remind("zach");
    assert.deepEqual([reminded.status, reminded.body.emailed, reminded.body.reminders], [200, true, 1]);
    assert.equal(world.mail[1].to, "ola@example.com");
  });

  test("Send me a test: a test the site held is not recorded; with no record at all, one is made with its kind and run", async () => {
    fresh();
    world.db.poke(`courseNudges/publishtest__${SPRING}`, { answerWording: "older" });
    world.mailFate = () => "held";
    const held = await remindTest("tess");
    world.mailFate = null;
    assert.deepEqual([held.status, held.body.emailed, held.body.why], [200, false, "mail is held on this copy of the site"]);
    assert.equal(testRecord().answerWording, "older");
    assert.equal(W.groupTestDidNotGo("mail is held on this copy of the site"), "The test did not go: mail is held on this copy of the site.");
    fresh();
    await world.db.collection("courseNudges").doc(`publishtest__${SPRING}`).delete();
    assert.equal((await remindTest("tess")).body.emailed, true);
    const madeHere = testRecord();
    assert.deepEqual([madeHere.kind, madeHere.runId, madeHere.answerWording, madeHere.byUid, madeHere.at instanceof Date, "wording" in madeHere], ["allocation-test", SPRING, plan.groupAnswerFingerprint(), "tess", true, false]);
    assert.equal(plan.testStandingOf(testRecord(), "w", plan.groupAnswerFingerprint()).state, "none", "no test of Send groups' own emails for a press");
  });

  test("Send me a test: everybody else is refused before anything is written, and so is somebody moved since they were told", async () => {
    fresh();
    world.db.poke(`courseNudges/publishtest__${SPRING}`, { answerWording: "older" });
    const before = everything();
    for (const [who, status, options] of [["pip", 404], ["ola", 404], [null, 401], ["nadia", 404], ["claudia", 404], ["lloyd", 404], ["zach", 403, { viewAs: true }]]) {
      const got = await remindTest(who, "ola", options ?? {});
      assert.equal(got.status, status, `${who}: ${JSON.stringify(got.body)}`);
    }
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupId: G.wed });
    const moved = await remindTest("tess");
    assert.deepEqual([moved.status, moved.body.error], [409, W.GROUP_MOVED_SINCE_TOLD]);
    assert.equal(testRecord().answerWording, "older");
    assert.equal(world.mail.length, 0);
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupId: G.mon });
    assert.equal(everything(), before);
  });

  test("a Send groups test that sends no group email keeps the earlier test of it while its words still match, and drops one of older words", async () => {
    fresh();
    await plan.recordPublishTest(world.db, SPRING, "zach", "w2");
    assert.deepEqual([testRecord().wording, testRecord().byUid, testRecord().answerWording], ["w2", "zach", plan.groupAnswerFingerprint()]);
    assert.equal((await remind("tess")).status, 200, "group Remind still goes");
    world.db.poke(`courseNudges/publishtest__${SPRING}`, { answerWording: "older" });
    await plan.recordPublishTest(world.db, SPRING, "zach", "w3");
    assert.equal("answerWording" in testRecord(), false, "a test of older words is not kept");
    await plan.recordPublishTest(world.db, SPRING, "zach", "w4", plan.groupAnswerFingerprint());
    assert.equal(testRecord().answerWording, plan.groupAnswerFingerprint());
  });

  test("the offer's own Remind is as it was: no `about` chases the offer, and an unknown one is a bad body", async () => {
    fresh();
    const offer = await call("tess", R.remind.POST, DECIDE, { body: { uid: "ola" } });
    assert.equal(offer.status, 409, "Ola's offer is answered: the offer's own refusal");
    assert.notEqual(offer.body.error, W.NOT_WAITING_FOR_A_GROUP_ANSWER);
    const bad = await call("tess", R.remind.POST, DECIDE, { body: { uid: "ola", about: "place" } });
    assert.deepEqual([bad.status, bad.body.error], [400, chaseWords.CHASE_BODY_NOT_READ]);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 4. Needs you
// ---------------------------------------------------------------------------

describe("4. Needs you", () => {
  test("past the day: the line, its one button and its dialog, as the lead and as an admin", async () => {
    for (const who of ["tess", "zach"]) {
      fresh();
      const { chase } = await offersAs(who);
      const line = chase.lines.find((each) => each.kind === "group");
      assert.deepEqual(line, {
        kind: "group",
        uid: "ola",
        title: "Ola Hart hasn’t answered about their group, 2 days past the date",
        line: "Told Thu 21 Jan. The answer was due Thu 11 Feb.",
        remind: true,
      });
      assert.deepEqual(chase.groupDialogs.ola, {
        uid: "ola",
        name: "Ola Hart",
        firstName: "Ola",
        title: "Ola Hart hasn’t answered about their group",
        sent: "Thu 21 Jan, the group email",
        replyBy: "Thu 11 Feb",
        replyByAgo: "2 days ago",
        reminders: [],
        remind: { line: "Sends the group email again. The date stays Thu 11 Feb." },
      });
      assert.equal(chase.untested.group, null);
    }
  });

  test("before the day, no line; after three reminders, the line says so with no button and no dialog", async () => {
    fresh();
    assert.equal((await offersAs("tess", at("2027-02-10T10:00:00Z"))).chase.lines.some((each) => each.kind === "group"), false);
    for (const hours of [0, 1, 2]) assert.equal((await remindAt("tess", new Date(NOW.getTime() + hours * HOUR))).ok, true);
    const { chase } = await offersAs("tess", new Date(NOW.getTime() + 3 * HOUR));
    const line = chase.lines.find((each) => each.kind === "group");
    assert.deepEqual([line.title, line.remind], ["Ola Hart hasn’t answered about their group after 3 reminders", false]);
    assert.equal(chase.groupDialogs.ola, undefined);
  });

  test("moved since they were told: the line says Send groups tells them first, with no Remind and no dialog", async () => {
    fresh();
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupId: G.wed });
    const { chase } = await offersAs();
    const line = chase.lines.find((each) => each.kind === "group");
    assert.deepEqual([line.title, line.line, line.remind], ["Ola Hart hasn’t answered about their group, 2 days past the date", W.GROUP_MOVED_SINCE_TOLD, false]);
    assert.equal(chase.groupDialogs.ola, undefined);
  });

  test("drawn: the line with Remind, and the dialog's box, card, the line that they keep their place, and the button that says it emails Ola", async () => {
    fresh();
    assert.equal((await remindAt("tess", new Date(NOW.getTime() - 26 * HOUR))).ok, true);
    const view = await offersAs();
    const html = markup(createElement(OffersNeedsYou, { chase: view.chase, api: view.api }));
    assert.ok(html.includes("Ola Hart hasn’t answered about their group, 2 days past the date"));
    assert.ok(html.includes("Told Thu 21 Jan. The answer was due Thu 11 Feb."));
    assert.ok(html.includes("Remind<span class=\"visually-hidden\">: Ola Hart hasn’t answered about their group"));
    const dialog = markup(createElement(GroupChaseDialog, { open: true, onClose() {}, api: view.api, dialog: view.chase.groupDialogs.ola, untested: null, onDone() {}, onTested() {} }));
    for (const words of ["Thu 21 Jan, the group email", "Thu 11 Feb", "2 days ago", "Fri 12 Feb, by", "Sends the group email again. The date stays Thu 11 Feb.", "They keep their place either way. Nothing lapses by itself.", "Remind and email Ola"]) {
      assert.ok(dialog.includes(words), words);
    }
    assert.equal(/Give more time|Withdraw/.test(dialog), false, "they keep the place: no more time, no withdrawal");
    assert.equal(dialog.includes(W.SEND_ME_A_TEST), false, "with the test current, no test to send");
    const untested = markup(createElement(GroupChaseDialog, { open: true, onClose() {}, api: view.api, dialog: view.chase.groupDialogs.ola, untested: W.GROUP_EMAIL_TEST_FIRST, onDone() {}, onTested() {} }));
    assert.ok(untested.includes(W.GROUP_EMAIL_TEST_FIRST));
    assert.ok(untested.includes(`<span>${W.SEND_ME_A_TEST}</span></button>`), "the way out, in the dialog itself");
    assert.equal(W.GROUP_TEST_SENT, "Test sent to your own address. You can remind them now.");
  });
});

// ---------------------------------------------------------------------------
// 5. Remind everyone
// ---------------------------------------------------------------------------

/** One row of the email log, as the mail door writes it. */
const logRow = (n, address, when, status = "sent") =>
  world.db.seed(`emailSends/row${n}`, { to: address, sentAt: when, status, kind: "newsletter", subject: "A newsletter", referenceId: "x" });

const accept = { kind: "decide", outcome: "accept", message: "", bookingLink: "", suggestedIntakeId: null };
const SENT_AT = at("2027-01-17T10:00:00Z");
/** A place decided and sent to `uid`, its email delivered, as the lead would. */
async function offer(uid) {
  assert.equal((await storeLib.changeDecision(world.db, CAST.tess, TERM, INTAKE, uid, accept, at("2027-01-16T10:00:00Z"))).ok, true);
  const sent = await sendLib.sendDecision(world.db, CAST.tess, TERM, INTAKE, uid, { message: "" }, SENT_AT);
  assert.equal(sent.ok, true, JSON.stringify(sent));
  await sendLib.deliverSentDecision(world.db, CAST.tess, TERM, INTAKE, uid, sent.value);
}

/**
 * Place answers: Bea (never emailed since) and Ines (emailed 30 hours ago). Group answers: Ola (never emailed since),
 * Tam (emailed 30 hours ago), Sol (three reminders), Rue (an ask open), Uma (accepted their group: not waiting).
 */
async function everybody() {
  fresh({ people: { ola: "offer", pip: "hand", rue: "offer", sol: "offer", tam: "offer", uma: "offer" } });
  for (const uid of ["bea", "ines"]) {
    world.db.seed(appPath(uid), { ...intakeApp("ola", "offer"), uid, displayName: CAST[uid].displayName, email: `${uid}-zq@example.com`, result: null, reply: null, via: "form" });
    await offer(uid);
  }
  world.db.poke(`courseEnrolments/${SPRING}__uma`, { groupAcceptedAt: TOLD, groupAcceptedGroupId: G.mon });
  assert.equal((await call("rue", R.ask.POST, ASK, { body: { tickedGroupIds: [G.wed] } })).status, 200);
  for (const hours of [0, 1, 2]) assert.equal((await remindAt("tess", new Date(NOW.getTime() - (100 - hours) * HOUR), "sol")).ok, true);
  logRow(1, "ines-zq@example.com", new Date(NOW.getTime() - 30 * HOUR));
  logRow(2, "tam@example.com", new Date(NOW.getTime() - 30 * HOUR));
  world.mail.length = 0;
}

describe("5. Remind everyone counts group answers beside place answers", () => {
  test("the counts at 24, 48 and 72 hours, the two lines, who each window reaches and who is left out and why", async () => {
    await everybody();
    const { chase } = await offersAs();
    const windows = Object.fromEntries(chase.everyone.windows.map((each) => [each.hours, each]));
    assert.deepEqual(
      Object.fromEntries(Object.entries(windows).map(([hours, each]) => [hours, each.rows.map((row) => [row.uid, row.lastSent, row.nth, row.group === true])])),
      {
        24: [["bea", "The offer", "1st reminder", false], ["ines", "The offer", "1st reminder", false], ["ola", "The group email", "1st reminder", true], ["tam", "The group email", "1st reminder", true]],
        48: [["bea", "The offer", "1st reminder", false], ["ola", "The group email", "1st reminder", true]],
        72: [["bea", "The offer", "1st reminder", false], ["ola", "The group email", "1st reminder", true]],
      },
    );
    assert.deepEqual([windows[24].count, windows[48].count, windows[72].count], [4, 2, 2]);
    assert.deepEqual(windows[48].leftOut, {
      lead: "4 people are left out:",
      reasons: "2 were emailed in the last 48 hours, 1 has already had 3 reminders about their group, the most anybody gets and 1 asked for a different group and is waiting for an answer.",
    });
    assert.deepEqual(windows[24].leftOut, {
      lead: "2 people are left out:",
      reasons: "1 has already had 3 reminders about their group, the most anybody gets and 1 asked for a different group and is waiting for an answer.",
    });
    const line = chase.lines.find((each) => each.kind === "everyone");
    assert.deepEqual(line, {
      kind: "everyone",
      title: "2 people haven’t answered, and were last emailed over 48 hours ago",
      line: "1 about their place. 1 accepted early and hasn’t answered about their group: they keep the place.",
      count: 2,
    });
    const html = markup(createElement(RemindEveryoneDialog, { open: true, onClose() {}, api: "/api/x/decide", everyone: chase.everyone, untested: null, onDone() {}, onTested() {} }));
    assert.ok(html.includes(W.WHAT_THEY_GET_BOTH) && html.includes("The group email") && html.includes("Remind 2 people"));
  });

  test("with only group answers, the line under the head is Needs you's second sentence alone; for several people, its plural", () => {
    assert.equal(W.acceptedEarlyNoAnswer(3), "3 accepted early and haven’t answered about their group: they keep the place.");
    assert.equal(W.acceptedEarlyNoAnswer(1), "1 accepted early and hasn’t answered about their group: they keep the place.");
    assert.equal(chaseWords.leftOutLine({ emailed: 0, most: 0, gone: 0 }, 48), null);
    assert.equal(
      chaseWords.remindedEveryoneTold({ emailed: 1, failed: 0, skipped: 2 }),
      "1 person was reminded by email. 2 people were left alone: they had just been reminded, or could not be reminded as things stand.",
    );
  });

  test("the press sends each their own email once, through each kind's own claim; a second press reaches nobody", async () => {
    await everybody();
    const pressed = await remindLib.remindEveryone(world.db, CAST.tess, TERM, INTAKE, { hours: 48, emails: 2 }, NOW);
    assert.deepEqual(pressed, { ok: true, value: { emailed: 2, failed: 0, skipped: 0 } });
    assert.deepEqual(world.mail.map((mail) => [mail.to, mail.kind]).sort(), [["bea-zq@example.com", "offer-reminder"], ["ola@example.com", "group-reminder"]]);
    assert.equal(world.db.read(recordPath("ola")).count, 1);
    const again = await remindLib.remindEveryone(world.db, CAST.tess, TERM, INTAKE, { hours: 48, emails: 2 }, new Date(NOW.getTime() + 60_000));
    assert.deepEqual(again, { ok: true, value: { emailed: 0, failed: 0, skipped: 2 } });
    assert.equal(world.mail.length, 2);
  });

  test("a number that is not the one shown is refused; with the group email untested, the group answers are left out with a reason and the place answers are reminded", async () => {
    await everybody();
    const changed = await remindLib.remindEveryone(world.db, CAST.tess, TERM, INTAKE, { hours: 48, emails: 1 }, NOW);
    assert.deepEqual([changed.status, changed.error], [409, remindLib.COUNT_CHANGED]);
    world.db.poke(`courseNudges/publishtest__${SPRING}`, { answerWording: "older" });
    const { chase } = await offersAs();
    assert.equal(chase.untested.group, W.GROUP_EMAIL_TEST_FIRST);
    const w48 = chase.everyone.windows.find((each) => each.hours === 48);
    assert.deepEqual([w48.count, w48.rows.map((row) => row.uid)], [1, ["bea"]]);
    assert.deepEqual(w48.leftOut, {
      lead: "5 people are left out:",
      reasons:
        "1 was emailed in the last 48 hours, 1 has already had 3 reminders about their group, the most anybody gets, 1 asked for a different group and is waiting for an answer and 2 about their group, until you send yourself a test of the group email.",
    });
    const line = chase.lines.find((each) => each.kind === "everyone");
    assert.deepEqual([line.count, line.line], [1, chaseWords.aboutTheirPlace(1)]);
    const html = markup(createElement(RemindEveryoneDialog, { open: true, onClose() {}, api: "/api/x/decide", everyone: chase.everyone, untested: chase.untested.accept, onDone() {}, onTested() {} }));
    assert.ok(html.includes(chaseWords.remindPeople(1)) && !html.includes(W.GROUP_EMAIL_TEST_FIRST));
    // ADDED: the left-out reason has somewhere to go: "Send me a test" in this dialog, for one of the people it frees.
    assert.ok(html.includes(W.SEND_ME_A_TEST), "Send me a test, in Remind everyone's own dialog");
    assert.notEqual(chase.everyone.groupTest, null);
    const pressed = await remindLib.remindEveryone(world.db, CAST.tess, TERM, INTAKE, { hours: 48, emails: 1 }, NOW);
    assert.deepEqual(pressed, { ok: true, value: { emailed: 1, failed: 0, skipped: 0 } });
    assert.deepEqual(world.mail.map((mail) => [mail.to, mail.kind]), [["bea-zq@example.com", "offer-reminder"]]);
  });

  test("a press that reaches only group answers asks nothing of the Accepted email's test", async () => {
    fresh();
    world.db.poke(settingsPath(INTAKE), { emailTests: {} });
    const { chase } = await offersAs();
    const w48 = chase.everyone.windows.find((each) => each.hours === 48);
    assert.deepEqual([w48.count, w48.rows.map((row) => [row.uid, row.group === true])], [1, [["ola", true]]]);
    assert.notEqual(chase.untested.accept, null, "the Accepted email is untested");
    const html = markup(createElement(RemindEveryoneDialog, { open: true, onClose() {}, api: "/api/x/decide", everyone: chase.everyone, untested: chase.untested.accept, onDone() {}, onTested() {} }));
    assert.equal(html.includes(chase.untested.accept), false, "and the dialog does not hold the press for it");
    assert.deepEqual([chase.everyone.groupTest, html.includes(W.SEND_ME_A_TEST)], [null, false], "the group email is tested: no test offered");
    const pressed = await remindLib.remindEveryone(world.db, CAST.tess, TERM, INTAKE, { hours: 48, emails: 1 }, NOW);
    assert.deepEqual(pressed, { ok: true, value: { emailed: 1, failed: 0, skipped: 0 } });
    assert.deepEqual(world.mail.map((mail) => [mail.to, mail.kind]), [["ola@example.com", "group-reminder"]]);
  });

  test("somebody moved since they were told is left out, with the reason, and the press reaches nobody", async () => {
    fresh();
    world.db.poke(`courseEnrolments/${SPRING}__ola`, { groupId: G.wed });
    const { chase } = await offersAs();
    const w48 = chase.everyone.windows.find((each) => each.hours === 48);
    assert.deepEqual([w48.count, w48.leftOut], [0, { lead: "1 person is left out:", reasons: "1 was moved since they were told." }]);
    const pressed = await remindLib.remindEveryone(world.db, CAST.tess, TERM, INTAKE, { hours: 48, emails: 0 }, NOW);
    assert.deepEqual(pressed, { ok: true, value: { emailed: 0, failed: 0, skipped: 0 } });
    assert.equal(world.mail.length, 0);
  });

  test("the press and the page count the same people: a seat whose group is not on the run is in neither", async () => {
    fresh();
    world.db.poke(`courseGroups/${G.mon}`, { runId: "another-run__xyz00001" });
    const { chase } = await offersAs();
    assert.equal(chase.everyone, null, "nobody to remind on the page");
    const pressed = await remindLib.remindEveryone(world.db, CAST.tess, TERM, INTAKE, { hours: 48, emails: 0 }, NOW);
    assert.deepEqual(pressed, { ok: true, value: { emailed: 0, failed: 0, skipped: 0 } });
  });

  test("the email log is read once for both halves of the page and of a press", async () => {
    await everybody();
    let reads = 0;
    const db = new Proxy(world.db, {
      get(target, key) {
        if (key !== "collection") return Reflect.get(target, key);
        return (path) => {
          if (path === "emailSends") reads += 1;
          return target.collection(path);
        };
      },
    });
    assert.equal((await offersLib.loadOffersView(db, made.sessionOf("tess"), TERM, INTAKE, NOW)).status, "ok");
    assert.equal(reads, 1, "the Offers view");
    reads = 0;
    assert.equal((await remindLib.remindEveryone(db, CAST.tess, TERM, INTAKE, { hours: 48, emails: 2 }, NOW)).ok, true);
    assert.equal(reads, 1, "the press, before each Remind of its own");
  });

  test("through the route, as the lead: the people it emails, both kinds", async () => {
    await everybody();
    const got = await call("tess", R.everyone.POST, DECIDE, { body: { hours: 48, emails: 2 } });
    assert.deepEqual([got.status, got.body], [200, { ok: true, emailed: 2, failed: 0, skipped: 0 }]);
  });
});

// ---------------------------------------------------------------------------
// 6. The record and Autumn
// ---------------------------------------------------------------------------

describe("6. the record goes with the account, and Autumn's combined form answers as today", () => {
  test("the person's account takes its records; whoever pressed is unnamed and the record stays", async () => {
    fresh();
    assert.equal((await remind("tess")).status, 200);
    assert.equal(await accountDeletion.unnameIntakeAsks(world.db, "tess") >= 1, true);
    const unnamed = world.db.read(recordPath("ola"));
    assert.deepEqual([unnamed.byUid, unnamed.claimedByUid, unnamed.reminders.map((each) => each.byUid)], [null, null, [null]]);
    assert.equal(await accountDeletion.deleteCourseHandReminders(world.db, "ola"), 1);
    assert.equal(world.db.read(recordPath("ola")), undefined);
  });

  test("a programme of Autumn's combined form: a group Remind answers as the offer's does there, Not found, writing nothing", async () => {
    fresh();
    for (const who of ["zach", "claudia"]) {
      const before = everything();
      const group = await call(who, R.remind.POST, { roundId: ROUND, programmeId: AGI }, { body: { uid: "bea", about: "group" } });
      const offerAnswer = await call(who, R.remind.POST, { roundId: ROUND, programmeId: AGI }, { body: { uid: "bea" } });
      assert.deepEqual([group.status, group.body], [offerAnswer.status, offerAnswer.body], who);
      assert.equal(group.status, 404, who);
      assert.equal(everything(), before);
    }
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 7. The source
// ---------------------------------------------------------------------------

describe("7. one facts builder, for the press and the reminder", () => {
  test("every writer of the group email outside its fingerprint draws it from groupAnswerFactsOf", () => {
    const callers = [];
    for (const file of walkSource(SRC)) {
      const code = stripSource(readFileSync(file, "utf8"));
      for (const match of code.matchAll(/(?<!function )composeGroupAnswerEmail\(\s*([A-Za-z]+)/g)) callers.push([file.slice(SRC.length + 1), match[1]]);
    }
    assert.deepEqual(callers.sort(), [
      ["lib/applications/intakes/decide/groupRemind.ts", "groupAnswerFactsOf"],
      ["lib/courses/allocationPublish.ts", "groupAnswerFactsOf"],
      ["lib/courses/allocationPublish.ts", "sample"],
    ]);
  });

  test("the reminder's email is the group email with one block above it, its subject unchanged", async () => {
    const reminderLib = await lib("email", "groupReminder.ts");
    const email = { subject: "Your group for X", blocks: [{ id: "group-answer", type: "richText", html: "<p>Hi</p>" }] };
    assert.deepEqual(reminderLib.withReminderLine(email), {
      subject: "Your group for X",
      blocks: [{ id: "group-reminder", type: "richText", html: "<p>A reminder: we haven’t had your answer yet.</p>" }, ...email.blocks],
    });
    assert.equal(decideWords.OFFER_REMINDER_LINE, "A reminder: we haven’t had your answer yet.");
  });
});

// ---------------------------------------------------------------------------
// 8. The lows of the fix review: a test from Remind everyone, the last session, the presser's address, the redraw
// ---------------------------------------------------------------------------

describe("8. Remind everyone's own test, a group with no session left, a presser with no address, and the redraw", () => {
  test("before anybody's day has passed and with the group email untested, Remind everyone's own Send me a test frees the group answers", async () => {
    fresh();
    world.db.poke(`courseNudges/publishtest__${SPRING}`, { answerWording: "older" });
    const before = (await offersAs()).chase;
    assert.equal(before.untested.group, W.GROUP_EMAIL_TEST_FIRST);
    assert.deepEqual(before.everyone.groupTest, { uid: "ola" });
    world.mail.length = 0;
    const tested = await remindTest("tess", before.everyone.groupTest.uid);
    assert.deepEqual([tested.status, tested.body.emailed], [200, true], JSON.stringify(tested.body));
    assert.deepEqual(world.mail.map((mail) => mail.to), [CAST.tess.email], "to the presser alone");
    const after = (await offersAs()).chase;
    assert.deepEqual([after.untested.group, after.everyone.groupTest], [null, null]);
    assert.deepEqual(after.everyone.windows.find((each) => each.hours === 48).rows.map((row) => [row.uid, row.group === true]), [["ola", true]]);
  });

  test("once every session of their group is over, Remind is refused in its own words, with nothing claimed or sent", async () => {
    fresh();
    const before = everything();
    const refused = await remindAt("tess", new Date("2028-03-01T10:00:00Z"));
    assert.deepEqual([refused.ok, refused.status, refused.error], [false, 409, W.GROUP_NO_SESSION_LEFT]);
    assert.equal(W.GROUP_NO_SESSION_LEFT, "Their group has no session left, so there is nothing to remind them about. Nobody was emailed.");
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("a presser whose account has no address is refused the test in the words of every other test to yourself", async () => {
    fresh();
    const before = everything();
    const refused = await groupRemind.testGroupReminder(world.db, { ...made.sessionOf("tess"), email: null }, TERM, INTAKE, "ola", NOW);
    assert.deepEqual([refused.ok, refused.status, refused.error], [false, 409, "Your account has no email address to send a test to."]);
    assert.equal(everything(), before);
  });

  test("a test that went draws the page again, from Remind and from Remind everyone", () => {
    const needsYou = readFileSync(join(SRC, "features", "applications", "intakeReview", "OffersNeedsYou.tsx"), "utf8");
    assert.equal(needsYou.split("onTested={() => router.refresh()}").length - 1, 2, "both dialogs");
    for (const file of ["GroupChaseDialog.tsx", "RemindEveryoneDialog.tsx"]) {
      const source = readFileSync(join(SRC, "features", "applications", "intakeReview", file), "utf8");
      assert.match(source, /if \(went\.emailed\) onTested\(\);/, file);
    }
  });
});
