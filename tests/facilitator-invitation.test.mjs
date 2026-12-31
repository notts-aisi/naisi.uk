/**
 * INVITING SOMEBODY TO FACILITATE (run via `npm test`).
 *
 *   POST /api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/invite
 *   POST …/facilitators/invite/test
 *   POST …/facilitators/invite/remind
 *   POST /api/courses/facilitating/invitations/[inviteId]
 *   GET  /api/courses/runs/[runId]/facilitators (its `invited`)
 *   the page /learn/facilitate/invited/[inviteId] (its model)
 *
 * THE WORLD is the per-course term's AGI Strategy intake (Tess leads it, Lloyd
 * reviews it, Nadia leads the term's other intake), its run with Group A
 * (Claudia facilitates it). Pia and Quinn are members on nothing, Wren's
 * account waits for approval; the shared world's admin is an admin. Every press goes through the
 * real routes and writers; the mail door records what it is handed and sends
 * nothing.
 *
 * Held:
 *
 *  1. Who may: an admin and the intake's lead; everybody else "Not found"
 *     before the body; signed out 401; a view-as session 403; a combined
 *     form's programme 404. Nothing written for any of them.
 *  2. The invitation: the record exactly, one email to that one person in the
 *     owner's words, each refusal writing nothing, two presses one invitation
 *     and one email, the test first and again after a change of its words, an
 *     email that did not go leaves nobody invited.
 *  3. Reminders: the same email with its one line above it, twelve hours
 *     apart, three at most, none after an answer, two presses one reminder.
 *  4. The person: their page and nobody else's; the yes refused before a main
 *     campus and a week confirmed since the invitation, then the answer and
 *     the standing written together (and neither when the write fails); no;
 *     a second answer refused; an answer after the day to answer by taken.
 *  5. The read route's `invited`, for the lead and admins alone, never the
 *     answers.
 *  6. The account's deletion: the invitation goes, the inviter is cleared.
 *  7. One reader of an invitation's answers, held as a registry both ways.
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@react-email/render";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { AGI, CAST, GRID, ROUND, RUN, groupDoc, makeWorld, runDoc, week } from "./lib/handoverWorld.mjs";
import { INTAKE, TERM, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Thu 4 Feb 2027, 2pm in London. */
const NOW = new Date("2027-02-04T14:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });
process.env.NEXT_PUBLIC_APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://naisi.invalid";
const SITE = process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");

const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const made = makeWorld("__facilitatorInvitation", [
  ["firebase-admin/firestore", FIRESTORE],
  [
    "@/lib/rateLimit",
    "const hits = (globalThis.__facilitatorInviteHits ??= new Map());\n" +
      "export function rateLimit(key, max) { const n = (hits.get(key) ?? 0) + 1; hits.set(key, n); return n > max ? { ok: false, retryAfterSeconds: 60 } : { ok: true, retryAfterSeconds: 0 }; }\n" +
      "export function clientIp(req) { return req.headers.get('x-forwarded-for') ?? 'none'; }",
  ],
]);
const { world, reset, loadTs, call, everything, formRoute, courseRoute } = made;

const R = {
  invite: await formRoute("programmes", "[programmeId]", "facilitators", "invite"),
  test: await formRoute("programmes", "[programmeId]", "facilitators", "invite", "test"),
  remind: await formRoute("programmes", "[programmeId]", "facilitators", "invite", "remind"),
  add: await formRoute("programmes", "[programmeId]", "facilitators", "add"),
  answer: await courseRoute("facilitating", "invitations", "[inviteId]"),
  read: await courseRoute("runs", "[runId]", "facilitators"),
};
const I = await loadTs(join("lib", "courses", "facilitating", "invitationWords.ts"));
const W = await loadTs(join("lib", "courses", "facilitating", "words.ts"));
const M = await loadTs(join("lib", "courses", "facilitating", "invitation.ts"));
const S = await loadTs(join("lib", "courses", "facilitating", "standing.ts"));
const page = await loadTs(join("lib", "courses", "facilitating", "invitationPage.ts"));
const testLib = await loadTs(join("lib", "applications", "intakes", "byHand", "invitationTest.ts"));
const deletion = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const decideModel = await loadTs(join("lib", "applications", "intakes", "decide", "model.ts"));
const byHandWords = await loadTs(join("lib", "applications", "intakes", "byHand", "words.ts"));
const campusWords = await loadTs(join("lib", "courses", "campusWords.ts"));

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

for (const [uid, role, name] of [
  ["pia", "member", "Pia Marsh"],
  ["quinn", "member", "Quinn Abel"],
  ["wren", "pending", "Wren Tate"],
]) {
  CAST[uid] = session(uid, role, false, name);
}
CAST.nadia ??= session("nadia", "committee", true, "Nadia Hassan");

const SPRING = RUN.agiSpring;
const GROUP_A = "agi-spring-2027-group-a__grp00091";
const P = { roundId: TERM, programmeId: INTAKE };
const COMBINED = { roundId: ROUND, programmeId: AGI };
const COURSE = "AGI Strategy Fellowship";
const REPLY_BY = "2027-02-11";
const standingPath = (uid) => `courseFacilitating/${SPRING}__standing__${uid}`;
const read = (path) => world.db.read(path);
/** The name an account goes by, as the invitation keeps its sender's. */
const goBy = (uid) => {
  const account = read(`users/${uid}`);
  return (account.profile?.preferredName || account.displayName || "").trim();
};

/** Five weeks with a session, and a project week with none. */
const WEEK_PLAN = [1, 2, 3, 4, 5, 6].map((n) => ({ kind: "week", weekNumber: n, weekId: `w0${n}`, ...(n === 6 ? { sessions: "none" } : {}) }));

/** A saved week and campuses, confirmed at `confirmed` (or not), with a main campus or none. */
function savedWeek(confirmed, { mainCampus = "jubilee" } = {}) {
  const usual = week({ 3: [["16:00", "20:00"]] });
  const base = { grid: { ...GRID }, usualWeek: { ...usual }, weeks: {}, mainCampus, weekdayCampuses: [], weekendCampuses: [] };
  return confirmed ? { ...base, usualConfirmedAt: confirmed.toISOString(), usualConfirmedReading: usual.days.join("") } : base;
}

function seed({ tested = true, week1 = "2027-02-15" } = {}) {
  const base = applySeed({ intake: { week1 } });
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", weekPlan: WEEK_PLAN, trackLeadUids: ["yusuf"] });
  base[`courseGroups/${GROUP_A}`] = groupDoc({ runId: SPRING, name: "Group A", facilitatorUids: ["claudia"], capacity: null, memberCount: 0 });
  for (const uid of ["pia", "quinn", "wren", "nadia"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  if (tested) {
    const settings = base[settingsPath(INTAKE)];
    base[settingsPath(INTAKE)] = {
      ...settings,
      emailTests: { ...(settings.emailTests ?? {}), "facilitator-invitation": { byUid: "tess", at: new Date("2027-02-01T10:00:00Z"), wording: testLib.invitationFingerprint(), to: "me" } },
    };
  }
  return base;
}

function fresh(options) {
  globalThis.__facilitatorInviteHits?.clear();
  reset(seed(options));
  world.mail.length = 0;
  world.mailFate = null;
  world.mailError = null;
  mock.timers.setTime(NOW.getTime());
}

const body = (over = {}) => ({ uid: "pia", line: "", replyBy: REPLY_BY, emails: 1, ...over });
const invite = (who, over = {}, options = {}) => call(who, R.invite.POST, options.params ?? P, { body: body(over), viewAs: options.viewAs });
const remind = (who, inviteId, options = {}) => call(who, R.remind.POST, options.params ?? P, { body: { inviteId, emails: 1 }, viewAs: options.viewAs });
const sendTest = (who, options = {}) => call(who, R.test.POST, options.params ?? P, { body: {}, viewAs: options.viewAs });
const answer = (who, inviteId, sent, options = {}) => call(who, R.answer.POST, { inviteId }, { body: sent, viewAs: options.viewAs, course: true });
const readAs = (who, runId = SPRING) => call(who, R.read.GET, { runId }, { course: true });
const invitations = () => world.db.paths().filter((path) => path.startsWith("courseFacilitating/") && read(path).kind === "invitation");
const advance = (ms) => mock.timers.setTime(Date.now() + ms);
const HOUR = 60 * 60 * 1000;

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

/** Everybody who may not invite, with what each is. */
const OUTSIDERS = [
  ["nadia", "the lead of the term's other intake"],
  ["lloyd", "a reviewer of the intake"],
  ["claudia", "a facilitator of one of its groups"],
  ["yusuf", "the run's track lead"],
  ["nobody", "a member on nothing"],
];

/** Invite Pia (or `uid`) as Tess, and answer the new invitation's id. */
async function invited(uid = "pia", over = {}) {
  const done = await invite("tess", { uid, ...over });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  return done.body.inviteId;
}

// ---------------------------------------------------------------------------
// 1. Who may
// ---------------------------------------------------------------------------

describe("1. who may invite, test and remind", () => {
  test("everybody but an admin and the intake's lead is Not found, before the body, and nothing is written or sent", async () => {
    fresh();
    const before = everything();
    for (const [who, what] of OUTSIDERS) {
      assert.deepEqual([(await invite(who)).status, (await call(who, R.invite.POST, P, { body: {} })).status], [404, 404], `${what}: invite`);
      assert.equal((await remind(who, "x1")).status, 404, `${what}: remind`);
      assert.equal((await sendTest(who)).status, 404, `${what}: test`);
    }
    assert.equal((await invite(null)).status, 401);
    assert.equal((await remind(null, "x1")).status, 401);
    assert.equal((await sendTest(null)).status, 401);
    assert.equal((await invite("tess", {}, { viewAs: true })).status, 403, "a view-as session is refused first");
    assert.equal((await remind("tess", "x1", { viewAs: true })).status, 403);
    assert.equal((await sendTest("tess", { viewAs: true })).status, 403);
    for (const who of ["zach", "claudia"]) {
      assert.equal((await invite(who, {}, { params: COMBINED })).status, 404, `${who} on a combined form`);
      assert.equal((await remind(who, "x1", { params: COMBINED })).status, 404);
      assert.equal((await sendTest(who, { params: COMBINED })).status, 404);
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 2. The invitation
// ---------------------------------------------------------------------------

describe("2. the invitation", () => {
  for (const who of ["tess", "zach"]) {
    test(`${who}: the invitation exactly, and one email to that one person, in the owner's words`, async () => {
      fresh();
      const paths = new Set(world.db.paths());
      const done = await invite(who, { line: "  You asked such   good questions in the reading group. " });
      assert.equal(done.status, 200, JSON.stringify(done.body));
      assert.deepEqual(done.body, { ok: true, inviteId: done.body.inviteId, emailed: true, said: "Invited Pia and emailed them." });
      const path = `courseFacilitating/${done.body.inviteId}`;
      assert.deepEqual(world.db.paths().filter((each) => !paths.has(each)), [path], "one document, the invitation: no standing, no seat, no group");
      const stored = read(path);
      const link = `${SITE}/learn/facilitate/invited/${done.body.inviteId}`;
      const body = "We'd like you to run a group on AGI Strategy Fellowship this term: one session a week for 5 weeks, from Mon 15 Feb. There are three things: when you're free, which campuses you can get to, and why you'd like to do it. Please answer by Thu 11 Feb.";
      assert.deepEqual(
        { ...stored, at: stored.at.toISOString() },
        {
          kind: "invitation", runId: SPRING, termId: TERM, intakeId: INTAKE, uid: "pia", byUid: who, at: NOW.toISOString(),
          replyBy: REPLY_BY, line: "You asked such good questions in the reading group.", answer: null, answeredAt: null, answers: { why: "" },
          remindedAt: null, reminders: 0, delivery: "sent",
          email: {
            subject: "Would you facilitate AGI Strategy Fellowship this term?",
            paragraphs: ["Hi Pia,", "You asked such good questions in the reading group.", body],
            button: { label: "Answer", href: link },
            after: [],
          },
          toName: "Pia Marsh", firstName: "Pia", senderName: goBy(who),
        },
      );
      assert.equal(JSON.stringify(stored).includes("@"), false, "no address is kept");
      assert.equal(world.mail.length, 1);
      const [sent] = world.mail;
      assert.deepEqual(
        { to: sent.to, subject: sent.subject, kind: sent.kind, actorUid: sent.actorUid, referenceId: sent.referenceId },
        { to: "pia@example.com", subject: "Would you facilitate AGI Strategy Fellowship this term?", kind: "course-facilitator-invitation", actorUid: who, referenceId: SPRING },
      );
      const text = await emailText(sent);
      assert.ok(text.includes(`Hi Pia, You asked such good questions in the reading group. ${body} Answer NAISI`), text);
      assert.ok((await render(sent.react)).includes(`href="${link}"`));
    });
  }

  test("with no line the email goes without one, and an account with no name is greeted \"Hi there,\"", async () => {
    fresh();
    const who = session("unnamed", "member", false, "Unnamed Person");
    world.db.seed("users/unnamed", userDoc(who, { displayName: "", profile: { ...userDoc(who).profile, preferredName: "" } }));
    const inviteId = await invited("unnamed");
    assert.deepEqual(read(`courseFacilitating/${inviteId}`).email.paragraphs.slice(0, 1), ["Hi there,"]);
    assert.equal(read(`courseFacilitating/${inviteId}`).email.paragraphs.length, 2);
  });

  /** An account that holds no name at all: no display name, no name they go by, no full name. */
  function seedNameless(uid, over = {}) {
    const who = session(uid, "member", false, "Nameless Person");
    const plain = userDoc(who);
    world.db.seed(`users/${uid}`, userDoc(who, { displayName: "", profile: { ...plain.profile, preferredName: "", fullName: "" }, ...over }));
  }

  test("an account that holds no name at all is \"this person\" in the presser's sentences, never a word of a stand-in", async () => {
    fresh();
    seedNameless("nameless");
    const done = await invite("tess", { uid: "nameless" });
    assert.deepEqual([done.status, done.body.said], [200, "Invited this person and emailed them."]);
    assert.deepEqual([read(`courseFacilitating/${done.body.inviteId}`).toName, read(`courseFacilitating/${done.body.inviteId}`).firstName], ["That person", ""]);
    // The list: the first name a sentence uses is "", so its button reads "Remind this person", never a word of the stand-in.
    const row = (await readAs("tess")).body.invited.find((each) => each.uid === "nameless");
    assert.equal(row.first, "");
    assert.equal(I.remindName(row.first), "Remind this person");
    advance(12 * HOUR);
    const reminded = await remind("tess", done.body.inviteId);
    assert.deepEqual([reminded.status, reminded.body.said], [200, "Emailed this person a reminder."]);
    assert.equal((await remind("tess", done.body.inviteId)).body.error.startsWith("Sent "), true);
    assert.match((await remind("tess", done.body.inviteId)).body.error, /\. You can remind this person again after /);
    world.db.poke("users/nameless", { role: "pending" });
    advance(12 * HOUR);
    assert.equal((await remind("tess", done.body.inviteId)).body.error, "This person can’t be emailed: their account isn’t approved.");
    assert.equal((await invite("tess", { uid: "nameless" })).body.error, "This person can’t be invited: their account isn’t approved.");
    seedNameless("unaddressed", { email: "" });
    assert.equal((await invite("tess", { uid: "unaddressed" })).body.error, "There’s no email address on this person’s account, so they can’t be emailed.");
    world.mailFate = () => "held";
    seedNameless("unlucky");
    assert.equal((await invite("tess", { uid: "unlucky" })).body.error, "The email to this person didn’t go, so this person hasn’t been invited. Try again in a moment.");
  });

  test("every sentence that names the person says \"this person\" for an account with no name, \"This person\" where the name opens it", () => {
    const nameless = [
      // The presser's sentences, from the routes.
      [I.invitedWords(""), "Invited this person and emailed them."],
      [I.invitedMayHaveGone(""), "Invited this person. Nobody can say whether the email went, so remind them if they don’t answer."],
      [I.inviteNotSent(""), "The email to this person didn’t go, so this person hasn’t been invited. Try again in a moment."],
      [I.notApprovedToInvite(""), "This person can’t be invited: their account isn’t approved."],
      [W.alreadyFacilitates("", "Group Q"), "This person already facilitates Group Q."],
      [W.alreadyAFacilitator(""), "This person is already a facilitator on this course."],
      [I.alreadyInvited(""), "This person already has an invitation. Remind them instead."],
      [W.noAddress(""), "There’s no email address on this person’s account, so they can’t be emailed."],
      [W.askNotApproved(""), "This person can’t be emailed: their account isn’t approved."],
      [I.remindersUsed(""), "This person has had 3 reminders. You can’t send another."],
      [I.remindAfter("", "{when sent}", "{when next}"), "Sent {when sent}. You can remind this person again after {when next}."],
      [I.remindedWords(""), "Emailed this person a reminder."],
      [I.reminderMayHaveGone(""), "Nobody can say whether the reminder to this person went, so it counts as sent."],
      [I.reminderNotSent(""), "The reminder to this person didn’t go. Try again in a moment."],
      // The invite dialog, the list and the reminder dialog.
      [I.lineTo(""), "A line to this person"],
      [I.willBeAsked(""), "What this person will be asked"],
      [I.answersComeTo(""), "This person’s answers come to you and the admins."],
      [I.inviteButton(""), "Invite and email this person"],
      [I.remindName(""), "Remind this person"],
      [W.emailName(""), "Email this person"],
      // Add a facilitator's dialog, which finds people with the same finder.
      [W.atOnce(""), "This person is a facilitator at once, with no application."],
      [W.groupOnceKnown(""), "You can give this person a group once we know when they’re free and their main campus. Until then they show as “Availability needed”."],
      [W.addButton("", true), "Add and email this person"],
      [W.addButton("", false), "Add this person"],
    ];
    for (const [said, wanted] of nameless) assert.equal(said, wanted);
    // With a name, each says it exactly as before; before anybody is chosen, the dialogs' own "them" and "they".
    assert.deepEqual(
      [I.invitedWords("Ines"), I.notApprovedToInvite("ines"), W.noAddress("Ines"), I.remindName("Ines"), W.addButton("Ines", true), W.atOnce("Ines")],
      ["Invited Ines and emailed them.", "ines can’t be invited: their account isn’t approved.", "There’s no email address on Ines’s account, so they can’t be emailed.", "Remind Ines", "Add and email Ines", "Ines is a facilitator at once, with no application."],
    );
    assert.deepEqual([I.lineTo("them"), I.willBeAsked("they"), I.inviteButton("them"), W.addButton("them", false)], ["A line to them", "What they will be asked", "Invite and email them", "Add them"]);
    // A first name from a name a screen was shown: never a word of the stand-in for no name.
    assert.deepEqual([W.sentenceFirstOf(W.NO_NAME), W.sentenceFirstOf(""), W.sentenceFirstOf("  Ines Quarrie (Nessa) ")], ["", "", "Ines"]);
  });

  test("the dialogs and the list name the person by the first name the server answers, and cut no word from a name", () => {
    for (const file of ["InvitedFacilitators.tsx", "FacilitatorsWithNoGroup.tsx"]) {
      const source = readFileSync(join(ROOT, "src", "features", "applications", "groups", "facilitators", file), "utf8");
      assert.equal(/firstOf|split\(/.test(source), false, `${file} cuts a word from a name`);
      assert.equal(/"That"|"They"|"NAISI"|NAISI member/.test(source), false, `${file} words a stand-in of its own`);
    }
    const invited = readFileSync(join(ROOT, "src", "features", "applications", "groups", "facilitators", "InvitedFacilitators.tsx"), "utf8");
    assert.match(invited, /const named = person\.first;\n\s+return \(/);
    assert.match(invited, /I\.remindName\(reminding\.first\)/);
    assert.match(invited, /const named = chosen \? chosen\.first : "them";/);
    assert.match(invited, /I\.answersComeTo\(chosen\.first\)/);
    const adding = readFileSync(join(ROOT, "src", "features", "applications", "groups", "facilitators", "FacilitatorsWithNoGroup.tsx"), "utf8");
    assert.match(adding, /W\.atOnce\(chosen\.first\)/);
    assert.match(adding, /W\.addButton\(chosen \? chosen\.first : "them", emailing\)/);
    // The server's sentences take the first name "" for no name, through the one stand-in.
    const server = readFileSync(join(ROOT, "src", "lib", "courses", "facilitating", "invite.ts"), "utf8");
    assert.equal(/"They"|"That person"/.test(server), false, "the invitation's sentences word a stand-in of their own");
    assert.match(server, /nameForViewer\(actor, accountNamesOf\(data\), W\.NO_NAME\)/);
  });

  test("each refusal on its own, writing nothing and emailing nobody", async () => {
    fresh();
    world.db.seed("users/noaddress", userDoc(session("noaddress", "member", false, "Ottilie Grove"), { email: "" }));
    const cases = [
      [{ uid: undefined }, 400, "Choose somebody to add."],
      [{ replyBy: "2027-02-04" }, 400, I.CHOOSE_REPLY_BY],
      [{ replyBy: "2027-02-30" }, 400, I.CHOOSE_REPLY_BY],
      [{ line: "x".repeat(601) }, 400, I.LINE_TOO_LONG],
      [{ emails: 2 }, 400, I.WRONG_COUNT],
      [{ uid: "ghost" }, 404, "Not found"],
      [{ uid: "wren" }, 409, "Wren can’t be invited: their account isn’t approved."],
      [{ uid: "claudia" }, 409, "Claudia already facilitates Group A."],
      [{ uid: "noaddress" }, 409, "There’s no email address on Ottilie’s account, so they can’t be emailed."],
    ];
    const before = everything();
    for (const [over, status, error] of cases) {
      const done = await invite("tess", over);
      assert.deepEqual([done.status, done.body.error], [status, error], JSON.stringify(over));
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("tomorrow is the first day to answer by, and a line of 600 characters goes", async () => {
    fresh();
    assert.equal((await invite("tess", { replyBy: "2027-02-05", line: "y".repeat(600) })).status, 200);
  });

  test("somebody who facilitates the course already, or is waiting on an invitation, is refused", async () => {
    fresh();
    assert.equal((await call("tess", R.add.POST, P, { body: { uid: "quinn", email: false } })).status, 200);
    const already = await invite("tess", { uid: "quinn" });
    assert.deepEqual([already.status, already.body.error], [409, "Quinn is already a facilitator on this course."]);
    await invited("pia");
    const before = everything();
    const twice = await invite("zach", { uid: "pia" });
    assert.deepEqual([twice.status, twice.body.error], [409, "Pia already has an invitation. Remind them instead."]);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 1);
  });

  test("refused until the intake's week 1 is set, in the invitation's own sentence, and until its weeks have a session", async () => {
    fresh({ week1: null });
    const done = await invite("tess");
    assert.deepEqual(
      [done.status, done.body.error],
      [409, "Set the day week 1 starts before you invite somebody: the invitation tells them when the course starts."],
    );
    assert.notEqual(done.body.error, byHandWords.WEEK_ONE_TO_ADD, "never the by-hand add's sentence about a place");
    fresh();
    world.db.poke(`courseRuns/${SPRING}`, { weekPlan: [{ kind: "week", weekNumber: 1, weekId: "w01", sessions: "none" }] });
    const none = await invite("tess");
    assert.deepEqual([none.status, none.body.error], [409, I.NO_SESSION_WEEKS]);
    assert.deepEqual(invitations(), []);
  });

  test("a term that takes no writes takes no invitation", async () => {
    fresh();
    world.db.poke(`admissionRounds/${TERM}`, { archived: true });
    assert.equal((await invite("zach")).status, 409);
    assert.deepEqual(invitations(), []);
    assert.equal(world.mail.length, 0);
  });

  test("two presses at once make one invitation and one email", async () => {
    fresh();
    const answers = await Promise.all([invite("tess"), invite("zach")]);
    assert.deepEqual(answers.map((each) => each.status).sort(), [200, 409]);
    assert.equal(invitations().length, 1);
    assert.equal(world.mail.length, 1);
  });

  test("refused before its test, and after a change of its words, writing nothing", async () => {
    fresh({ tested: false });
    const before = everything();
    const refused = await invite("tess");
    assert.deepEqual([refused.status, refused.body.error], [409, I.TEST_FIRST]);
    assert.equal(I.TEST_FIRST, decideModel.testFirst("“Would you facilitate”"), "the house's own sentence");
    assert.equal(everything(), before);
    world.db.poke(settingsPath(INTAKE), { emailTests: { "facilitator-invitation": { byUid: "tess", at: NOW, wording: "words that were", to: "me" } } });
    assert.equal((await invite("tess")).body.error, I.TEST_FIRST, "stale once its words change");
    assert.equal(world.mail.length, 0);
  });

  test("the test: to the caller's own address alone, marked a test, with the course's weeks; then recorded for this intake", async () => {
    fresh({ tested: false });
    const went = await sendTest("tess");
    assert.equal(went.status, 200, JSON.stringify(went.body));
    assert.equal(world.mail.length, 1);
    const [sent] = world.mail;
    assert.equal(sent.to, CAST.tess.email ?? read("users/tess").email);
    assert.equal(sent.kind, "application-test");
    assert.match(sent.subject, /Would you facilitate AGI Strategy Fellowship this term\?$/);
    assert.ok((await emailText(sent)).includes("one session a week for 5 weeks, from Mon 15 Feb"));
    const record = read(settingsPath(INTAKE)).emailTests["facilitator-invitation"];
    assert.deepEqual([record.byUid, record.wording, record.to], ["tess", testLib.invitationFingerprint(), "me"]);
    assert.equal((await invite("tess")).status, 200, "and the invitation may go");
  });

  test("the fingerprint takes the reminder's line: a change to it alone makes the test stale", () => {
    const email = I.invitationEmail(I.INVITATION_SAMPLE);
    const reminder = I.reminderOf(email, I.INVITATION_SAMPLE.replyBy);
    assert.deepEqual(reminder.paragraphs, [I.reminderLine(I.INVITATION_SAMPLE.replyBy), ...email.paragraphs]);
    const fingerprint = readFileSync(join(ROOT, "src", "lib", "applications", "intakes", "byHand", "invitationTest.ts"), "utf8");
    assert.match(fingerprint, /JSON\.stringify\(\[INVITATION_TEST_KIND, email, reminderOf\(email, INVITATION_SAMPLE\.replyBy\)\]\)/);
  });

  test("an email that did not go: nobody is invited, nothing lists it, and they may be invited again at once", async () => {
    fresh();
    // Refused at the door (held back from this address): it did not go.
    world.mailFate = () => "held";
    const failed = await invite("tess");
    assert.deepEqual([failed.status, failed.body.error], [502, "The email to Pia didn’t go, so Pia hasn’t been invited. Try again in a moment."]);
    const [path] = invitations();
    assert.equal(read(path).delivery, "not-sent");
    assert.deepEqual((await readAs("tess")).body.invited, []);
    const inviteId = path.split("/")[1];
    assert.equal((await answer("pia", inviteId, { answer: "no" })).status, 404, "never had, so never theirs to answer");
    world.mailFate = null;
    assert.equal((await invite("tess")).status, 200);
  });

  test("a mail call that threw on its way may have gone: the invitation stands, and the presser is told to remind them", async () => {
    fresh();
    world.mailFate = () => "fail";
    const done = await invite("tess");
    assert.deepEqual([done.status, done.body.emailed, done.body.said], [200, false, "Invited Pia. Nobody can say whether the email went, so remind them if they don’t answer."]);
    assert.equal(read(`courseFacilitating/${done.body.inviteId}`).delivery, "sending");
    assert.equal((await invite("zach")).body.error, "Pia already has an invitation. Remind them instead.");
  });

  test("somebody who said no may be invited again, in a new document", async () => {
    fresh();
    const first = await invited();
    assert.equal((await answer("pia", first, { answer: "no" })).status, 200);
    const second = await invited();
    assert.notEqual(second, first);
    assert.equal(read(`courseFacilitating/${first}`).answer, "no");
  });
});

// ---------------------------------------------------------------------------
// 3. Reminders
// ---------------------------------------------------------------------------

describe("3. reminders", () => {
  test("the same email as it went, with its one line above it, to that one person", async () => {
    fresh();
    const inviteId = await invited();
    world.mail.length = 0;
    advance(12 * HOUR);
    const done = await remind("tess", inviteId);
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.deepEqual(done.body, { ok: true, emailed: true, said: "Emailed Pia a reminder." });
    const [sent] = world.mail;
    assert.deepEqual([sent.to, sent.kind, sent.subject], ["pia@example.com", "course-facilitator-invitation", "Would you facilitate AGI Strategy Fellowship this term?"]);
    assert.ok((await emailText(sent)).includes("A reminder: we'd still love an answer by Thu 11 Feb. Hi Pia, We'd like you to run a group on"));
    const stored = read(`courseFacilitating/${inviteId}`);
    assert.deepEqual([stored.reminders, stored.remindedAt.toISOString()], [1, new Date(NOW.getTime() + 12 * HOUR).toISOString()]);
  });

  test("twelve hours after the last email, three at most, none after an answer; each refusal writes nothing", async () => {
    fresh();
    const inviteId = await invited();
    const early = await remind("tess", inviteId);
    assert.deepEqual([early.status, early.body.error], [409, "Sent Thu 4 Feb at 2pm. You can remind Pia again after Fri 5 Feb at 2am."]);
    for (let n = 0; n < 3; n += 1) {
      advance(12 * HOUR);
      assert.equal((await remind("zach", inviteId)).status, 200, `reminder ${n + 1}`);
    }
    advance(12 * HOUR);
    const before = everything();
    const fourth = await remind("tess", inviteId);
    assert.deepEqual([fourth.status, fourth.body.error], [409, "Pia has had 3 reminders. You can’t send another."]);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 4);

    fresh();
    const other = await invited();
    assert.equal((await answer("pia", other, { answer: "no" })).status, 200);
    advance(13 * HOUR);
    const answered = await remind("tess", other);
    assert.deepEqual([answered.status, answered.body.error], [409, I.NOT_WAITING]);
  });

  test("after the day to answer by, a reminder may still go: nothing lapses", async () => {
    fresh();
    const inviteId = await invited();
    advance(10 * 24 * HOUR);
    assert.equal((await remind("tess", inviteId)).status, 200);
  });

  test("two presses at once send one reminder; one that did not go is not counted", async () => {
    fresh();
    const inviteId = await invited();
    advance(12 * HOUR);
    world.mail.length = 0;
    const both = await Promise.all([remind("tess", inviteId), remind("zach", inviteId)]);
    assert.deepEqual(both.map((each) => each.status).sort(), [200, 409]);
    assert.equal(world.mail.length, 1);
    advance(12 * HOUR);
    world.mailFate = () => "held";
    const failed = await remind("tess", inviteId);
    assert.deepEqual([failed.status, failed.body.error], [502, "The reminder to Pia didn’t go. Try again in a moment."]);
    assert.equal(read(`courseFacilitating/${inviteId}`).reminders, 1);
  });

  test("an account no longer approved is reminded of nothing, in the add's own sentence, before anything is claimed", async () => {
    for (const role of ["rejected", "pending"]) {
      fresh();
      const inviteId = await invited();
      world.db.poke("users/pia", { role });
      advance(12 * HOUR);
      world.mail.length = 0;
      const before = everything();
      const done = await remind("tess", inviteId);
      assert.deepEqual([done.status, done.body.error], [409, "Pia can’t be emailed: their account isn’t approved."], role);
      assert.equal(everything(), before, `${role}: nothing claimed`);
      assert.equal(world.mail.length, 0);
    }
  });

  test("refused before a current test, and for an invitation of another intake or none", async () => {
    fresh();
    const inviteId = await invited();
    advance(12 * HOUR);
    assert.equal((await remind("tess", "not-an-invitation")).status, 404);
    world.db.poke(settingsPath(INTAKE), { emailTests: { "facilitator-invitation": { byUid: "tess", at: NOW, wording: "words that were", to: "me" } } });
    assert.deepEqual([(await remind("tess", inviteId)).body.error], [I.TEST_FIRST]);
  });
});

// ---------------------------------------------------------------------------
// 4. The person
// ---------------------------------------------------------------------------

describe("4. the person invited", () => {
  const pageAs = (who, inviteId) => page.loadInvitationPage(world.db, made.sessionOf(who), inviteId, new Date());

  test("their page, and nobody else's: anybody else, an admin and the inviter included, is shown nothing of it", async () => {
    fresh();
    const inviteId = await invited("pia", { line: "We would be glad of you." });
    const theirs = await pageAs("pia", inviteId);
    assert.equal(theirs.kind, "invitation");
    assert.deepEqual(
      { state: theirs.state, courseName: theirs.courseName, weeks: theirs.weeks, from: theirs.from, line: theirs.line, senderName: theirs.senderName, senderLeads: theirs.senderLeads, leadFirst: theirs.leadFirst, confirmedOn: theirs.confirmedOn, guideHref: theirs.guideHref },
      { state: "open", courseName: COURSE, weeks: 5, from: "Mon 15 Feb", line: "We would be glad of you.", senderName: "Tess", senderLeads: true, leadFirst: "Tess", confirmedOn: null, guideHref: null },
    );
    assert.equal(I.senderUnder(theirs.senderName, theirs.senderLeads), "Tess, who leads the course");
    assert.equal(I.readsYourAnswers(theirs.leadFirst), "Tess and NAISI’s admins read your answers.");
    assert.equal(I.readsYourAnswers(null), "The course’s lead and NAISI’s admins read your answers.");
    assert.equal(I.pageLede(theirs.weeks, theirs.from), "One session a week for 5 weeks, from Mon 15 Feb. Three things, and you’re done.");
    for (const who of ["tess", "zach", "quinn", "claudia"]) assert.deepEqual(await pageAs(who, inviteId), { kind: "not-yours" }, who);
    // What anybody else is told is the invitation's own line, never the ask page's about an application.
    assert.equal(I.NOT_YOURS, "This page is for the person we invited. If that’s you, sign in with the account the invitation was sent to.");
    const pageFile = readFileSync(join(ROOT, "src", "app", "(app)", "learn", "facilitate", "invited", "[inviteId]", "page.tsx"), "utf8");
    assert.match(pageFile, /\{I\.NOT_YOURS\}/);
    assert.equal(/facilitatorAsks\/words/.test(pageFile), false, "the page draws the ask page's words");
    assert.deepEqual(await pageAs("pia", "nothing-here"), { kind: "not-yours" });
    const byAdmin = await invite("zach", { uid: "quinn", line: "Do say yes." });
    assert.deepEqual(
      [(await pageAs("quinn", byAdmin.body.inviteId)).senderLeads, I.senderUnder(goBy("zach"), false)],
      [false, goBy("zach")],
      "an admin who does not lead the course is named alone",
    );
  });

  test("the lead is named as reading the answers only while the intake's gate lets them read them", async () => {
    fresh();
    const inviteId = await invited();
    assert.equal((await pageAs("pia", inviteId)).leadFirst, "Tess");
    world.db.poke("users/tess", { suRecognised: false });
    const after = await pageAs("pia", inviteId);
    assert.equal(after.leadFirst, null, "a lead with no standing is named");
    assert.equal(I.readsYourAnswers(after.leadFirst), "The course’s lead and NAISI’s admins read your answers.");
    world.db.poke("users/tess", { suRecognised: true, role: "member" });
    assert.equal((await pageAs("pia", inviteId)).leadFirst, null, "a lead who is no longer committee is named");
    world.db.poke("users/tess", { role: "admin" });
    assert.equal((await pageAs("pia", inviteId)).leadFirst, "Tess", "an admin who leads the course reads the answers");
  });

  // An intake may have co-leads beside its lead: each is named as reading the answers while the intake's gate lets
  // them read them, the lead first, and a co-lead sends the invitation's test as the lead does.
  test("with co-leads, every lead the intake's gate lets read the answers is named, and a co-lead who stands may send the test", async () => {
    fresh();
    const inviteId = await invited();
    const termPath = `admissionRounds/${TERM}`;
    const term = read(termPath);
    // Yusuf (SU-recognised committee) stands; Quinn, a member, is named and below the bar.
    world.db.seed(termPath, { ...term, programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], coLeadUids: ["yusuf", "quinn"] } } });
    const first = (uid) => goBy(uid).split(/\s+/)[0];
    const theirs = await pageAs("pia", inviteId);
    assert.deepEqual(theirs.leadFirst, [first("tess"), first("yusuf")], "the lead, then the co-lead who stands; never one below the bar");
    assert.equal(I.readsYourAnswers(theirs.leadFirst), `${first("tess")}, ${first("yusuf")} and NAISI’s admins read your answers.`);
    assert.equal(theirs.senderLeads, true, "the lead who sent it still leads the course");
    assert.equal((await testLib.prepareInvitationTest(world.db, made.sessionOf("yusuf"), TERM, INTAKE)).ok, true, "a co-lead who stands sends the test");
    assert.equal((await testLib.prepareInvitationTest(world.db, made.sessionOf("quinn"), TERM, INTAKE)).status, 404, "a co-lead below the bar does not");
    // With the lead below the bar, the co-lead alone is named, as one name.
    world.db.poke("users/tess", { suRecognised: false });
    assert.equal((await pageAs("pia", inviteId)).leadFirst, first("yusuf"));
    assert.equal(I.readsYourAnswers(null), "The course’s lead and NAISI’s admins read your answers.");
  });

  test("the answer route: anybody else, and a guessed address, is \"There is no invitation here\"; view-as and signed out first", async () => {
    fresh();
    const inviteId = await invited();
    const before = everything();
    for (const who of ["tess", "zach", "quinn"]) {
      const done = await answer(who, inviteId, { answer: "no" });
      assert.deepEqual([done.status, done.body.error], [404, I.NOT_AN_INVITATION], who);
    }
    assert.equal((await answer("pia", "nothing-here", { answer: "no" })).status, 404);
    assert.equal((await answer(null, inviteId, { answer: "no" })).status, 401);
    assert.equal((await answer("pia", inviteId, { answer: "no" }, { viewAs: true })).status, 403);
    assert.deepEqual([(await answer("pia", inviteId, { answer: "maybe" })).status], [400]);
    assert.deepEqual([(await answer("pia", inviteId, { answer: "yes", why: "z".repeat(1001) })).status], [400]);
    assert.equal(everything(), before);
  });

  test("yes is refused until a main campus is said and a week is confirmed SINCE the invitation, then writes the answer and the standing together", async () => {
    fresh();
    // A confirmation from before the invitation does not count for it.
    world.db.seed("availability/pia", savedWeek(new Date("2027-01-04T09:00:00Z"), { mainCampus: null }));
    const inviteId = await invited();
    const path = `courseFacilitating/${inviteId}`;
    const before = everything();
    const noCampus = await answer("pia", inviteId, { answer: "yes", why: "I like a good argument." });
    assert.deepEqual([noCampus.status, noCampus.body.error], [409, campusWords.MAIN_CAMPUS_NEEDED]);
    world.db.seed("availability/pia", savedWeek(new Date("2027-01-04T09:00:00Z")));
    const stale = await answer("pia", inviteId, { answer: "yes", why: "I like a good argument." });
    assert.deepEqual([stale.status, stale.body.error], [409, I.CONFIRM_WEEK_FIRST]);
    world.db.seed("availability/pia", savedWeek(new Date("2027-02-04T15:00:00Z")));
    const noWhy = await answer("pia", inviteId, { answer: "yes", why: "  " });
    assert.deepEqual([noWhy.status, noWhy.body.error], [400, I.SAY_WHY]);
    assert.equal(read(path).answer, null);
    assert.equal(read(standingPath("pia")), undefined);
    assert.equal(everything() === before, false, "only the week moved, by the person's own saves");

    const yes = await answer("pia", inviteId, { answer: "yes", why: "I like a good argument." });
    assert.deepEqual([yes.status, yes.body], [200, { ok: true, answer: "yes" }]);
    const stored = read(path);
    assert.deepEqual([stored.answer, stored.answeredAt.toISOString(), stored.answers], ["yes", NOW.toISOString(), { why: "I like a good argument." }]);
    const standing = read(standingPath("pia"));
    assert.deepEqual(
      { ...standing, at: standing.at.toISOString() },
      {
        kind: "standing", runId: SPRING, termId: TERM, intakeId: INTAKE, uid: "pia", role: "facilitator", how: "invitation", byUid: "tess",
        at: NOW.toISOString(), availabilityAskedAt: null, availabilityAsks: 0, endedAt: null, endedByUid: "",
      },
    );
    assert.equal(S.availabilityNeeded(S.normaliseStanding(standing), null), false, "an invitation never reads Availability needed");
    assert.equal(world.mail.length, 1, "nobody is emailed at the yes");
    const after = await pageAs("pia", inviteId);
    assert.equal(after.state, "yes");
    assert.equal(I.facilitatingHeading(after.courseName), "You’re facilitating AGI Strategy Fellowship.");
    const again = await answer("pia", inviteId, { answer: "no" });
    assert.deepEqual([again.status, again.body.error], [409, I.ANSWERED_ALREADY]);
  });

  test("a yes whose write fails leaves the invitation unanswered and no standing", async () => {
    fresh();
    const inviteId = await invited();
    world.db.seed("availability/pia", savedWeek(new Date("2027-02-04T15:00:00Z")));
    world.db.beforeCommit = () => {
      throw new Error("the commit failed");
    };
    const done = await answer("pia", inviteId, { answer: "yes", why: "Because." });
    assert.equal(done.status, 500);
    assert.equal(read(`courseFacilitating/${inviteId}`).answer, null);
    assert.equal(read(standingPath("pia")), undefined);
  });

  /** Invite Pia, with a week and campuses she could say yes with, then change the world by `change`; answer the yes. */
  async function yesAfter(change) {
    fresh();
    const inviteId = await invited();
    world.db.seed("availability/pia", savedWeek(new Date("2027-02-04T15:00:00Z")));
    change();
    const before = everything();
    const done = await answer("pia", inviteId, { answer: "yes", why: "Glad to." });
    assert.deepEqual([done.status, done.body.error], [409, I.CLOSED]);
    assert.equal(everything(), before, "nothing is written");
    assert.equal(read(`courseFacilitating/${inviteId}`).answer, null);
    assert.equal(read(standingPath("pia")), undefined);
    assert.equal(world.mail.length, 1);
    return inviteId;
  }
  const termPath = `admissionRounds/${TERM}`;

  test("a yes once the intake names another run is closed, as the page says, and writes nothing", async () => {
    const inviteId = await yesAfter(() => {
      const term = read(termPath);
      world.db.seed(termPath, { ...term, programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], runId: "another-course-spring-2027__run00042" } } });
    });
    assert.equal((await pageAs("pia", inviteId)).kind, "closed");
  });

  test("a yes once the intake is gone from the term is closed, and writes nothing", async () => {
    await yesAfter(() => {
      const term = read(termPath);
      const programmes = { ...term.programmes };
      delete programmes[INTAKE];
      world.db.seed(termPath, { ...term, programmes });
    });
  });

  test("once the intake is gone, the person invited is shown closed with no course line, never told to sign in as themselves", async () => {
    fresh();
    const inviteId = await invited();
    const term = read(termPath);
    const programmes = { ...term.programmes };
    delete programmes[INTAKE];
    world.db.seed(termPath, { ...term, programmes });
    assert.deepEqual(await pageAs("pia", inviteId), { kind: "closed", courseLine: null });
    // Anybody else is still shown the page is somebody else's, and nothing of it.
    for (const who of ["tess", "zach", "quinn"]) assert.deepEqual(await pageAs(who, inviteId), { kind: "not-yours" }, who);
    const pageFile = readFileSync(join(ROOT, "src", "app", "(app)", "learn", "facilitate", "invited", "[inviteId]", "page.tsx"), "utf8");
    const start = pageFile.indexOf('if (model.kind === "closed")');
    assert.ok(start > 0, "the page has a closed answer");
    const closedBranch = pageFile.slice(start, pageFile.indexOf("\n  }\n", start));
    assert.match(closedBranch, /\{model\.courseLine \? <CourseLine courseLine=\{model\.courseLine\} \/> : null\}/, "the course line is drawn only with a course");
    assert.match(closedBranch, /\{I\.PAGE_HEADING\}/);
    assert.match(closedBranch, /\{I\.CLOSED\}/);
  });

  for (const status of ["completed", "cancelled"]) {
    test(`a yes on a run that is ${status} is closed, and writes nothing`, async () => {
      await yesAfter(() => world.db.poke(`courseRuns/${SPRING}`, { status }));
    });

    test(`on a run that is ${status} the page draws its closed answer with the course line, in every state, never the form`, async () => {
      fresh();
      const open = await invited("pia");
      const said = await invited("quinn");
      world.db.seed("availability/quinn", savedWeek(new Date("2027-02-04T15:00:00Z")));
      assert.equal((await answer("quinn", said, { answer: "yes", why: "Happy to help." })).status, 200);
      const turnedDown = await invite("tess", { uid: "nobody" });
      assert.equal(turnedDown.status, 200, JSON.stringify(turnedDown.body));
      assert.equal((await answer("nobody", turnedDown.body.inviteId, { answer: "no" })).status, 200);
      assert.deepEqual(
        [(await pageAs("pia", open)).state, (await pageAs("quinn", said)).state, (await pageAs("nobody", turnedDown.body.inviteId)).state],
        ["open", "yes", "no"],
      );
      world.db.poke(`courseRuns/${SPRING}`, { status });
      for (const [who, inviteId] of [["pia", open], ["quinn", said], ["nobody", turnedDown.body.inviteId]]) {
        const model = await pageAs(who, inviteId);
        assert.equal(model.kind, "closed", `${who}: the form or the answer is drawn on a course that is ${status}`);
        assert.equal(model.courseLine?.courseName, COURSE, `${who}: the course line`);
      }
    });
  }

  test("a closed course is said closed before anything is asked of the person: no main campus, no week, no why", async () => {
    const TERM_ARCHIVED = "This term is archived, so nothing more can be added to it.";
    const cases = [
      ["a run that is completed", () => world.db.poke(`courseRuns/${SPRING}`, { status: "completed" }), I.CLOSED],
      ["a run that is cancelled", () => world.db.poke(`courseRuns/${SPRING}`, { status: "cancelled" }), I.CLOSED],
      ["the intake naming another run", () => {
        const term = read(termPath);
        world.db.seed(termPath, { ...term, programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], runId: "another-course-spring-2027__run00042" } } });
      }, I.CLOSED],
      ["the intake gone from the term", () => {
        const term = read(termPath);
        const programmes = { ...term.programmes };
        delete programmes[INTAKE];
        world.db.seed(termPath, { ...term, programmes });
      }, I.CLOSED],
      ["an archived term", () => world.db.poke(termPath, { archived: true }), TERM_ARCHIVED],
    ];
    for (const [what, change, said] of cases) {
      fresh();
      const inviteId = await invited();
      // No week and no main campus on file, and no why: each would be asked first if the closed answer came later.
      assert.equal(read("availability/pia"), undefined);
      change();
      const before = everything();
      const done = await answer("pia", inviteId, { answer: "yes", why: "" });
      assert.deepEqual([done.status, done.body.error], [409, said], what);
      assert.equal(everything(), before, `${what}: nothing is written`);
    }
  });

  test("no records the answer alone, keeps no why, writes no standing and emails nobody", async () => {
    fresh();
    const inviteId = await invited();
    const done = await answer("pia", inviteId, { answer: "no", why: "Exams." });
    assert.deepEqual([done.status, done.body], [200, { ok: true, answer: "no" }]);
    const stored = read(`courseFacilitating/${inviteId}`);
    assert.deepEqual([stored.answer, stored.answers], ["no", { why: "" }]);
    assert.equal(read(standingPath("pia")), undefined);
    assert.equal(world.mail.length, 1);
    assert.equal((await pageAs("pia", inviteId)).state, "no");
    assert.equal(I.saidNoText(COURSE), "You said you can’t facilitate AGI Strategy Fellowship this term.");
  });

  test("an answer after the day to answer by is taken: nothing lapses", async () => {
    fresh();
    const inviteId = await invited();
    advance(9 * 24 * HOUR);
    world.db.seed("availability/pia", savedWeek(new Date(Date.now() - HOUR)));
    assert.equal((await answer("pia", inviteId, { answer: "yes", why: "Late, but keen." })).status, 200);
    assert.equal(read(standingPath("pia")).how, "invitation");
  });

  test("somebody added by hand in the meantime keeps the standing they have, and their answer is recorded", async () => {
    fresh();
    const inviteId = await invited();
    assert.equal((await call("zach", R.add.POST, P, { body: { uid: "pia", email: false } })).status, 200);
    world.db.seed("availability/pia", savedWeek(new Date("2027-02-04T15:00:00Z")));
    assert.equal((await answer("pia", inviteId, { answer: "yes", why: "Glad to." })).status, 200);
    assert.deepEqual([read(standingPath("pia")).how, read(standingPath("pia")).byUid], ["by-hand", "zach"]);
  });
});

// ---------------------------------------------------------------------------
// 5. The read route's `invited`
// ---------------------------------------------------------------------------

describe("5. the invited people, as the Facilitators view reads them", () => {
  test("for the intake's lead and an admin: who is waiting and who said no, never anybody's answers; nobody else, and no combined form", async () => {
    fresh();
    const pia = await invited("pia");
    const quinn = await invited("quinn");
    assert.equal((await answer("quinn", quinn, { answer: "no" })).status, 200);
    advance(8 * 24 * HOUR);
    for (const who of ["tess", "zach"]) {
      const done = await readAs(who);
      assert.equal(done.status, 200);
      assert.deepEqual(done.body.invited, [
        {
          inviteId: pia, uid: "pia", name: "Pia Marsh", first: "Pia", answer: null, invitedOn: "Thu 4 Feb", replyBy: "Thu 11 Feb", wasDue: true, saidOn: null,
          email: { subject: "Would you facilitate AGI Strategy Fellowship this term?", paragraphs: read(`courseFacilitating/${pia}`).email.paragraphs, button: "Answer" },
        },
        {
          inviteId: quinn, uid: "quinn", name: "Quinn Abel", first: "Quinn", answer: "no", invitedOn: "Thu 4 Feb", replyBy: "Thu 11 Feb", wasDue: false, saidOn: "Thu 4 Feb",
          email: { subject: "Would you facilitate AGI Strategy Fellowship this term?", paragraphs: read(`courseFacilitating/${quinn}`).email.paragraphs, button: "Answer" },
        },
      ]);
      assert.equal(JSON.stringify(done.body.invited).includes("@"), false, "never an address");
      assert.equal(JSON.stringify(done.body.invited).includes("/learn/facilitate"), false, "never the link");
    }
    const track = await readAs("yusuf");
    assert.equal("invited" in track.body, false, "a run's track lead by that alone reads none");
    const autumn = await readAs("zach", RUN.agi);
    assert.equal("invited" in autumn.body, false, "a combined form's run reads none");
  });

  test("a yes leaves the list, and the standing it made is listed with no group, said yes on its day", async () => {
    fresh();
    const pia = await invited("pia");
    world.db.seed("availability/pia", savedWeek(new Date("2027-02-04T15:00:00Z")));
    assert.equal((await answer("pia", pia, { answer: "yes", why: "I would enjoy it." })).status, 200);
    const done = await readAs("tess");
    assert.deepEqual(done.body.invited, []);
    assert.deepEqual(done.body.waiting.map((each) => [each.uid, each.how, each.addedOn, each.availabilityNeeded]), [["pia", "invitation", "Thu 4 Feb", false]]);
    assert.equal(JSON.stringify(done.body).includes("I would enjoy it."), false, "the answers are nobody's here");
    assert.equal(I.saidYesOn("Thu 4 Feb"), "Said yes, Thu 4 Feb");
  });

  test("the view draws the list, the dialog and its link only inside the intake's own branch", () => {
    const view = readFileSync(join(ROOT, "src", "features", "applications", "groups", "facilitators", "FacilitatorsWithNoGroup.tsx"), "utf8");
    assert.match(view, /<InvitedFacilitators\b/);
    assert.match(view, /\{I\.INVITE_THEM_INSTEAD\}/);
    assert.match(view, /setInvited\(body\.invited \?\? \[\]\)/);
    const shell = readFileSync(join(ROOT, "src", "features", "applications", "groups", "GroupFacilitators.tsx"), "utf8");
    assert.equal(/InvitedFacilitators/.test(shell), false, "never mounted outside the list that is drawn only on an intake");
    const dialog = readFileSync(join(ROOT, "src", "features", "applications", "groups", "facilitators", "InvitedFacilitators.tsx"), "utf8");
    assert.match(dialog, /I\.inviteButton\(named\)/);
    assert.match(dialog, /W\.emailName\(named\)/);
    assert.match(dialog, /THE_THREE_QUESTIONS/);
    assert.deepEqual([...I.THE_THREE_QUESTIONS], ["When are you free?", "Which campuses can you get to?", "Why do you want to facilitate this term?"]);
  });
});

// ---------------------------------------------------------------------------
// 6. Deletion
// ---------------------------------------------------------------------------

describe("6. the invitation goes with the person's account, and the inviter is cleared from it", () => {
  test("by the step that clears the asks", async () => {
    fresh();
    const pia = await invited("pia");
    const quinn = await invited("quinn");
    await deletion.clearFacilitatorAsks(world.db, "pia");
    assert.equal(read(`courseFacilitating/${pia}`), undefined);
    await deletion.clearFacilitatorAsks(world.db, "tess");
    assert.equal(read(`courseFacilitating/${quinn}`).byUid, "");
    assert.equal(M.normaliseInvitation(quinn, read(`courseFacilitating/${quinn}`)).uid, "quinn", "still an invitation");
  });

  test("the inviter's name goes with the inviter's account; their line stays, drawn with no name under it", async () => {
    fresh();
    const inviteId = await invited("pia", { line: "We would be glad of you." });
    const path = `courseFacilitating/${inviteId}`;
    assert.equal(read(path).senderName, goBy("tess"));
    const kept = { line: read(path).line, email: read(path).email };
    await deletion.clearFacilitatorAsks(world.db, "tess");
    const stored = read(path);
    assert.deepEqual([stored.byUid, stored.senderName], ["", ""]);
    assert.deepEqual({ line: stored.line, email: stored.email }, kept, "the line and the copy of the email as it went stay");
    const theirs = await page.loadInvitationPage(world.db, made.sessionOf("pia"), inviteId, new Date());
    assert.deepEqual([theirs.line, theirs.senderName, theirs.senderLeads], ["We would be glad of you.", "", false], "the page draws no name under the line");
    const pageFile = readFileSync(join(ROOT, "src", "app", "(app)", "learn", "facilitate", "invited", "[inviteId]", "page.tsx"), "utf8");
    assert.match(pageFile, /\{model\.senderName \? <figcaption>/, "the name under the line is drawn only when there is one");
  });
});

// ---------------------------------------------------------------------------
// 7. Who reads an invitation's answers
// ---------------------------------------------------------------------------

/**
 * EVERY FILE IN `src` THAT READS AN INVITATION'S ANSWERS: a file that names
 * the invitation's modules or its kind, and touches `answers`. The answers
 * are the person's own words for the course's lead and admins alone, so a new
 * reader is added here on purpose, with why.
 */
const ANSWER_READERS = {
  "src/lib/courses/facilitating/invitation.ts": "the record's shape and its normaliser: reads the stored answers into the record, and is read only by the store",
  "src/lib/courses/facilitating/invitationStore.ts": "the one store: `readInvitationsOfRun` is the staff reader, and `recordAnswerIn` writes the person's own answer",
};

function filesUnder(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...filesUnder(path));
    else if (/\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

describe("7. one reader of an invitation's answers", () => {
  test("every file that reads them is listed with why, and every listed file reads them", () => {
    const readers = [];
    for (const path of filesUnder(join(ROOT, "src"))) {
      // Code alone: a comment that mentions answers reads nothing.
      const text = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      const names = /facilitating\/invitation(Store)?["']|from "\.\/invitation(Store)?"|\bINVITATION_KIND\b/.test(text);
      if (names && /\.answers\b|\banswers\s*:/.test(text)) readers.push(relative(ROOT, path).split("\\").join("/"));
    }
    assert.deepEqual(readers.sort(), Object.keys(ANSWER_READERS).sort());
    for (const [file, why] of Object.entries(ANSWER_READERS)) assert.ok(why.length > 30, file);
  });

  test("the read route answers no `answers` and no `why`", () => {
    const route = readFileSync(join(ROOT, "src", "app", "api", "courses", "runs", "[runId]", "facilitators", "route.ts"), "utf8");
    assert.equal(/\.answers\b|\.why\b/.test(route), false);
  });
});
