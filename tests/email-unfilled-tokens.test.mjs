/**
 * No placement email carries an unfilled token, and every other email that
 * fills `{tokens}` is held to what it is known to do with one it has no value
 * for.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What this guards
 *
 * An email template is copy with `{tokens}` in it, and a token with no value
 * can reach a person as the characters an admin typed. Publishing an
 * allocation emails each placed person their group, its facilitators and its
 * first session, from data a group formed in a hurry may not have yet. Eight
 * things have to hold:
 *
 *  1. THE PLACEMENT EMAIL IS WRITTEN WHOLE OR NOT AT ALL. Its composer
 *     (`src/lib/courses/placementEmail.ts`) is run over the seed copy and over
 *     wording an admin could save, for every combination of values a group
 *     can lack: what it returns for a send never has a token in it, and what
 *     it cannot write it refuses, with the reason. The seed copy is the
 *     board's (course hub, October 2026), and the wording it
 *     replaced, which an admin may have saved, still composes as it did
 *     (`SAVED`): the composer's own rules are held on it, unchanged.
 *  2. EACH TOKEN HAS ITS RULE. The group's name and its first session are
 *     what the email is for: without one, publishing is refused. The
 *     facilitators and the room can be missing: their paragraph is left out.
 *     A value is text, whoever typed it. AND A MEETING LINK IS NEVER IN IT:
 *     an online group is told it is online and where its people find the
 *     link, because an email can be forwarded. Nor is a link that somebody
 *     typed into the group's room: a room with anything in it that a reader
 *     could follow is not printed, and its people are told where to find
 *     it. The composer is run over every arrangement of wording this file
 *     generates, and the handler against stored groups, for a link in its
 *     own field and for one typed into the room, and none of it is in what
 *     comes back.
 *  3. A MISSING VALUE TAKES ITS OWN UNIT, AND NOTHING BESIDE IT. A unit is
 *     a paragraph, a bullet, or text that stands outside both. The bullet
 *     beside it stays, no element is left empty by what was taken out, and
 *     a block that holds no token is never left out and never changed. Each
 *     is tested on its own, and every email the walk writes is held to all
 *     three. An INLINE token is worded to stand in its sentence or to go
 *     from it: with nothing to say it goes alone, the sentence closes up
 *     around it, and a unit left with nothing in it goes.
 *  4. WORDING OF ANY LENGTH IS READ IN STEP WITH ITS LENGTH. The composer and
 *     the question asked of a room are run over three hundred thousand
 *     characters of each shape that is slow to read the wrong way, and each
 *     has to answer, the cautious way, well inside a bound. What each
 *     pattern is allowed to look like is held in
 *     `tests/email-pattern-shapes.test.mjs`, with no clock. This is the part
 *     a pattern cannot show: a loop that reads the text again and again.
 *  5. NEITHER EMAIL PRINTS SOMETHING A READER COULD FOLLOW FROM A ROOM. The
 *     week's email ("Week N is open") asks the same function of the same room
 *     as the placement email, and the two are held to the same answer for
 *     every room this file tries.
 *  6. THE ROUTE REFUSES BEFORE IT DOES ANYTHING. The real handler is run
 *     against a stored run: a refusal stamps nothing and emails nobody, the
 *     sentence says what to set, and what does go out names the room, or
 *     says the group is online, and carries no token.
 *  7. AN ADMIN PROOFING THE WORDING SEES WHAT A PLACED PERSON WOULD, and the
 *     designer offers exactly the tokens the composer fills.
 *  8. THE CLASS. Every function in the tree that fills tokens is found and
 *     registered, both directions. A path that sends to people is run here on
 *     its own seed copy with every optional value absent, and the tokens it
 *     then leaves are compared with what is written beside it: none, for the
 *     placement email and the paths that already leave a sentence out; and,
 *     for the paths that follow the older convention of sending a token as
 *     typed so that the admin who wrote it notices, exactly the list recorded
 *     here. That list is measured on every run, so it cannot grow unseen.
 *
 * ## What it cannot see
 *
 * Wording an admin has saved on a live site: only the placement email is
 * proved against any wording at all. And a route that fills tokens in copy
 * its own admin wrote and sent (the member-application emails, a newsletter)
 * is registered with its reason, not run.
 *
 * Stubbed: `server-only`, `next/server`, the Admin SDK handle (a small store
 * of documents by path), the session, the view-as guard, the standing check,
 * the subscription and push doors, the suppression list and the mail door
 * (it records what it is handed).
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@react-email/render";
import { FIELD_VALUE_STUB, makeDb } from "./lib/applicationsStore.mjs";
import { calls, scanModule, walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { assertCostUnder, costOf } from "./lib/workCost.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const inSrc = (file) => relative(SRC, file).split(sep).join("/");

const world = { db: null, user: null, sent: [], subscribed: [], pushed: [], refuseMail: null };
globalThis.__placement = world;

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    [
      "next/server",
      "export class NextResponse {\n" +
        "  constructor(body, init) { this.body = body; this.status = (init && init.status) || 200; }\n" +
        "  static json(body, init) { return new NextResponse(body, init); }\n" +
        "}",
    ],
    ["firebase-admin/firestore", FIELD_VALUE_STUB],
    ["@/lib/firebase/admin", "export function getAdminDb() { return globalThis.__placement.db; }"],
    ["@/lib/firebase/session", "export async function getCurrentUser() { return globalThis.__placement.user; }"],
    [
      "@/lib/firebase/impersonation",
      "export async function assertNotImpersonating() { return null; }\n" +
        // Publish's route reaches an intake's placing reader, which asks these: no view-as session here.
        "export async function getImpersonator() { return null; }\n" +
        "export function markerIsLive(marker, currentUid) { return marker !== null && marker.actorUid !== currentUid; }",
    ],
    [
      "@/lib/firebase/eligibility",
      // Nobody stands on a run here (a track lead, a run facilitator), and the
      // lead of a programme stands as the standing table says a lead does: an
      // admin, or an SU-recognised committee member, read off their account.
      "const leadBar = (user) => user.role === 'admin' || (user.role === 'committee' && user.suRecognised === true);\n" +
        "export function holdsStanding(user, authority) {\n" +
        "  return authority === 'admissionRounds.leadUid' && leadBar(user);\n" +
        "}\n" +
        "export function isNamedWithStanding(user, authority, named) {\n" +
        "  return holdsStanding(user, authority) && [named].flat().includes(user.uid);\n" +
        "}",
    ],
    [
      "@/lib/firestore/suppression",
      "export async function isSuppressed() { return false; }\n" +
        // Publish's route reaches an intake's placing board, whose email beside it filters addresses: nobody is suppressed here.
        "export async function filterSuppressed(db, emails) { return { allowed: [...new Set(emails)], suppressed: [] }; }",
    ],
    [
      "@/lib/firestore/subscriptions",
      "export async function subscribe(db, args) { globalThis.__placement.subscribed.push(args.audienceId); return {}; }",
    ],
    [
      "@/lib/push/courseNotifications",
      "export async function mirrorCourseDecisionToPush(uid) { globalThis.__placement.pushed.push(uid); }",
    ],
    [
      "./send",
      // What the real door answers for a message it handed over, which the
      // course emails read to say what became of each one.
      "export async function sendEmail(args) {\n" +
        "  const w = globalThis.__placement;\n" +
        "  if (w.refuseMail && w.refuseMail(args)) throw new Error('the mail door refused');\n" +
        "  w.sent.push(args);\n" +
        "  return { messageId: 'm', delivered: [args.to], suppressed: [], held: [] };\n" +
        "}",
    ],
  ]),
});

const placement = await loadTs(join("lib", "courses", "placementEmail.ts"));
const facilitating = await loadTs(join("lib", "courses", "facilitatingEmail.ts"));
const incubatorStart = await loadTs(join("lib", "courses", "incubatorStartEmail.ts"));
const links = await loadTs(join("lib", "courses", "followable.ts"));
const seeds = await loadTs(join("lib", "firestore", "courseEmails.ts"));
const samples = await loadTs(join("features", "admin", "emailDesigns", "courseEmailSamples.ts"));
const courseMail = await loadTs(join("lib", "email", "courseApplicationEmails.ts"));
const enrolmentMail = await loadTs(join("lib", "email", "courseEnrolmentEmails.ts"));
const admissionMail = await loadTs(join("lib", "email", "admissionEmails.ts"));
const nudgeMail = await loadTs(join("lib", "email", "courseNudgeEmail.ts"));
const weekEmailWords = await loadTs(join("lib", "courses", "weekEmails", "words.ts"));
const WeekEmail = (await loadTs(join("emails", "WeekEmail.tsx"))).default;
const publish = await loadTs(join("app", "api", "courses", "runs", "[runId]", "allocation", "publish", "route.ts"));
const publishPlan = await loadTs(join("lib", "courses", "allocationPublish.ts"));
const courseRows = await loadTs(join("lib", "firestore", "courseApplications.ts"));
const courseRuns = await loadTs(join("lib", "firestore", "courses.ts"));

// A copy of the site that knows its own address, as every deployed one does:
// the facilitators' email Publish sends beside the placement email has a
// button to the group's page, and Publish refuses without one.
process.env.NEXT_PUBLIC_APP_URL = "https://naisi.invalid";

const SEED = seeds.courseTemplateDefaults["course-allocated"];
const TOKEN = /\{([a-zA-Z][a-zA-Z0-9_]*)\}/g;
/** The names of the `{tokens}` in a text. */
const tokensIn = (text) => [...new Set([...text.matchAll(TOKEN)].map((match) => match[1]))];

/** Every piece of text an email's blocks print. */
const printed = (blocks) =>
  blocks
    .map((block) =>
      block.type === "heading"
        ? block.text
        : block.type === "richText"
          ? block.html
          : `${block.alt ?? ""}\n${block.caption ?? ""}`,
    )
    .join("\n");
const textOf = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
/** A composed email as one reader would read it: the subject, then the words. */
const read = (email) => `${email.subject} | ${textOf(printed(email.blocks))}`;

/**
 * A way into a call, typed into a group's ROOM in the shapes people type
 * one. None of it may reach an email. Each holds the same three parts, which
 * is what the tests look for in what was written.
 */
const ROOMS_WITH_A_LINK = [
  "https://meet.example/j/8675309?pwd=opensesame",
  "Teams: https://meet.example/j/8675309?pwd=opensesame",
  "Hallward B12 or meet.example/j/8675309?pwd=opensesame",
  "www.meet.example/j/8675309 (pwd opensesame)",
  "msteams://meet.example/j/8675309?pwd=opensesame",
  "HTTPS://MEET.EXAMPLE/J/8675309?PWD=OPENSESAME",
  "Hallward B12 (or join: meet.example, id 8675309, opensesame)",
];
/** What to look for, in lower case: the host, the meeting's id and its password. */
const WAY_IN = ["meet.example", "8675309", "opensesame"];
/** What an email says in the stead of a room it will not print. */
const ON_THE_PAGE = "You'll find where it meets on your programme's page in the learning space.";

// ---------------------------------------------------------------------------
// The composer
// ---------------------------------------------------------------------------

const FACTS = {
  name: "Amara Okafor",
  courseTitle: "AI Safety Fundamentals",
  runLabel: "Autumn 2026",
  startDate: "Monday 26 October",
  groupName: "Group A",
  facilitatorNames: "Priya and Sam",
  firstSessionWhen: "Tuesday 27 October, 18:00",
  firstSessionWhere: { kind: "room", room: "Hallward B12" },
  // The values the board's seed copy says, from October 2026.
  programmeName: "AI Safety Fundamentals",
  weeklySlot: "Tuesdays at 6pm",
  firstSession: "Tue 27 Oct",
  firstSessionDay: "Tuesday",
  where: { kind: "room", room: "Hallward B12" },
  sessionMinutes: 120,
  facilitatorFirstNames: ["Priya", "Sam"],
  groupSize: 8,
  weekOneTime: "about 75 minutes",
  programmeUrl: "https://naisi.invalid/learn/run-1",
  leadName: "Jordan",
};
/** What the wording before the board's says and a group can lack. */
const OPTIONAL = ["facilitatorNames", "firstSessionWhere", "startDate"];
const ESSENTIAL = ["groupName", "firstSessionWhen"];
/** What the board's seed copy says and a group can lack: optional, then inline. */
const SEED_OPTIONAL = ["weekOneTime", "leadName", "where", "sessionMinutes", "facilitatorFirstNames", "groupSize"];
const SEED_ESSENTIAL = ["groupName", "firstSessionWhen", "weeklySlot", "firstSession", "programmeUrl"];

/** Every subset of a list. */
function subsets(list) {
  return list.reduce((all, item) => [...all, ...all.map((subset) => [...subset, item])], [[]]);
}
const without = (facts, absent) =>
  Object.fromEntries(Object.entries(facts).map(([key, value]) => [key, absent.includes(key) ? (Array.isArray(value) ? [] : null) : value]));

/** An element with nothing in it: what taking a value out must never leave behind. */
const EMPTY_SHELL = /<(p|li|ul|ol|blockquote|h[1-6]|div)\b[^>]*>\s*<\/\1>/i;

const heading = (text) => ({ id: `h-${text.length}`, type: "heading", text, level: 2 });
const rich = (html) => ({ id: `r-${html.length}`, type: "richText", html });

/**
 * THE WORDING THE SEED COPY HAD BEFORE IT TOOK THE BOARD'S (course hub,
 * October 2026), word for word, as an admin may have saved it in Email
 * designs. Every token in it is still on the email's list and filled as it
 * was, so it still composes exactly as it did; the composer's own rules
 * (units, shells, typed values, rooms) are held on it below, unchanged.
 */
const SAVED = {
  subject: "Your {courseTitle} group: first session {firstSessionWhen}",
  blocks: [
    heading("You've been placed, {firstName}"),
    rich(
      "<p>You're in <strong>{groupName}</strong> for {courseTitle} ({runLabel}).</p>" +
        "<p>Your group is facilitated by {facilitatorNames}.</p>" +
        "<p>Your first session is <strong>{firstSessionWhen}</strong>.</p>" +
        "<p>Where: {firstSessionWhere}</p>" +
        "<p>Everything you need is in the learning space on the website: the week's reading, your group's details and your progress.</p>" +
        "<p>Do the first week's reading before you come; the sessions work best when everyone arrives with opinions.</p>",
    ),
  ],
};

const SAVED_FULL =
  "Your AI Safety Fundamentals group: first session Tuesday 27 October, 18:00 | You've been placed, Amara " +
  "You're in Group A for AI Safety Fundamentals (Autumn 2026). Your group is facilitated by Priya and Sam. " +
  "Your first session is Tuesday 27 October, 18:00 . Where: Hallward B12 " +
  "Everything you need is in the learning space on the website: the week's reading, your group's details and your progress. " +
  "Do the first week's reading before you come; the sessions work best when everyone arrives with opinions.";

/** The board's email ("Your AGI Strategy group: Tuesdays at 6pm"), as the seed copy writes it with everything known. */
const BOARD_FULL =
  "Your AI Safety Fundamentals group: Tuesdays at 6pm | Hi Amara, " +
  "You’re in Group A. You’ll meet on Tuesdays at 6pm in Hallward B12, starting Tue 27 Oct. Sessions last 2 hours. " +
  "Priya and Sam are your facilitators. There are 8 of you. " +
  "Week 1’s reading takes about 75 minutes. Have a look before Tuesday. " +
  "Open your programme Jordan AI Safety Fundamentals lead, NAISI";

