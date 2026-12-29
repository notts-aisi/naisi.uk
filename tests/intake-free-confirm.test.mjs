/**
 * "IS THIS STILL WHEN YOU'RE FREE?" FOR A PLACE ON AN INTAKE, AND THE WAY TO
 * IT (run via `npm test`).
 *
 * The page at `/applications/<term>/<course>/free`, its loader, the rule that
 * says who holds a place for placing, the body its button sends, and the link
 * from the person's own application page run for real against the in-memory
 * world of Spring 2027's AGI Strategy intake. Held here:
 *
 * 1. WHO GETS THE PAGE: the signed-in person holding a place on that intake
 *    (said yes, accepted an invitation, in a group, or a place the run alone
 *    holds), and nobody else: an offer not answered, a place given back, a
 *    seat they left, another person, another intake, a rejected account all
 *    get the application pages' "nothing here"; signed out is sent to sign in
 *    and back; a view-as session sees the notice and nothing of the member's.
 *    The rule agrees with the Everybody list's across every case.
 * 2. WHAT IT SAYS: the title, the course line, the session line's variants,
 *    the three campus questions, the week read only with its key and lines,
 *    the day line (the person's own promised day while it is to come, else
 *    the run's; none in a group they were told about, none with neither to
 *    come), the two
 *    buttons, and "You confirmed this on" only while the mark counts for the
 *    place. Drawing it writes nothing.
 * 3. THE PRESS: what "Yes, this is right" sends, built one way.
 * 4. THE WAY IN: an accepted place's first step becomes the link exactly
 *    while the page opens for the person, after the run's first Publish and
 *    in a group they were told about too; an accepted invitation carries it
 *    too.
 * 5. A PHONE: every control on the page is at least 44px, and the stylesheet
 *    ends with its phone blocks.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, OWN_A, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { CAST, GRID, RUN, groupDoc, makeWorld, runDoc, week } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
globalThis.__freeConfirmReact = { h: createElement };
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const STYLESHEETS = [
  "./Modal.module.css",
  "./Input.module.css",
  "./outcome.module.css",
  "./free.module.css",
  "@/features/applications/applyIntake/free.module.css",
  "../../applications.module.css",
  "../../../applications.module.css",
  "./form.module.css",
  "./Card.module.css",
  "./Badge.module.css",
  "./Button.module.css",
  "./Select.module.css",
  "./AnswerText.module.css",
  "./AnswerLink.module.css",
  "./AnswerFormatHint.module.css",
  "./readOnly.module.css",
  "./intakeApply.module.css",
  "./kit.module.css",
  "./accessRequirements.module.css",
  "./status.module.css",
  "./BrandMark.module.css",
  "./availability.module.css",
  "./ChoiceCards.module.css",
  "./OptionRow.module.css",
  "./join.module.css",
  "./WordMeter.module.css",
  "./rank.module.css",
  "./check.module.css",
  "./DateTimePopover.module.css",
  "./TimeField.module.css",
  "@/features/applications/kit/kit.module.css",
  "@/features/applications/status/status.module.css",
  "@/features/applications/availability/availability.module.css",
  "@/features/applications/apply/form.module.css",
  "@/features/applications/apply/rank.module.css",
  "@/features/applications/apply/availability.module.css",
];
const made = makeWorld("__intakeFreeConfirm", [
  ...STYLESHEETS.map((path) => [path, CLASS_NAMES]),
  ["next/link", "export default ({ href, className, children }) => globalThis.__freeConfirmReact.h('a', { href, className }, children);"],
  [
    "next/navigation",
    "export const useRouter = () => ({ refresh() {}, push() {}, replace() {} });\n" +
      "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { redirectTo: to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export const usePathname = () => '/';\nexport const useSearchParams = () => new URLSearchParams();",
  ],
]);
const { world, reset, loadTs, everything } = made;

const freePage = (await loadTs(join("app", "(public)", "applications", "[roundId]", "[intakeId]", "free", "page.tsx"))).default;
const ownPage = (await loadTs(join("app", "(public)", "applications", "[roundId]", "[intakeId]", "page.tsx"))).default;
const loader = await loadTs(join("lib", "applications", "intakes", "apply", "freePage.ts"));
const placing = await loadTs(join("lib", "applications", "intakes", "apply", "placing.ts"));
const mineLib = await loadTs(join("lib", "applications", "intakes", "apply", "mine.ts"));
const everybody = await loadTs(join("lib", "applications", "intakes", "everybody", "model.ts"));
const words = await loadTs(join("features", "applications", "applyIntake", "freeWords.ts"));
const outcomeWords = await loadTs(join("features", "applications", "applyIntake", "outcomeWords.ts"));
const pageWords = await loadTs(join("features", "applications", "applyIntake", "words.ts"));
const saveLib = await loadTs(join("features", "applications", "applyIntake", "freeSave.ts"));
const model = await loadTs(join("lib", "applications", "availability", "model.ts"));
const campusForm = await loadTs(join("lib", "courses", "campusForm.ts"));
const campusWords = await loadTs(join("lib", "courses", "campusWords.ts"));
const outcomeLib = await loadTs(join("lib", "applications", "intakes", "apply", "outcome.ts"));
const enrolments = await loadTs(join("lib", "firestore", "courseEnrolments.ts"));
const normaliseApp = await loadTs(join("lib", "applications", "intakes", "apply", "normalise.ts"));

for (const [uid, name] of [["cora", "Cora Hale"], ["dina", "Dina Ward"], ["ivy", "Ivy Moss"], ["lena", "Lena Ford"]]) {
  CAST[uid] ??= session(uid, "member", false, name);
}
const NAMES = { bea: "Bea Lindqvist", ines: "Ines Carvalho", cora: "Cora Hale", dina: "Dina Ward", ivy: "Ivy Moss", lena: "Lena Ford" };

const DAY = 24 * 60 * 60 * 1000;
/** Days of the suite's own, for the loader asked with a clock: a place sent in mid January. */
const t = (days) => new Date(Date.UTC(2027, 0, 12, 10) + days * DAY);
const NOW = t(5);
const SPRING_GROUP = "agi-strategy-spring-2027__grp00031";
const runPath = () => `courseRuns/${RUN.agiSpring}`;
const seatPath = (uid) => `courseEnrolments/${RUN.agiSpring}__${uid}`;
const rowPath = (uid) => `courseApplications/${RUN.agiSpring}__${uid}`;
const HERE = `/applications/${TERM}/${INTAKE}/free`;