describe("each token has its rule", () => {
  test("the list is the email's whole token set, and the seed copy uses nothing outside it", () => {
    // The board's tokens joined the list in October 2026 (course hub).
    // The first nine stay for wording saved before then, which still sends.
    assert.deepEqual(placement.PLACEMENT_TOKEN_RULES, {
      firstName: "always",
      preferredName: "always",
      courseTitle: "always",
      runLabel: "always",
      groupName: "essential",
      firstSessionWhen: "essential",
      startDate: "optional",
      facilitatorNames: "optional",
      firstSessionWhere: "optional",
      programmeName: "always",
      firstSessionDay: "always",
      weeklySlot: "essential",
      firstSession: "essential",
      programmeUrl: "essential",
      weekOneTime: "optional",
      leadName: "optional",
      naisiSignOff: "optional",
      place: "inline",
      placeNote: "inline",
      sessionLength: "inline",
      yourFacilitators: "inline",
      groupSize: "inline",
    });
    const used = tokensIn(`${SEED.subject}\n${printed(SEED.blocks)}`);
    assert.deepEqual(used.filter((token) => !(token in placement.PLACEMENT_TOKEN_RULES)), []);
    for (const token of [
      "firstName",
      "groupName",
      "weeklySlot",
      "firstSession",
      "firstSessionDay",
      "programmeName",
      "programmeUrl",
      "weekOneTime",
      "leadName",
      "naisiSignOff",
      "place",
      "placeNote",
      "sessionLength",
      "yourFacilitators",
      "groupSize",
    ]) {
      assert.ok(used.includes(token), `the seed copy no longer says {${token}}`);
    }
    // And the wording before it is still the email's to fill, every token of it.
    const saved = tokensIn(`${SAVED.subject}\n${printed(SAVED.blocks)}`);
    assert.deepEqual(saved.filter((token) => !(token in placement.PLACEMENT_TOKEN_RULES)), []);
    for (const token of [...ESSENTIAL, "facilitatorNames", "firstSessionWhere"]) {
      assert.ok(saved.includes(token), `the saved wording no longer says {${token}}`);
    }
  });

  test("with everything known, the seed copy reads as the board does", () => {
    const email = placement.composePlacementEmail(SEED, FACTS);
    assert.equal(email.ok, true);
    assert.equal(read(email), BOARD_FULL);
  });

  test("the seed copy: no room yet takes the room out of its sentence, and nothing else", () => {
    const email = placement.composePlacementEmail(SEED, without(FACTS, ["where"]));
    assert.equal(email.ok, true);
    assert.equal(read(email), BOARD_FULL.replace(" in Hallward B12,", ","));
  });

  test("the seed copy: one facilitator, two, or none", () => {
    const one = placement.composePlacementEmail(SEED, { ...FACTS, facilitatorFirstNames: ["Priya"] });
    assert.equal(read(one), BOARD_FULL.replace("Priya and Sam are your facilitators.", "Priya is your facilitator."));
    const three = placement.composePlacementEmail(SEED, { ...FACTS, facilitatorFirstNames: ["Priya", "Sam", "Ana"] });
    assert.equal(read(three), BOARD_FULL.replace("Priya and Sam are your facilitators.", "Priya, Sam and Ana are your facilitators."));
    const none = placement.composePlacementEmail(SEED, without(FACTS, ["facilitatorFirstNames"]));
    assert.equal(read(none), BOARD_FULL.replace(" Priya and Sam are your facilitators.", ""));
  });

  test("the seed copy: a group of one has no sentence for its size, and with no facilitator either the paragraph goes", () => {
    assert.equal(read(placement.composePlacementEmail(SEED, { ...FACTS, groupSize: 1 })), BOARD_FULL.replace(" There are 8 of you.", ""));
    const email = placement.composePlacementEmail(SEED, { ...FACTS, groupSize: 1, facilitatorFirstNames: [] });
    assert.equal(read(email), BOARD_FULL.replace(" Priya and Sam are your facilitators. There are 8 of you.", ""));
    assert.doesNotMatch(printed(email.blocks), EMPTY_SHELL);
  });

  test("the seed copy: the length is the group's own, and with none the sentence goes", () => {
    assert.equal(read(placement.composePlacementEmail(SEED, { ...FACTS, sessionMinutes: 90 })), BOARD_FULL.replace("2 hours", "90 minutes"));
    assert.equal(read(placement.composePlacementEmail(SEED, { ...FACTS, sessionMinutes: 60 })), BOARD_FULL.replace("2 hours", "1 hour"));
    assert.equal(read(placement.composePlacementEmail(SEED, without(FACTS, ["sessionMinutes"]))), BOARD_FULL.replace(" Sessions last 2 hours.", ""));
  });

  test("the seed copy: with no time for week 1 its paragraph goes, and nothing else", () => {
    const email = placement.composePlacementEmail(SEED, without(FACTS, ["weekOneTime"]));
    assert.equal(read(email), BOARD_FULL.replace(" Week 1’s reading takes about 75 minutes. Have a look before Tuesday.", ""));
  });

  test("the seed copy: with no lead to sign it, NAISI signs it, as decision day does", () => {
    const email = placement.composePlacementEmail(SEED, without(FACTS, ["leadName"]));
    assert.equal(read(email), BOARD_FULL.replace("Jordan AI Safety Fundamentals lead, NAISI", "NAISI"));
  });

  test("the seed copy: an online group meets online, and is told where the link is, never the link", () => {
    const linked = placement.composePlacementEmail(SEED, { ...FACTS, where: { kind: "online", linkOnPage: true } });
    assert.equal(
      read(linked),
      BOARD_FULL.replace("at 6pm in Hallward B12,", "at 6pm online,").replace(
        "Sessions last 2 hours.",
        "Sessions last 2 hours. The link to join is on your programme’s page.",
      ),
    );
    const unlinked = placement.composePlacementEmail(SEED, { ...FACTS, where: { kind: "online", linkOnPage: false } });
    assert.equal(read(unlinked), BOARD_FULL.replace("at 6pm in Hallward B12,", "at 6pm online,"));
  });

  test("wording saved before the board's, with everything known, reads in full as it did", () => {
    const email = placement.composePlacementEmail(SAVED, FACTS);
    assert.equal(email.ok, true);
    assert.equal(read(email), SAVED_FULL);
  });

  test("a group with no facilitator yet: that paragraph is left out, and nothing else", () => {
    const email = placement.composePlacementEmail(SAVED, without(FACTS, ["facilitatorNames"]));
    assert.equal(email.ok, true);
    assert.equal(read(email), SAVED_FULL.replace(" Your group is facilitated by Priya and Sam.", ""));
  });

  test("a group with no room or link: the line about where is left out, and nothing else", () => {
    const email = placement.composePlacementEmail(SAVED, without(FACTS, ["firstSessionWhere"]));
    assert.equal(email.ok, true);
    assert.equal(read(email), SAVED_FULL.replace(" Where: Hallward B12", ""));
  });

  test("a group with no first session cannot be told when it meets: the email is refused", () => {
    for (const template of [SAVED, SEED]) {
      for (const absent of [["firstSessionWhen"], ["weeklySlot"], ["firstSession"], ["firstSessionWhen", "weeklySlot", "firstSession"]]) {
        // Said once, however many of the three a group lacks.
        assert.deepEqual(placement.composePlacementEmail(template, without(FACTS, absent)), { ok: false, problems: [{ kind: "no-first-session" }] }, absent.join("+"));
      }
    }
  });

  test("a group with no name cannot be told which group it is: the email is refused", () => {
    for (const template of [SAVED, SEED]) {
      const email = placement.composePlacementEmail(template, without(FACTS, ["groupName"]));
      assert.deepEqual(email, { ok: false, problems: [{ kind: "no-group-name" }] });
      assert.equal(placement.composePlacementEmail(template, { ...FACTS, groupName: "   " }).ok, false);
    }
  });

  test("a site that does not know its own address cannot give the email its button: the email is refused", () => {
    for (const template of [SAVED, SEED]) {
      assert.deepEqual(placement.composePlacementEmail(template, without(FACTS, ["programmeUrl"])), { ok: false, problems: [{ kind: "no-site-address" }] });
    }
  });

  test("an online group is told it is online, and where its people find the link to join", () => {
    const email = placement.composePlacementEmail(SAVED, { ...FACTS, firstSessionWhere: { kind: "online", linkOnPage: true } });
    assert.equal(email.ok, true);
    assert.equal(
      read(email),
      SAVED_FULL.replace("Where: Hallward B12", "Where: Online. The link to join is on your programme's page in the learning space."),
    );
  });

  test("an online group with no link yet is told it is online, and is promised no link", () => {
    const email = placement.composePlacementEmail(SAVED, { ...FACTS, firstSessionWhere: { kind: "online", linkOnPage: false } });
    assert.equal(email.ok, true);
    assert.equal(read(email), SAVED_FULL.replace("Where: Hallward B12", "Where: Online"));
  });
});

describe("the placement email is written whole or not at all", () => {
  /**
   * What every answer must be: finished with no token in it, or refused with
   * a reason. A finished one has no element left empty by what was taken out
   * of it, and every block of the wording that holds no token is in it,
   * untouched and in its place.
   */
  function wholeOrNot(template, facts, label) {
    const email = placement.composePlacementEmail(template, facts);
    if (email.ok) {
      assert.deepEqual(tokensIn(`${email.subject}\n${printed(email.blocks)}`), [], `${label}: a token was returned`);
      assert.ok(email.subject.length > 0, `${label}: no subject`);
      const untouched = template.blocks.filter((block) => tokensIn(printed([block])).length === 0);
      assert.deepEqual(email.blocks.filter((block) => untouched.includes(block)), untouched, `${label}: a block that holds no token was left out or changed`);
      for (const block of email.blocks) {
        // What an admin left empty is theirs. What this left empty is not allowed.
        if (block.type !== "richText" || untouched.includes(block)) continue;
        assert.doesNotMatch(block.html, EMPTY_SHELL, `${label}: an empty element was left in ${block.html}`);
        assert.match(block.html.replace(/<[^>]*>/g, ""), /\S/, `${label}: a block with nothing to show was sent`);
      }
    } else {
      assert.ok(email.problems.length > 0, `${label}: refused with no reason`);
      assert.equal("subject" in email, false, `${label}: a refusal carries an email`);
    }
    return email;
  }

  test("the seed copy, for every combination of values a group can lack", () => {
    // The board's seed copy (October 2026): six values a group can lack,
    // optional and inline, and five it cannot.
    let written = 0;
    for (const absent of subsets([...SEED_OPTIONAL, ...SEED_ESSENTIAL])) {
      const email = wholeOrNot(SEED, without(FACTS, absent), absent.join("+") || "nothing absent");
      const refused = absent.some((token) => SEED_ESSENTIAL.includes(token));
      assert.equal(email.ok, !refused, `absent: ${absent.join(", ")}`);
      if (email.ok) {
        written += 1;
        // Whatever is left out, no sentence is left with a hole or a stray space in it.
        const said = read(email);
        assert.doesNotMatch(said, / [,.]|  |\(\)/, said);
      }
    }
    assert.equal(written, 64, "every combination of the six values a group can lack is an email");
  });

  test("wording saved before the board's, for every combination of values a group can lack", () => {
    let written = 0;
    for (const absent of subsets([...OPTIONAL, ...ESSENTIAL])) {
      const email = wholeOrNot(SAVED, without(FACTS, absent), absent.join("+") || "nothing absent");
      const refused = absent.some((token) => ESSENTIAL.includes(token));
      assert.equal(email.ok, !refused, `absent: ${absent.join(", ")}`);
      if (email.ok) written += 1;
    }
    assert.equal(written, 8, "every combination of the three optional values is an email");
  });

  /** Wording an admin could save: every token, known or not, in every place it can sit. */
  const PIECES = [
    "{firstName}",
    "{preferredName}",
    "{courseTitle}",
    "{runLabel}",
    "{groupName}",
    "{firstSessionWhen}",
    "{startDate}",
    "{facilitatorNames}",
    "{firstSessionWhere}",
    "{facilitatorName}",
    "{sessionWhen}",
    "plain words",
    "<strong>{groupName}</strong> with {facilitatorNames}",
    '<a href="{firstSessionWhere}">here</a>',
  ];

  test("wording an admin could save, in every place a token can sit, for every combination", () => {
    // A small generator with a fixed seed, so a failure is the same failure every run.
    let state = 20261023;
    const next = (n) => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state % n;
    };
    const pick = () => PIECES[next(PIECES.length)];
    // The pieces this email can fill, for the block of lists below: with a
    // token it cannot fill in every bullet, almost nothing would be written
    // and the checks on what is written would have nothing to read.
    const FILLABLE = PIECES.filter((piece) => tokensIn(piece).every((token) => token in placement.PLACEMENT_TOKEN_RULES));
    const fillable = () => FILLABLE[next(FILLABLE.length)];
    let cases = 0;
    let leftOut = 0;
    const seen = { ok: 0, refused: 0 };
    for (let i = 0; i < 400; i += 1) {
      const template = {
        subject: `About ${pick()} and ${next(2) ? pick() : "your group"}`,
        blocks: [
          heading(`Hello ${pick()}`),
          rich(`<p>${pick()} then ${pick()}.</p><p>${pick()}</p><ul><li>${pick()}</li></ul>`),
          { id: "i", type: "image", url: "https://example.com/a.png", alt: `Picture of ${pick()}`, caption: next(2) ? pick() : undefined },
          { id: "d", type: "divider" },
          // The shapes the editor makes: a paragraph inside each bullet, a
          // list inside a bullet, a quote. And two it does not: text outside
          // any paragraph, and a bullet with no paragraph in it.
          rich(
            `<ul><li><p>${fillable()}</p></li><li><p>${fillable()}</p><ol><li><p>${fillable()}</p></li></ol></li></ul>` +
              `<blockquote><p>${fillable()}</p></blockquote>${fillable()}<ul><li>${fillable()}</li><li>${fillable()}</li></ul>`,
          ),
          // Two blocks an admin left with no token in them, and one left empty.
          rich("<p>🎉🎉🎉</p>"),
          { id: "h-empty", type: "heading", text: "", level: 3 },
          rich("<p></p>"),
          rich(`<p>Ends with ${pick()}</p>`),
        ],
      };
      for (const absent of subsets([...OPTIONAL, ...ESSENTIAL])) {
        const email = wholeOrNot(template, without(FACTS, absent), `case ${i}, absent ${absent.join("+")}`);
        seen[email.ok ? "ok" : "refused"] += 1;
        // An email that was written with something left out of its lists.
        if (email.ok && absent.length > 0 && printed(email.blocks).length < printed(placement.composePlacementEmail(template, FACTS).blocks ?? []).length) leftOut += 1;
        cases += 1;
      }
    }
    assert.equal(cases, 400 * 32);
    // Both answers are really reached, so neither branch of the check above is idle,
    // and so is an email with something taken out of it.
    assert.ok(seen.ok > 200 && seen.refused > 200 && leftOut > 100, JSON.stringify({ ...seen, leftOut }));
  });

  test("no arrangement of wording carries a way into the group's call, wherever it was typed and whatever the week is set to", () => {
    // The same generator, the same four hundred arrangements. Each is written
    // for a group whose stored session has a link, in its own field or typed
    // into the room, in every way a week can be set, through the function
    // that reads that session for the email.
    const LINK = "https://meet.example/j/8675309?pwd=opensesame";
    const stored = [
      { location: "", meetingUrl: LINK },
      { location: "Hallward B12", meetingUrl: LINK },
      ...ROOMS_WITH_A_LINK.map((location) => ({ location, meetingUrl: null })),
      { location: ROOMS_WITH_A_LINK[0], meetingUrl: LINK },
    ];
    let state = 20261023;
    const next = (n) => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state % n;
    };
    const pick = () => PIECES[next(PIECES.length)];
    let written = 0;
    const kinds = { online: 0, "on-page": 0, room: 0 };
    for (let i = 0; i < 400; i += 1) {
      const template = {
        subject: `About ${pick()} and ${next(2) ? pick() : "your group"}`,
        blocks: [
          heading(`Hello ${pick()}`),
          rich(`<p>${pick()} then ${pick()}.</p><p>${pick()}</p><ul><li>${pick()}</li></ul>`),
          { id: "i", type: "image", url: "https://example.com/a.png", alt: `Picture of ${pick()}`, caption: next(2) ? pick() : undefined },
          rich(`<p>Ends with ${pick()}</p><p>Where: {firstSessionWhere}</p>`),
        ],
      };
      for (const session of stored) {
        for (const mode of [null, "virtual", "in-person"]) {
          const where = placement.placementWhere(session, mode);
          if (where) kinds[where.kind] += 1;
          for (const proof of [false, true]) {
            const email = placement.composePlacementEmail(template, { ...FACTS, firstSessionWhere: where }, { proof });
            if (!email.ok) continue;
            written += 1;
            const all = `${email.subject}\n${printed(email.blocks)}`.toLowerCase();
            for (const part of WAY_IN) {
              assert.ok(!all.includes(part), `case ${i}, mode ${mode}, room ${JSON.stringify(session.location)}: the email carries ${part}`);
            }
          }
        }
      }
    }
    assert.ok(written > 5000 && kinds.online > 1500 && kinds["on-page"] > 1500 && kinds.room > 500, JSON.stringify({ written, kinds }));
  });

  test("a token the email does not fill is refused by name, wherever it sits", () => {
    const places = {
      subject: { ...SEED, subject: "Your {facilitatorName} group" },
      heading: { ...SEED, blocks: [heading("Hi {sessionWhen}"), ...SEED.blocks] },
      paragraph: { ...SEED, blocks: [...SEED.blocks, rich("<p>See {weekUrl}</p>")] },
      caption: { ...SEED, blocks: [...SEED.blocks, { id: "i", type: "image", url: "https://example.com/a.png", alt: "", caption: "{nope}" }] },
    };
    for (const [where, template] of Object.entries(places)) {
      const email = placement.composePlacementEmail(template, FACTS);
      assert.equal(email.ok, false, where);
      assert.ok(email.problems.some((problem) => problem.kind === "unknown-token" && problem.tokens.length === 1), where);
    }
  });

  test("a value that can be missing cannot go where it cannot be left out", () => {
    const inSubject = { ...SEED, subject: "Your group with {facilitatorNames}" };
    assert.equal(placement.composePlacementEmail(inSubject, FACTS).ok, true, "fine for a group that has one");
    assert.deepEqual(placement.composePlacementEmail(inSubject, without(FACTS, ["facilitatorNames"])), {
      ok: false,
      problems: [{ kind: "cannot-leave-out", tokens: ["facilitatorNames"], where: "subject" }],
    });

    // The shape the copy had before: the facilitators in the group's own sentence.
    const together = {
      subject: SEED.subject,
      blocks: [rich("<p>You're in <strong>{groupName}</strong> for {courseTitle} ({runLabel}), facilitated by {facilitatorNames}.</p>")],
    };
    const known = placement.composePlacementEmail(together, FACTS);
    assert.equal(known.ok, true);
    assert.ok(read(known).endsWith("You're in Group A for AI Safety Fundamentals (Autumn 2026), facilitated by Priya and Sam."));
    assert.deepEqual(placement.composePlacementEmail(together, without(FACTS, ["facilitatorNames"])), {
      ok: false,
      problems: [{ kind: "cannot-leave-out", tokens: ["facilitatorNames"], where: "paragraph" }],
    });
  });

  test("a heading whose value is missing is left out with it", () => {
    const template = { subject: SAVED.subject, blocks: [heading("Led by {facilitatorNames}"), ...SAVED.blocks] };
    assert.ok(read(placement.composePlacementEmail(template, FACTS)).includes("| Led by Priya and Sam You've been placed"));
    const email = placement.composePlacementEmail(template, without(FACTS, ["facilitatorNames"]));
    assert.equal(email.ok, true);
    assert.ok(!read(email).includes("Led by"));
  });
});