/** The week Bea sent with her application: Monday afternoon and Friday morning. Her saved week starts as it. */
const SENT_WEEK = week({ 1: [["13:00", "16:00"]], 5: [["10:00", "12:00"]] });
/** A week Bea changes hers to: Saturday afternoon. */
const CHANGED_WEEK = week({ 6: [["15:00", "18:00"]] });

const accepted = (groupsBy = GROUPS_OUT) => ({
  outcome: "accept",
  sentAt: t(1),
  message: "",
  bookingLink: null,
  suggestedIntake: null,
  replyBy: null,
  groupsBy,
});
const sentApp = (uid, extra = {}) => ({
  termId: TERM,
  intakeId: INTAKE,
  uid,
  courseId: null,
  email: `${uid}-zq@example.com`,
  displayName: NAMES[uid],
  via: "form",
  stage: "sent",
  answers: { [OWN_A]: { explain: "something" } },
  sharedSnapshot: null,
  sentAt: t(0),
  afterDeadline: false,
  createdAt: t(0),
  updatedAt: t(1),
  ...extra,
});
const snapshot = (mask) => ({
  aboutYou: { fullName: "Bea Lindqvist", preferredName: "Bea", universityEmail: "", subject: "History" },
  answers: {},
  availability: mask,
  mainCampus: "jubilee",
  weekdayCampuses: null,
  weekendCampuses: null,
  takenAt: t(0),
});
const said = (answer) => ({ answer, at: t(2), reason: "" });
const sessionAt = (weekday, startTimeLocal, durationMinutes) => ({ weekday, startTimeLocal, durationMinutes, location: "", meetingUrl: null, notes: "" });

/**
 * Spring 2027 with the run under way and its groups' day set. Bea accepted her place (her week as sent), Ines was
 * offered one and has not answered, Cora gave hers back, Dina holds one on the run alone (an accepted row, no offer),
 * Ivy accepted an invitation, and Lena has a sent application that was not offered anything.
 */
function seed({ groupsOut = GROUPS_OUT, mode = null, groups = [sessionAt(4, "14:00", 120)], published = false, over = {} } = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[runPath()] = runDoc({
    label: "Spring 2027",
    status: "running",
    startDate: "2027-02-15",
    ...(groupsOut ? { groupsGoOutOn: groupsOut } : {}),
    ...(published ? { allocationPublishedAt: t(3) } : {}),
  });
  groups.forEach((slot, at) => {
    base[`courseGroups/${SPRING_GROUP}${at}`] = groupDoc({ runId: RUN.agiSpring, name: `Group ${"ABC"[at]}`, session: slot });
  });
  if (mode) base[settingsPath(INTAKE)] = { ...base[settingsPath(INTAKE)], sessionsMode: mode };
  for (const uid of ["cora", "dina", "ivy", "lena"]) base[`users/${uid}`] = userDoc(CAST[uid]);
  base[appPath("bea")] = sentApp("bea", { sharedSnapshot: snapshot(SENT_WEEK), result: accepted(), reply: said("coming") });
  base["availability/bea"] = { grid: { ...GRID }, usualWeek: { ...SENT_WEEK }, weeks: {}, mainCampus: "jubilee", weekdayCampuses: null, weekendCampuses: null };
  base[appPath("ines")] = sentApp("ines", { result: accepted() });
  base[appPath("cora")] = sentApp("cora", { result: accepted(), reply: said("cannot") });
  base[rowPath("dina")] = { runId: RUN.agiSpring, uid: "dina", courseId: "c", status: "accepted", fromForm: null };
  base[appPath("ivy")] = sentApp("ivy", { via: "invitation", answers: {}, result: { ...accepted(), outcome: "invitation", groupsBy: null }, reply: said("accepted") });
  base[appPath("lena")] = sentApp("lena", { result: { ...accepted(), outcome: "not-this-time", groupsBy: null } });
  return { ...base, ...over };
}