describe("a missing value takes its own unit, and nothing beside it", () => {
  const NO_FACILITATOR = without(FACTS, ["facilitatorNames"]);
  /** The rich text of one block of wording, written for a group with no facilitator. */
  const written = (html, facts = NO_FACILITATOR) => {
    const email = placement.composePlacementEmail({ subject: SEED.subject, blocks: [rich(html)] }, facts);
    assert.equal(email.ok, true, JSON.stringify(email.problems));
    return email.blocks.map((block) => block.html).join(" | ");
  };

  test("a bullet whose value is missing goes, and no empty bullet is left", () => {
    // As the editor writes a list: a paragraph inside each bullet.
    assert.equal(
      written("<p>You're in {groupName}.</p><ul><li><p>Led by {facilitatorNames}</p></li><li><p>Bring a laptop</p></li></ul>"),
      "<p>You're in Group A.</p><ul><li><p>Bring a laptop</p></li></ul>",
    );
    // And as a list is written by hand, with no paragraph in a bullet.
    assert.equal(
      written("<p>You're in {groupName}.</p><ul><li>Led by {facilitatorNames}</li><li>Bring a laptop</li></ul>"),
      "<p>You're in Group A.</p><ul><li>Bring a laptop</li></ul>",
    );
    assert.equal(
      written("<ol><li><p>{groupName}</p></li><li><p>Led by {facilitatorNames}</p></li><li><p>{firstSessionWhen}</p></li></ol>"),
      "<ol><li><p>Group A</p></li><li><p>Tuesday 27 October, 18:00</p></li></ol>",
    );
  });

  test("a list that held only that bullet goes with it, and so does a quote that held only that paragraph", () => {
    assert.equal(written("<p>{groupName}</p><ul><li><p>Led by {facilitatorNames}</p></li></ul><p>After</p>"), "<p>Group A</p><p>After</p>");
    assert.equal(written("<p>{groupName}</p><blockquote><p>Led by {facilitatorNames}</p></blockquote><p>After</p>"), "<p>Group A</p><p>After</p>");
    assert.equal(
      written("<p>{groupName}</p><ul><li><p>Led by {facilitatorNames}</p></li><li><p>Start {startDate}</p></li></ul>", without(FACTS, ["facilitatorNames", "startDate"])),
      "<p>Group A</p>",
    );
    // With space between the tags, as a file written by hand has.
    assert.equal(written("<p>{groupName}</p>\n<ul>\n  <li>\n    <p>Led by {facilitatorNames}</p>\n  </li>\n</ul>\n<p>After</p>"), "<p>Group A</p>\n\n<p>After</p>");
  });

  test("a list inside a bullet goes without the bullet it sits in", () => {
    assert.equal(
      written("<ul><li><p>{groupName}</p><ul><li><p>Led by {facilitatorNames}</p></li></ul></li><li><p>Bring a laptop</p></li></ul>"),
      "<ul><li><p>Group A</p></li><li><p>Bring a laptop</p></li></ul>",
    );
    // The bullet's own words stay when they are not in a paragraph either.
    assert.equal(written("<p>{groupName}</p><ul><li>Bring:<ul><li>Led by {facilitatorNames}</li></ul></li></ul>"), "<p>Group A</p><ul><li>Bring:</li></ul>");
  });

  test("text outside a paragraph is its own unit: it is not taken with what is beside it, and takes nothing with it", () => {
    assert.equal(written("<p>{groupName}</p><h3>Hello</h3>Led by {facilitatorNames}<p>End</p>"), "<p>Group A</p><h3>Hello</h3><p>End</p>");
    assert.equal(written("<p>{groupName}</p>Come along.<ul><li>{facilitatorNames}</li></ul>"), "<p>Group A</p>Come along.");
    assert.equal(written("Led by {facilitatorNames}<p>{groupName}</p>Come along."), "<p>Group A</p>Come along.");
  });

  test("a block that holds no token is never left out and never changed, whatever is in it", () => {
    const own = [
      rich("<p>🎉🎉🎉</p>"),
      rich("<p></p>"),
      rich("<p><br></p>"),
      rich(""),
      rich("<ul><li></li></ul>"),
      { id: "h0", type: "heading", text: "", level: 2 },
      { id: "h1", type: "heading", text: "✨", level: 3 },
      { id: "d", type: "divider" },
      { id: "i", type: "image", url: "https://example.com/a.png", alt: "" },
      { id: "v", type: "video", url: "https://example.com/v" },
    ];
    for (const facts of [FACTS, NO_FACILITATOR, without(FACTS, OPTIONAL)]) {
      for (const proof of [false, true]) {
        const email = placement.composePlacementEmail({ subject: SEED.subject, blocks: [...own, ...SEED.blocks] }, facts, { proof });
        assert.equal(email.ok, true);
        // The very same blocks, in their places, before the seed's own.
        assert.deepEqual(email.blocks.slice(0, own.length), own);
        for (const [index, block] of own.entries()) assert.equal(email.blocks[index], block, `block ${index} was copied or changed`);
      }
    }
  });

  test("a block a token was in is left out only when nothing is left to show", () => {
    // Behind the saved wording, whose first block is its heading.
    const only = (html) => placement.composePlacementEmail({ subject: SAVED.subject, blocks: [rich(html), ...SAVED.blocks] }, NO_FACILITATOR).blocks[0];
    // Everything in it went: the block goes, and no empty one is sent.
    assert.equal(only("<p>Led by {facilitatorNames}</p>").type, "heading");
    assert.equal(only("<ul><li><p>Led by {facilitatorNames}</p></li></ul>").type, "heading");
    // What it has left is a paragraph kept empty for space: nothing to show.
    assert.equal(only("<p>Led by {facilitatorNames}</p><p><br></p>").type, "heading");
    assert.equal(only("<p>Led by {facilitatorNames}</p><p>&nbsp;</p>").type, "heading");
    // Anything a reader would see keeps it: a line of emoji, a rule.
    assert.equal(only("<p>Led by {facilitatorNames}</p><p>🎉</p>").html, "<p>🎉</p>");
    assert.equal(only("<p>Led by {facilitatorNames}</p><hr>").html, "<hr>");
    assert.equal(only("<p>🎉 {groupName}</p>").html, "<p>🎉 Group A</p>");
  });

  test("a rule, a tag that closes nothing and a tag that never closes each count as something held", () => {
    // A rule inside the bullet: the bullet keeps it.
    assert.equal(written("<p>{groupName}</p><ul><li><p>Led by {facilitatorNames}</p><hr></li></ul>"), "<p>Group A</p><ul><li><hr></li></ul>");
    // Tags that cross: nothing round them is taken away, and none of them is swallowed.
    assert.equal(written("<p>{groupName}</p><ul><li>Led by {facilitatorNames}</ul></li>"), "<p>Group A</p><ul><li></ul></li>");
    // A bullet that never closes stays open, and so does its list.
    assert.equal(written("<p>{groupName}</p><ul><li>Led by {facilitatorNames}"), "<p>Group A</p><ul><li>");
    assert.equal(written("<p>{groupName}</p><ul><li>Led by {facilitatorNames}</ul>"), "<p>Group A</p><ul><li></ul>");
  });

  test("a paragraph an admin left empty on purpose is not taken with the bullet beside it", () => {
    assert.equal(written("<p>{groupName}</p><p></p><ul><li><p>Led by {facilitatorNames}</p></li></ul><p></p>"), "<p>Group A</p><p></p><p></p>");
    assert.equal(written("<ul><li></li><li><p>Led by {facilitatorNames}</p></li><li><p>{groupName}</p></li></ul>"), "<ul><li></li><li><p>Group A</p></li></ul>");
  });

  test("with everything known, every shape reads in full, exactly as it was written", () => {
    const html =
      "<p>You're in <strong>{groupName}</strong>.</p><ul><li><p>Led by {facilitatorNames}</p></li><li>Start {startDate}</li></ul>" +
      "Come along.<blockquote><p>{firstSessionWhere}</p></blockquote><hr><p></p>";
    assert.equal(
      written(html, FACTS),
      "<p>You're in <strong>Group A</strong>.</p><ul><li><p>Led by Priya and Sam</p></li><li>Start Monday 26 October</li></ul>" +
        "Come along.<blockquote><p>Hallward B12</p></blockquote><hr><p></p>",
    );
  });

  test("a proof leaves out exactly what a send leaves out", () => {
    for (const html of [
      "<p>{groupName}</p><ul><li><p>Led by {facilitatorNames}</p></li><li><p>Bring a laptop</p></li></ul>",
      "<p>{groupName}</p><h3>Hello</h3>Led by {facilitatorNames}<p>End</p>",
      "<p>{groupName}</p><blockquote><p>Led by {facilitatorNames}</p></blockquote>",
    ]) {
      const template = { subject: SEED.subject, blocks: [rich(html)] };
      const sent = placement.composePlacementEmail(template, NO_FACILITATOR);
      const proofed = placement.composePlacementEmail(template, NO_FACILITATOR, { proof: true });
      assert.deepEqual(proofed.blocks, sent.blocks, html);
    }
  });

  // The two limits that are the rule, and not an accident of it.
  test("lines inside one paragraph are one unit: a missing value takes the paragraph, as the copy rule says", () => {
    assert.equal(written("<p>{groupName}</p><p>Line one<br>Led by {facilitatorNames}<br>Line three</p>"), "<p>Group A</p>");
  });

  test("a token inside the tag that opens a paragraph is not filled: the email is refused, and names it", () => {
    const email = placement.composePlacementEmail({ subject: SEED.subject, blocks: [rich('<p title="{groupName}">Hello {firstName}</p>')] }, FACTS);
    assert.deepEqual(email, { ok: false, problems: [{ kind: "unknown-token", tokens: ["groupName"] }] });
  });
});

describe("an inline token takes only itself, and its sentence closes up", () => {
  // No room, no length, no facilitators, a group of one: every inline value
  // has nothing to say.
  const NOTHING = { ...FACTS, where: null, sessionMinutes: null, facilitatorFirstNames: [], groupSize: 1 };
  /** The rich text of one block of wording, written with `facts`. */
  const html = (wording, facts = NOTHING) => {
    const email = placement.composePlacementEmail({ subject: SEED.subject, blocks: [rich(wording)] }, facts);
    assert.equal(email.ok, true, wording);
    return email.blocks.map((block) => block.html).join("");
  };

  test("before a comma or a full stop, between two sentences, at either end: the space it leaves is closed up", () => {
    assert.equal(html("<p>On {weeklySlot} {place}, starting {firstSession}.</p>"), "<p>On Tuesdays at 6pm, starting Tue 27 Oct.</p>");
    assert.equal(html("<p>Meet {place}.</p>"), "<p>Meet.</p>");
    assert.equal(html("<p>One. {sessionLength} Two.</p>"), "<p>One. Two.</p>");
    assert.equal(html("<p>{yourFacilitators} {groupSize} Kept.</p>"), "<p>Kept.</p>");
    assert.equal(html("<p>Kept. {yourFacilitators}</p>"), "<p>Kept.</p>");
    // Filled, nothing is moved: the wording's own spaces stay as they were.
    assert.equal(html("<p>On {weeklySlot}  {place} ,</p>", FACTS), "<p>On Tuesdays at 6pm  in Hallward B12 ,</p>");
  });

  test("a unit left with nothing in it goes, and leaves no shell; a unit with something left stays", () => {
    assert.equal(html("<p>{groupName}</p><p>{yourFacilitators} {groupSize}</p>"), "<p>Group A</p>");
    assert.equal(html("<p>{groupName}</p><ul><li><p>{sessionLength}</p></li><li><p>{placeNote}</p></li></ul>"), "<p>Group A</p>");
    assert.equal(html("<p>{groupName}</p><p>{sessionLength} 🎉</p>"), "<p>Group A</p><p>🎉</p>");
    // A block whose every unit went is not sent.
    const email = placement.composePlacementEmail({ subject: SEED.subject, blocks: [rich("<p>{groupName}</p>"), rich("<p>{place}</p>")] }, NOTHING);
    assert.equal(email.blocks.length, 1);
  });

  test("it never refuses an email, beside an essential value, in a subject or in a heading", () => {
    assert.equal(html("<p>You’re in {groupName} {place}.</p>"), "<p>You’re in Group A.</p>");
    const email = placement.composePlacementEmail(
      { subject: "Your group {place}: {weeklySlot}", blocks: [heading("Meet {place}"), rich("<p>{groupName}</p>")] },
      NOTHING,
    );
    assert.equal(email.ok, true);
    assert.equal(email.subject, "Your group: Tuesdays at 6pm");
    // A heading left with nothing in it goes.
    const bare = placement.composePlacementEmail({ subject: SEED.subject, blocks: [heading("{place}"), rich("<p>{groupName}</p>")] }, NOTHING);
    assert.deepEqual(bare.blocks.map((block) => block.type), ["richText"]);
  });

  test("an optional value beside it still takes its unit, as it always has", () => {
    // `{weekOneTime}` is optional, not inline: its paragraph goes whole.
    assert.equal(html("<p>{groupName}</p><p>{sessionLength} Week 1 takes {weekOneTime}.</p>", without(NOTHING, ["weekOneTime"])), "<p>Group A</p>");
  });
});

describe("long hostile wording and rooms are answered in step with their length", () => {
  /**
   * Three hundred thousand characters of each shape that is slow to read the
   * wrong way: a run of `<`, lists inside lists, a bullet to every value, a
   * token to every word. Read again from every character, or walked outwards
   * again from every unit, the quickest of them takes several seconds, and
   * most take tens of seconds.
   *
   * THE BOUND IS THREE SECONDS for each case, for work that costs a few
   * hundredths of one here, so a core many times slower passes and a wrong
   * shape does not. It is what the work cost its own thread, read from the
   * CPU time it used, not how long the clock ran alone, so a machine busy
   * with other work adds no wait to it; a slower or shared core multiplies it,
   * which three seconds has room for (tests/lib/workCost.mjs). Nothing here
   * prints what it was handed.
   */
  const N = 300_000;
  const BOUND_MS = 3_000;
  const NO_FACILITATOR = without(FACTS, ["facilitatorNames"]);
  const write = (html, facts = NO_FACILITATOR) => placement.composePlacementEmail({ subject: SEED.subject, blocks: [rich(html)] }, facts);

  /** Run it, and hold it to the bound. What it answers is handed back to be checked. */
  function inTime(name, run) {
    const cost = costOf(run);
    assertCostUnder(cost, BOUND_MS, `${name}, ${N} characters, which is not in step with their length`);
    return cost.result;
  }
  /** A long answer compared without printing it. */
  const same = (actual, expected, name) => assert.ok(actual === expected, `${name}: not what was expected (${actual.length} characters against ${expected.length})`);

  test("a unit an inline token was left out of, closed up in one pass however much space is in it", () => {
    const nothing = { ...FACTS, where: null, facilitatorFirstNames: [], groupSize: 1 };
    const spaced = inTime("a run of space beside a missing inline value", () => write(`<p>{groupName}${" ".repeat(N)}{place}${" ".repeat(N)},</p>`, nothing));
    assert.equal(spaced.ok, true);
    same(spaced.blocks[0].html, "<p>Group A,</p>", "a run of space beside a missing inline value");
    const pairs = inTime("a missing inline value between thousands of commas", () => write(`<p>{groupName} ${"{place} , ".repeat(N / 10)}</p>`, nothing));
    same(pairs.blocks[0].html, `<p>Group A${",".repeat(N / 10)}</p>`, "a missing inline value between thousands of commas");
  });

  test("a run of `<` with no `>`: kept as text, and counted as something to show", () => {
    const run = "<".repeat(N);
    const beside = inTime("beside a filled paragraph", () => write(`<p>{groupName}</p>${run}`));
    assert.equal(beside.ok, true);
    same(beside.blocks[0].html, `<p>Group A</p>${run}`, "beside a filled paragraph");
    // The paragraph with the missing value goes. What is left is not a tag, so the block stays.
    const alone = inTime("beside a paragraph that is left out", () => write(`<p>Led by {facilitatorNames}</p>${run}`));
    assert.equal(alone.ok, true);
    same(alone.blocks[0].html, run, "beside a paragraph that is left out");
  });

  test("tags that open and never close: read once, and the token among them is filled", () => {
    const email = inTime("unclosed paragraphs", () => write(`${"<p ".repeat(N / 3)}{groupName}`));
    assert.equal(email.ok, true);
    same(email.blocks[0].html, `${"<p ".repeat(N / 3)}Group A`, "unclosed paragraphs");
    const lists = inTime("unclosed lists", () => write(`<p>{groupName}</p>${"<ul><li>".repeat(N / 8)}{facilitatorNames}`));
    assert.equal(lists.ok, true);
    same(lists.blocks[0].html, `<p>Group A</p>${"<ul><li>".repeat(N / 8)}`, "unclosed lists");
  });

  test("a list inside a list, many thousands deep, around one missing value: every shell goes, in one pass", () => {
    const depth = N / 8;
    const email = inTime("nested lists", () => write(`<p>{groupName}</p>${"<ul><li>".repeat(depth)}{facilitatorNames}${"</li></ul>".repeat(depth)}`));
    assert.equal(email.ok, true);
    same(email.blocks[0].html, "<p>Group A</p>", "nested lists");
  });

  test("a bullet to every value, many thousands of them: each goes, and the list with the last", () => {
    const bullets = N / 40;
    const all = inTime("every bullet missing", () => write(`<p>{groupName}</p><ul>${"<li><p>Led by {facilitatorNames}</p></li>".repeat(bullets)}</ul>`));
    assert.equal(all.ok, true);
    same(all.blocks[0].html, "<p>Group A</p>", "every bullet missing");
    const spaced = inTime("every bullet missing, with space between", () =>
      write(`<p>{groupName}</p><ul>${"\n  <li>\n    <p>{facilitatorNames}</p>\n  </li>".repeat(bullets)}\n</ul>`),
    );
    same(spaced.blocks[0].html, "<p>Group A</p>", "every bullet missing, with space between");
    const half = inTime("every other bullet missing", () =>
      write(`<p>{groupName}</p><ul>${"<li><p>{facilitatorNames}</p></li><li><p>kept</p></li>".repeat(bullets)}</ul>`),
    );
    same(half.blocks[0].html, `<p>Group A</p><ul>${"<li><p>kept</p></li>".repeat(bullets)}</ul>`, "every other bullet missing");
  });

  test("closing tags with nothing to close: kept, and nothing is taken away for them", () => {
    const stray = "</li>".repeat(N / 5);
    const email = inTime("stray closing tags", () => write(`<p>{groupName}</p><p>{facilitatorNames}</p>${stray}`));
    assert.equal(email.ok, true);
    same(email.blocks[0].html, `<p>Group A</p>${stray}`, "stray closing tags");
  });

  test("curly brackets with no token in them: read once, and none is taken for a token", () => {
    for (const [name, run] of [["open brackets", "{".repeat(N)], ["open brackets and letters", "{a".repeat(N / 2)], ["one bracket and a long word", `{${"a".repeat(N)}`]]) {
      const email = inTime(name, () => write(`${run}<p>{groupName}</p>`));
      assert.equal(email.ok, true, name);
      same(email.blocks[0].html, `${run}<p>Group A</p>`, name);
    }
    assert.deepEqual(inTime("tokens that never close", () => placement.unfilledTokens("{a_".repeat(N / 3))), []);
  });

  test("a token the email cannot fill, tens of thousands of times over: refused once, with every name", () => {
    // A hundred thousand names in one paragraph: each is noted once, without reading back through the others.
    const many = Array.from({ length: 100_000 }, (_, index) => `u${index}`);
    const oneUnit = inTime("one paragraph", () => write(`<p>{groupName} ${many.map((name) => `{${name}}`).join("")}</p>`));
    assert.equal(oneUnit.ok, false);
    assert.equal(oneUnit.problems.length, 1);
    assert.equal(oneUnit.problems[0].tokens.length, many.length);
    // Twenty thousand paragraphs with a name each: twenty thousand problems, each noted without reading the rest.
    const names = many.slice(0, 20_000);
    const manyUnits = inTime("a paragraph each", () => write(`<p>{groupName}</p>${names.map((name) => `<p>{${name}}</p>`).join("")}`));
    assert.equal(manyUnits.ok, false);
    assert.equal(new Set(manyUnits.problems.flatMap((problem) => problem.tokens)).size, names.length);
    // And the same problem, however many paragraphs have it, is one problem.
    const same1 = inTime("the same problem in every paragraph", () => write("<p>{groupName} {facilitatorNames}</p>".repeat(N / 36)));
    assert.deepEqual(same1.problems, [{ kind: "cannot-leave-out", tokens: ["facilitatorNames"], where: "paragraph" }]);
  });

  test("a typed value of any length goes in as one line of text", () => {
    const email = inTime("a name that is mostly space", () => write("<p>{groupName}</p>", { ...FACTS, groupName: `${" ".repeat(N)}x${" ".repeat(N)}y` }));
    assert.equal(email.ok, true);
    assert.equal(email.blocks[0].html, "<p>x y</p>");
    const room = inTime("a room that is a run of `<`", () =>
      write("<p>{groupName}</p><p>{firstSessionWhere}</p>", { ...FACTS, firstSessionWhere: placement.placementWhere({ location: "<".repeat(N), meetingUrl: null }, null) }),
    );
    assert.equal(room.ok, true);
    same(room.blocks[0].html, `<p>Group A</p><p>${"&lt;".repeat(N)}</p>`, "a room that is a run of `<`");
  });

  test("a room of any length is asked whether a reader could follow it, and answered the same", () => {
    const answers = {
      "a long word": ["a".repeat(N), false],
      "a long word, then an address": [`${"a".repeat(N)}://x`, true],
      "letters and dots": ["a.".repeat(N / 2), false],
      "letters and hyphens": ["a-".repeat(N / 2), false],
      "a dot, then a long word that ends in a digit": [`x.${"a".repeat(N)}9`, false],
      "a dot, then a long word": [`x.${"a".repeat(N)}`, true],
      "short words after dots, each ending in a digit": ["x.aa9".repeat(N / 5), false],
      "colons": [":".repeat(N), false],
      "colons and single slashes": [":/".repeat(N / 2), false],
      "the start of a scheme, over and over": ["tel".repeat(N / 3), false],
      "eight digits and a letter, over and over": ["1 2 3 4 5 6 7 8 x".repeat(Math.floor(N / 17)), false],
      "digits three dots apart": ["1...".repeat(N / 4), false],
      // A run of space is one space by the time the room is asked about.
      "digits three spaces apart": ["1   ".repeat(N / 4), true],
      "digits one space apart": ["1 ".repeat(N / 2), true],
      "numbers and dots with letters between": ["1.x".repeat(N / 3), false],
      "brackets, dots and hyphens": ["(.-".repeat(N / 3), false],
      "space": [`${" ".repeat(N)}x`, false],
    };
    for (const [name, [room, followable]] of Object.entries(answers)) {
      assert.equal(inTime(name, () => links.couldBeFollowed(room)), followable, name);
    }
    // And the week's email, which asks the same function of the same room.
    const session = { weekday: 2, startTimeLocal: "18:00", durationMinutes: 90, notes: "", location: `${"a".repeat(N)}://x`, meetingUrl: null };
    assert.equal(inTime("the reminder", () => nudgeMail.courseNudgeSessionWhere(session, null)), "");
  });

  test("text that is not well-formed counts as something to show, so the block it is in is kept", () => {
    const kept = (html) => {
      const email = write(`<p>Led by {facilitatorNames}</p>${html}`);
      return email.blocks.length === 1 && email.blocks[0].html === html;
    };
    // A `<` that opens nothing, a tag that never closes, and a tag with a `<` inside it.
    for (const html of ["<p> < </p>", "<", "<p", "<p>a < b</p>", '<a title="a<b"></a>', "<<>>"]) assert.ok(kept(html), html);
    // A whole tag with nothing in it is still nothing.
    for (const html of ["<p></p>", "<p><br></p>", "<span></span>", "<p>&nbsp;</p>"]) {
      assert.equal(write(`<p>Led by {facilitatorNames}</p>${html}`).blocks.length, 0, html);
    }
  });
});