async function draw(page, uid, { viewAs = false, args = { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) } } = {}) {
  world.user = uid ? made.sessionOf(uid) : null;
  world.viewAs = viewAs;
  try {
    return { html: renderToStaticMarkup(await page(args)) };
  } catch (err) {
    if (err?.redirectTo) return { redirect: err.redirectTo };
    throw err;
  } finally {
    world.viewAs = false;
  }
}
const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const load = (uid, now = NOW, intakeId = INTAKE) => loader.loadFreeConfirmPage(world.db, uid, TERM, intakeId, now);

// ---------------------------------------------------------------------------
// 1. Who gets the page
// ---------------------------------------------------------------------------

describe("1. who gets the page", () => {
  test("the person who accepted their place gets it; drawing it writes nothing", async () => {
    reset(seed());
    const before = everything();
    const { html } = await draw(freePage, "bea");
    const shown = text(html);
    assert.ok(shown.includes(words.FREE_CONFIRM_TITLE), shown);
    assert.ok(!shown.includes(pageWords.NOT_HERE_TITLE));
    assert.equal(everything(), before, "drawing the page writes nothing");
  });

  test("signed out is sent to sign in and back to this page", async () => {
    reset(seed());
    const { redirect } = await draw(freePage, null);
    assert.equal(redirect, `/login?next=${encodeURIComponent(HERE)}`);
  });

  test("a view-as session sees the notice and nothing of the member's", async () => {
    reset(seed());
    const { html } = await draw(freePage, "bea", { viewAs: true });
    assert.ok(!text(html).includes(words.YOUR_WEEK));
    assert.ok(!text(html).includes(words.FREE_CONFIRM_TITLE));
    assert.ok(!html.includes(campusWords.MAIN_CAMPUS_TITLE));
  });

  test("anybody without a place for placing gets the application pages' own answer, and nothing of anybody's week", async () => {
    reset(seed());
    world.db.seed(`users/rex`, userDoc(CAST.rex));
    for (const uid of ["ines", "cora", "lena", "nobody", "rex", "zach"]) {
      if (!world.db.read(`users/${uid}`)) world.db.seed(`users/${uid}`, userDoc(CAST[uid]));
      const { html } = await draw(freePage, uid);
      const shown = text(html);
      assert.ok(shown.includes(pageWords.NOT_HERE_TITLE), `${uid}: ${shown}`);
      assert.ok(!shown.includes(words.YOUR_WEEK), uid);
    }
    // Bea's place is on this intake, not the term's other one.
    const other = await draw(freePage, "bea", { args: { params: Promise.resolve({ roundId: TERM, intakeId: INTAKE_TWO }) } });
    assert.ok(text(other.html).includes(pageWords.NOT_HERE_TITLE));
    // A term or an intake that is not there.
    const nowhere = await draw(freePage, "bea", { args: { params: Promise.resolve({ roundId: TERM, intakeId: "no-such-intake" }) } });
    assert.ok(text(nowhere.html).includes(pageWords.NOT_HERE_TITLE));
  });

  test("the seat decides once there is one: left, taken off or finished holds nothing; in a group holds; an offer with a seat in a group holds", async () => {
    reset(seed());
    world.db.seed(seatPath("bea"), { runId: RUN.agiSpring, uid: "bea", courseId: "c", groupId: null, status: "withdrawn", role: "learner" });
    assert.equal((await load("bea")).state, "missing", "left");
    world.db.seed(seatPath("bea"), { runId: RUN.agiSpring, uid: "bea", courseId: "c", groupId: null, status: "removed", role: "learner" });
    assert.equal((await load("bea")).state, "missing", "taken off");
    world.db.seed(seatPath("bea"), { runId: RUN.agiSpring, uid: "bea", courseId: "c", groupId: `${SPRING_GROUP}0`, status: "completed", role: "learner" });
    assert.equal((await load("bea")).state, "missing", "finished");
    world.db.seed(seatPath("bea"), { runId: RUN.agiSpring, uid: "bea", courseId: "c", groupId: `${SPRING_GROUP}0`, status: "active", role: "learner" });
    assert.equal((await load("bea")).state, "page", "in a group");
    world.db.seed(seatPath("ines"), { runId: RUN.agiSpring, uid: "ines", courseId: "c", groupId: `${SPRING_GROUP}0`, status: "active", role: "learner" });
    assert.equal((await load("ines")).state, "page", "offered, and placed in a group that meets");
    world.db.seed(seatPath("ines"), { runId: RUN.agiSpring, uid: "ines", courseId: "c", groupId: null, status: "active", role: "learner" });
    assert.equal((await load("ines")).state, "missing", "offered, with a seat in no group: not answered, so not counted");
    // A facilitator's own seat is no place.
    world.db.seed(seatPath("lena"), { runId: RUN.agiSpring, uid: "lena", courseId: "c", groupId: `${SPRING_GROUP}0`, status: "active", role: "facilitator" });
    assert.equal((await load("lena")).state, "missing");
  });

  test("a place the run alone holds (an accepted row, or a learner's seat) gets the page; an accepted invitation does too", async () => {
    reset(seed());
    assert.equal((await load("dina")).state, "page");
    assert.equal((await load("ivy")).state, "page");
    world.db.seed(rowPath("dina"), { runId: RUN.agiSpring, uid: "dina", courseId: "c", status: "withdrawn", fromForm: null });
    assert.equal((await load("dina")).state, "missing", "a row given back holds nothing");
    world.db.seed(seatPath("dina"), { runId: RUN.agiSpring, uid: "dina", courseId: "c", groupId: null, status: "active", role: "learner" });
    assert.equal((await load("dina")).state, "page", "a seat on the run holds a place");
  });

  test("the rule agrees with the Everybody list's, case by case, over every outcome, answer and seat status the records can hold", () => {
    // The table is generated from the lists the normalisers themselves read by, so an outcome, an answer or a seat
    // status added to one rule alone fails here; and each list is held to its normaliser, so a list cannot drift
    // from what can be stored.
    for (const outcome of outcomeLib.RESULT_OUTCOMES) assert.equal(outcomeLib.readResult({ ...accepted(), outcome })?.outcome, outcome, outcome);
    assert.equal(outcomeLib.readResult({ ...accepted(), outcome: "something-new" }), null, "a result outside the list cannot be stored");
    for (const answer of outcomeLib.REPLY_ANSWERS) assert.equal(outcomeLib.readReply(said(answer))?.answer, answer, answer);
    assert.equal(outcomeLib.readReply(said("something-new")), null, "an answer outside the list cannot be stored");
    for (const status of enrolments.ENROLMENT_STATUSES) {
      assert.equal(enrolments.normalizeCourseEnrolment("e", { runId: "r", uid: "u", status, role: "learner" }).status, status, status);
    }

    // ADDED: how the record came about is a column of the table too: an application, an invitation, or a place given by
    // hand, which asks for no answer. Each is held to the normaliser, and a value it does not know reads as an application.
    const VIAS = ["form", "invitation", "hand"];
    for (const via of VIAS) assert.equal(normaliseApp.normaliseIntakeApplication(`${TERM}__${INTAKE}__bea`, sentApp("bea", { via })).via, via, via);
    assert.equal(normaliseApp.normaliseIntakeApplication(`${TERM}__${INTAKE}__bea`, sentApp("bea", { via: "something-new" })).via, "form");

    const groups = new Map([["live", { id: "live", name: "A live group" }]]);
    const isLive = (id) => groups.has(id);
    const applications = [
      null,
      { result: null, reply: null },
      ...VIAS.flatMap((via) =>
        outcomeLib.RESULT_OUTCOMES.flatMap((outcome) =>
          [null, ...outcomeLib.REPLY_ANSWERS].map((answer) => ({ via, result: { ...accepted(), outcome }, reply: answer ? said(answer) : null })),
        ),
      ),
    ];
    const seats = [
      null,
      ...enrolments.ENROLMENT_STATUSES.flatMap((status) => [null, "live", "archived"].map((groupId) => ({ status, groupId }))),
    ];
    let cases = 0;
    for (const application of applications) {
      for (const seat of seats) {
        for (const acceptedRow of [false, true]) {
          const ours = placing.placingHoldOf(application, seat, isLive, acceptedRow);
          // The list: an application sent a place or an invitation is read first; otherwise the run's seat, then its row.
          const sent = application ? everybody.intakeSentPlace({ keptBack: null, ...application }) : null;
          const base = sent ?? (seat || acceptedRow ? everybody.sentWithoutOffer("nothing") : null);
          const theirs = base
            ? everybody.placeOf(base, seat ? { ...seat, told: false, leftAt: null } : null, groups, false).status
            : null;
          const expected = theirs === "coming" || theirs === "placed" ? theirs : null;
          assert.equal(ours, expected, JSON.stringify({ application, seat, acceptedRow }));
          cases += 1;
        }
      }
    }
    assert.equal(cases, applications.length * seats.length * 2);
    assert.ok(cases >= 2 * (2 + 7 * 5) * (1 + 4 * 3), "every outcome with every answer, every seat status with every kind of group");
    // A place given by hand with no answer and no seat is coming, as the list reads it: never an offer waiting.
    const byHand = { via: "hand", result: accepted(), reply: null };
    assert.equal(placing.placingHoldOf(byHand, null, isLive, false), "coming");
    assert.equal(placing.placingHoldOf({ ...byHand, reply: said("cannot") }, null, isLive, true), null, "given back");
  });
});

// ---------------------------------------------------------------------------
// 2. What it says
// ---------------------------------------------------------------------------

describe("2. what the page says", () => {
  test("the course line, the title, the session line, the three questions, the week, its lines, the day and the two buttons", async () => {
    reset(seed());
    const { html } = await draw(freePage, "bea");
    const shown = text(html);
    const read = await load("bea");
    for (const words_ of [
      outcomeWords.courseAndTerm(read.courseName, read.term),
      words.FREE_CONFIRM_TITLE,
      "A session is 2 hours, on campus, at the same time each week.",
      campusWords.MAIN_CAMPUS_TITLE,
      campusWords.MAIN_CAMPUS_LINE,
      campusWords.WEEKDAY_CAMPUSES_TITLE,
      campusWords.WEEKDAY_CAMPUSES_LINE,
      campusWords.WEEKEND_CAMPUSES_TITLE,
      campusWords.WEEKEND_CAMPUSES_LINE,
      words.YOUR_WEEK,
      words.FREE_KEY,
      campusWords.WEEK_FOR_TICKED_CAMPUSES,
      words.FROM_YOUR_APPLICATION,
      words.CHANGE_MY_WEEK,
      words.YES_THIS_IS_RIGHT,
    ]) {
      assert.ok(shown.includes(words_), `${words_} in ${shown}`);
    }
    assert.ok(html.includes(`${words.PLACE_YOU_BY} <strong>Wed 28 Jan</strong>.`), "the day in bold, as their offer promised it");
    assert.ok(!shown.includes("You confirmed this on"), "not confirmed yet");
    // The week, read only: seven days, the times as a list for a screen reader, nothing to press in it.
    for (const day of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) assert.ok(html.includes(`>${day}<`), day);
    assert.ok(shown.includes("Monday, free 1pm to 4pm") && shown.includes("Friday, free 10am to 12pm"));
    assert.ok(!html.includes("Add times by typing instead"), "the painting grid waits for Change my week");
    assert.equal(html.match(/<button/g)?.length ?? 0, 2, "the two buttons and nothing else; the campus choices are inputs");
  });

  test("the session line: the run's one length, how the intake meets, and nothing untrue", async () => {
    const lineFor = async (options) => {
      reset(seed(options));
      return (await load("bea")).session;
    };
    const say = (session) => words.sessionLine(session.minutes, session.mode);
    assert.equal(say(await lineFor({})), "A session is 2 hours, on campus, at the same time each week.");
    assert.equal(say(await lineFor({ mode: "in-person" })), "A session is 2 hours, on campus, at the same time each week.");
    assert.equal(say(await lineFor({ mode: "either" })), "A session is 2 hours, on campus, at the same time each week.");
    assert.equal(say(await lineFor({ mode: "online" })), "A session is 2 hours, online, at the same time each week.");
    assert.equal(say(await lineFor({ groups: [sessionAt(1, "13:00", 90), sessionAt(5, "10:00", 90)] })), "A session is 90 minutes, on campus, at the same time each week.");
    assert.equal(say(await lineFor({ groups: [] })), "A session is on campus, at the same time each week.", "no group yet: no length known");
    assert.equal(say(await lineFor({ groups: [sessionAt(1, "13:00", 90), sessionAt(5, "10:00", 120)] })), "A session is on campus, at the same time each week.", "groups that differ: no one length");
    assert.equal(say(await lineFor({ groups: [sessionAt(1, "", 120)] })), "A session is on campus, at the same time each week.", "a group with no time yet says no length");
    assert.equal(say(await lineFor({ mode: "online", groups: [] })), null, "online with no length known: no line");
    reset(seed({ mode: "online", groups: [] }));
    const { html } = await draw(freePage, "bea");
    assert.ok(!text(html).includes("A session is"));
  });

  test("the day line: their own offer's promised day while it is to come, else the run's; none in a group they were told about, or with neither to come", async () => {
    reset(seed());
    assert.equal((await load("bea")).placeBy, "Wed 28 Jan");
    world.db.poke(runPath(), { groupsGoOutOn: "2099-02-04" });
    assert.equal((await load("bea")).placeBy, "Wed 28 Jan", "the promise is the person's own while it is to come");
    // Their own day gone, the run's later day still to come: the run's.
    assert.equal((await load("bea", new Date("2099-01-29T12:00:00Z"))).placeBy, "Wed 4 Feb");
    // An offer that promised no day: the run's.
    world.db.poke(appPath("bea"), { result: accepted(null) });
    assert.equal((await load("bea")).placeBy, "Wed 4 Feb");
    // Neither to come: none.
    reset(seed());
    assert.equal((await load("bea", new Date("2099-01-29T12:00:00Z"))).placeBy, null, "their own day and the run's both gone");
    assert.equal((await load("bea", new Date("2099-01-28T12:00:00Z"))).placeBy, "Wed 28 Jan", "on the day itself");
    // In a group Publish told them about: no day. An untold seat is as no seat.
    const seat = { runId: RUN.agiSpring, uid: "bea", courseId: "c", groupId: `${SPRING_GROUP}0`, status: "active", role: "learner" };
    world.db.seed(seatPath("bea"), { ...seat, allocatedEmailAt: null });
    assert.equal((await load("bea")).placeBy, "Wed 28 Jan", "an untold seat is as no seat");
    world.db.seed(seatPath("bea"), { ...seat, allocatedEmailAt: t(4) });
    assert.equal((await load("bea")).placeBy, null);
    const { html } = await draw(freePage, "bea");
    assert.ok(!html.includes(words.PLACE_YOU_BY));
  });

  test("the run's day only for a place no offer email gave (the run alone, an invitation); none with none set", async () => {
    reset(seed({ groupsOut: "2099-02-04" }));
    assert.equal((await load("dina")).placeBy, "Wed 4 Feb");
    assert.equal((await load("ivy")).placeBy, "Wed 4 Feb");
    reset(seed({ groupsOut: null }));
    assert.equal((await load("dina")).placeBy, null);
    assert.equal((await load("bea")).placeBy, "Wed 28 Jan", "an offer's own day stands with none on the run");
  });

  test("The times are from your application. only while the saved week reads exactly as the copy sent", async () => {
    reset(seed());
    assert.deepEqual((await load("bea")).applicationWeek, SENT_WEEK.days);
    world.db.poke("availability/bea", { usualWeek: CHANGED_WEEK });
    const moved = await draw(freePage, "bea");
    assert.ok(!text(moved.html).includes(words.FROM_YOUR_APPLICATION));
    assert.equal((await load("dina")).applicationWeek, null, "no application, no line");
  });

  test("You confirmed this on: only while the mark holds, was made after the place was given, and both lists are said", async () => {
    reset(seed());
    const marked = (at, over = {}) =>
      world.db.seed("availability/bea", {
        ...model.storedForm(model.withUsualRight(model.normaliseAvailability(world.db.read("availability/bea")), at)),
        weekdayCampuses: [],
        weekendCampuses: ["jubilee"],
        ...over,
      });
    marked(t(3));
    assert.equal((await load("bea")).confirmedOn, "Fri 15 Jan");
    const { html } = await draw(freePage, "bea");
    assert.ok(text(html).includes(words.confirmedOn("Fri 15 Jan")));
    marked(t(0));
    assert.equal((await load("bea")).confirmedOn, null, "made before the place was sent");
    marked(t(3), { weekendCampuses: null });
    assert.equal((await load("bea")).confirmedOn, null, "a list not said");
    marked(t(3));
    world.db.poke("availability/bea", { usualWeek: CHANGED_WEEK });
    assert.equal((await load("bea")).confirmedOn, null, "the week changed since");
    // A place the run alone holds has no send on record: any mark that holds counts.
    const dina = { ...model.emptyRecord(), usualWeek: { ...CHANGED_WEEK }, mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] };
    world.db.seed("availability/dina", model.storedForm(model.withUsualRight(dina, t(-30))));
    assert.equal((await load("dina")).confirmedOn, "Sun 13 Dec");
  });

  test("a mark on a week with no time marked is no confirmation on the person's own page either, as staff read it", async () => {
    reset(seed());
    // Stamped on an empty week, as code before the route's refusal could write it.
    const empty = { ...model.emptyRecord(), mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] };
    world.db.seed("availability/dina", model.storedForm(model.withUsualRight(empty, t(3))));
    assert.equal(model.usualMarkOf(model.normaliseAvailability(world.db.read("availability/dina"))).confirmedAt, t(3).toISOString(), "the mark is stored and holds");
    assert.equal((await load("dina")).confirmedOn, null);
    const shown = text((await draw(freePage, "dina")).html);
    assert.ok(!shown.includes("You confirmed this on"), shown);
    assert.ok(shown.includes("Add at least one hour you’re free, then confirm."), "the line beside the held button says why it waits");
  });

  test("a week with no time marked opens painting, and Yes, this is right waits for a time to be painted", async () => {
    reset(seed());
    // Ivy accepted an invitation, which asks for no week: she has nothing saved.
    assert.deepEqual((await load("ivy")).usual, model.emptyRecord().usualWeek.days);
    const drawn = (await draw(freePage, "ivy")).html;
    const empty = text(drawn);
    assert.ok(empty.includes(words.YES_THIS_IS_RIGHT), empty);
    assert.ok(!empty.includes(words.CHANGE_MY_WEEK), "the grid is out already, as Change my week would put it");
    assert.ok(empty.includes("Add at least one hour you’re free, then confirm."), "the line says why the button waits");
    assert.equal(model.ADD_AN_HOUR_TO_CONFIRM, "Add at least one hour you’re free, then confirm.");
    const held = /<button[^>]*aria-describedby="([^"]+)"[^>]*><span>Yes, this is right<\/span><\/button>/.exec(drawn);
    assert.ok(held && /disabled=""/.test(held[0]), "the button is held, and described by that line");
    assert.match(drawn, new RegExp(`<p id="${held[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*role="status"[^>]*>Add at least one hour`));
    const full = text((await draw(freePage, "bea")).html);
    assert.ok(full.includes(words.CHANGE_MY_WEEK), "a week with time in it opens read only");
    assert.ok(!full.includes("Add at least one hour"), "said only while nothing is marked");
    const source = readFileSync(join(ROOT, "src", "features", "applications", "applyIntake", "ConfirmFree.tsx"), "utf8");
    assert.match(source, /useState\(\(\) => !hasTime\(drawn\)\)/, "opens painting on an empty week");
    assert.match(source, /disabled=\{busy \|\| nothingMarked\}/, "the button waits for a time");
    assert.match(source, /if \(busy \|\| nothingMarked\) return;/);
  });

  test("the loader hands on fields and no record: exactly these keys", async () => {
    reset(seed());
    const page = await load("bea");
    assert.deepEqual(Object.keys(page).sort(), ["applicationWeek", "campuses", "confirmedOn", "courseName", "placeBy", "session", "shownCrest", "state", "term", "usual"]);
    assert.deepEqual(Object.keys(page.campuses).sort(), ["mainCampus", "weekdayCampuses", "weekendCampuses"]);
    assert.deepEqual(Object.keys(page.session).sort(), ["minutes", "mode"]);
  });
});