describe("a value is text, whoever typed it", () => {
  const typed = {
    ...FACTS,
    name: "Dr <b>Ada</b>",
    groupName: 'Group <script>alert("x")</script> & Co',
    facilitatorNames: "Sam <img src=x onerror=1> and O'Neil",
    firstSessionWhere: { kind: "room", room: 'Room "B12" <i>upstairs</i>\nsecond line' },
  };

  test("nothing typed becomes markup in a rich-text block, and nothing becomes a second line", () => {
    const email = placement.composePlacementEmail(SAVED, typed);
    assert.equal(email.ok, true);
    const html = printed(email.blocks.filter((block) => block.type === "richText"));
    assert.ok(!/<script|<img|<i>|<b>/.test(html), html);
    assert.ok(html.includes("Group &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co"));
    assert.ok(html.includes("Sam &lt;img src=x onerror=1&gt; and O&#39;Neil"));
    assert.ok(html.includes("Where: Room &quot;B12&quot; &lt;i&gt;upstairs&lt;/i&gt; second line"));
    // What a reader sees is what was typed.
    assert.ok(read(email).includes('Group <script>alert("x")</script> & Co'));
  });

  test("the board's tokens take what was typed as text too, the room and the facilitators' first names among them", () => {
    const email = placement.composePlacementEmail(SEED, {
      ...typed,
      facilitatorFirstNames: ["Sam <img src=x onerror=1>", "O'Neil"],
      where: { kind: "room", room: 'Room "B12" <i>upstairs</i>\nsecond line' },
    });
    assert.equal(email.ok, true);
    const html = printed(email.blocks.filter((block) => block.type === "richText"));
    assert.ok(!/<script|<img|<i>|<b>/.test(html), html);
    assert.ok(html.includes("You’re in Group &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co."), html);
    assert.ok(html.includes("on Tuesdays at 6pm in Room &quot;B12&quot; &lt;i&gt;upstairs&lt;/i&gt; second line, starting"), html);
    assert.ok(html.includes("Sam &lt;img src=x onerror=1&gt; and O&#39;Neil are your facilitators."), html);
  });

  test("a name with curly brackets in it is not a token, and cannot stop an email being written", () => {
    const email = placement.composePlacementEmail(SAVED, { ...FACTS, name: "{groupName} {nope}", groupName: "Group {B}" });
    assert.equal(email.ok, true);
    assert.deepEqual(tokensIn(`${email.subject}\n${printed(email.blocks)}`), []);
    assert.ok(read(email).includes("You've been placed, (groupName) You're in Group (B) for"));
    // And in the board's words.
    const board = placement.composePlacementEmail(SEED, {
      ...FACTS,
      name: "{groupName} {nope}",
      groupName: "Group {B}",
      facilitatorFirstNames: ["{place}"],
      where: { kind: "room", room: "Room {B12}" },
    });
    assert.equal(board.ok, true);
    assert.deepEqual(tokensIn(`${board.subject}\n${printed(board.blocks)}`), []);
    assert.ok(read(board).includes("Hi (groupName), You’re in Group (B). You’ll meet on Tuesdays at 6pm in Room (B12), starting"), read(board));
    assert.ok(read(board).includes("(place) is your facilitator."), read(board));
  });
});

describe("where the first session is", () => {
  const session = (location, meetingUrl) => ({ location, meetingUrl });
  const LINK = "https://meet.example/abc";

  const ONLINE_WITH_LINK = { kind: "online", linkOnPage: true };

  test("a room, or online for a group that only has a link, and a room first when it has both", () => {
    assert.deepEqual(placement.placementWhere(session("Hallward B12", null), null), { kind: "room", room: "Hallward B12" });
    assert.deepEqual(placement.placementWhere(session("", LINK), null), ONLINE_WITH_LINK);
    assert.deepEqual(placement.placementWhere(session("Hallward B12", LINK), null), { kind: "room", room: "Hallward B12" });
    assert.equal(placement.placementWhere(session("  ", null), null), null);
  });

  test("the week's own switch decides which is live", () => {
    assert.deepEqual(placement.placementWhere(session("Hallward B12", LINK), "virtual"), ONLINE_WITH_LINK);
    assert.deepEqual(placement.placementWhere(session("Hallward B12", LINK), "in-person"), { kind: "room", room: "Hallward B12" });
    assert.deepEqual(
      placement.placementWhere(session("Hallward B12", null), "virtual"),
      { kind: "online", linkOnPage: false },
      "a week that is online is still online when nobody has added its link",
    );
    assert.equal(placement.placementWhere(session("", LINK), "in-person"), null, "a week in a room is said to be online");
  });

  test("the link is said to be on the page only when the page would draw it", () => {
    for (const bad of ["javascript:alert(1)", "meet.example/abc", "https://user:pw@meet.example/abc", "ftp://meet.example/abc"]) {
      assert.equal(placement.placementWhere(session("", bad), null), null, bad);
      assert.deepEqual(placement.placementWhere(session("", bad), "virtual"), { kind: "online", linkOnPage: false }, bad);
    }
  });

  test("what it answers has no room for an address", () => {
    const rooms = ["", "Hallward B12", ...ROOMS_WITH_A_LINK];
    for (const mode of [null, "virtual", "in-person"]) {
      for (const stored of rooms.flatMap((room) => [session(room, LINK), session(room, null)])) {
        const where = placement.placementWhere(stored, mode);
        if (!where) continue;
        assert.ok(Object.keys(where).every((key) => ["kind", "room", "linkOnPage"].includes(key)), JSON.stringify(where));
        assert.ok(!JSON.stringify(where).toLowerCase().includes("meet.example"), JSON.stringify(where));
      }
    }
  });

  test("a room with a way into a call typed into it is not a room to print", () => {
    for (const room of ROOMS_WITH_A_LINK) {
      assert.equal(links.couldBeFollowed(room), true, room);
      assert.deepEqual(placement.placementWhere(session(room, null), null), { kind: "on-page" }, room);
      assert.deepEqual(placement.placementWhere(session(room, null), "in-person"), { kind: "on-page" }, room);
      // A week that is online is online, whatever was typed into the room.
      assert.deepEqual(placement.placementWhere(session(room, null), "virtual"), { kind: "online", linkOnPage: false }, room);
    }
  });

  test("the email then says where to find it, in words true of a room and of a call, and prints none of what was typed", () => {
    for (const room of ROOMS_WITH_A_LINK) {
      const email = placement.composePlacementEmail(SAVED, { ...FACTS, firstSessionWhere: placement.placementWhere(session(room, null), null) });
      assert.equal(email.ok, true, room);
      assert.equal(read(email), SAVED_FULL.replace("Where: Hallward B12", `Where: ${ON_THE_PAGE}`), room);
      // The board's words: the room goes from the sentence, and a sentence says where to find it.
      const board = placement.composePlacementEmail(SEED, { ...FACTS, where: placement.placementWhere(session(room, null), null) });
      assert.equal(
        read(board),
        BOARD_FULL.replace(" in Hallward B12,", ",").replace(
          "Sessions last 2 hours.",
          "Sessions last 2 hours. You’ll find where it meets on your programme’s page.",
        ),
        room,
      );
    }
  });

  test("the composer asks again where it prints, whatever it was handed", () => {
    for (const room of ROOMS_WITH_A_LINK) {
      for (const proof of [false, true]) {
        const email = placement.composePlacementEmail(SAVED, { ...FACTS, firstSessionWhere: { kind: "room", room } }, { proof });
        assert.equal(email.ok, true, room);
        const all = `${email.subject}\n${printed(email.blocks)}`.toLowerCase();
        for (const part of WAY_IN) assert.ok(!all.includes(part), `${room}: the email carries ${part}`);
        assert.ok(read(email).includes(`Where: ${ON_THE_PAGE}`), room);
        // The board's words, handed the room as a room to print.
        const board = placement.composePlacementEmail(SEED, { ...FACTS, where: { kind: "room", room } }, { proof });
        assert.equal(board.ok, true, room);
        const boardAll = `${board.subject}\n${printed(board.blocks)}`.toLowerCase();
        for (const part of WAY_IN) assert.ok(!boardAll.includes(part), `${room}: the board's email carries ${part}`);
        assert.ok(read(board).includes("You’ll meet on Tuesdays at 6pm, starting Tue 27 Oct."), read(board));
        assert.ok(read(board).includes("You’ll find where it meets on your programme’s page."), read(board));
      }
      // The designer's sample goes the same way.
      const sample = samples.courseSampleTokens("course-allocated", "Alex Taylor");
      const proofed = placement.composePlacementEmail(SAVED, placement.placementFactsFromSample({ ...sample, firstSessionWhere: room }), { proof: true });
      assert.ok(!printed(proofed.blocks).toLowerCase().includes("meet.example"), room);
      const boardProof = placement.composePlacementEmail(SEED, placement.placementFactsFromSample({ ...sample, place: room }), { proof: true });
      assert.ok(!printed(boardProof.blocks).toLowerCase().includes("meet.example"), room);
    }
  });

  test("anything a reader could follow counts: an address, a host name, a long number", () => {
    for (const followable of [
      "http://meet.example",
      "zoommtg://meet.example/join?confno=1",
      // Each of the next six is caught by one shape and by no other.
      "webex://join/abc",
      "skype:roomname?call",
      "www.meet-example",
      "meet.example",
      "192.0.2.10/call",
      "Meeting id 867 5309 1234",
      "mailto:room@example.com",
      "tel:+441154960000",
      "ask room@example.com",
      "see teams.example/l/abc",
      "bit.example/x",
      "Dial in on 0115 496 0000",
      "(0115) 496-0000",
    ]) {
      assert.equal(links.couldBeFollowed(followable), true, followable);
      assert.deepEqual(placement.placementWhere(session(followable, null), null), { kind: "on-page" }, followable);
    }
  });

  test("an ordinary room is printed as it was typed", () => {
    for (const room of [
      "Hallward B12",
      "Hallward Library, B12",
      "Portland Building C.11",
      "Room 3.14, second floor",
      "No.5 Lecture Theatre",
      "Trent Building LG11 (ring the bell)",
      "George Green Library, Room A.1",
      "B12, 6pm to 7.30pm",
      "B12 on 27 October, 18:00",
      "Rooms 101, 102 and 103",
      "Coates Road Auditorium, e.g. the foyer",
      "Hotel: Room 4",
      "Café Aspire",
    ]) {
      assert.equal(links.couldBeFollowed(room), false, room);
      assert.deepEqual(placement.placementWhere(session(room, null), null), { kind: "room", room }, room);
    }
    for (const nothing of ["", "   ", null, undefined]) assert.equal(links.couldBeFollowed(nothing), false);
  });

  test("it errs towards not printing: a room that only looks like a host name is found on the page", () => {
    // The email still tells the person where to find their room, so this is the safe way to be wrong.
    for (const room of ["St.Peters Church hall", "Dr.Smith's office"]) {
      assert.equal(links.couldBeFollowed(room), true, room);
    }
  });
});

describe("what an admin is told when publishing is refused", () => {
  const said = (groups) => placement.placementRefusal(groups);
  const noSession = (name, why) => ({ name, problems: [{ kind: "no-first-session" }], noFirstSession: why });

  test("one sentence to each problem, each saying what to set", () => {
    assert.deepEqual(said([noSession("Group A", "no-session-time")]), [
      "Group A has no session time, so its people cannot be told when they first meet. Set its day and time, then publish again.",
    ]);
    assert.deepEqual(said([noSession("Group A", "no-session-time"), noSession("Group C", "no-session-time")]), [
      "2 groups have no session time, so their people cannot be told when they first meet: Group A and Group C. Set a day and time for each, then publish again.",
    ]);
    assert.deepEqual(said([noSession("Group A", "no-start-date"), noSession("Group B", "no-start-date")]), [
      "This run has no start date, so nobody can be told when their first session is. Set the start date on the run, then publish again.",
    ]);
    assert.deepEqual(said([noSession("Group A", "no-taught-week")]), [
      "This run’s plan has no taught week, so there is no first session to tell anybody about. Add a week to the run’s plan, then publish again.",
    ]);
    assert.deepEqual(said([{ name: "", problems: [{ kind: "no-group-name" }] }]), [
      "A group with people placed in it has no name, so they cannot be told which group they are in. Name the group, then publish again.",
    ]);
    assert.deepEqual(said([{ name: "Group A", problems: [{ kind: "unknown-token", tokens: ["facilitatorName", "weekUrl"] }] }]), [
      "The “Placed in a group” email uses {facilitatorName} and {weekUrl}, which this email cannot fill. Correct its wording in Email designs, then publish again.",
    ]);
    assert.deepEqual(
      said([{ name: "Group B", problems: [{ kind: "cannot-leave-out", tokens: ["facilitatorNames"], where: "paragraph" }] }]),
      [
        "Group B has no facilitator yet, and the “Placed in a group” email uses {facilitatorNames} in the same paragraph as the group or its first session, where it cannot be left out. " +
          "Fill it in for that group, or give {facilitatorNames} a paragraph of its own in Email designs, then publish again.",
      ],
    );
    assert.deepEqual(
      said([{ name: "Group B", problems: [{ kind: "cannot-leave-out", tokens: ["firstSessionWhere"], where: "subject" }] }]),
      [
        "Group B has no room or meeting link for its first session, and the “Placed in a group” email uses {firstSessionWhere} in its subject, where it cannot be left out. " +
          "Fill it in for that group, or take {firstSessionWhere} out of the subject in Email designs, then publish again.",
      ],
    );
  });

  test("every refusal the composer can make has a sentence, and none has a token-shaped hole in it", () => {
    assert.deepEqual(said([]), []);
    for (const problems of [
      [{ kind: "no-first-session" }],
      [{ kind: "no-group-name" }],
      [{ kind: "unknown-token", tokens: ["x"] }],
      [{ kind: "cannot-leave-out", tokens: ["startDate"], where: "paragraph" }],
      [{ kind: "cannot-leave-out", tokens: [], where: "subject" }],
    ]) {
      const sentences = said([{ name: "Group A", problems }]);
      assert.ok(sentences.length >= 1, JSON.stringify(problems));
      for (const sentence of sentences) assert.match(sentence, /then publish again\.$/, sentence);
    }
  });
});

describe("neither email prints something a reader could follow from a room", () => {
  const base = { weekday: 2, startTimeLocal: "18:00", durationMinutes: 90, notes: "" };
  const LINK = "https://meet.example/j/8675309?pwd=opensesame";
  /** The session the week's email is about: Tuesday 27 October at 6pm, GMT. */
  const STARTS = new Date("2026-10-27T18:00:00Z");
  /** "Week 1 is open" for a group whose session is stored this way, as the inbox reads it. */
  const reminder = async (session, mode) => {
    const words = weekEmailWords.weekOpenEmailWords(
      {
        courseTitle: "AI Safety Fundamentals",
        weekNumber: 1,
        weekTitle: "What is at stake",
        sessionAt: STARTS,
        where: nudgeMail.courseNudgeSessionWhere(session, mode),
        first: true,
        cancelled: false,
        change: "",
        asks: [{ kind: "readings", count: 2 }],
        weekUrl: "https://naisi.invalid/learn/run/weeks/1",
        feedbackUrl: "",
        staysOpen: true,
      },
      "Amara",
    );
    const text = (await render(WeekEmail({ words, notice: null }), { plainText: true })).replace(/\s+/g, " ");
    return { all: `${words.subject}\n${text}`, text };
  };
  /** When that session is, in the week's email's own words: the day, and the time it starts. */
  const WHEN = weekEmailWords.sessionAtWords(STARTS, "");

  test("the week's email's own words for when are what this file expects them to be", () => {
    assert.equal(WHEN, "Tue 27 Oct at 6pm");
  });

  test("the weekly reminder says nothing of a room with a way into a call typed into it", () => {
    for (const location of ROOMS_WITH_A_LINK) {
      for (const meetingUrl of [null, LINK]) {
        const session = { ...base, location, meetingUrl };
        for (const mode of [undefined, null, "in-person"]) {
          assert.equal(nudgeMail.courseNudgeSessionWhere(session, mode), "", `${location}, mode ${mode}`);
        }
        // A week that is online is online, whatever was typed into the room.
        assert.equal(nudgeMail.courseNudgeSessionWhere(session, "virtual"), "Online", location);
      }
    }
  });

  test("and the week's email that goes out carries none of it, and closes its sentence up", async () => {
    for (const location of ROOMS_WITH_A_LINK) {
      for (const mode of [null, "virtual", "in-person"]) {
        const mail = await reminder({ ...base, location, meetingUrl: LINK }, mode);
        for (const part of WAY_IN) assert.ok(!mail.all.toLowerCase().includes(part), `${location}, mode ${mode}: the email carries ${part}`);
        assert.deepEqual(tokensIn(mail.all), [], location);
        assert.ok(
          mail.text.includes(mode === "virtual" ? `Your first session is ${WHEN}, online.` : `Your first session is ${WHEN}.`),
          mail.text,
        );
      }
    }
  });

  test("an ordinary room is still in the week's email, as it was typed", async () => {
    for (const location of ["Hallward B12", "Portland Building C.11", "Room 3.14, second floor"]) {
      const session = { ...base, location, meetingUrl: null };
      assert.equal(nudgeMail.courseNudgeSessionWhere(session), location);
      assert.equal(nudgeMail.courseNudgeSessionWhere(session, "in-person"), location);
      assert.ok((await reminder(session, null)).text.includes(`Your first session is ${WHEN} in ${location}.`));
    }
  });

  test("a room that holds a link is never turned into Online: it may still be a room", () => {
    const session = { ...base, location: `Hallward B12 or ${LINK}`, meetingUrl: LINK };
    assert.equal(nudgeMail.courseNudgeSessionWhere(session), "");
    assert.equal(nudgeMail.courseNudgeSessionWhere(session, "in-person"), "");
    assert.deepEqual(placement.placementWhere(session, null), { kind: "on-page" });
  });

  test("the two emails agree on every room: what one will not print, the other will not either", () => {
    const rooms = [
      ...ROOMS_WITH_A_LINK,
      "Hallward B12",
      "Portland Building C.11",
      "St.Peters Church hall",
      "Dial in on 0115 496 0000",
      "Café Aspire",
      "",
    ];
    for (const location of rooms) {
      const session = { ...base, location, meetingUrl: null };
      for (const mode of [null, "in-person"]) {
        const placed = placement.placementWhere(session, mode);
        const weekly = nudgeMail.courseNudgeSessionWhere(session, mode);
        assert.equal(placed?.kind === "room", weekly !== "", `${JSON.stringify(location)}, mode ${mode}`);
        if (placed?.kind === "room") assert.equal(weekly, placed.room);
      }
    }
  });

  test("both ask the one function, and it is declared once", () => {
    const placementCode = codeOf("lib", "courses", "placementEmail.ts");
    const nudgeCode = codeOf("lib", "email", "courseNudgeEmail.ts");
    assert.ok(placementCode.includes('import { couldBeFollowed } from "./followable";'));
    assert.ok(nudgeCode.includes('import { couldBeFollowed } from "@/lib/courses/followable";'));
    assert.ok(nudgeCode.includes('const room = couldBeFollowed(location) ? "" : location;'));
    assert.ok(nudgeCode.includes('if (mode === "in-person") return room; if (location) return room;'), "the week's email prints the room as typed somewhere");
    const declared = [...walkSource(SRC)].filter((file) => /function couldBeFollowed\b/.test(readFileSync(file, "utf8")));
    assert.deepEqual(declared.map(inSrc), ["lib/courses/followable.ts"]);
  });
});

// ---------------------------------------------------------------------------
// The route, run against a stored run
// ---------------------------------------------------------------------------

const RUN = "run-1";
const ADMIN = { uid: "zach", email: "zach@example.com", role: "admin", displayName: "Zach Levin" };

const slot = (over = {}) => ({ weekday: 2, startTimeLocal: "18:00", durationMinutes: 90, location: "Hallward B12", meetingUrl: null, notes: "", ...over });
const group = (name, over = {}) => ({ runId: RUN, courseId: "course-1", name, facilitatorUids: ["priya", "sam"], session: slot(), ...over });

/**
 * A run with people placed in its groups. `groups` is `{ id: group }`, and
 * `people` is `{ uid: group id }`. Mon 26 Oct 2026 is the run's first day, so
 * a Tuesday group first meets on Tuesday 27 October. `naming` is the
 * programme on an application form that names the run, `{ kind, shortName,
 * leadUid }`: with none, no programme names it.
 */
function stage({
  run = {},
  groups = { a: group("Group A") },
  people = { amara: "a" },
  template = null,
  told = [],
  facilitatorsTold = [],
  naming = null,
  incubatorTemplate = null,
  extra = {},
} = {}) {
  const docs = {
    [`courseRuns/${RUN}`]: {
      courseId: "course-1",
      courseTitle: "AI Safety Fundamentals",
      label: "Autumn 2026",
      status: "applications-closed",
      startDate: "2026-10-26",
      weekPlan: [
        { kind: "week", weekNumber: 1, weekId: "w01" },
        { kind: "week", weekNumber: 2, weekId: "w02" },
      ],
      trackLeadUids: [],
      ...run,
    },
    "users/priya": { email: "priya@example.com", displayName: "Priya Shah", profile: { preferredName: "Priya" } },
    "users/sam": { email: "sam@example.com", displayName: "Sam Reed", profile: { preferredName: "Sam" } },
  };
  for (const [id, doc] of Object.entries(groups)) docs[`courseGroups/${id}`] = doc;
  for (const [uid, groupId] of Object.entries(people)) {
    const name = `${uid.charAt(0).toUpperCase()}${uid.slice(1)} Example`;
    docs[`users/${uid}`] = { email: `${uid}@example.com`, displayName: name, profile: { preferredName: name.split(" ")[0] } };
    docs[`courseApplications/${RUN}__${uid}`] = { runId: RUN, courseId: "course-1", uid, email: `${uid}@example.com`, displayName: name, status: "accepted" };
    docs[`courseEnrolments/${RUN}__${uid}`] = {
      runId: RUN,
      courseId: "course-1",
      uid,
      groupId,
      status: "active",
      role: "learner",
      ...(told.includes(uid) ? { allocatedEmailAt: new Date("2026-10-24T10:00:00Z") } : {}),
    };
  }
  if (template) docs["courseEmailTemplates/course-allocated"] = { templateId: "course-allocated", ...template };
  if (incubatorTemplate) {
    docs["courseEmailTemplates/course-allocated-incubator"] = { templateId: "course-allocated-incubator", ...incubatorTemplate };
  }
  if (naming?.leadUid) {
    // The programme's lead meets the bar a lead is appointed behind: an
    // SU-recognised committee member. `leadStands: false` stages one who no
    // longer does.
    docs[`users/${naming.leadUid}`] = {
      ...(docs[`users/${naming.leadUid}`] ?? {}),
      ...(naming.leadStands === false ? { role: "member" } : { role: "committee", suRecognised: true }),
    };
  }
  if (naming) {
    // The term's form, as the form editor stores one, with the one programme
    // that names this run.
    docs["admissionRounds/autumn-2026__n4m1ng"] = {
      formVersion: 2,
      kind: "enrolment",
      label: "Autumn 2026",
      status: "deciding",
      programmeIds: ["the-programme"],
      programmes: {
        "the-programme": {
          kind: naming.kind,
          name: naming.name ?? naming.shortName,
          shortName: naming.shortName,
          facts: "",
          starts: "",
          places: 6,
          leadUid: naming.leadUid,
          reviewerUids: [],
          useScores: false,
          runId: RUN,
        },
      },
      questionSetIds: [],
    };
  }
  // A group whose facilitators an earlier Publish told already.
  for (const id of facilitatorsTold) {
    for (const uid of groups[id].facilitatorUids) {
      docs[`courseNudges/facilitating__${RUN}__${id}__${uid}`] = { kind: "group-facilitating", runId: RUN, groupId: id, uid, state: "sent" };
    }
  }

  // Anything else the run holds (its weeks), as stored.
  Object.assign(docs, extra);
  const db = makeDb(docs, { now: new Date("2026-10-24T12:00:00Z") });
  // The route caps each of its two queries, which the store has no word for.
  const withLimit = (query) => ({ ...query, where: (...filter) => withLimit(query.where(...filter)), limit: () => withLimit(query) });
  const collection = db.collection;
  db.collection = (name) => withLimit(collection(name));
  Object.assign(world, { db, user: ADMIN, sent: [], subscribed: [], pushed: [], refuseMail: null });
  return db;
}

/** What a press of Publish would do now, as an admin's board reads it: the plan every press reads. */
async function planNow() {
  const run = courseRuns.normalizeCourseRun(RUN, (await world.db.collection("courseRuns").doc(RUN).get()).data());
  const rows = (await world.db.collection("courseApplications").where("runId", "==", RUN).get()).docs.map((doc) =>
    courseRows.normalizeCourseApplication(doc.id, doc.data()),
  );
  return publishPlan.loadPublishPlan(world.db, run, {
    accepted: rows.filter((row) => row.status === "accepted"),
    adminOnly: false,
  });
}

/**
 * A press of Publish as the board makes one: with the number its button
 * shows, worked out by the plan Publish reads, and with a test of the wording
 * in force already recorded, so these tests are about the emails. The test
 * itself, and a press refused for the want of one, are executed in
 * tests/course-hub-publish-routes.test.mjs.
 */
async function press() {
  const plan = await planNow();
  await publishPlan.recordPublishTest(world.db, RUN, ADMIN.uid, plan.wording);
  const body = JSON.stringify({ emails: publishPlan.pressBatch(plan).emails });
  return publish.POST(new Request("http://naisi.invalid/api", { method: "POST", body }), { params: Promise.resolve({ runId: RUN }) });
}
/** The facilitators' email, which Publish sends beside each group's. */
const isFacilitating = (mail) => mail.subject.startsWith("You’re facilitating");
/** The emails that told people their group. */
const placedMail = () => world.sent.filter((mail) => !isFacilitating(mail));
const stored = async (path) => {
  const [collection, id] = path.split("/");
  return (await world.db.collection(collection).doc(id).get()).data();
};
/** One sent email as its reader gets it: the subject, the words, and the HTML they came from. */
async function opened(mail) {
  const html = await render(mail.react);
  return { to: mail.to, subject: mail.subject, html, text: textOf(html.replace(/<head[\s\S]*?<\/head>/i, "")) };
}

/** The day `stage` stores its run on, Sat 24 Oct 2026: the run's first session is still to come. */
const STAGED_NOW = new Date("2026-10-24T12:00:00Z");