// ---------------------------------------------------------------------------
// 3. The press
// ---------------------------------------------------------------------------

describe("3. what Yes, this is right sends", () => {
  const usual = SENT_WEEK.days;
  const form = campusForm.campusFormOf({ mainCampus: "jubilee", weekdayCampuses: null, weekendCampuses: null });

  test("the week it was drawn from always; the week only when changed; the ticks as shown, defaults included", () => {
    assert.deepEqual(saveLib.usualRightBodyOf({ usual, shown: usual, campuses: form }), {
      usual,
      campus: "jubilee",
      weekdayCampuses: [],
      weekendCampuses: ["jubilee"],
    });
    const changed = CHANGED_WEEK.days;
    assert.deepEqual(saveLib.usualRightBodyOf({ usual, shown: changed, campuses: form }).days, changed);
    assert.equal(saveLib.usualRightBodyOf({ usual, shown: usual, campuses: campusForm.campusFormOf({ mainCampus: null, weekdayCampuses: null, weekendCampuses: null }) }), null, "no main campus: the page asks for one");
    assert.equal(saveLib.USUAL_RIGHT_PATH, "/api/availability/usual/right");
  });

  test("the page sends through the person's own route and nothing else, and its refusals are words that exist", () => {
    const source = readFileSync(join(ROOT, "src", "features", "applications", "applyIntake", "ConfirmFree.tsx"), "utf8");
    assert.match(source, /fetch\(USUAL_RIGHT_PATH,/);
    assert.equal(source.match(/fetch\(/g).length, 1);
    assert.match(source, /usualRightBodyOf\(\{ usual, shown, campuses \}\)/);
    assert.match(source, /FREE_WORDS\.notSaved/);
    assert.match(source, /MAIN_CAMPUS_NEEDED_TO_SAVE/);
  });
});

// ---------------------------------------------------------------------------
// 4. The way in
// ---------------------------------------------------------------------------

describe("4. the way in, from the person's own application page", () => {
  const pageOf = (uid = "bea") =>
    mineLib.loadOwnApplicationPage(world.db, { uid, email: null, role: "member", displayName: NAMES[uid] }, TERM, INTAKE, NOW);

  test("an accepted place's first step becomes the link", async () => {
    reset(seed());
    assert.equal((await pageOf()).outcome.offer.checkFree, HERE);
    const { html } = await draw(ownPage, "bea");
    assert.ok(html.includes(`href="${HERE}"`), "the link to the page");
    assert.ok(text(html).includes(words.CHECK_WHEN_FREE));
    assert.ok(!text(html).includes(outcomeWords.OFFER_STEPS[0]), "the step's words became the link");
    assert.ok(text(html).includes(outcomeWords.OFFER_STEPS[1]), "the second step stays");
  });

  test("no link before they accept, after they give the place back, or after they left: the page does not open for them", async () => {
    reset(seed());
    assert.equal((await pageOf("ines")).outcome.offer.checkFree, null, "not accepted yet");
    const ines = await draw(ownPage, "ines");
    assert.ok(!ines.html.includes(HERE));
    assert.ok(text(ines.html).includes(outcomeWords.OFFER_STEPS[0]), "the step reads as it did");
    assert.equal((await pageOf("cora")).outcome.offer?.checkFree ?? null, null, "given back");
    const seat = { runId: RUN.agiSpring, uid: "bea", courseId: "c", groupId: null, status: "withdrawn", role: "learner" };
    world.db.seed(seatPath("bea"), seat);
    assert.equal((await pageOf()).outcome.offer.checkFree, null, "left the course");
    assert.equal((await load("bea")).state, "missing");
  });

  test("the link stays after the run's first Publish and in a group they were told about, because the page still opens", async () => {
    reset(seed({ published: true }));
    assert.equal((await pageOf()).outcome.offer.checkFree, HERE, "Publish has told people their groups: a late acceptance still checks its week");
    assert.equal((await load("bea")).state, "page");
    reset(seed());
    const seat = { runId: RUN.agiSpring, uid: "bea", courseId: "c", groupId: `${SPRING_GROUP}0`, status: "active", role: "learner" };
    world.db.seed(seatPath("bea"), { ...seat, allocatedEmailAt: t(4) });
    assert.equal((await pageOf()).outcome.offer.checkFree, HERE, "in a group they were told about");
    const page = await load("bea");
    assert.deepEqual([page.state, page.placeBy], ["page", null], "the page opens, naming no day to be placed by");
    world.db.seed(seatPath("bea"), { ...seat, allocatedEmailAt: null });
    assert.equal((await pageOf()).outcome.offer.checkFree, HERE, "an untold seat");
    reset(seed({ published: true }));
    assert.equal((await pageOf("ivy")).outcome.checkFree, HERE, "an accepted invitation after Publish");
  });

  test("an accepted invitation carries the link; one not yet answered does not", async () => {
    reset(seed());
    const ivy = await pageOf("ivy");
    assert.equal(ivy.outcome.kind, "invitation");
    assert.equal(ivy.outcome.checkFree, HERE);
    world.db.poke(appPath("ivy"), { reply: null });
    assert.equal((await pageOf("ivy")).outcome.checkFree, null);
  });

  test("the link and the page agree both ways: the link is offered exactly where the page opens", async () => {
    const told = { runId: RUN.agiSpring, courseId: "c", groupId: `${SPRING_GROUP}0`, status: "active", role: "learner", allocatedEmailAt: t(4) };
    for (const options of [{}, { published: true }, { groupsOut: null }, { over: { [seatPath("bea")]: { ...told, uid: "bea" } } }]) {
      reset(seed(options));
      for (const uid of ["bea", "ines", "cora", "ivy"]) {
        const page = await pageOf(uid);
        const link = page.outcome?.offer?.checkFree ?? page.outcome?.checkFree ?? null;
        const opens = (await load(uid)).state === "page";
        // Somebody offered and not answered is never offered the link; the page opens for them only once staff seat them.
        if (uid !== "ines") assert.equal(link !== null, opens, `${uid} ${JSON.stringify(options)}`);
        else assert.equal(link, null);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 5. A phone
// ---------------------------------------------------------------------------

describe("5. on a phone", () => {
  const css = readFileSync(join(ROOT, "src", "features", "applications", "applyIntake", "free.module.css"), "utf8");
  const card = readFileSync(join(ROOT, "src", "features", "applications", "applyIntake", "outcome.module.css"), "utf8");
  const button = readFileSync(join(ROOT, "src", "components", "ui", "Button.module.css"), "utf8");
  const source = readFileSync(join(ROOT, "src", "features", "applications", "applyIntake", "ConfirmFree.tsx"), "utf8");

  test("both buttons are the kit's large button, at least 44px; the step's link is the card's 44px link", () => {
    assert.equal(source.match(/size="lg"/g).length, 2);
    const large = /\.lg\s*\{[^}]*min-height:\s*([\d.]+)rem/.exec(button);
    assert.ok(large && Number(large[1]) * 16 >= 44, "the kit's lg is at least 44px");
    assert.match(card, /\.primary,\s*\n\.quiet,\s*\n\.link\s*\{[^}]*min-height:\s*44px/);
    const outcome = readFileSync(join(ROOT, "src", "features", "applications", "applyIntake", "OutcomeCard.tsx"), "utf8");
    assert.match(outcome, /className=\{`\$\{styles\.link\} \$\{styles\.stepLink\}`\}/);
  });

  test("the buttons stay at the foot, the painting grid scrolls in its own box, and the stylesheet ends with its phone blocks", () => {
    assert.match(css, /\.foot\s*\{[^}]*position:\s*sticky;[^}]*bottom:\s*0;/, "at the foot: the page is outside the signed-in frame, with no bottom bar to clear");
    assert.match(css, /\.status:empty\s*\{[^}]*position:\s*absolute;[^}]*clip-path:\s*inset\(50%\);/, "an empty line takes no space, and stays for a screen reader");
    assert.match(css, /\.foot\s*\{[^}]*background:\s*var\(--color-floor\);/, "with the floor behind it, so the page does not show through");
    assert.match(css, /\.paint\s*\{[^}]*overflow-x:\s*auto;/);
    assert.match(css, /@media \(max-width: 36rem\)[\s\S]*\}\s*$/);
    assert.match(css, /@media \(max-width: 48rem\)/);
  });
});