describe("publishing an allocation", { concurrency: false }, () => {
  test("everybody is emailed their group, its facilitators, and when and where it first meets", async (t) => {
    // The email names the day the group meets from, which is read off the clock.
    t.mock.timers.enable({ apis: ["Date"], now: STAGED_NOW });
    stage({ people: { amara: "a", ben: "a" } });
    const response = await press();
    // The answer says what became of every email, people's and facilitators'
    // apart (course hub's Publish, October 2026): until then it was
    // `emailed` and `skipped`, and `skipped` counted failures with the rest.
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.deepEqual(response.body.report.people, { sent: 2, held: 0, suppressed: 0 });
    assert.deepEqual([response.body.report.failed, response.body.report.noAddress], [[], []]);
    assert.deepEqual(placedMail().map((mail) => mail.to), ["amara@example.com", "ben@example.com"]);
    // Each of the group's facilitators is told too, once, after the people.
    assert.deepEqual(world.sent.filter(isFacilitating).map((mail) => mail.to), ["priya@example.com", "sam@example.com"]);
    const mail = await opened(world.sent[0]);
    // The board's words, since October 2026: the weekly time in
    // the subject; the group, its room, the day it meets from and how long
    // its sessions last; its facilitators by first name and how many are in
    // it; the button; and, no programme naming the run, NAISI's sign-off.
    // Until then the subject was "first session Tue 27 Oct, 6pm", and the
    // body said each fact on a line of its own.
    assert.equal(mail.subject, "Your AI Safety Fundamentals group: Tuesdays at 6pm");
    assert.ok(
      mail.text.includes(
        "Hi Amara, You’re in Group A. You’ll meet on Tuesdays at 6pm in Hallward B12, starting Tue 27 Oct. " +
          "Sessions last 90 minutes. Priya and Sam are your facilitators. There are 2 of you. Can you make this time most weeks? Tell us on your programme page. If you’ll miss the odd week, say which and whoever runs your sessions will know. If you can’t make most weeks, say why and which other times would work, and we’ll do our best to move you to another group. You keep your place either way. You can also email ai-safety@uonsu.com . Yes Most weeks, not all No, I need a different time NAISI",
      ),
      mail.text,
    );
    // Every button opens the programme's page at its "Can you make this time most weeks?" card: all three of them.
    assert.ok(mail.html.includes(`href="https://naisi.invalid/learn/${RUN}#your-group-time"`), "the button leads to the programme's page");
    assert.equal(mail.html.split(`href="https://naisi.invalid/learn/${RUN}#your-group-time"`).length - 1, 3, "not three buttons to the card");
    assert.ok((await stored(`courseEnrolments/${RUN}__amara`)).allocatedEmailAt, "the person told is not stamped");
    assert.ok((await stored(`courseRuns/${RUN}`)).allocationPublishedAt);
    assert.deepEqual(world.pushed, ["amara", "ben"]);
  });

  test("the first session is written as the boards write a session: the short date, a comma, the time of day", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: STAGED_NOW });
    const groups = {
      a: group("Group A", { session: slot({ startTimeLocal: "12:00" }) }),
      b: group("Group B", { session: slot({ weekday: 3, startTimeLocal: "09:00" }) }),
      c: group("Group C", { session: slot({ weekday: 4, startTimeLocal: "18:30" }) }),
      d: group("Group D", { session: slot({ weekday: 1, startTimeLocal: "00:00" }) }),
    };
    const people = { amara: "a", ben: "b", chloe: "c", dev: "d" };
    // {firstSessionWhen} is the saved wording's (the seed copy says the
    // board's words since October 2026), and it is still written this way.
    stage({ groups, people, template: SAVED });
    const response = await press();
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.deepEqual(
      Object.fromEntries(placedMail().map((mail) => [mail.to, mail.subject])),
      {
        "amara@example.com": "Your AI Safety Fundamentals group: first session Tue 27 Oct, 12pm",
        "ben@example.com": "Your AI Safety Fundamentals group: first session Wed 28 Oct, 9am",
        "chloe@example.com": "Your AI Safety Fundamentals group: first session Thu 29 Oct, 6:30pm",
        // The run's first day is a Monday, so a Monday group meets on it.
        "dev@example.com": "Your AI Safety Fundamentals group: first session Mon 26 Oct, 12am",
      },
    );
    // Nothing of the old long form, and no 24-hour clock.
    for (const mail of placedMail()) assert.doesNotMatch(mail.subject, /October|\d{2}:\d{2}/, mail.subject);

    // The seed copy: the weekly time in the subject and the short date it meets from, in the same words.
    stage({ groups, people });
    assert.equal((await press()).status, 200);
    const said = Object.fromEntries(
      await Promise.all(placedMail().map(async (mail) => [mail.to, [mail.subject, /starting ([^.]*)\./.exec((await opened(mail)).text)?.[1]]])),
    );
    assert.deepEqual(said, {
      "amara@example.com": ["Your AI Safety Fundamentals group: Tuesdays at 12pm", "Tue 27 Oct"],
      "ben@example.com": ["Your AI Safety Fundamentals group: Wednesdays at 9am", "Wed 28 Oct"],
      "chloe@example.com": ["Your AI Safety Fundamentals group: Thursdays at 6:30pm", "Thu 29 Oct"],
      "dev@example.com": ["Your AI Safety Fundamentals group: Mondays at 12am", "Mon 26 Oct"],
    });
    for (const mail of await Promise.all(placedMail().map(opened))) assert.doesNotMatch(mail.text, /October|\d{2}:\d{2}/, mail.text);
  });

  test("no email from the route carries a token, whatever its groups lack", async () => {
    stage({
      groups: {
        a: group("Group A"),
        b: group("Group B", { facilitatorUids: [] }),
        c: group("Group C", { session: slot({ location: "" }) }),
        d: group("Group D", { facilitatorUids: [], session: slot({ location: "", meetingUrl: "https://meet.example/d" }) }),
      },
      people: { amara: "a", ben: "b", chloe: "c", dev: "d" },
    });
    const response = await press();
    assert.deepEqual([response.status, response.body.report.people.sent], [200, 4]);
    // The facilitators of the two groups that have them, each told once a group.
    assert.equal(response.body.report.facilitators.sent, 4);
    const mails = await Promise.all(world.sent.map(opened));
    for (const mail of mails) assert.deepEqual(tokensIn(`${mail.subject}\n${mail.html}`), [], mail.to);
    const of = (uid) => mails.find((mail) => mail.to === `${uid}@example.com`).text;
    const told = (uid) => mails.filter((mail) => mail.to === `${uid}@example.com`).map((mail) => mail.text);
    // A group with no room yet: its facilitators' email goes, and its
    // sentence names no place (the board's words since October 2026; until
    // then a line of its own, "Where: Hallward B12", left out whole).
    const [aboutA, aboutC] = told("priya");
    assert.ok(aboutA.includes("Group A meets on Tuesdays at 6pm in Hallward B12, from"), aboutA);
    assert.ok(aboutC.includes("Group C meets on Tuesdays at 6pm, from") && !aboutC.includes("Hallward") && !aboutC.includes("Where:"), aboutC);
    // The people's emails in the board's words (October 2026; until then each
    // fact had a line of its own, "Where: Hallward B12" and "Your group is
    // facilitated by Priya and Sam.").
    assert.ok(of("amara").includes("Priya and Sam are your facilitators.") && of("amara").includes("at 6pm in Hallward B12, starting"), of("amara"));
    // No facilitator yet: the email goes, without that sentence.
    assert.ok(!of("ben").includes("your facilitator") && of("ben").includes("You’re in Group B.") && of("ben").includes("at 6pm in Hallward B12, starting"), of("ben"));
    // No room: the email goes, and its sentence names no place.
    assert.ok(of("chloe").includes("You’ll meet on Tuesdays at 6pm, starting") && of("chloe").includes("Priya and Sam are your facilitators."), of("chloe"));
    // Online: it says so, and where the link is. The link itself is not in the email.
    assert.ok(
      of("dev").includes("You’ll meet on Tuesdays at 6pm online, starting") &&
        of("dev").includes("The link to join is on your programme’s page.") &&
        !of("dev").includes("your facilitator"),
      of("dev"),
    );
    for (const mail of mails) assert.ok(!mail.html.includes("meet.example"), `${mail.to} was emailed a meeting link`);
  });

  test("no email from the route carries a link typed into a group's room, and its people are told where to look", async () => {
    stage({
      groups: Object.fromEntries(ROOMS_WITH_A_LINK.map((location, index) => [`g${index}`, group(`Group ${index + 1}`, { session: slot({ location }) })])),
      people: Object.fromEntries(ROOMS_WITH_A_LINK.map((_, index) => [`person${index}`, `g${index}`])),
    });
    const response = await press();
    assert.deepEqual([response.status, response.body.report.people.sent], [200, ROOMS_WITH_A_LINK.length], JSON.stringify(response.body));
    assert.equal(response.body.report.facilitators.sent, ROOMS_WITH_A_LINK.length * 2);
    for (const mail of await Promise.all(world.sent.map(opened))) {
      const all = `${mail.subject}\n${mail.html}`.toLowerCase();
      for (const part of WAY_IN) assert.ok(!all.includes(part), `${mail.to}: the email carries ${part}`);
      // A facilitator is sent to their group page, and a placed person to
      // their programme's, in the board's words since October 2026 (until
      // then "Where: You'll find where it meets on your programme's page in
      // the learning space.").
      const where = isFacilitating(mail)
        ? ["meets on Tuesdays at 6pm, from", "You’ll find where it meets on your group page."]
        : ["You’ll meet on Tuesdays at 6pm, starting", "Sessions last 90 minutes. You’ll find where it meets on your programme’s page."];
      for (const said of where) assert.ok(mail.text.includes(said), mail.text);
    }
    assert.ok(!JSON.stringify(response.body).toLowerCase().includes("meet.example"));
  });

  test("no email from the route carries a group's meeting link, however the wording and the week are set", async () => {
    const LINK = "https://meet.example/j/8675309?pwd=opensesame";
    const wordings = [
      null,
      { subject: "Your group: {firstSessionWhen}", blocks: [rich("<p>{groupName}</p><p>{firstSessionWhere}</p>")] },
      { subject: "Your group", blocks: [heading("Where: {firstSessionWhere}"), rich('<p>{groupName}, {firstSessionWhen}</p><p><a href="{firstSessionWhere}">Join</a></p>')] },
    ];
    let sent = 0;
    for (const template of wordings) {
      for (const sessionModes of [undefined, { w01: "virtual" }, { w01: "in-person" }]) {
        stage({
          template,
          groups: {
            a: group("Group A", { session: slot({ location: "", meetingUrl: LINK }), ...(sessionModes ? { sessionModes } : {}) }),
            b: group("Group B", { session: slot({ meetingUrl: LINK }), ...(sessionModes ? { sessionModes } : {}) }),
          },
          people: { amara: "a", ben: "b" },
        });
        const response = await press();
        assert.equal(response.status, 200, JSON.stringify(response.body));
        // Every email, the facilitators' as well as the placed people's.
        assert.equal(world.sent.filter(isFacilitating).length, 4);
        for (const mail of await Promise.all(world.sent.map(opened))) {
          if (!isFacilitating(mail)) sent += 1;
          for (const part of [LINK, "meet.example", "8675309", "opensesame"]) {
            assert.ok(!`${mail.subject}\n${mail.html}`.includes(part), `${mail.to}: the email carries ${part}`);
          }
        }
        // A refusal's sentence is read by an admin, and has no reason to carry it either.
        assert.ok(!JSON.stringify(response.body).includes("meet.example"));
      }
    }
    assert.equal(sent, 18);
  });

  test("a group with no session time: refused with what to set, and nothing at all is done", async () => {
    stage({
      groups: { a: group("Group A"), b: group("Group B", { session: slot({ startTimeLocal: "" }) }) },
      people: { amara: "a", ben: "b" },
    });
    const response = await press();
    assert.equal(response.status, 409);
    assert.equal(
      response.body.error,
      "Nothing was published and nobody was emailed. Group B has no session time, so its people cannot be told when they first meet. Set its day and time, then publish again.",
    );
    assert.deepEqual(response.body.unplaced, [], "the board reads this list for people with no group");
    // Not even the people whose own group is ready.
    assert.deepEqual(world.sent, []);
    assert.deepEqual(world.subscribed, []);
    assert.deepEqual(world.pushed, []);
    assert.equal((await stored(`courseRuns/${RUN}`)).allocationPublishedAt, undefined, "the run was stamped as published");
    for (const uid of ["amara", "ben"]) {
      assert.equal((await stored(`courseEnrolments/${RUN}__${uid}`)).allocatedEmailAt, undefined, uid);
    }
  });

  test("a run with no start date, or no taught week, is refused with what to set on the run", async () => {
    stage({ run: { startDate: "" } });
    const undated = await press();
    assert.equal(undated.status, 409);
    assert.ok(undated.body.error.includes("This run has no start date, so nobody can be told when their first session is."));
    stage({ run: { weekPlan: [{ kind: "break", label: "Reading week" }] } });
    const untaught = await press();
    assert.equal(untaught.status, 409);
    assert.ok(untaught.body.error.includes("This run’s plan has no taught week"));
    assert.deepEqual(world.sent, []);
  });

  test("wording with a token the email cannot fill is refused by name, and nobody is emailed it", async () => {
    stage({ template: { subject: "Your group, {firstName}", blocks: [rich("<p>You're in {groupName}, led by {facilitatorName}.</p>")] } });
    const response = await press();
    assert.equal(response.status, 409);
    assert.ok(response.body.error.includes("The “Placed in a group” email uses {facilitatorName}, which this email cannot fill."), response.body.error);
    assert.deepEqual(world.sent, []);
  });

  test("an admin's own wording is what is sent, and a group that lacks what it needs is refused", async () => {
    const before = {
      subject: "Your {courseTitle} group, {firstName}",
      blocks: [rich("<p>You're in <strong>{groupName}</strong>, facilitated by {facilitatorNames}.</p><p>First session: {firstSessionWhen}.</p>")],
    };
    stage({ template: before });
    const sent = await press();
    assert.equal(sent.status, 200);
    const mail = await opened(world.sent[0]);
    assert.equal(mail.subject, "Your AI Safety Fundamentals group, Amara");
    // The first session in the boards' words, as above.
    assert.ok(mail.text.includes("You're in Group A , facilitated by Priya and Sam. First session: Tue 27 Oct, 6pm."), mail.text);

    stage({ template: before, groups: { a: group("Group A", { facilitatorUids: [] }) } });
    const refused = await press();
    assert.equal(refused.status, 409);
    assert.ok(refused.body.error.includes("Group A has no facilitator yet, and the “Placed in a group” email uses {facilitatorNames} in the same paragraph"));
    assert.deepEqual(world.sent, []);
  });

  test("somebody already told is not written to again, and their group is not asked about", async () => {
    // Amara was told last time, and so were her group's facilitators. Her
    // group has since lost its session time, which is nobody's email today.
    stage({
      groups: { a: group("Group A", { session: slot({ startTimeLocal: "" }) }), b: group("Group B") },
      people: { amara: "a", ben: "b" },
      told: ["amara"],
      facilitatorsTold: ["a"],
    });
    const response = await press();
    assert.deepEqual([response.status, response.body.report.people.sent], [200, 1]);
    assert.deepEqual(placedMail().map((mail) => mail.to), ["ben@example.com"]);
  });

  test("a group whose facilitators are still owed their email is asked about, though its people were told", async () => {
    // The same, with Group A's facilitators never told: their email says when
    // Group A meets, which nothing can say now, so nothing goes.
    stage({
      groups: { a: group("Group A", { session: slot({ startTimeLocal: "" }) }), b: group("Group B") },
      people: { amara: "a", ben: "b" },
      told: ["amara"],
    });
    const response = await press();
    assert.equal(response.status, 409);
    assert.equal(
      response.body.error,
      "Nothing was published and nobody was emailed. Group A has no day and time, so its facilitators cannot be told when it meets. Set its day and time, then publish again.",
    );
    assert.deepEqual(world.sent, []);
  });

  test("the people who are still unplaced are refused first, as before", async () => {
    stage({ people: { amara: "a", ben: null } });
    const response = await press();
    assert.equal(response.status, 409);
    assert.deepEqual(response.body.unplaced, ["Ben Example"]);
    assert.deepEqual(world.sent, []);
  });

  test("the mail door is handed a placement email only as it was written, and refuses one with a token in it", async () => {
    stage();
    const blocks = [rich("<p>You're in {groupName}.</p>")];
    await assert.rejects(
      courseMail.sendCourseApplicationEmail({ kind: "allocated", to: "amara@example.com", composed: { subject: "Your group", blocks }, uid: "amara", runId: RUN }),
      /placement email not sent: unfilled \{groupName\}/,
    );
    await assert.rejects(
      courseMail.sendCourseApplicationEmail({ kind: "allocated", to: "amara@example.com", composed: { subject: "{firstName}", blocks: [] }, uid: "amara", runId: RUN }),
      /unfilled \{firstName\}/,
    );
    assert.deepEqual(world.sent, []);
  });
});

// ---------------------------------------------------------------------------
// The email an incubator's people are sent, in place of "Placed in a group"
// ---------------------------------------------------------------------------

const INCUBATOR_SEED = seeds.courseTemplateDefaults["course-allocated-incubator"];

const INCUBATOR_FACTS = {
  name: "Omar Haddad",
  courseTitle: "Research Incubator",
  runLabel: "Autumn 2026",
  programmeName: "Research incubator",
  weeklySlot: "Mondays at 5pm",
  firstSession: "Mon 2 Nov",
  where: { kind: "room", room: "Room B5" },
  leadName: "Tess",
  programmeUrl: "https://naisi.invalid/learn/run-1",
};
const INCUBATOR_OPTIONAL = ["where", "leadName"];
const INCUBATOR_ESSENTIAL = ["weeklySlot", "firstSession", "programmeUrl"];

/** The seed copy with everything known, as one reader reads it: the subject, then the words. */
const INCUBATOR_FULL =
  "Your Research incubator sessions: Mondays at 5pm | Hi Omar, You’ll meet on Mondays at 5pm, starting Mon 2 Nov. " +
  "Where: Room B5 Tess runs the sessions. Week 1 is on your programme’s page. Open your programme " +
  "Tess Research incubator lead, NAISI";

describe("the email an incubator's people are sent is written whole or not at all, and names no group", () => {
  test("the list is the email's whole token set, none names a group or who facilitates it, and the seed uses nothing outside it", () => {
    assert.deepEqual(incubatorStart.INCUBATOR_START_TOKEN_RULES, {
      firstName: "always",
      preferredName: "always",
      courseTitle: "always",
      runLabel: "always",
      programmeName: "always",
      weeklySlot: "essential",
      firstSession: "essential",
      programmeUrl: "essential",
      where: "optional",
      leadName: "optional",
    });
    for (const token of incubatorStart.INCUBATOR_START_TOKENS) assert.doesNotMatch(token, /group|facilitat/i, token);
    const used = tokensIn(`${INCUBATOR_SEED.subject}\n${printed(INCUBATOR_SEED.blocks)}`);
    assert.deepEqual(used.filter((token) => !(token in incubatorStart.INCUBATOR_START_TOKEN_RULES)), []);
    for (const token of [...INCUBATOR_ESSENTIAL, ...INCUBATOR_OPTIONAL, "programmeName", "firstName"]) {
      assert.ok(used.includes(token), `the seed copy no longer says {${token}}`);
    }
  });

  test("with everything known, the seed copy reads in full", () => {
    const email = incubatorStart.composeIncubatorStartEmail(INCUBATOR_SEED, INCUBATOR_FACTS);
    assert.equal(email.ok, true);
    assert.equal(read(email), INCUBATOR_FULL);
  });

  test("no room yet: the line about where is left out, and nothing else", () => {
    const email = incubatorStart.composeIncubatorStartEmail(INCUBATOR_SEED, { ...INCUBATOR_FACTS, where: null });
    assert.equal(email.ok, true);
    assert.equal(read(email), INCUBATOR_FULL.replace(" Where: Room B5", ""));
  });

  test("a programme with no lead: who runs the sessions and the sign-off are left out, and nothing else", () => {
    const email = incubatorStart.composeIncubatorStartEmail(INCUBATOR_SEED, { ...INCUBATOR_FACTS, leadName: null });
    assert.equal(email.ok, true);
    assert.equal(read(email), INCUBATOR_FULL.replace(" Tess runs the sessions.", "").replace(" Tess Research incubator lead, NAISI", ""));
  });

  test("online: it says so, and that the link is on their programme's page; a room with a link in it is not printed", () => {
    const online = incubatorStart.composeIncubatorStartEmail(INCUBATOR_SEED, { ...INCUBATOR_FACTS, where: { kind: "online", linkOnPage: true } });
    assert.equal(read(online), INCUBATOR_FULL.replace("Where: Room B5", "Where: Online. The link to join is on your programme’s page."));
    for (const room of ROOMS_WITH_A_LINK) {
      const email = incubatorStart.composeIncubatorStartEmail(INCUBATOR_SEED, { ...INCUBATOR_FACTS, where: { kind: "room", room } });
      const all = read(email).toLowerCase();
      for (const part of WAY_IN) assert.ok(!all.includes(part), `${room}: ${part}`);
      assert.ok(read(email).includes("Where: You’ll find where it meets on your programme’s page."), read(email));
    }
  });

  test("the seed copy, for every combination of values a run can lack: whole, or refused with a reason", () => {
    let written = 0;
    for (const absent of subsets([...INCUBATOR_OPTIONAL, ...INCUBATOR_ESSENTIAL])) {
      const email = incubatorStart.composeIncubatorStartEmail(INCUBATOR_SEED, without(INCUBATOR_FACTS, absent));
      const label = absent.join("+") || "nothing absent";
      const refused = absent.some((token) => INCUBATOR_ESSENTIAL.includes(token));
      assert.equal(email.ok, !refused, label);
      if (!email.ok) {
        assert.deepEqual(
          email.problems.filter((problem) => problem.kind === "missing").map((problem) => problem.token).sort(),
          absent.filter((token) => INCUBATOR_ESSENTIAL.includes(token)).sort(),
          label,
        );
        continue;
      }
      written += 1;
      assert.deepEqual(tokensIn(`${email.subject}\n${printed(email.blocks)}`), [], label);
      for (const block of email.blocks) assert.doesNotMatch(block.html ?? "", EMPTY_SHELL, label);
      assert.doesNotMatch(read(email), /group|facilitat/i, label);
    }
    assert.equal(written, 4, "every combination of the two optional values is an email");
  });

  test("a token for a group or its facilitators is not this email's: wording that uses one is refused by name", () => {
    const wording = { subject: "Your sessions", blocks: [rich("<p>You're in {groupName}, with {facilitatorNames}.</p>")] };
    assert.deepEqual(incubatorStart.composeIncubatorStartEmail(wording, INCUBATOR_FACTS), {
      ok: false,
      problems: [{ kind: "unknown-token", tokens: ["groupName", "facilitatorNames"] }],
    });
  });

  test("what an admin is told when it cannot be written: one sentence to each problem, each saying what to set", () => {
    const said = (problems, more = {}) => incubatorStart.incubatorStartRefusal([{ name: "Group A", problems, ...more }]);
    assert.deepEqual(said([{ kind: "missing", token: "weeklySlot" }]), [
      "Group A has no day and time, so its people cannot be told when they meet. Set its day and time, then publish again.",
    ]);
    assert.deepEqual(said([{ kind: "missing", token: "firstSession" }], { noFirstSession: "no-start-date" }), [
      "This run has no start date, so nobody can be told when their first session is. Set the start date on the run, then publish again.",
    ]);
    assert.deepEqual(said([{ kind: "missing", token: "programmeUrl" }]), [
      "This copy of the site doesn’t know its own address, so the button in the “Placed on an incubator” email would lead nowhere.",
    ]);
    assert.deepEqual(said([{ kind: "unknown-token", tokens: ["groupName"] }]), [
      "The “Placed on an incubator” email uses {groupName}, which this email cannot fill. Correct its wording in Email designs, then publish again.",
    ]);
    assert.deepEqual(said([{ kind: "cannot-leave-out", tokens: ["where"], where: "subject" }]), [
      "Group A has no room or meeting link, and the “Placed on an incubator” email uses {where} in its subject, where it cannot be left out. " +
        "Set its room, or take {where} out of the subject in Email designs, then publish again.",
    ]);
    assert.deepEqual(incubatorStart.incubatorStartRefusal([]), []);
  });
});

describe("Publish on a run a programme names", { concurrency: false }, () => {
  const INCUBATOR = { kind: "incubator", shortName: "Research incubator", leadUid: "priya" };
  const FELLOWSHIP = { kind: "fellowship", shortName: "AI Safety Fundamentals", leadUid: "priya" };

  test("a run an incubator names: its people are sent “Placed on an incubator”, whole, and never told about a group", async () => {
    // Its one group's facilitator is the incubator's lead.
    stage({ naming: INCUBATOR, groups: { a: group("Group A", { facilitatorUids: ["priya"] }) }, people: { amara: "a", ben: "a" } });
    const response = await press();
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.deepEqual([response.body.report.people, response.body.report.facilitators], [
      { sent: 2, held: 0, suppressed: 0 },
      { sent: 0, held: 0, suppressed: 0 },
    ]);
    const mails = await Promise.all(world.sent.map(opened));
    assert.deepEqual(mails.map((mail) => [mail.to, mail.subject]), [
      ["amara@example.com", "Your Research incubator sessions: Tuesdays at 6pm"],
      ["ben@example.com", "Your Research incubator sessions: Tuesdays at 6pm"],
    ]);
    assert.ok(
      mails[0].text.includes(
        "Hi Amara, You’ll meet on Tuesdays at 6pm, starting Tue 27 Oct. Where: Hallward B12 Priya runs the sessions. " +
          "Week 1 is on your programme’s page. Can you make this time most weeks? Tell us on your programme page. If you’ll miss the odd week, say which and whoever runs your sessions will know. If you can’t make most weeks, say why and which other times would work, and we’ll see what we can do. You keep your place either way. You can also email ai-safety@uonsu.com . Yes Most weeks, not all No, I need a different time Priya Research incubator lead, NAISI",
      ),
      mails[0].text,
    );
    for (const mail of mails) {
      assert.deepEqual(tokensIn(`${mail.subject}\n${mail.html}`), [], mail.to);
      assert.doesNotMatch(`${mail.subject} ${mail.text}`, /group|facilitat/i, mail.to);
      assert.ok(mail.html.includes('href="https://naisi.invalid/learn/run-1#your-group-time"'), mail.to);
    }
    // Each is pushed, as anybody placed is. What the push says is held in
    // tests/course-hub-stage-one-journey.test.mjs, whose stub keeps its words.
    assert.deepEqual(world.pushed, ["amara", "ben"]);
  });

  // The group email says how long week 1 takes since it took the board's
  // words (October 2026). An incubator's people are sent their own email,
  // which keeps its own words and says nothing of it.
  test("an incubator's email keeps its own words, however week 1 is timed", async (t) => {
    // Week 1's line is said only while the group has not met, which is read off the clock.
    t.mock.timers.enable({ apis: ["Date"], now: STAGED_NOW });
    const weekOne = syntheticWeekDoc({ weekNumber: 1, title: "Week 1" });
    stage({
      naming: INCUBATOR,
      groups: { a: group("Group A", { facilitatorUids: ["priya"] }) },
      people: { amara: "a" },
      extra: { [`courseRuns/${RUN}/weeks/w01`]: weekOne },
    });
    assert.equal((await press()).status, 200);
    const [mail] = await Promise.all(world.sent.map(opened));
    assert.equal(mail.subject, "Your Research incubator sessions: Tuesdays at 6pm");
    assert.ok(
      mail.text.includes(
        "Hi Amara, You’ll meet on Tuesdays at 6pm, starting Tue 27 Oct. Where: Hallward B12 Priya runs the sessions. " +
          "Week 1 is on your programme’s page. Can you make this time most weeks? Tell us on your programme page. If you’ll miss the odd week, say which and whoever runs your sessions will know. If you can’t make most weeks, say why and which other times would work, and we’ll see what we can do. You keep your place either way. You can also email ai-safety@uonsu.com . Yes Most weeks, not all No, I need a different time Priya Research incubator lead, NAISI",
      ),
      mail.text,
    );
    assert.doesNotMatch(mail.text, /reading takes|about 2 hours|Have a look/, mail.text);
    // The same week, on a fellowship's run, is what the group email times.
    stage({ naming: FELLOWSHIP, groups: { a: group("Group A", { facilitatorUids: ["sam"] }) }, people: { amara: "a" }, extra: { [`courseRuns/${RUN}/weeks/w01`]: weekOne } });
    assert.equal((await press()).status, 200);
    const [placed] = await Promise.all(placedMail().map(opened));
    assert.ok(placed.text.includes("Week 1’s reading takes about 2 hours. Have a look before "), placed.text);
  });

  test("a run a fellowship names, or one no programme names, is sent “Placed in a group”, as before", async () => {
    for (const naming of [FELLOWSHIP, null]) {
      stage({ naming, groups: { a: group("Group A", { facilitatorUids: ["sam"] }) } });
      const response = await press();
      assert.equal(response.status, 200, JSON.stringify(response.body));
      const mail = await opened(placedMail()[0]);
      // In the board's words since October 2026 (until then "first session
      // Tue 27 Oct, 6pm" and "You've been placed, Amara"): signed by the
      // programme's lead, or by NAISI on a run no programme names.
      assert.equal(mail.subject, "Your AI Safety Fundamentals group: Tuesdays at 6pm", JSON.stringify(naming));
      assert.ok(mail.text.includes("Hi Amara, You’re in Group A. You’ll meet on Tuesdays at 6pm in Hallward B12, starting"), mail.text);
      assert.ok(mail.text.includes("Sam is your facilitator."), mail.text);
      const signed = naming ? "Can you make this time most weeks? Tell us on your programme page. If you’ll miss the odd week, say which and whoever runs your sessions will know. If you can’t make most weeks, say why and which other times would work, and we’ll do our best to move you to another group. You keep your place either way. You can also email ai-safety@uonsu.com . Yes Most weeks, not all No, I need a different time Priya AI Safety Fundamentals lead, NAISI" : "Can you make this time most weeks? Tell us on your programme page. If you’ll miss the odd week, say which and whoever runs your sessions will know. If you can’t make most weeks, say why and which other times would work, and we’ll do our best to move you to another group. You keep your place either way. You can also email ai-safety@uonsu.com . Yes Most weeks, not all No, I need a different time NAISI";
      assert.ok(mail.text.includes(signed), mail.text);
      assert.equal((await planNow()).incubator, false);
    }
  });

  test("the lead of the programme that names the run is never sent “You’re facilitating”: the plan, the count, the press and its report leave them out", async () => {
    for (const naming of [FELLOWSHIP, INCUBATOR]) {
      // Priya leads the programme and facilitates both groups, Sam the first
      // with her. Group B has nobody in it yet.
      stage({
        naming,
        groups: { a: group("Group A"), b: group("Group B", { facilitatorUids: ["priya"] }) },
        people: { amara: "a", ben: "a" },
      });
      const plan = await planNow();
      assert.deepEqual(plan.facilitators.map((facilitator) => facilitator.uid), ["sam"], naming.kind);
      // Group B's only facilitator is the lead, so nobody waits on it.
      assert.deepEqual(plan.emptyGroups, [], naming.kind);
      const batch = publishPlan.pressBatch(plan);
      assert.deepEqual([batch.emails, batch.people.length, batch.facilitators.length], [3, 2, 1], naming.kind);
      const response = await press();
      assert.equal(response.status, 200, JSON.stringify(response.body));
      const { report } = response.body;
      assert.equal(report.people.sent + report.facilitators.sent, batch.emails, naming.kind);
      assert.deepEqual([report.facilitators.sent, report.more, report.alreadyTold], [1, 0, 0], naming.kind);
      assert.deepEqual(world.sent.filter(isFacilitating).map((mail) => mail.to), ["sam@example.com"], naming.kind);
      assert.equal(world.sent.some((mail) => mail.to === "priya@example.com"), false, naming.kind);
      // Sam's email still names her beside him, and is signed by her.
      const sam = await opened(world.sent.find(isFacilitating));
      assert.ok(sam.text.includes("You’re facilitating with Priya."), sam.text);
      assert.ok(sam.text.includes(`Priya ${naming.shortName} lead, NAISI`), sam.text);
      // And nothing is left for her: a second plan owes nothing.
      const after = publishPlan.pressBatch(await planNow());
      assert.deepEqual([after.emails, after.more], [0, 0], naming.kind);
    }
  });

  test("a lead who no longer meets the lead's bar signs nothing, and is told they are facilitating like anybody else", async () => {
    stage({
      naming: { ...FELLOWSHIP, leadStands: false },
      groups: { a: group("Group A"), b: group("Group B", { facilitatorUids: ["priya"] }) },
      people: { amara: "a", ben: "a" },
    });
    const plan = await planNow();
    assert.deepEqual(plan.facilitators.map((facilitator) => facilitator.uid).sort(), ["priya", "sam"]);
    const response = await press();
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.deepEqual(world.sent.filter(isFacilitating).map((mail) => mail.to).sort(), ["priya@example.com", "sam@example.com"]);
    for (const mail of world.sent.filter(isFacilitating)) {
      const text = (await opened(mail)).text;
      assert.ok(!text.includes("lead, NAISI"), text);
    }
  });

  test("an incubator's run that cannot be written is refused with what to set, and nothing at all is done", async () => {
    stage({ naming: INCUBATOR, groups: { a: group("Group A", { session: slot({ startTimeLocal: "" }) }) } });
    const response = await press();
    assert.equal(response.status, 409);
    assert.equal(
      response.body.error,
      "Nothing was published and nobody was emailed. Group A has no day and time, so its people cannot be told when they meet. Set its day and time, then publish again.",
    );
    assert.deepEqual([world.sent, world.subscribed, world.pushed], [[], [], []]);
  });

  test("an admin's own wording for it is what is sent, and a token for a group in it is refused by name", async () => {
    stage({
      naming: INCUBATOR,
      incubatorTemplate: { subject: "{programmeName} starts {firstSession}", blocks: [rich("<p>Hi {firstName}, see you on {weeklySlot}.</p>")] },
    });
    assert.equal((await press()).status, 200);
    const mail = await opened(world.sent[0]);
    assert.equal(mail.subject, "Research incubator starts Tue 27 Oct");
    assert.ok(mail.text.includes("Hi Amara, see you on Tuesdays at 6pm."), mail.text);

    stage({ naming: INCUBATOR, incubatorTemplate: { subject: "Your sessions", blocks: [rich("<p>You're in {groupName}.</p>")] } });
    const refused = await press();
    assert.equal(refused.status, 409);
    assert.ok(refused.body.error.includes("The “Placed on an incubator” email uses {groupName}, which this email cannot fill."), refused.body.error);
    assert.deepEqual(world.sent, []);
  });
});

// ---------------------------------------------------------------------------
// An admin proofing the wording
// ---------------------------------------------------------------------------

const codeOf = (...parts) => readFileSync(join(SRC, ...parts), "utf8").replace(/\s+/g, " ");

describe("the designer offers what the composer fills, and proofs through it", () => {
  const EDITOR = codeOf("features", "admin", "emailDesigns", "CourseEmailDesignEditor.tsx");

  test("the tokens the designer lists for this email are the composer's own", () => {
    const listed = (name) => {
      const block = new RegExp(`const ${name}: TokenHelp\\[\\] = \\[(.*?)\\];`).exec(EDITOR);
      assert.ok(block, `${name} is no longer where this test can find it`);
      return [...block[1].matchAll(/token: "([a-zA-Z]+)"/g)].map((match) => match[1]);
    };
    assert.deepEqual([...listed("ALWAYS_TOKENS"), ...listed("GROUP_TOKENS")].sort(), [...placement.PLACEMENT_TOKENS].sort());
  });

  test("the sample values fill every one of them, so the preview shows the longest email", () => {
    const sample = samples.courseSampleTokens("course-allocated", "Alex Taylor");
    assert.deepEqual(Object.keys(sample).sort(), [...placement.PLACEMENT_TOKENS].sort());
    const proof = placement.composePlacementEmail(SEED, placement.placementFactsFromSample(sample), { proof: true });
    assert.equal(proof.ok, true);
    assert.deepEqual(tokensIn(`${proof.subject}\n${printed(proof.blocks)}`), []);
    // The board's email, every sentence of it, as the seed copy writes it (October 2026).
    assert.equal(
      read(proof),
      "Your AI Safety Fundamentals group: Tuesdays at 6pm | Hi Alex, You’re in Group B. You’ll meet on Tuesdays at 6pm in " +
        "Hallward Library, B12, starting Tue 7 Oct. Sessions last 2 hours. Priya and Sam are your facilitators. There are 8 of you. " +
        "Week 1’s reading takes about 75 minutes. Have a look before Tuesday. Open your programme Jordan AI Safety Fundamentals lead, NAISI",
    );
    // And the wording saved before it, proofed with the same samples.
    const saved = placement.composePlacementEmail(SAVED, placement.placementFactsFromSample(sample), { proof: true });
    assert.ok(read(saved).includes("Where: Hallward Library, B12"));
  });

  test("the tokens the designer lists for the facilitators' email are its composer's own", () => {
    const block = /const FACILITATING_TOKENS: TokenHelp\[\] = \[(.*?)\];/.exec(EDITOR);
    assert.ok(block, "FACILITATING_TOKENS is no longer where this test can find it");
    const listed = [...block[1].matchAll(/token: "([a-zA-Z]+)"/g)].map((match) => match[1]);
    assert.deepEqual(listed.sort(), [...facilitating.FACILITATING_TOKENS].sort());
  });

  test("the facilitators' samples fill every one of its tokens, and its proof leaves no token", () => {
    const sample = samples.courseSampleTokens("course-facilitating", "Alex Taylor");
    assert.deepEqual(Object.keys(sample).sort(), [...facilitating.FACILITATING_TOKENS].sort());
    const seed = seeds.courseTemplateDefaults["course-facilitating"];
    const proof = facilitating.composeFacilitatingEmail(seed, facilitating.facilitatingFactsFromSample(sample), { proof: true });
    assert.equal(proof.ok, true);
    assert.deepEqual(tokensIn(`${proof.subject}\n${printed(proof.blocks)}`), []);
    // The board's words, from the samples (October 2026; until then "Where: Hallward Library, B12" had a line of its own).
    assert.ok(read(proof).includes("Group B meets on Tuesdays at 6pm in Hallward Library, B12, from Tue 7 Oct to Tue 11 Nov. You’re facilitating with Sam."), read(proof));
    assert.ok(read(proof).includes("There are 8 people in the group. Their names are on your group page."), read(proof));
    // The guide's button (November 2026), from the sample's address, naming no week: a sample is no course.
    assert.ok(read(proof).includes("Open your group Facilitator guide Take the register"), read(proof));
    assert.ok(printed(proof.blocks).includes(`href="${sample.guideUrl}"`), printed(proof.blocks));
  });

  test("the facilitators' optional guide button is never left unfilled: with no address its paragraph goes, and a copy saved without it sends as saved", () => {
    const seed = seeds.courseTemplateDefaults["course-facilitating"];
    const sample = samples.courseSampleTokens("course-facilitating", "Alex Taylor");
    const facts = { ...facilitating.facilitatingFactsFromSample(sample), weekOneGuide: true };
    for (const guideUrl of [sample.guideUrl, null, "", "   "]) {
      const written = facilitating.composeFacilitatingEmail(seed, { ...facts, guideUrl });
      assert.equal(written.ok, true, JSON.stringify(guideUrl));
      assert.deepEqual(tokensIn(`${written.subject}\n${printed(written.blocks)}`), [], JSON.stringify(guideUrl));
      assert.equal(read(written).includes("Facilitator guide for week 1"), guideUrl === sample.guideUrl, JSON.stringify(guideUrl));
    }
    // A copy saved before the button, which names neither token: written whole, with nothing in the button's place.
    const saved = { subject: seed.subject, blocks: [rich(seed.blocks[0].html.replace(seeds.FACILITATING_GUIDE_BUTTON_HTML, ""))] };
    const written = facilitating.composeFacilitatingEmail(saved, facts);
    assert.equal(written.ok, true);
    assert.deepEqual(tokensIn(`${written.subject}\n${printed(written.blocks)}`), []);
    assert.ok(read(written).includes("Open your group Take the register"), read(written));
  });

  test("the tokens the designer lists for the incubator's email are its composer's own", () => {
    const block = /const INCUBATOR_TOKENS: TokenHelp\[\] = \[(.*?)\];/.exec(EDITOR);
    assert.ok(block, "INCUBATOR_TOKENS is no longer where this test can find it");
    const listed = [...block[1].matchAll(/token: "([a-zA-Z]+)"/g)].map((match) => match[1]);
    assert.deepEqual(listed.sort(), [...incubatorStart.INCUBATOR_START_TOKENS].sort());
  });

  test("the incubator's samples fill every one of its tokens, and its proof leaves no token and no group", () => {
    const sample = samples.courseSampleTokens("course-allocated-incubator", "Alex Taylor");
    assert.deepEqual(Object.keys(sample).sort(), [...incubatorStart.INCUBATOR_START_TOKENS].sort());
    const proof = incubatorStart.composeIncubatorStartEmail(INCUBATOR_SEED, incubatorStart.incubatorStartFactsFromSample(sample), { proof: true });
    assert.equal(proof.ok, true);
    assert.deepEqual(tokensIn(`${proof.subject}\n${printed(proof.blocks)}`), []);
    assert.ok(read(proof).includes("Where: Hallward Library, B12"), read(proof));
    assert.ok(read(proof).includes("Jordan runs the sessions."), read(proof));
    assert.doesNotMatch(read(proof), /group|facilitat/i);
  });

  test("a proof leaves a paragraph out as a send would, and leaves a token it cannot fill as typed", () => {
    // The board's words leave the facilitators' sentence out as a send would.
    const none = { ...samples.courseSampleTokens("course-allocated", "Alex Taylor"), yourFacilitators: "" };
    const boardProof = placement.composePlacementEmail(SEED, placement.placementFactsFromSample(none), { proof: true });
    assert.ok(!read(boardProof).includes("your facilitator") && read(boardProof).includes("2 hours. There are 8 of you."), read(boardProof));
    const sample = { ...samples.courseSampleTokens("course-allocated", "Alex Taylor"), facilitatorNames: "" };
    const template = { subject: "Your group", blocks: [...SAVED.blocks, rich("<p>Typed wrongly: {facilitatorName}</p>")] };
    const proof = placement.composePlacementEmail(template, placement.placementFactsFromSample(sample), { proof: true });
    assert.equal(proof.ok, true);
    assert.ok(!read(proof).includes("facilitated by"));
    assert.ok(read(proof).includes("Typed wrongly: {facilitatorName}"), "the admin can no longer see the token they mistyped");
    // The same wording, for a send, is refused.
    assert.equal(placement.composePlacementEmail(template, FACTS).ok, false);
  });

  test("the preview and the test send are the only places a proof is asked for", () => {
    const asked = [];
    for (const file of walkSource(SRC)) {
      // Code only: a comment that explains the switch is not a use of it.
      if (/proof:\s*true/.test(stripSource(readFileSync(file, "utf8"), { keepStrings: true }))) asked.push(inSrc(file));
    }
    assert.deepEqual(asked.sort(), [
      "app/api/admin/course-emails/[templateId]/send-test/route.ts",
      "app/api/admin/course-emails/preview/route.ts",
    ]);
    // Publish's emails are written once each, by the plan both routes read,
    // before anything is sent (course hub's Publish, October 2026: until then
    // the route wrote the email for each group, then again for each person).
    // The route and "Send a test to me" send what it wrote and write nothing.
    const plan = codeOf("lib", "courses", "allocationPublish.ts");
    assert.equal(plan.split("composePlacementEmail(").length - 1, 1, "the plan writes each person's email once");
    // An incubator's people are sent their own email in its place (the walk
    // of stage one, October 2026), written once each in the same plan.
    assert.equal(plan.split("composeIncubatorStartEmail(").length - 1, 1, "and an incubator's people's once");
    assert.equal(plan.split("composeFacilitatingEmail(").length - 1, 1, "and each facilitator's once");
    for (const parts of [
      ["app", "api", "courses", "runs", "[runId]", "allocation", "publish", "route.ts"],
      ["app", "api", "courses", "runs", "[runId]", "allocation", "publish", "test", "route.ts"],
    ]) {
      const route = codeOf(...parts);
      assert.ok(!/compose[A-Za-z]*Email\(/.test(route), `${parts.join("/")} writes an email of its own`);
      assert.ok(!route.includes("proof"), parts.join("/"));
    }
    assert.ok(!plan.includes("proof"));
  });
});

// ---------------------------------------------------------------------------
// The class: every function in the tree that fills tokens
// ---------------------------------------------------------------------------

/** The functions that fill `{tokens}`, by the module that declares each. */
const FILLERS = {
  personaliseString: "lib/firestore/newsletterBlocks.ts",
  personaliseBlocks: "lib/firestore/newsletterBlocks.ts",
  composePlacementEmail: "lib/courses/placementEmail.ts",
  composeWholeEmail: "lib/courses/placementEmail.ts",
  composeFacilitatingEmail: "lib/courses/facilitatingEmail.ts",
  composeIncubatorStartEmail: "lib/courses/incubatorStartEmail.ts",
};

/**
 * EVERY FUNCTION THAT CALLS ONE, and what it does with a token it has no
 * value for.
 *
 *  - `whole`: it sends what the placement composer returned, which is never
 *    a token.
 *  - `leaves-out`: it leaves the sentence out. Proved below on its seed copy.
 *  - `as-typed`: it follows the older convention, written beside each sender:
 *    a token with no value is sent as typed, so the admin who wrote the copy
 *    notices. `leaves` is what its SEED copy then leaves when every optional
 *    value is absent, by template, measured below on every run.
 *  - `proof`: a preview, or a test send to whoever asked. The token as typed
 *    is what that admin is there to see.
 *  - `own-copy`: a route that fills tokens in copy its own admin wrote, or
 *    chose, and sent with one press. Registered, not run: see the header.
 *  - `helper`: a function of a filler's own module, which sends nothing.
 */
const CALLERS = {
  "lib/courses/allocationPublish.ts#loadPublishPlan": {
    how: "whole",
    why: "Publish's plan: each person's placement email (or, on a run an incubator names, the incubator's) and each facilitator's email written before anything is sent, and refused when one cannot be",
  },
  "lib/courses/placementEmail.ts#composePlacementEmail": {
    how: "helper",
    why: "the placement email's composer, which writes it whole with composeWholeEmail under its own token list",
  },
  "lib/courses/facilitatingEmail.ts#composeFacilitatingEmail": {
    how: "helper",
    why: "the facilitators' email's composer, which writes it whole with composeWholeEmail under its own token list",
  },
  "lib/courses/incubatorStartEmail.ts#composeIncubatorStartEmail": {
    how: "helper",
    why: "the incubator email's composer, which writes it whole with composeWholeEmail under its own token list",
  },
  "lib/email/courseApplicationEmails.ts#filledFromTemplate": {
    how: "as-typed",
    leaves: {
      "course-application-submitted": ["startDate"],
      "course-application-accepted": ["startDate"],
      "course-application-waitlisted": [],
      "course-application-rejected": [],
    },
    why: "the four emails about an application to one run, sent before the run has to have a start date",
  },
  "lib/email/courseEnrolmentEmails.ts#sendCourseDroppedOutEmail": {
    how: "as-typed",
    leaves: { "course-dropped-out": [] },
    why: "the email to somebody who has left a course, whose seed copy uses only what every send has",
  },
  "lib/email/admissionEmails.ts#sendAdmissionEmail": {
    how: "as-typed",
    leaves: {
      "admissions-submitted": ["deadline", "decisionsBy"],
      "admissions-reinstated": ["deadline"],
      "admissions-deadline-reminder": ["deadline"],
      "admissions-stage-released": ["stageLabel"],
      "admissions-appointed": [],
      "admissions-declined": [],
    },
    why: "the emails about an application to a round, for a round with no deadline, no decisions day or one stage",
  },
  "app/api/admin/application-emails/send/route.ts#POST": {
    how: "own-copy",
    why: "a member-application email an admin picks and sends to one applicant, from the wording saved in the designer",
  },
  "app/api/newsletter/[id]/send/route.ts#POST": {
    how: "own-copy",
    why: "a newsletter its author wrote and an approver read, whose one token is the reader's name",
  },
  "app/api/admin/course-emails/preview/route.ts#renderCourseTemplatePreview": { how: "proof", why: "the course email designer's preview" },
  "app/api/admin/course-emails/preview/route.ts#renderPlacementPreview": { how: "proof", why: "the designer's preview of the placement email" },
  "app/api/admin/course-emails/preview/route.ts#renderFacilitatingPreview": { how: "proof", why: "the designer's preview of the facilitators' email" },
  "app/api/admin/course-emails/preview/route.ts#renderIncubatorPreview": { how: "proof", why: "the designer's preview of the email an incubator's people are sent" },
  "app/api/admin/course-emails/[templateId]/send-test/route.ts#POST": { how: "proof", why: "a test send of a course email to the admin who asked" },
  "app/api/admin/application-emails/preview/route.ts#POST": { how: "proof", why: "the application email designer's preview" },
  "app/api/admin/application-emails/[templateId]/send-test/route.ts#POST": { how: "proof", why: "a test send of an application email to the admin who asked" },
  "app/api/newsletter/[id]/send-test/route.ts#POST": { how: "proof", why: "a test send of a newsletter draft to its author" },
  "lib/firestore/newsletterBlocks.ts#personaliseBlocks": { how: "helper", why: "the shared filler's own pass over a list of blocks" },
};

describe("every function that fills tokens is known, and held to what it does with an empty one", { concurrency: false }, () => {
  const found = new Map();
  for (const file of walkSource(SRC)) {
    const mod = scanModule(file);
    const here = inSrc(file);
    for (const fn of mod.functions.values()) {
      for (const [name, declaredIn] of Object.entries(FILLERS)) {
        const imported = mod.imports.get(name) === `@/${declaredIn.replace(/\.ts$/, "")}`;
        const own = here === declaredIn && fn.name !== name;
        if ((imported || own) && calls(fn.body, name)) found.set(`${here}#${fn.name}`, name);
      }
    }
  }

  test("the fillers are declared where this file says", () => {
    for (const [name, declaredIn] of Object.entries(FILLERS)) {
      assert.ok(scanModule(join(SRC, declaredIn)).functions.get(name)?.exported, `${name} is not an exported function of ${declaredIn}`);
    }
  });

  test("the list is the tree: nothing missing from it, and nothing on it that has gone", () => {
    assert.deepEqual(
      [...found.keys()].filter((key) => !Object.hasOwn(CALLERS, key)).sort(),
      [],
      "a function fills email tokens and is not on the list. Say what it does with a token it has no value for: " +
        "write the email with composePlacementEmail's rules, or register it with its reason.",
    );
    assert.deepEqual(Object.keys(CALLERS).filter((key) => !found.has(key)), [], "a registered function no longer fills tokens: remove it");
    for (const [key, entry] of Object.entries(CALLERS)) {
      assert.ok(["whole", "leaves-out", "as-typed", "proof", "own-copy", "helper"].includes(entry.how), key);
      assert.ok(String(entry.why).trim().length >= 25, `${key} needs its reason written down`);
    }
  });

  test("every seed template of a course email is sent by a path that is run here", () => {
    // The facilitators' email is run by the publishing tests above, beside the
    // placement email, and the incubator's by Publish on a run an incubator names.
    const run = new Set(["course-allocated", "course-allocated-incubator", "course-facilitating"]);
    for (const entry of Object.values(CALLERS)) for (const id of Object.keys(entry.leaves ?? {})) run.add(id);
    assert.deepEqual([...seeds.COURSE_TEMPLATE_IDS].filter((id) => !run.has(id)), [], "a template has no sender run in this file");
  });

  /** What a sender handed the mail door, as the tokens a reader would see. */
  async function leftBy(send) {
    Object.assign(world, { db: null, sent: [], refuseMail: null });
    await send();
    assert.equal(world.sent.length, 1, "the sender did not hand over exactly one email");
    const [mail] = world.sent;
    return tokensIn(`${mail.subject}\n${await render(mail.react)}`).sort();
  }
  const WHO = { to: "ada@example.com", name: "Ada Lovelace", uid: "ada" };

  test("the week's email, which replaced the weekly reminder, fills no token: knowing nothing but the week's number it says the week, and nothing broken", async () => {
    const words = weekEmailWords.weekOpenEmailWords(
      {
        courseTitle: "",
        weekNumber: 1,
        weekTitle: "",
        sessionAt: null,
        where: "",
        first: true,
        cancelled: false,
        change: "",
        asks: [],
        weekUrl: "",
        feedbackUrl: "",
        staysOpen: false,
      },
      "",
    );
    const html = await render(WeekEmail({ words, notice: null }));
    assert.deepEqual(tokensIn(`${words.subject}\n${html}`), []);
    assert.equal(words.subject, "Week 1 is open");
    assert.deepEqual(words.paragraphs, ["Week 1 is open."]);
    // It names no token-filling function: its words are fixed.
    assert.doesNotMatch(codeOf("lib", "courses", "nextWeekEmail.ts"), /personalise|renderCourseNudge/);
  });

  for (const [templateId, kind] of [
    ["course-application-submitted", "submitted"],
    ["course-application-accepted", "accepted"],
    ["course-application-waitlisted", "waitlisted"],
    ["course-application-rejected", "rejected"],
  ]) {
    test(`${templateId}: what its seed copy leaves is what is written beside it`, async () => {
      const left = await leftBy(() => courseMail.sendCourseApplicationEmail({ kind, ...WHO, courseTitle: "AI Safety Fundamentals", runLabel: "Autumn 2026", runId: RUN }));
      assert.deepEqual(left, CALLERS["lib/email/courseApplicationEmails.ts#filledFromTemplate"].leaves[templateId]);
    });
  }

  test("course-dropped-out: what its seed copy leaves is what is written beside it", async () => {
    const left = await leftBy(() => enrolmentMail.sendCourseDroppedOutEmail({ ...WHO, courseTitle: "AI Safety Fundamentals", runLabel: "Autumn 2026", runId: RUN }));
    assert.deepEqual(left, CALLERS["lib/email/courseEnrolmentEmails.ts#sendCourseDroppedOutEmail"].leaves["course-dropped-out"]);
  });

  for (const kind of ["submitted", "reinstated", "deadline-reminder", "stage-released", "appointed", "declined"]) {
    test(`admissions-${kind}: what its seed copy leaves is what is written beside it`, async () => {
      const left = await leftBy(() =>
        admissionMail.sendAdmissionEmail({ kind, ...WHO, roundLabel: "Autumn 2026 intake", applicationUrl: "https://naisi.invalid/applications/r", roundId: "r" }),
      );
      assert.deepEqual(left, CALLERS["lib/email/admissionEmails.ts#sendAdmissionEmail"].leaves[`admissions-${kind}`]);
    });
  }
});

// ---------------------------------------------------------------------------
// A link to an address token is the token's own address
// ---------------------------------------------------------------------------

/**
 * EVERY EMAIL THE SHARED COMPOSER WRITES, AND EVERY TOKEN OF IT THAT CARRIES
 * AN ADDRESS. A link whose address in the wording is a scheme and then
 * exactly one such token (`href="https://{groupUrl}"`, a scheme typed in
 * front of the token) is sent with the token's value alone,
 * because that value is a whole address. The list of emails is the tree
 * (every module that calls `composeWholeEmail`), and the address tokens are
 * found from the seed copy's links and the sample values, so a new email or a
 * new address token is covered here without anybody adding it.
 */
describe("a link to an address token is the token's own address, in every email the shared composer writes", () => {
  const SERVED = {
    "lib/courses/placementEmail.ts": {
      templateId: "course-allocated",
      rules: placement.PLACEMENT_TOKEN_RULES,
      compose: placement.composePlacementEmail,
      factsFrom: placement.placementFactsFromSample,
    },
    "lib/courses/facilitatingEmail.ts": {
      templateId: "course-facilitating",
      rules: facilitating.FACILITATING_TOKEN_RULES,
      compose: facilitating.composeFacilitatingEmail,
      factsFrom: facilitating.facilitatingFactsFromSample,
    },
    "lib/courses/incubatorStartEmail.ts": {
      templateId: "course-allocated-incubator",
      rules: incubatorStart.INCUBATOR_START_TOKEN_RULES,
      compose: incubatorStart.composeIncubatorStartEmail,
      factsFrom: incubatorStart.incubatorStartFactsFromSample,
    },
  };
  const hrefsOf = (html) => [...html.matchAll(/href=(["'])(.*?)\1/g)].map((match) => match[2].replace(/&amp;/g, "&"));
  const isWholeAddress = (value) => /^[a-z][a-z0-9+.-]*:\/\//i.test(value ?? "");
  /** One email's own: its seed, its samples, and the tokens of it that carry an address. */
  const emailOf = (entry) => {
    const seed = seeds.courseTemplateDefaults[entry.templateId];
    const sample = samples.courseSampleTokens(entry.templateId, "Alex Taylor");
    const linked = new Set(seed.blocks.flatMap((block) => hrefsOf(block.html ?? "")).flatMap((href) => tokensIn(href)));
    const addresses = Object.keys(entry.rules).filter((token) => isWholeAddress(sample[token]));
    return { seed, sample, linked, addresses };
  };
  /** The seed with each link to `token` written with `scheme` typed in front of it. */
  const doubled = (seed, token, scheme, quote = '"') => ({
    ...seed,
    blocks: seed.blocks.map((block) =>
      block.type === "richText" ? { ...block, html: block.html.split(`href="{${token}}"`).join(`href=${quote}${scheme}{${token}}${quote}`) } : block,
    ),
  });

  test("the list is the tree: every module that calls the shared composer, and nothing else", () => {
    const callers = [...walkSource(SRC)]
      .filter((file) => /\bcomposeWholeEmail\(/.test(stripSource(readFileSync(file, "utf8"))))
      .map((file) => relative(SRC, file).split(sep).join("/"));
    assert.deepEqual(callers.sort(), Object.keys(SERVED).sort());
    for (const [path, entry] of Object.entries(SERVED)) {
      assert.match(stripSource(readFileSync(join(SRC, path), "utf8")), new RegExp(`composeWholeEmail\\(template, valuesOf\\(facts\\), [A-Z_]+_TOKEN_RULES`), path);
      assert.ok(seeds.COURSE_TEMPLATE_IDS.includes(entry.templateId), path);
    }
  });

  test("the address tokens are the ones the seed copy links to, both ways, and there is at least one in every email", () => {
    let count = 0;
    for (const [path, entry] of Object.entries(SERVED)) {
      const { linked, addresses } = emailOf(entry);
      assert.ok(addresses.length > 0, `${path} has no address token`);
      assert.deepEqual([...linked].sort(), [...addresses].sort(), `${path}: a seed link and a sample address do not agree`);
      count += addresses.length;
    }
    // Four today: programmeUrl twice, groupUrl and guideUrl.
    assert.equal(count, 4);
  });

  for (const [path, entry] of Object.entries(SERVED)) {
    test(`${entry.templateId}: each address token after https://, http:// or HTTPS://, in either quote, sends and proofs exactly as the seed does`, () => {
      const { seed, sample, addresses } = emailOf(entry);
      const facts = entry.factsFrom(sample);
      for (const proof of [false, true]) {
        const plain = entry.compose(seed, facts, { proof });
        assert.equal(plain.ok, true, `${path} ${proof}`);
        for (const token of addresses) {
          for (const scheme of ["https://", "http://", "HTTPS://"]) {
            for (const quote of ['"', "'"]) {
              const template = doubled(seed, token, scheme, quote);
              const before = JSON.stringify(template);
              const written = entry.compose(template, facts, { proof });
              const label = `${path} ${token} ${scheme} ${quote} proof=${proof}`;
              assert.equal(written.ok, true, label);
              const hrefs = hrefsOf(printed(written.blocks));
              assert.ok(hrefs.includes(sample[token]), `${label}: ${JSON.stringify(hrefs)}`);
              for (const href of hrefs) assert.doesNotMatch(href, /:\/\/[a-z]+:\/\//i, label);
              // Written exactly as the seed's own link would be, apart from the quote it was saved with.
              assert.equal(printed(written.blocks).replace(/href='([^']*)'/g, 'href="$1"'), printed(plain.blocks), label);
              // The saved wording itself is not changed.
              assert.equal(JSON.stringify(template), before, label);
            }
          }
        }
      }
    });
  }

  test("only a scheme then one whole address token: a longer address, a token outside a link, and a token that is not an address are filled as ever", () => {
    const { seed, sample } = emailOf(SERVED["lib/courses/facilitatingEmail.ts"]);
    const facts = facilitating.facilitatingFactsFromSample(sample);
    const extra = (html) => ({ ...seed, blocks: [...seed.blocks, { id: "x", type: "richText", html }] });
    const last = (written) => written.blocks[written.blocks.length - 1].html;
    // An address that goes on after the token.
    assert.equal(hrefsOf(last(facilitating.composeFacilitatingEmail(extra('<p><a href="https://example.org/{groupUrl}">Here</a></p>'), facts)))[0], `https://example.org/${sample.groupUrl}`);
    assert.equal(hrefsOf(last(facilitating.composeFacilitatingEmail(extra('<p><a href="https://{groupUrl}/x">Here</a></p>'), facts)))[0], `https://${sample.groupUrl}/x`);
    // A token in the words, after a scheme, is words.
    assert.ok(textOf(last(facilitating.composeFacilitatingEmail(extra("<p>Go to https://{groupUrl} now.</p>"), facts))).includes(`https://${sample.groupUrl}`));
    // A token whose value is not an address keeps the scheme in front of it.
    assert.equal(hrefsOf(last(facilitating.composeFacilitatingEmail(extra('<p><a href="https://{firstName}">Here</a></p>'), facts)))[0], "https://Alex");
    // An address with no closing quote is left as it is.
    const open = facilitating.composeFacilitatingEmail(extra('<p><a href="https://{groupUrl}>Here</a></p>'), facts);
    assert.ok(last(open).includes(`href="https://${sample.groupUrl}>Here`), last(open));
  });

  test("mended in a long wording in step with its length", () => {
    const { seed, sample } = emailOf(SERVED["lib/courses/facilitatingEmail.ts"]);
    const facts = facilitating.facilitatingFactsFromSample(sample);
    // About 300,000 characters each, held to three seconds of what they cost (as above).
    for (const hostile of ['<a href="https://{groupUrl}">x</a>'.repeat(9000), 'href="'.repeat(50000), "href=://{".repeat(33000), 'href="https://{'.repeat(20000)]) {
      const template = { ...seed, blocks: [...seed.blocks, { id: "h", type: "richText", html: `<p>${hostile}</p>` }] };
      const cost = costOf(() => facilitating.composeFacilitatingEmail(template, facts));
      assertCostUnder(cost, 3_000, `${hostile.slice(0, 20)}, which is not in step with its length`);
    }
  });
});
