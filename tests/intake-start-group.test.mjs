/**
 * STARTING A GROUP FROM AN INTAKE'S PLACING BOARD, AND ITS WEEK VIEW (run via `npm test`).
 *
 * Run for real against an in-memory Spring 2027 AGI Strategy intake. Held here:
 *
 * 1. WHO COULD COME TO A SLOT (`whoCouldCome`): a weekday and a weekend slot,
 *    a list not said, a list said empty, online, a slot nobody can make,
 *    somebody free who can't get there; and the count is the grid's, slot by
 *    slot, for every campus.
 * 2. WHAT THE DIALOG SAYS OF A SLOT (`slotView`): the count in each form, each
 *    person's line, who can't get here, the facilitator's lines, the person it
 *    was opened for.
 * 3. THE SLOT ROUTE: an admin's and the lead's; a reviewer refused; everybody
 *    else told nothing; its answer is the grid's count; nothing written.
 * 4. THE MAKE-A-GROUP FUNCTION (`startGroup`): made with campus and room; each
 *    of `addGroup`'s refusals makes nothing; a facilitator or a placement that
 *    does not go leaves the group made and says so; nobody is emailed; and
 *    `addGroup` writes what it always wrote.
 * 5. THE START ROUTE, through the real facilitators and allocate routes: who
 *    may, what it makes, what it refuses, what a part that fails comes to.
 * 6. THE BOARD'S VIEW AND PAGE: what the dialog starts from, the counts per
 *    start, the clash count, the ways in, Board or Week in the address, and
 *    the Week view (seven days, a weekend group, the counts per campus, a
 *    slot that opens the dialog).
 * 7. THE DIALOG, drawn: its words, its fields as it opens, and what it says
 *    when the group was made and a later part was not.
 * 8. NEVER WITHOUT A CAMPUS, NEVER ANYBODY HELD BACK, NEVER PAST A WARNING NOT
 *    SHOWN: the press waits for a campus and the route refuses none; a hold
 *    (the board's one rule) keeps a person out of the list, the count and the
 *    start; only people the placing reader returns, in no group, are put in;
 *    the board's bars before the press, asked again by the route with nothing
 *    made; and the smaller points (the weekend tail, a part that stopped part
 *    way, the facilitator among the places, too few, an hour partly covered).
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { GROUPS_OUT, INTAKE, INTAKE_TWO, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { AGI, CAST, GRID, ROUND, RUN, groupDoc, makeWorld, runDoc, week } from "./lib/handoverWorld.mjs";
import { RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
globalThis.__startGroupReact = { h: createElement };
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
const made = makeWorld("__intakeStartGroup", [
  ["firebase-admin/firestore", FIRESTORE],
  ...[...STYLESHEETS].map((path) => [path, CLASS_NAMES]),
  ["next/link", "export default ({ href, className, children }) => globalThis.__startGroupReact.h('a', { href, className }, children);"],
  [
    "next/navigation",
    "export const useRouter = () => ({ refresh() {}, push() {}, replace() {} });\n" +
      "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { redirectTo: to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export const usePathname = () => '/';\nexport const useSearchParams = () => new URLSearchParams();",
  ],
  [
    "@/features/applications/editor/controls",
    "export function DialogFrame({ title, children, actions }) { const h = globalThis.__startGroupReact.h; return h('section', { 'data-dialog': title }, h('h2', null, title), children, h('footer', null, actions)); }",
  ],
]);
const { world, reset, loadTs, call, everything, formRoute, courseRoute } = made;

const counts = await loadTs(join("lib", "applications", "intakes", "whenFree", "counts.ts"));
const slotLib = await loadTs(join("lib", "applications", "intakes", "placing", "slot.ts"));
const startWords = await loadTs(join("lib", "applications", "intakes", "placing", "startWords.ts"));
const loader = await loadTs(join("lib", "applications", "intakes", "placing", "load.ts"));
const startLib = await loadTs(join("lib", "courses", "groupTimes", "start.ts"));
const actLib = await loadTs(join("lib", "courses", "groupTimes", "act.ts"));
const groupWords = await loadTs(join("lib", "courses", "groupTimes", "words.ts"));
const facilitatorWords = await loadTs(join("lib", "courses", "facilitatorAsks", "words.ts"));
const showLib = await loadTs(join("features", "applications", "groups", "boardShow.ts"));
const dialogLib = await loadTs(join("features", "applications", "groups", "StartGroupDialog.tsx"));
const TABS = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)");
const { default: GroupsPage } = await loadTs(join(TABS, "groups", "page.tsx"));
const R = {
  slot: await formRoute("programmes", "[programmeId]", "placing", "slot"),
  start: await formRoute("programmes", "[programmeId]", "placing", "start"),
  allocate: await courseRoute("runs", "[runId]", "allocate"),
};

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const PEOPLE = {
  iris: "Iris Cole",
  joel: "Joel Pratt",
  kira: "Kira Ford",
  leon: "Leon Hale",
  mina: "Mina Lyle",
  noor: "Noor Dale",
  rafe: "Rafe Holm",
  saul: "Saul Gray",
  tove: "Tove Wynn",
  vera: "Vera Lund",
};
for (const [uid, name] of Object.entries(PEOPLE)) CAST[uid] ??= session(uid, "member", false, name);

const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12, 10) + days * DAY);
const NOW = t(5);
const SPRING = RUN.agiSpring;
const G = { tue: "agi-spring-tue__grp00071", sat: "agi-spring-sat__grp00072" };
const slot = (weekday, startTimeLocal, location = "") => ({ weekday, startTimeLocal, durationMinutes: 120, location, meetingUrl: null, notes: "" });
const PARAMS = { roundId: TERM, programmeId: INTAKE };

const accepted = () => ({ outcome: "accept", sentAt: t(1), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: GROUPS_OUT });
const sentApp = (uid, extra = {}) => ({
  termId: TERM,
  intakeId: INTAKE,
  uid,
  courseId: null,
  email: `${uid}@example.com`,
  displayName: PEOPLE[uid],
  via: "form",
  stage: "sent",
  answers: {},
  sharedSnapshot: null,
  sentAt: t(0),
  afterDeadline: false,
  createdAt: t(0),
  updatedAt: t(1),
  result: accepted(),
  reply: { answer: "coming", at: t(2), reason: "" },
  ...extra,
});
const saved = ({ usual, main, weekday = null, weekend = null }) => ({
  grid: { ...GRID },
  usualWeek: { ...usual },
  weeks: {},
  mainCampus: main,
  weekdayCampuses: weekday,
  weekendCampuses: weekend,
});
const row = (uid) => ({
  runId: SPRING,
  courseId: "c",
  uid,
  displayName: PEOPLE[uid] ?? uid,
  status: "accepted",
  fromForm: { roundId: TERM, programmeId: INTAKE },
  createdAt: t(0),
  updatedAt: t(0),
});

/**
 * Spring 2027's AGI Strategy with two groups of two hours: Tuesdays at 10am
 * at Sutton Bonington (a room; Claudia facilitates; Rafe sits in it) and
 * Saturdays at 2pm at Jubilee (no room; Tove facilitates and has given no
 * week). Seven hold a place and are in no group:
 *  - Iris: Sutton Bonington, nowhere else; free Wednesdays 4pm to 9pm;
 *  - Joel: University Park, also Sutton Bonington on weekdays, nowhere at
 *    weekends; free Wednesdays 6pm to 9pm and Saturdays 10am to 4pm;
 *  - Kira: Jubilee, nowhere else on weekdays, Jubilee and Sutton Bonington at
 *    weekends; free Wednesdays 7pm to 9pm and Saturdays noon to 6pm;
 *  - Leon: Sutton Bonington, neither list said; free Wednesdays 6pm to 9pm
 *    and Saturdays 1pm to 5pm;
 *  - Mina: a week and no campus said; free Wednesdays 7pm to 9pm;
 *  - Noor: University Park, also Sutton Bonington on weekdays, University
 *    Park at weekends; free Saturdays 1pm to 5pm;
 *  - Vera: no week and no campus on file.
 * Saul was offered a place and has not answered.
 */
function seed(over = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", trackLeadUids: ["yusuf"], groupsGoOutOn: GROUPS_OUT });
  base[`courseRuns/${RUN_TWO}`] = runDoc({ courseId: "alignment-research__c0urse04", courseTitle: "Alignment Research", label: "Spring 2027", status: "running", startDate: "2027-02-15" });
  base[`courseGroups/${G.tue}`] = groupDoc({ runId: SPRING, name: "Group A", session: slot(2, "10:00", "Room 4"), campus: "sutton-bonington", facilitatorUids: ["claudia"], capacity: null, memberCount: 1 });
  base[`courseGroups/${G.sat}`] = groupDoc({ runId: SPRING, name: "Group B", session: slot(6, "14:00"), campus: "jubilee", facilitatorUids: ["tove"], capacity: null });
  for (const uid of Object.keys(PEOPLE)) base[`users/${uid}`] = userDoc(CAST[uid]);
  for (const uid of ["tess", "lloyd", "nadia"]) base[`users/${uid}`] = { ...base[`users/${uid}`], admissionsReviewer: true };
  for (const uid of ["iris", "joel", "kira", "leon", "mina", "noor", "rafe", "vera"]) {
    base[appPath(uid)] = sentApp(uid);
    base[`courseApplications/${SPRING}__${uid}`] = row(uid);
  }
  base[appPath("saul")] = sentApp("saul", { reply: null });
  base["availability/iris"] = saved({ usual: week({ 3: [["16:00", "21:00"]] }), main: "sutton-bonington", weekday: [], weekend: ["sutton-bonington"] });
  base["availability/joel"] = saved({ usual: week({ 3: [["18:00", "21:00"]], 6: [["10:00", "16:00"]] }), main: "university-park", weekday: ["sutton-bonington"], weekend: [] });
  base["availability/kira"] = saved({ usual: week({ 3: [["19:00", "21:00"]], 6: [["12:00", "18:00"]] }), main: "jubilee", weekday: [], weekend: ["jubilee", "sutton-bonington"] });
  base["availability/leon"] = saved({ usual: week({ 3: [["18:00", "21:00"]], 6: [["13:00", "17:00"]] }), main: "sutton-bonington" });
  base["availability/mina"] = saved({ usual: week({ 3: [["19:00", "21:00"]] }), main: null });
  base["availability/noor"] = saved({ usual: week({ 6: [["13:00", "17:00"]] }), main: "university-park", weekday: ["sutton-bonington"], weekend: ["university-park"] });
  base["availability/rafe"] = saved({ usual: week({ 2: [["09:00", "13:00"]] }), main: "sutton-bonington", weekday: [], weekend: [] });
  base["availability/claudia"] = saved({ usual: week({ 3: [["18:00", "21:00"]] }), main: "sutton-bonington", weekday: [], weekend: [] });
  base[`courseEnrolments/${SPRING}__rafe`] = { runId: SPRING, uid: "rafe", courseId: "c", groupId: G.tue, status: "active", role: "learner" };
  return { ...base, ...over };
}

/** Everybody the suite asks as, beyond the intake's admin and lead, with what each is. */
const OUTSIDERS = [
  ["nadia", "the lead of the term's other intake"],
  ["claudia", "a facilitator of one of the run's groups"],
  ["yusuf", "the run's track lead"],
  ["iris", "a person holding a place"],
  ["nobody", "a member on nothing"],
];

const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/\s+/g, " ")
    .trim();

const boardOf = async (who = "tess", choice = "all") => {
  world.user = made.sessionOf(who);
  const outcome = await loader.loadPlacingBoard(world.db, world.user, TERM, INTAKE, choice, NOW);
  assert.equal(outcome.status, "ok", JSON.stringify(outcome));
  return outcome.view;
};
const draw = async (who, search = {}) => {
  world.user = who ? made.sessionOf(who) : null;
  try {
    const html = renderToStaticMarkup(await GroupsPage({ params: Promise.resolve(PARAMS), searchParams: Promise.resolve(search) }));
    return { html, text: text(html) };
  } catch (err) {
    if (err?.redirectTo) return { redirect: err.redirectTo };
    throw err;
  }
};
const slotQuery = (day, from, minutes, campus = "", withUid = "") => `?${new URLSearchParams({ day: String(day), from, minutes: String(minutes), campus, with: withUid }).toString()}`;
const askSlot = (who, query, options = {}) => call(who, R.slot.GET, PARAMS, { query, ...options });
const start = (who, body, options = {}) => call(who, R.start.POST, options.params ?? PARAMS, { body, viewAs: options.viewAs });
const newGroup = (over = {}) => ({ name: "Group C", weekday: 3, start: "19:00", minutes: 120, places: 15, campus: "sutton-bonington", room: "Room 7", facilitatorUid: null, place: [], ...over });
/** The run's groups as stored, by name. */
const groupNamed = (name) =>
  world.db
    .paths()
    .filter((path) => path.startsWith("courseGroups/"))
    .map((path) => ({ id: path.slice("courseGroups/".length), ...world.db.read(path) }))
    .find((group) => group.name === name && group.runId === SPRING);

// The people not placed, as the counts take them (the reader's own shape, read through the board's loader).
const DAYS_MON_FIRST = [1, 2, 3, 4, 5, 6, 0];
const minuteLabel = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** The not placed, read as the slot route reads them. */
async function notPlacedPeople() {
  const { readPlacingWeeks } = await loadTs(join("lib", "applications", "intakes", "whenFree", "read.ts"));
  world.user = made.sessionOf("tess");
  const read = await readPlacingWeeks(world.db, world.user, TERM, INTAKE, NOW);
  assert.equal(read.status, "ok");
  const live = new Set(read.reading.groups.map((group) => group.id));
  return {
    reading: read.reading,
    notPlaced: read.reading.people
      .filter((person) => !(person.status === "placed" && person.group && live.has(person.group.id)))
      .map((person) => ({ ...person, status: "coming", group: null })),
  };
}
const uidsOf = (people) => people.map((person) => person.uid).sort();
const session2h = (weekday, start) => ({ weekday, startTimeLocal: start, durationMinutes: 120 });

// ---------------------------------------------------------------------------
// 1. Who could come to a slot
// ---------------------------------------------------------------------------

describe("1. who could come to a slot: one function, the grid's", () => {
  test("a weekday slot at a campus: here, also, no campus said, and free but can't get there", async () => {
    reset(seed());
    const { notPlaced } = await notPlacedPeople();
    const who = counts.whoCouldCome(notPlaced, session2h(3, "19:00"), "sutton-bonington");
    assert.deepEqual(uidsOf(who.here), ["iris", "leon"], "their main campus: Leon's lists are not said, so Leon counts at Leon's main campus");
    assert.deepEqual(uidsOf(who.also), ["joel"], "Joel said Joel can also get there on weekdays");
    assert.deepEqual(uidsOf(who.unsaid), ["mina"], "free, with no main campus on file: placeable, counted in neither");
    assert.deepEqual(who.cannot.map((each) => [each.person.uid, each.weekdaysOnly]), [["kira", false]], "free, and said nowhere else on weekdays");
  });

  test("a weekend slot: the weekend list once said, the main campus only while not said, an empty list rules every campus out", async () => {
    reset(seed());
    const { notPlaced } = await notPlacedPeople();
    const up = counts.whoCouldCome(notPlaced, session2h(6, "14:00"), "university-park");
    assert.deepEqual(uidsOf(up.here), ["noor"], "Noor ticked Noor's main campus for weekends");
    assert.deepEqual(up.also, []);
    assert.deepEqual(
      up.cannot.map((each) => [each.person.uid, each.weekdaysOnly]).sort(),
      [["joel", true], ["kira", false], ["leon", false]],
      "Joel said nowhere at weekends (an empty list), though it is Joel's main campus: Joel could on a weekday; Kira and Leon could not",
    );
    const sb = counts.whoCouldCome(notPlaced, session2h(6, "14:00"), "sutton-bonington");
    assert.deepEqual(uidsOf(sb.here), ["leon"], "no list said: Leon's main campus at weekends too");
    assert.deepEqual(uidsOf(sb.also), ["kira"], "ticked it for weekends");
    assert.deepEqual(sb.cannot.map((each) => [each.person.uid, each.weekdaysOnly]).sort(), [["joel", true], ["noor", true]], "both tick it for weekdays only");
  });

  test("online, or no campus chosen: everybody free for all of it, nobody can't get there", async () => {
    reset(seed());
    const { notPlaced } = await notPlacedPeople();
    for (const campus of ["online", null]) {
      const who = counts.whoCouldCome(notPlaced, session2h(3, "19:00"), campus);
      assert.deepEqual(uidsOf(who.here), ["iris", "joel", "kira", "leon", "mina"], String(campus));
      assert.deepEqual([who.also, who.unsaid, who.cannot], [[], [], []], String(campus));
    }
  });

  test("a slot nobody can make, and one outside the grid's hours", async () => {
    reset(seed());
    const { notPlaced } = await notPlacedPeople();
    for (const session of [session2h(1, "10:00"), session2h(3, "20:00"), { weekday: 3, startTimeLocal: "07:00", durationMinutes: 60 }]) {
      for (const campus of ["sutton-bonington", "online", null]) {
        const who = counts.whoCouldCome(notPlaced, session, campus);
        assert.deepEqual([who.here, who.also, who.unsaid, who.cannot], [[], [], [], []], `${JSON.stringify(session)} ${campus}`);
      }
    }
  });

  test("THE GRID'S COUNT IS WHO COULD COME, COUNTED: every hour, every campus, and every start of the counted length", async () => {
    reset(seed());
    const { notPlaced, reading } = await notPlacedPeople();
    const groups = reading.groups.map((group) => ({ id: group.id, name: group.name, session: group.session, campus: group.campus }));
    const hours = counts.hoursOf(reading.grid);
    for (const choice of counts.CAMPUS_CHOICES) {
      const grid = counts.choiceCounts(notPlaced, groups, reading.grid, 120, choice);
      const starts = counts.startCounts(notPlaced, reading.grid, 120, choice);
      DAYS_MON_FIRST.forEach((weekday, d) => {
        hours.forEach((hour, h) => {
          const campus = choice === "all" ? null : choice;
          const hourWho = counts.whoCouldCome(notPlaced, { weekday, startTimeLocal: minuteLabel(hour), durationMinutes: 60 }, campus);
          assert.deepEqual(grid.cells[d][h], { main: hourWho.here.length, also: choice === "all" ? 0 : hourWho.also.length }, `${choice} ${weekday} ${hour}`);
          const startWho = counts.whoCouldCome(notPlaced, session2h(weekday, minuteLabel(hour)), campus);
          assert.deepEqual(starts[d][h], { main: startWho.here.length, also: choice === "all" ? 0 : startWho.also.length }, `${choice} ${weekday} ${hour} start`);
        });
      });
      if (grid.best) {
        const best = counts.whoCouldCome(notPlaced, { weekday: grid.best.weekday, startTimeLocal: minuteLabel(grid.best.start), durationMinutes: grid.best.minutes }, choice === "all" ? null : choice);
        assert.equal(grid.best.main, best.here.length, `${choice}: the best time's count`);
      }
    }
  });

  test("one function: the grid's count and the dialog's both call `whoCouldCome`", () => {
    const countsSource = readFileSync(join(SRC, "lib", "applications", "intakes", "whenFree", "counts.ts"), "utf8");
    const countAt = countsSource.slice(countsSource.indexOf("function countAt("), countsSource.indexOf("export function startCounts("));
    assert.match(countAt, /whoCouldCome\(people, session/, "the grid counts through it");
    const slotSource = readFileSync(join(SRC, "lib", "applications", "intakes", "placing", "slot.ts"), "utf8");
    assert.match(slotSource, /whoCouldCome\(notPlaced, session, campus\)/, "the dialog lists through it");
  });
});

// ---------------------------------------------------------------------------
// 2. What the dialog says of a slot
// ---------------------------------------------------------------------------

const viewAt = async (weekday, start, minutes, campus, withUid = null, { heldBack = new Set(), otherPlaces = new Map(), facilitating = {} } = {}) => {
  const { notPlaced, reading } = await notPlacedPeople();
  return slotLib.slotView({
    notPlaced,
    groups: reading.groups.map((group) => ({ id: group.id, name: group.name, session: group.session, facilitatorUids: [...group.facilitatorUids, ...(facilitating[group.id] ?? [])] })),
    facilitators: reading.facilitators,
    session: { weekday, startTimeLocal: start, durationMinutes: minutes },
    campus,
    withUid,
    heldBack,
    otherPlaces,
  });
};
const lineOf = (view, uid) => view.people.find((person) => person.uid === uid)?.line?.text ?? null;

describe("2. what the dialog says of a slot", () => {
  test("a weekday at a campus: the count, each person with where they are from, who can't get here", async () => {
    reset(seed());
    const view = await viewAt(3, "19:00", 120, "sutton-bonington");
    assert.deepEqual(view.count, { strong: "2 at Sutton Bonington, and 1 more who can get here on weekdays,", rest: " can make all of it." });
    assert.deepEqual(view.people.map((person) => [person.name, person.line?.text]), [
      ["Iris Cole", "Main campus is here"],
      ["Leon Hale", "Main campus is here"],
      ["Joel Pratt", "From University Park"],
    ]);
    assert.deepEqual(view.cannot, ["Kira Ford is free then too, but can’t get here."]);
  });

  test("a weekend: nobody more, or more who can get here at weekends; and the weekday-only line", async () => {
    reset(seed());
    const jubilee = await viewAt(6, "14:00", 120, "jubilee");
    // Mina and Vera have no campus on file, so nothing says they can't get here: the tail would be untrue (section 8 holds when it is said).
    assert.deepEqual(jubilee.count, { strong: "1 at Jubilee", rest: " can make all of it." });
    assert.deepEqual(jubilee.cannot, [
      "Joel Pratt is free then too, but can’t get here.",
      "Leon Hale is free then too, but can’t get here.",
      "Noor Dale is free then too, but can’t get here.",
    ]);
    const sb = await viewAt(6, "14:00", 120, "sutton-bonington");
    assert.deepEqual(sb.count, { strong: "1 at Sutton Bonington, and 1 more who can get here at weekends,", rest: " can make all of it." });
    assert.deepEqual(sb.people.map((person) => [person.name, person.line?.text]), [["Leon Hale", "Main campus is here"], ["Kira Ford", "From Jubilee"]]);
    assert.deepEqual(sb.cannot, ["Joel Pratt is free then too, but can get here only on weekdays.", "Noor Dale is free then too, but can get here only on weekdays."], "both tick it for weekdays only");
    assert.equal(startWords.slotCountParts({ campus: "jubilee", weekend: false, here: 3, also: 0, notPlaced: 9, nobodyElse: true }).rest, " can make all of it.", "a weekday with nobody more says nothing of who else");
  });

  test("online and no campus chosen: the count of the not placed, names only", async () => {
    reset(seed());
    for (const campus of ["online", null]) {
      const view = await viewAt(3, "19:00", 120, campus);
      assert.deepEqual(view.count, { strong: "", rest: "5 of the 7 not placed can make all of it." }, String(campus));
      assert.deepEqual(view.people.map((person) => [person.name, person.line]), [["Iris Cole", null], ["Joel Pratt", null], ["Kira Ford", null], ["Leon Hale", null], ["Mina Lyle", null]]);
      assert.deepEqual(view.cannot, []);
    }
    const nobody = await viewAt(1, "10:00", 120, "online");
    assert.deepEqual([nobody.count.rest, nobody.people], ["0 of the 7 not placed can make all of it.", []]);
    const nobodyHere = await viewAt(1, "10:00", 120, "sutton-bonington");
    assert.deepEqual([nobodyHere.count, nobodyHere.people, nobodyHere.cannot], [{ strong: "0 at Sutton Bonington", rest: " can make all of it." }, [], []]);
  });

  test("each facilitator's line: all of it, part, none, not said; their main campus; the groups they run", async () => {
    reset(seed());
    const lines = (view) => Object.fromEntries(view.facilitators.map((each) => [each.uid, each.line]));
    assert.deepEqual(lines(await viewAt(3, "19:00", 120, "sutton-bonington")), {
      claudia: "Free for all of it. Main campus Sutton Bonington. Claudia also runs Group A, on Tuesdays.",
      tove: "They haven’t said when they’re free. Tove also runs Group B, on Saturdays.",
    });
    assert.equal(lines(await viewAt(3, "17:00", 120, "sutton-bonington")).claudia, "Free for 1 hour of it. Main campus Sutton Bonington. Claudia also runs Group A, on Tuesdays.");
    assert.equal(lines(await viewAt(3, "17:30", 60, "sutton-bonington")).claudia, "Free for 30 minutes of it. Main campus Sutton Bonington. Claudia also runs Group A, on Tuesdays.");
    assert.equal(lines(await viewAt(1, "10:00", 120, "sutton-bonington")).claudia, "Not free then. Main campus Sutton Bonington. Claudia also runs Group A, on Tuesdays.");
    assert.equal(
      startWords.facilitatorLine({ firstName: "Tove", time: { kind: "all" }, mainCampus: null, runs: [{ name: "Group B", day: "Saturdays" }, { name: "Group D", day: "" }] }),
      "Free for all of it. Tove also runs Group B, on Saturdays, and Group D.",
    );
  });

  test("the person it was opened for is put in whatever the slot, with the board's own line", async () => {
    reset(seed());
    const notFree = await viewAt(3, "19:00", 120, "sutton-bonington", "noor");
    assert.deepEqual([notFree.people[0].name, notFree.people[0].line], ["Noor Dale", { text: "None of it", tone: "danger" }], "first, with how much of it is in their time");
    assert.equal(notFree.count.strong, "2 at Sutton Bonington, and 1 more who can get here on weekdays,", "the count is the slot's");
    const cannot = await viewAt(3, "19:00", 120, "sutton-bonington", "kira");
    assert.deepEqual([cannot.people[0].name, cannot.people[0].line], ["Kira Ford", { text: "⚠ Jubilee, group at Sutton Bonington", tone: "warn" }]);
    assert.deepEqual(cannot.people[0].warnings, [{ kind: "campus", main: "jubilee" }], "the campus bar, as a fact the dialog words");
    assert.deepEqual(cannot.cannot, [], "and not again among those who can't get here");
    // At a weekend, at Joel's own main campus, which Joel left out of the weekends: the board's weekend mark, never "University Park, group at University Park".
    const weekend = await viewAt(6, "14:00", 120, "university-park", "joel");
    assert.deepEqual([weekend.people[0].name, weekend.people[0].line], ["Joel Pratt", { text: "⚠ University Park, not at weekends", tone: "warn" }]);
    const counted = await viewAt(3, "19:00", 120, "sutton-bonington", "iris");
    assert.equal(counted.people.filter((person) => person.uid === "iris").length, 1, "somebody the slot counts is listed once, as counted");
    assert.equal(lineOf(counted, "iris"), "Main campus is here");
    const placed = await viewAt(3, "19:00", 120, "sutton-bonington", "rafe");
    assert.ok(!placed.people.some((person) => person.uid === "rafe"), "somebody in a group is never pinned");
  });
});

// ---------------------------------------------------------------------------
// 3. The slot route
// ---------------------------------------------------------------------------

describe("3. the slot route", () => {
  test("an admin and the lead; a reviewer 403; everybody else 404 (401 signed out), a view-as session too; nothing written", async () => {
    reset(seed());
    const before = everything();
    const query = slotQuery(3, "19:00", 120, "sutton-bonington");
    for (const who of ["tess", "zach"]) {
      const answer = await askSlot(who, query);
      assert.equal(answer.status, 200, `${who}: ${JSON.stringify(answer.body)}`);
      assert.equal(answer.body.slot.count.strong, "2 at Sutton Bonington, and 1 more who can get here on weekdays,");
    }
    assert.equal((await askSlot("lloyd", query)).status, 403);
    for (const [who, what] of OUTSIDERS) assert.equal((await askSlot(who, query)).status, 404, what);
    assert.equal((await askSlot(null, query)).status, 401);
    assert.equal((await askSlot("tess", query, { viewAs: true })).status, 404, "a view-as session");
    assert.equal(everything(), before);
  });

  test("a question that is not a slot: 400 with the dialog's own sentence, and only to somebody the gate lets through", async () => {
    reset(seed());
    assert.deepEqual((await askSlot("tess", slotQuery(9, "19:00", 120))).body, { error: groupWords.REFUSAL.weekday });
    assert.deepEqual((await askSlot("tess", slotQuery(3, "soon", 120))).body, { error: groupWords.REFUSAL.start });
    assert.deepEqual((await askSlot("tess", slotQuery(3, "19:00", 0))).body, { error: groupWords.REFUSAL.length });
    assert.equal((await askSlot("tess", slotQuery(3, "19:00", 120, "moon"))).status, 400);
    assert.equal((await askSlot("nobody", slotQuery(9, "19:00", 120))).status, 404, "the gate first");
    assert.equal((await askSlot("lloyd", slotQuery(9, "19:00", 120))).status, 403, "the gate first");
  });

  test("the answer is counts, names and words: no week, no address, no field it does not list", async () => {
    reset(seed());
    const answer = await askSlot("tess", slotQuery(6, "14:00", 120, "sutton-bonington", "joel"));
    const json = JSON.stringify(answer.body);
    assert.ok(!json.includes("@example.com") && !json.includes("covers") && !json.includes("usualWeek"));
    const keys = new Set();
    const walk = (value, path) => {
      if (Array.isArray(value)) return value.forEach((item) => walk(item, `${path}.*`));
      if (value && typeof value === "object") return Object.entries(value).forEach(([key, inner]) => walk(inner, path ? `${path}.${key}` : key));
      keys.add(path);
    };
    walk(answer.body, "");
    for (const key of keys) {
      assert.ok(
        [
          "slot.count.strong", "slot.count.rest", "slot.people.*.uid", "slot.people.*.name", "slot.people.*.line.text", "slot.people.*.line.tone", "slot.people.*.line", "slot.cannot.*", "slot.facilitators.*.uid", "slot.facilitators.*.line",
          // A warning as the facts its bar names (the campus they said is theirs, the other course's name); held back people by name, with "Held back".
          "slot.people.*.warnings.*.kind", "slot.people.*.warnings.*.main", "slot.people.*.warnings.*.courseName",
          "slot.held.*.uid", "slot.held.*.name", "slot.held.*.line.text", "slot.held.*.line.tone",
        ].includes(key),
        `the answer carries ${key}`,
      );
    }
  });

  test("the route's count is the board's for the same slot: an hour of the grid, and the best time", async () => {
    reset(seed());
    for (const choice of ["all", "university-park", "jubilee", "sutton-bonington"]) {
      const view = await boardOf("tess", choice);
      const shown = view.choices.find((each) => each.choice === choice);
      const campus = choice === "all" ? "" : choice;
      const wedSeven = view.hours.findIndex((hour) => hour.start === 19 * 60);
      const cell = shown.cells[2][wedSeven];
      const hourAnswer = (await askSlot("tess", slotQuery(3, "19:00", 60, campus))).body.slot;
      const counted = Number(/^(\d+)/.exec(hourAnswer.count.strong || hourAnswer.count.rest)[1]);
      const more = Number(/and (\d+) more/.exec(hourAnswer.count.strong)?.[1] ?? 0);
      assert.deepEqual({ main: counted, also: more }, cell, `${choice}: Wednesday 7pm, an hour`);
      if (shown.best) {
        const best = (await askSlot("tess", slotQuery(shown.best.weekday, minuteLabel(shown.best.from), shown.best.minutes, campus))).body.slot;
        assert.equal(Number(/^(\d+)/.exec(best.count.strong || best.count.rest)[1]), Number(/(\d+)/.exec(shown.best.rest)[1]), `${choice}: the best time`);
      }
      const startsAt = shown.slots[2][wedSeven];
      const twoHours = (await askSlot("tess", slotQuery(3, "19:00", view.start.minutes, campus))).body.slot;
      assert.equal(twoHours.people.length, startsAt.main + startsAt.also, `${choice}: the Week view's "can make it" is the dialog's list`);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. The make-a-group function
// ---------------------------------------------------------------------------

/** Doors that answer as told and write down every call. */
function doors({ facilitators = { status: 200, body: { ok: true } }, place = { status: 200, body: { ok: true, placed: 0, rejected: [] } } } = {}) {
  const calls = [];
  return {
    calls,
    facilitators: async (groupId, uids) => {
      calls.push(["facilitators", groupId, uids]);
      if (facilitators instanceof Error) throw facilitators;
      return typeof facilitators === "function" ? facilitators(groupId, uids) : facilitators;
    },
    place: async (runId, placements) => {
      calls.push(["place", runId, placements]);
      if (place instanceof Error) throw place;
      return typeof place === "function" ? place(runId, placements) : place;
    },
  };
}
const wanted = (over = {}) => startLib.parseStartGroup(newGroup(over)).value;
const slotLoadLib = await loadTs(join("lib", "applications", "intakes", "placing", "slotLoad.ts"));
/** What the start route hands `startGroup`: this start asked about and cleared, as the lead. */
const clearedFor = async (start) => {
  const answer = await slotLoadLib.askBeforeStart(world.db, made.sessionOf("tess"), { termId: TERM, intakeId: INTAKE }, SPRING, start, new Map(), NOW);
  assert.equal(answer.kind, "clear", JSON.stringify(answer));
  return answer;
};
/** `startGroup` as the route calls it: asked first. */
const startCleared = async (start, door) => startLib.startGroup(world.db, SPRING, start, door, await clearedFor(start));

describe("4. the make-a-group function", () => {
  test("made with its campus and its room in one write, then the facilitator, then the people, each through its door", async () => {
    reset(seed());
    const door = doors({ facilitators: (_, uids) => ({ status: 200, body: { ok: true, facilitatorUids: uids } }) });
    const result = await startCleared(wanted({ facilitatorUid: "claudia", place: ["iris", "leon"] }), door);
    assert.equal(result.ok, true, JSON.stringify(result));
    const stored = groupNamed("Group C");
    assert.equal(stored.id, result.groupId);
    assert.equal(stored.campus, "sutton-bonington");
    assert.equal(stored.session.location, "Room 7");
    assert.deepEqual([stored.session.weekday, stored.session.startTimeLocal, stored.session.durationMinutes, stored.capacity], [3, "19:00", 120, 15]);
    assert.deepEqual(stored.facilitatorUids, [], "the group is made as addGroup makes one: the facilitator is the door's to write");
    assert.deepEqual(door.calls, [
      ["facilitators", result.groupId, ["claudia"]],
      ["place", SPRING, [{ uid: "iris", groupId: result.groupId }, { uid: "leon", groupId: result.groupId }]],
    ]);
    assert.deepEqual(result.facilitator, { uid: "claudia", set: true, error: null, unsure: false });
    assert.deepEqual(result.placing, { placed: ["iris", "leon"], refused: [], error: null, unsure: false });
    assert.equal(result.message, "Group C is added. It meets on Wednesdays at 7pm.");
    assert.equal(world.mail.length, 0, "nobody is emailed");
  });

  test("addGroup's refusals make nothing and open no door", async () => {
    reset(seed());
    const before = everything();
    const door = doors();
    const taken = await startCleared(wanted({ name: "group a" }), door);
    assert.deepEqual(taken, { ok: false, status: 409, error: groupWords.nameTakenWords("group a") });
    const length = await startCleared(wanted({ minutes: 75 }), door);
    assert.deepEqual(length, { ok: false, status: 400, error: groupWords.REFUSAL.length });
    const places = await startCleared({ ...wanted(), places: 0 }, door);
    assert.deepEqual(places, { ok: false, status: 400, error: groupWords.REFUSAL.places });
    assert.equal(everything(), before);
    const many = {};
    for (let at = 0; at < 48; at += 1) many[`courseGroups/agi-spring-extra__grp${String(at).padStart(5, "0")}`] = groupDoc({ runId: SPRING, name: `Extra ${at}`, session: slot(1, "09:00"), archived: true });
    reset(seed(many));
    const full = everything();
    assert.deepEqual(await startCleared(wanted(), door), { ok: false, status: 409, error: groupWords.REFUSAL.tooMany });
    assert.equal(everything(), full);
    assert.deepEqual(door.calls, []);
  });

  test("a facilitator or a placement that does not go: the group stays made, and the answer says what was and was not done", async () => {
    reset(seed());
    const refused = await startCleared(
      wanted({ name: "Group D", facilitatorUid: "rafe", place: ["iris", "leon"] }),
      doors({
        facilitators: { status: 409, body: { error: "Rafe Holm sits in Group A." } },
        place: { status: 200, body: { ok: true, placed: 1, rejected: [{ uid: "leon", reason: "not-accepted" }, { uid: "stranger", reason: "not-accepted" }] } },
      }),
    );
    assert.equal(refused.ok, true);
    assert.ok(groupNamed("Group D"), "made");
    assert.deepEqual(refused.facilitator, { uid: "rafe", set: false, error: "Rafe Holm sits in Group A.", unsure: false });
    assert.deepEqual(refused.placing, { placed: ["iris"], refused: [{ uid: "leon", reason: "not-accepted" }], error: null, unsure: false }, "only the people it asked about");
    // A door that threw may have written before it stopped: unsure, never "not done".
    const thrown = await startCleared(wanted({ name: "Group E", facilitatorUid: "claudia", place: ["iris"] }), doors({ facilitators: new Error("down"), place: new Error("down") }));
    assert.deepEqual([thrown.ok, thrown.facilitator, thrown.placing], [true, { uid: "claudia", set: false, error: null, unsure: true }, { placed: [], refused: [], error: null, unsure: true }]);
    assert.ok(groupNamed("Group E"));
    const failing = await startCleared(
      wanted({ name: "Group K", facilitatorUid: "claudia", place: ["iris"] }),
      doors({ facilitators: { status: 500, body: { error: "Server not configured" } }, place: { status: 500, body: { error: "Server not configured" } } }),
    );
    assert.deepEqual([failing.facilitator, failing.placing], [{ uid: "claudia", set: false, error: null, unsure: true }, { placed: [], refused: [], error: null, unsure: true }], "a server's failure: unsure too");
    const wholly = await startCleared(wanted({ name: "Group F", place: ["iris"] }), doors({ place: { status: 403, body: { error: "Forbidden" } } }));
    assert.deepEqual(wholly.placing, { placed: [], refused: [], error: "Forbidden", unsure: false });
    const dropped = await startCleared(wanted({ name: "Group G", facilitatorUid: "ghost" }), doors({ facilitators: { status: 200, body: { ok: true, facilitatorUids: [] } } }));
    assert.deepEqual(dropped.facilitator, { uid: "ghost", set: false, error: null, unsure: false }, "an account the writer does not take is not set, and nothing is invented for why");
    assert.equal(world.mail.length, 0);
  });

  test("addGroup writes what it always wrote: no campus field, no room", async () => {
    reset(seed());
    const added = await actLib.addGroup(world.db, SPRING, { name: "Group C", slot: { weekday: 3, startTimeLocal: "19:00" }, minutes: 120, places: null });
    assert.equal(added.ok, true);
    const stored = world.db.read(`courseGroups/${added.groupId}`);
    assert.ok(!Object.hasOwn(stored, "campus"));
    assert.equal(stored.session.location, "");
    const none = await actLib.addGroupAt(world.db, SPRING, { name: "Group D", slot: { weekday: 3, startTimeLocal: "19:00" }, minutes: 120, places: null }, { campus: null, room: "" });
    assert.ok(!Object.hasOwn(world.db.read(`courseGroups/${none.groupId}`), "campus"), "no campus chosen is stored as addGroup stores it");
  });

  test("the body: a campus required; the other extras read as none when missing; a room that could be followed, a campus that is not one, a list that is not uids are refused", () => {
    const plain = startLib.parseStartGroup({ name: "Group C", weekday: 3, start: "7pm", minutes: 120, places: null, campus: "online" });
    assert.deepEqual(plain, { ok: true, value: { name: "Group C", slot: { weekday: 3, startTimeLocal: "19:00" }, minutes: 120, places: null, campus: "online", room: "", facilitatorUid: null, place: [] } });
    for (const campus of [undefined, null, ""]) {
      assert.deepEqual(startLib.parseStartGroup(newGroup({ campus })), { ok: false, error: "Choose Jubilee, University Park, Sutton Bonington or Online." }, String(campus));
    }
    assert.equal(startLib.parseStartGroup(newGroup({ room: "  Room   7 " })).value.room, "Room 7");
    assert.deepEqual(startLib.parseStartGroup(newGroup({ room: "https://meet.example/abc" })), { ok: false, error: "A room can’t be a link. Set the meeting link instead." });
    assert.deepEqual(startLib.parseStartGroup(newGroup({ campus: "moon" })), { ok: false, error: "Choose Jubilee, University Park, Sutton Bonington or Online." }, "a made-up campus: the same sentence as none, never one that offers no campus");
    assert.equal(startLib.parseStartGroup(newGroup({ place: [7] })).ok, false);
    assert.equal(startLib.parseStartGroup(newGroup({ facilitatorUid: 7 })).ok, false);
    assert.deepEqual(startLib.parseStartGroup(newGroup({ place: ["iris", "iris"] })).value.place, ["iris"]);
    assert.equal(startLib.parseStartGroup(newGroup({ place: Array.from({ length: 501 }, (_, at) => `u${at}`) })).ok, false);
  });
});

// ---------------------------------------------------------------------------
// 5. The start route
// ---------------------------------------------------------------------------

describe("5. the start route, through the real facilitators and allocate routes", () => {
  test("the lead starts a group: campus and room, the facilitator set, the people placed, a history row, nobody emailed", async () => {
    reset(seed());
    const answer = await start("tess", newGroup({ facilitatorUid: "claudia", place: ["iris", "joel", "leon"] }));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(answer.body.facilitator, { uid: "claudia", set: true, error: null, unsure: false });
    assert.deepEqual(answer.body.placing, { placed: ["iris", "joel", "leon"], refused: [], error: null, unsure: false });
    const stored = groupNamed("Group C");
    assert.deepEqual([stored.campus, stored.session.location, stored.facilitatorUids, stored.capacity], ["sutton-bonington", "Room 7", ["claudia"], 15]);
    for (const uid of ["iris", "joel", "leon"]) assert.equal(world.db.read(`courseEnrolments/${SPRING}__${uid}`)?.groupId, stored.id, uid);
    const history = world.db.paths().filter((path) => path.startsWith("courseAudit/")).map((path) => world.db.read(path));
    assert.ok(history.some((entry) => entry.kind === "facilitator-appointed" && entry.subjectUid === "claudia"), "the writer's own history row");
    assert.equal(world.mail.length, 0, "nobody is emailed");
    const view = await boardOf("tess");
    assert.ok(view.groupOrder.includes(stored.id), "the board shows it");
    assert.equal(view.placedLine, "4 of 8 placed");
  });

  test("an admin starts one with no facilitator, no room and nobody ticked: the group alone", async () => {
    reset(seed());
    const answer = await start("zach", newGroup({ room: "", campus: "online" }));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual([answer.body.facilitator, answer.body.placing], [null, null]);
    const stored = groupNamed("Group C");
    assert.deepEqual([stored.campus, stored.session.location, stored.facilitatorUids], ["online", "", []]);
  });

  test("who may: a view-as session first; a reviewer 403; everybody else 404 (401 signed out); a combined form's programme 404; nothing written", async () => {
    reset(seed());
    const before = everything();
    assert.equal((await start("tess", newGroup(), { viewAs: true })).status, 403, "a view-as session");
    assert.equal((await start("zach", newGroup(), { viewAs: true })).status, 403);
    assert.equal((await start("lloyd", newGroup())).status, 403, "a reviewer");
    for (const [who, what] of OUTSIDERS) assert.equal((await start(who, newGroup())).status, 404, what);
    assert.equal((await start(null, newGroup())).status, 401);
    assert.equal((await start("tess", newGroup(), { params: { roundId: TERM, programmeId: INTAKE_TWO } })).status, 404, "the lead, on the other intake");
    assert.equal((await start("zach", newGroup(), { params: { roundId: ROUND, programmeId: AGI } })).status, 404, "a combined form's programme: its Times view adds groups");
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("refusals of the group make nothing: a name taken, a length, a room that is a link", async () => {
    reset(seed());
    const before = everything();
    assert.deepEqual(await start("tess", newGroup({ name: "Group A" })), { status: 409, body: { error: groupWords.nameTakenWords("Group A") } });
    assert.deepEqual(await start("tess", newGroup({ minutes: 45 })), { status: 400, body: { error: groupWords.REFUSAL.length } });
    assert.equal((await start("tess", newGroup({ room: "meet.example/abc" }))).status, 400);
    assert.equal(everything(), before);
  });

  test("a facilitator who sits in another group: the group is made, the people go in, and the answer says why the facilitator did not", async () => {
    reset(seed());
    const answer = await start("tess", newGroup({ facilitatorUid: "rafe", place: ["iris"] }));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const stored = groupNamed("Group C");
    assert.ok(stored, "made");
    assert.deepEqual(answer.body.facilitator, { uid: "rafe", set: false, error: facilitatorWords.byHandElsewhereWords("Rafe Holm", "Group A", "Group C"), unsure: false });
    assert.deepEqual(stored.facilitatorUids, []);
    assert.deepEqual(answer.body.placing, { placed: ["iris"], refused: [], error: null, unsure: false });
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__iris`)?.groupId, stored.id);
    assert.equal(world.mail.length, 0);
  });

  test("a group's places never stop the people going in: more ticked than its places", async () => {
    reset(seed());
    const answer = await start("tess", newGroup({ places: 2, campus: "online", place: ["iris", "joel", "kira", "leon", "mina"] }));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(answer.body.placing, { placed: ["iris", "joel", "kira", "leon", "mina"], refused: [], error: null, unsure: false });
  });
});

// ---------------------------------------------------------------------------
// 6. The board's view and page
// ---------------------------------------------------------------------------

describe("6. the board: what the dialog starts from, the ways in, Board or Week", () => {
  test("the start facts: the next name, the intake's group size, the lengths, the counted length, the starts, the facilitators", async () => {
    reset(seed());
    const view = await boardOf("tess");
    assert.equal(view.start.nextName, "Group C");
    assert.equal(view.start.places, 15, "15 while the intake has not said");
    assert.deepEqual(view.start.lengths, [60, 90, 120, 180, 240]);
    assert.equal(view.start.minutes, 120);
    assert.deepEqual(view.start.starts[0], { value: "09:00", label: "9am" });
    assert.deepEqual(view.start.starts.at(-1), { value: "20:00", label: "8pm" });
    assert.ok(view.start.starts.some((each) => each.value === "18:30" && each.label === "6:30pm"));
    assert.deepEqual(view.start.facilitators, [{ uid: "claudia", name: "Claudia Reyes" }, { uid: "tove", name: "Tove Wynn" }]);
    world.db.seed(settingsPath(INTAKE), { ...world.db.read(settingsPath(INTAKE)), peoplePerGroup: 12 });
    assert.equal((await boardOf("tess")).start.places, 12, "the intake's own number, set on Settings");
  });

  test("each choice: the best time's slot, the counts per start, and a group's clash count", async () => {
    reset(seed({ "availability/rafe": saved({ usual: week({ 1: [["09:00", "13:00"]] }), main: "sutton-bonington", weekday: [], weekend: [] }) }));
    const view = await boardOf("tess");
    for (const shown of view.choices) {
      assert.equal(shown.slots.length, 7);
      assert.equal(shown.slots[0].length, view.hours.length);
      if (shown.best) assert.deepEqual(Object.keys(shown.best).sort(), ["from", "minutes", "rest", "slot", "weekday"]);
    }
    assert.equal(view.groups[G.tue].clashes, 1, "Rafe can make none of Rafe's group's time");
    assert.equal(view.groups[G.sat].clashes, 0);
  });

  test("the Board: the line over the week, every free hour a button, the best time's link, Board and Week", async () => {
    reset(seed());
    const drawn = await draw("tess", { campus: "sutton-bonington" });
    assert.ok(drawn.text.includes("Press a free hour to start a group there."), drawn.text.slice(0, 400));
    assert.ok(drawn.text.includes("Start a group here: Wednesdays, 7pm to 9pm."), "an hour's button names its slot");
    assert.ok(/Start a group on (Mondays|Tuesdays|Wednesdays|Thursdays|Fridays|Saturdays|Sundays)/.test(drawn.text), "the best time's link");
    assert.ok(/aria-pressed="true"[^>]*>Board</.test(drawn.html) && /aria-pressed="false"[^>]*>Week</.test(drawn.html), "Board chosen, Week pressable");
    assert.ok(!drawn.text.includes("The number is how many are free that hour."));
  });

  test("the Week, from the address: seven days, the groups at their times, a number in every hour, a slot that starts a group", async () => {
    reset(seed());
    const all = await draw("tess", { show: "week" });
    assert.ok(all.text.includes("The two groups, and when the 7 not placed are free"), all.text.slice(0, 600));
    assert.ok(all.text.includes("The number is how many are free that hour."));
    for (const day of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) assert.ok(all.text.includes(day), day);
    // Each counts the people who hold a place in it: Tove and Claudia facilitate, holding none, and are not counted.
    assert.ok(/Group B\s*0 of 15\s*No room yet/.test(all.text), "the weekend group, with its count and no room");
    assert.ok(/Group A\s*1 of 15\s*Room 4/.test(all.text), "Rafe alone");
    assert.ok(all.text.includes("Start a group here: Wednesdays, 7pm to 9pm. 5 of 7 can make it."), "a slot: who could come to a group of the usual length from then");
    assert.ok(!all.text.includes("Press a free hour to start a group there."), "the week strip is not repeated");
    assert.ok(/aria-pressed="true"[^>]*>Week</.test(all.html));
    assert.ok(all.text.includes("Not placed"), "Not placed beside it");
    const hours = (all.html.match(/Start a group here: /g) ?? []).length;
    assert.equal(hours, 7 * 12 - 4, "every hour of the week but the four under the two groups");
    const sb = await draw("tess", { show: "week", campus: "sutton-bonington" });
    assert.ok(sb.text.includes("The one group, and when the 5 not placed are free"), sb.text.slice(0, 600));
    assert.ok(sb.text.includes("Start a group here: Wednesdays, 7pm to 9pm. 3 of 5 can make it."));
    assert.ok(!/Group B\s*0 of 15/.test(sb.text), "a group at another campus leaves its hours free");
    assert.ok(sb.text.includes("Start a group here: Saturdays, 2pm to 4pm."), "its hours can be pressed");
  });

  test("the page as each reader: the lead and an admin; a reviewer refused; everybody else nothing", async () => {
    reset(seed());
    for (const who of ["tess", "zach"]) assert.ok((await draw(who, { show: "week" })).text.includes("The number is how many are free that hour."), who);
    assert.ok((await draw("lloyd", { show: "week" })).text.includes("Only the programme’s lead and admins can open Groups"));
    for (const [who] of OUTSIDERS) {
      const drawn = await draw(who, { show: "week" });
      assert.ok(!drawn.text?.includes("Start a group"), who);
    }
    const signedOut = await draw(null, { show: "week" });
    assert.ok(signedOut.redirect || !signedOut.text.includes("Start a group"), "signed out");
    world.viewAs = true;
    try {
      const viewing = await draw("tess", { show: "week" });
      assert.ok(viewing.redirect || !viewing.text.includes("Start a group"), "a view-as session");
    } finally {
      world.viewAs = false;
    }
  });

  test("Board or Week lives in the address and nowhere else: the one word opens the Week", () => {
    assert.equal(showLib.placingShowOf("week"), "week");
    for (const value of [undefined, "", "board", "Week", ["week"], "rings"]) assert.equal(showLib.placingShowOf(value), "board", JSON.stringify(value));
    assert.equal(showLib.boardShowOf("week"), "columns", "a combined form's board is not moved by it");
    const source = readFileSync(join(SRC, "features", "applications", "groups", "PlacingBoard.tsx"), "utf8");
    assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(source));
  });
});

// ---------------------------------------------------------------------------
// 7. The dialog, drawn
// ---------------------------------------------------------------------------

const dialog = (view, at) => text(renderToStaticMarkup(createElement(dialogLib.default, { view, at, onClose() {}, onStarted() {} })));
const dialogHtml = (view, at) => renderToStaticMarkup(createElement(dialogLib.default, { view, at, onClose() {}, onStarted() {} }));

describe("7. the dialog, drawn", () => {
  test("opened on a slot at a campus: its words, its fields as they start", async () => {
    reset(seed());
    const view = await boardOf("tess", "sutton-bonington");
    const at = { weekday: 3, from: 19 * 60, minutes: 120, campus: "sutton-bonington", withUid: null };
    const drawn = dialog(view, at);
    for (const words of ["Start a group at Sutton Bonington", "Day", "From", "To", "Campus", "Jubilee", "University Park", "Sutton Bonington", "Online", "Name", "Places", "Room", "Facilitator", "No facilitator yet", "Claudia Reyes", "Tove Wynn", "Nobody is emailed.", "Not now", "Start the group"]) {
      assert.ok(drawn.includes(words), words);
    }
    const html = dialogHtml(view, at);
    assert.ok(/<option value="3" selected="">Wednesdays<\/option>/.test(html), "the day");
    assert.ok(/<option value="19:00" selected="">7pm<\/option>/.test(html), "from");
    assert.ok(/<option value="120" selected="">9pm<\/option>/.test(html), "to: the ends a length allows");
    assert.ok(!/<option value="75"/.test(html));
    assert.ok(/value="Group C"/.test(html) && /value="15"/.test(html), "the next name, the intake's group size");
    assert.ok(/placeholder="You can add it later"/.test(html));
    assert.ok(/<input type="radio"[^>]*checked=""[^>]*value="sutton-bonington"/.test(html), "the board's campus, chosen to start");
    assert.equal((html.match(/<input type="radio"[^>]*checked=""/g) ?? []).length, 1, "one campus chosen");
    for (const day of ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"]) assert.ok(html.includes(`>${day}</option>`), day);
  });

  test("its title for every campus and none; from a panel, no day or time and the person ticked", async () => {
    reset(seed());
    const view = await boardOf("tess");
    assert.ok(dialog(view, { weekday: 3, from: 1140, minutes: 120, campus: null, withUid: null }).startsWith("Start a group Day"));
    assert.ok(dialog(view, { weekday: 3, from: 1140, minutes: 120, campus: "online", withUid: null }).includes("Start a group online"));
    const panel = dialogHtml(view, { weekday: null, from: null, minutes: 120, campus: "jubilee", withUid: "noor" });
    assert.ok(/<option value="" selected=""><\/option>/.test(panel), "no day or time to start");
    assert.ok(text(panel).includes("Put Noor Dale in it now"));
    assert.ok(/<input type="checkbox"[^>]*checked=""/.test(panel), "ticked to start");
    assert.ok(text(panel).includes("Start a group at Jubilee"));
  });

  test("what it says when the group was made and a later part was not", () => {
    const nameOf = (uid) => ({ rafe: "Rafe Holm", saul: "Saul Gray", iris: "Iris Cole" })[uid] ?? "That person";
    const base = { ok: true, groupName: "Group C", message: "Group C is added. It meets on Wednesdays at 7pm." };
    const went = { ...base, facilitator: { uid: "rafe", set: true, error: null }, placing: { placed: ["iris"], refused: [], error: null } };
    assert.equal(dialogLib.allWent(went), true);
    assert.equal(dialogLib.allWent({ ...base, facilitator: null, placing: null }), true);
    const part = {
      ...base,
      facilitator: { uid: "rafe", set: false, error: "Rafe Holm sits in Group A." },
      placing: { placed: ["iris"], refused: [{ uid: "saul", reason: "not-accepted" }], error: null },
    };
    assert.equal(dialogLib.allWent(part), false);
    assert.deepEqual(dialogLib.partWords(part, nameOf), [
      "Group C is added. It meets on Wednesdays at 7pm.",
      "Rafe Holm isn’t its facilitator yet. Rafe Holm sits in Group A.",
      "1 of the 2 is in it.",
      "Saul Gray wasn’t moved: their row on the run’s own list doesn’t say Accepted.",
      "Nobody is emailed.",
    ]);
    assert.deepEqual(dialogLib.partWords({ ...base, facilitator: { uid: "rafe", set: false, error: null }, placing: { placed: [], refused: [], error: "Forbidden" } }, nameOf), [
      "Group C is added. It meets on Wednesdays at 7pm.",
      "Rafe Holm isn’t its facilitator yet.",
      "Nobody is in it yet. Place them from the board.",
      "Nobody is emailed.",
    ]);
  });
});

// ---------------------------------------------------------------------------
// 8. Never without a campus, never anybody held back, never past a warning not shown
// ---------------------------------------------------------------------------

const modelLib = await loadTs(join("lib", "applications", "intakes", "placing", "model.ts"));
const boardWords = await loadTs(join("lib", "applications", "intakes", "placing", "words.ts"));
const weekLib = await loadTs(join("features", "applications", "groups", "PlacingWeek.tsx"));

/** Hold these people back, as the hold route stores it. */
const holdBack = (uids) =>
  world.db.seed(settingsPath(INTAKE), {
    ...(world.db.read(settingsPath(INTAKE)) ?? {}),
    heldBack: Object.fromEntries(uids.map((uid) => [uid, { byUid: "tess", at: t(3) }])),
  });

/** A group of theirs on the term's other course, meeting at `session`. */
const OTHER_GROUP = "alignment-spring-wed__grp00081";
const secondPlace = (uid, session) => {
  world.db.seed(`courseGroups/${OTHER_GROUP}`, groupDoc({ runId: RUN_TWO, courseId: "alignment-research__c0urse04", name: "Other Wed", session, campus: "jubilee", facilitatorUids: [] }));
  world.db.seed(`courseEnrolments/${RUN_TWO}__${uid}`, { runId: RUN_TWO, uid, courseId: "c", groupId: OTHER_GROUP, status: "active", role: "learner" });
};

describe("8. never without a campus, never anybody held back, never past a warning not shown", () => {
  test("no campus: from every campus the press waits for one and says why; the route and the function refuse a start with none, making nothing", async () => {
    const ready = { weekday: 3, from: 19 * 60, slotRead: true, name: "Group C", places: 15 };
    assert.equal(dialogLib.readyToStart({ ...ready, campus: null }), false, "everything else ready, no campus");
    for (const campus of ["jubilee", "university-park", "sutton-bonington", "online"]) assert.equal(dialogLib.readyToStart({ ...ready, campus }), true, campus);
    assert.equal(dialogLib.readyToStart({ ...ready, campus: "online", slotRead: false }), false, "who could come not read yet");
    reset(seed());
    const view = await boardOf("tess");
    const fromAll = { weekday: 3, from: 19 * 60, minutes: 120, campus: null, withUid: null };
    assert.equal((dialogHtml(view, fromAll).match(/<input type="radio"[^>]*checked=""/g) ?? []).length, 0, "from All, no campus chosen");
    assert.ok(dialog(view, fromAll).includes(startWords.CHOOSE_A_CAMPUS), "says why it waits");
    assert.ok(!dialog(view, { ...fromAll, campus: "online" }).includes(startWords.CHOOSE_A_CAMPUS), "said only while none is chosen");
    const before = everything();
    for (const campus of [undefined, null, "", "moon"]) {
      assert.deepEqual(await start("tess", newGroup({ campus, place: ["iris"] })), { status: 400, body: { error: "Choose Jubilee, University Park, Sutton Bonington or Online." } }, String(campus));
    }
    const door = doors();
    assert.deepEqual(await startLib.startGroup(world.db, SPRING, { ...wanted(), campus: null }, door), { ok: false, status: 400, error: startWords.CHOOSE_A_CAMPUS }, "whoever calls the function");
    assert.deepEqual(door.calls, []);
    assert.equal(everything(), before, "nothing written");
  });

  test("held back: out of the people and the count, named under it as Held back, as the board names them; the route refuses them, making nothing; a start ends no hold", async () => {
    reset(seed());
    holdBack(["kira"]);
    const answer = await askSlot("tess", slotQuery(3, "19:00", 120, "online"));
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    const slotNow = answer.body.slot;
    assert.deepEqual(slotNow.people.map((person) => person.uid), ["iris", "joel", "leon", "mina"]);
    assert.deepEqual(slotNow.held, [{ uid: "kira", name: "Kira Ford", line: { text: "Held back", tone: "quiet" } }]);
    assert.equal(slotNow.count.rest, "4 of the 6 not placed can make all of it.", "neither number counts anybody held back");
    // The board's grid still counts everybody not placed (its numbers do not move): the dialog's people and those it names held back make it up.
    const board = await boardOf("tess");
    const all = board.choices.find((each) => each.choice === "all");
    const seven = board.hours.findIndex((hour) => hour.start === 19 * 60);
    assert.equal(all.slots[2][seven].main, slotNow.people.length + slotNow.held.length);
    const pinned = (await askSlot("tess", slotQuery(3, "19:00", 120, "online", "kira"))).body.slot;
    assert.ok(!pinned.people.some((person) => person.uid === "kira"), "opened for them, still never put in");
    assert.deepEqual(pinned.held.map((person) => person.uid), ["kira"]);
    const before = everything();
    assert.deepEqual(await start("tess", newGroup({ campus: "online", place: ["iris", "kira"] })), { status: 409, body: { error: "Kira Ford is held back. Reload the board to see where they stand." } });
    assert.deepEqual(await start("tess", newGroup({ campus: "online", facilitatorUid: "claudia", place: ["kira"] })), { status: 409, body: { error: startWords.heldBackRefusalWords(["Kira Ford"]) } });
    assert.equal(everything(), before, "no group, no facilitator, nobody placed");
    const went = await start("tess", newGroup({ campus: "online", place: ["iris"] }));
    assert.equal(went.status, 200, JSON.stringify(went.body));
    assert.ok(world.db.read(settingsPath(INTAKE)).heldBack.kira, "the hold stands: only placing them on the board ends it");
    assert.equal(startWords.heldBackRefusalWords(["Kira Ford", "Leon Hale"]), "Kira Ford and Leon Hale are held back. Reload the board to see where they stand.");
  });

  test("whether a hold counts is the board's one rule: a hold on somebody named a facilitator of a group that still meets is no hold", async () => {
    reset(seed());
    const named = await viewAt(3, "19:00", 120, "online", null, { heldBack: new Set(["kira"]), facilitating: { [G.sat]: ["kira"] } });
    assert.ok(named.people.some((person) => person.uid === "kira"));
    assert.deepEqual(named.held, []);
    const held = await viewAt(3, "19:00", 120, "online", null, { heldBack: new Set(["kira"]) });
    assert.deepEqual(held.held.map((person) => person.uid), ["kira"]);
    for (const stored of [true, false]) {
      for (const facilitates of [true, false]) {
        const heldBack = new Set(stored ? ["kira"] : []);
        assert.equal(slotLib.heldAmongNotPlaced(heldBack, [{ facilitatorUids: facilitates ? ["kira"] : [] }])("kira"), modelLib.heldNow(heldBack, "kira", facilitates), `${stored} ${facilitates}`);
      }
    }
  });

  test("only people the placing reader returns, in no group: an unanswered offer, a stranger, somebody placed and a place that has ended are refused, making nothing", async () => {
    reset(seed());
    const before = everything();
    const notHolding = { status: 409, body: { error: boardWords.HOLD_REFUSAL.notHolding } };
    assert.deepEqual(await start("tess", newGroup({ place: ["iris", "saul"] })), notHolding, "an offer not answered");
    assert.deepEqual(await start("tess", newGroup({ place: ["iris", "stranger"] })), notHolding, "nobody on the course");
    assert.deepEqual(await start("tess", newGroup({ place: ["iris", "rafe"] })), { status: 409, body: { error: "Rafe Holm is in a group now. Reload the board to see where they are." } }, "in a group already: named, as they are on the board");
    assert.equal(startWords.placedRefusalWords(["Rafe Holm", "Iris Cole"]), "Rafe Holm and Iris Cole are each in a group now. Reload the board to see where they are.");
    // Nobody the placing reader does not return is named: one sentence for every such id alike.
    assert.deepEqual((await start("tess", newGroup({ place: ["saul"] }))).body, (await start("tess", newGroup({ place: ["stranger"] }))).body);
    assert.equal(everything(), before);
    world.db.seed(appPath("leon"), { ...world.db.read(appPath("leon")), placeEnded: { how: "taken-off", at: NOW, byUid: "tess" } });
    const ended = everything();
    assert.deepEqual(await start("tess", newGroup({ place: ["leon"] })), notHolding, "taken off the course: no place for placing");
    assert.equal(everything(), ended);
    const slotNow = (await askSlot("tess", slotQuery(3, "19:00", 120, "sutton-bonington"))).body.slot;
    assert.ok(![...slotNow.people, ...slotNow.held].some((person) => person.uid === "leon"), "and never among the people a slot could take");
    assert.equal(slotNow.count.strong, "1 at Sutton Bonington, and 1 more who can get here on weekdays,");
  });

  test("two groups at once: the board's bar before the press; not shown, the route asks it with nothing made; named, it goes through", async () => {
    reset(seed());
    secondPlace("joel", slot(3, "18:00"));
    const slotNow = (await askSlot("tess", slotQuery(3, "19:00", 120, "sutton-bonington"))).body.slot;
    assert.deepEqual(slotNow.people.find((person) => person.uid === "joel").warnings, [{ kind: "two-groups", courseName: "Alignment Research" }]);
    assert.deepEqual(slotNow.people.find((person) => person.uid === "iris").warnings, []);
    const bars = dialogLib.barsFor(slotNow.people, { name: "Group C", weekday: 3, campus: "sutton-bonington" });
    assert.deepEqual(bars, [{ uid: "joel", kind: "two-groups", words: boardWords.twoGroupsBar("Joel Pratt", "Alignment Research") }], "the board's own words");
    const before = everything();
    const asked = await start("tess", newGroup({ facilitatorUid: "claudia", place: ["iris", "joel"] }));
    assert.equal(asked.status, 409);
    assert.equal(asked.body.error, "Joel Pratt also has a place on Alignment Research, and that group meets at the same time. Nobody is emailed.");
    assert.deepEqual(dialogLib.startWarningsFrom(asked.body.warnings), bars, "the question is the bar the dialog shows");
    for (const warningsSeen of [[{ uid: "joel", kinds: ["campus", "size"] }], [{ uid: "iris", kinds: ["two-groups"] }]]) {
      assert.equal((await start("tess", newGroup({ place: ["iris", "joel"], warningsSeen }))).status, 409, JSON.stringify(warningsSeen));
    }
    assert.equal(everything(), before, "no group, no facilitator, nobody placed");
    const went = await start("tess", newGroup({ facilitatorUid: "claudia", place: ["iris", "joel"], warningsSeen: dialogLib.seenOf(bars) }));
    assert.equal(went.status, 200, JSON.stringify(went.body));
    assert.deepEqual(went.body.placing.placed, ["iris", "joel"], "a warning never refuses");
    assert.equal(world.mail.length, 0);
  });

  test("a campus the person it was opened for can't get to: the board's bar, weekday and weekend, from the board's own function", async () => {
    reset(seed());
    const slotNow = (await askSlot("tess", slotQuery(3, "19:00", 120, "sutton-bonington", "kira"))).body.slot;
    const bars = dialogLib.barsFor(slotNow.people, { name: "Group C", weekday: 3, campus: "sutton-bonington" });
    assert.deepEqual(bars.map((bar) => [bar.uid, bar.kind, bar.words.lead]), [["kira", "campus", "Kira Ford’s main campus is Jubilee. Group C is at Sutton Bonington."]]);
    const kira = { mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: ["jubilee", "sutton-bonington"] };
    assert.deepEqual(bars[0].words, modelLib.campusBarOf("Kira Ford", kira, { name: "Group C", session: session2h(3, "19:00"), campus: "sutton-bonington" }), "as the board words it for a group that exists");
    const weekend = dialogLib.barsFor([{ uid: "kira", name: "Kira Ford", line: null, warnings: [{ kind: "campus", main: "jubilee" }] }], { name: "Group D", weekday: 6, campus: "university-park" });
    assert.deepEqual(weekend[0].words, modelLib.campusBarOf("Kira Ford", kira, { name: "Group D", session: session2h(6, "14:00"), campus: "university-park" }));
    assert.equal(weekend[0].words.lead, "Kira Ford hasn’t said they can get to University Park at weekends. Group D meets on Saturdays.");
    const before = everything();
    const asked = await start("tess", newGroup({ place: ["kira"] }));
    assert.deepEqual([asked.status, asked.body.error], [409, "Kira Ford’s main campus is Jubilee. Group C is at Sutton Bonington. Nobody is emailed."]);
    assert.equal(everything(), before);
    const went = await start("tess", newGroup({ place: ["kira"], warningsSeen: dialogLib.seenOf(bars) }));
    assert.equal(went.status, 200, JSON.stringify(went.body));
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__kira`)?.groupId, groupNamed("Group C").id);
  });

  test("a list of what was shown that is not one: 400, nothing made", async () => {
    reset(seed());
    const before = everything();
    for (const warningsSeen of ["two-groups", [{ uid: "joel", kinds: ["moon"] }], [{ kinds: ["campus"] }], [{ uid: "joel", kinds: "campus" }], [7]]) {
      assert.deepEqual(await start("tess", newGroup({ place: ["joel"], warningsSeen })), { status: 400, body: { error: groupWords.REFUSAL.body } }, JSON.stringify(warningsSeen));
    }
    assert.equal(everything(), before);
  });

  test("the weekend tail is said only when it is so", async () => {
    const sunday = (main, weekend) => saved({ usual: week({ 0: [["13:00", "17:00"]] }), main, weekday: [], weekend });
    const vera = saved({ usual: week({}), main: "university-park", weekday: [], weekend: [] });
    reset(seed({ "availability/kira": sunday("jubilee", ["jubilee"]), "availability/mina": sunday("jubilee", ["jubilee"]), "availability/vera": vera }));
    const said = await viewAt(0, "14:00", 120, "jubilee");
    assert.deepEqual(said.count, { strong: "2 at Jubilee", rest: " can make all of it. Nobody else can get here at weekends." }, "everybody else said they can't get here at weekends");
    reset(seed({ "availability/kira": sunday("jubilee", ["jubilee"]), "availability/mina": saved({ usual: week({ 3: [["19:00", "21:00"]] }), main: "jubilee" }), "availability/vera": vera }));
    const busy = await viewAt(0, "14:00", 120, "jubilee");
    assert.deepEqual(busy.count, { strong: "1 at Jubilee", rest: " can make all of it." }, "Mina can get here at weekends (no list said: the main campus) and is only busy then");
    reset(seed({ "availability/kira": sunday("jubilee", ["jubilee"]), "availability/mina": sunday("jubilee", ["jubilee"]) }));
    assert.equal((await viewAt(0, "14:00", 120, "jubilee")).count.rest, " can make all of it.", "Vera has no campus on file: nothing says Vera can't get here");
  });

  test("a part that stopped part way says to check the board, never that it was not done", () => {
    const nameOf = (uid) => ({ rafe: "Rafe Holm" })[uid] ?? "That person";
    const base = { ok: true, groupName: "Group C", message: "Group C is added. It meets on Wednesdays at 7pm." };
    const unsure = { ...base, facilitator: { uid: "rafe", set: false, error: null, unsure: true }, placing: { placed: [], refused: [], error: null, unsure: true } };
    assert.equal(dialogLib.allWent(unsure), false);
    assert.deepEqual(dialogLib.partWords(unsure, nameOf), [
      "Group C is added. It meets on Wednesdays at 7pm.",
      "Setting Rafe Holm as its facilitator didn’t finish. Check the group on the board.",
      "Putting people in it didn’t finish. Check the board to see who is in it.",
      "Nobody is emailed.",
    ]);
    assert.equal(dialogLib.allWent({ ...base, facilitator: null, placing: { placed: ["iris"], refused: [], error: null, unsure: true } }), false);
    assert.equal(startWords.someInWords(1, 2), "1 of the 2 is in it.");
    assert.equal(startWords.someInWords(2, 3), "2 of the 3 are in it.");
  });

  test("Places counts the people who hold a place, as the board does: a facilitator only when starting the group places them; fewer than three is said, never refused", () => {
    const fifteen = Array.from({ length: 15 }, (_, at) => `u${at}`);
    // Claudia facilitates holding no place; Iris holds a place and sits in no group; Rafe is placed in another group.
    const view = { people: { iris: { groupId: null }, rafe: { groupId: G.tue } } };
    assert.equal(dialogLib.startCount(view, fifteen, "claudia"), 15, "a facilitator with no place takes none of its places");
    assert.equal(boardWords.placesLeftWords(dialogLib.startCount(view, fifteen, "claudia"), 15), "0 places left", "so no over");
    assert.equal(dialogLib.startCount(view, fifteen, "iris"), 16, "a facilitator the start places counts");
    assert.equal(boardWords.placesLeftWords(dialogLib.startCount(view, fifteen, "iris"), 15), "1 over");
    assert.equal(dialogLib.startCount(view, fifteen, "rafe"), 15, "a facilitator placed in another group counts there, not here");
    assert.equal(dialogLib.startCount(view, ["iris", "joel"], "iris"), 2, "a facilitator among the people put in counts once");
    assert.equal(dialogLib.startCount(view, ["iris"], ""), 1);
    assert.equal(dialogLib.startCount(view, [], "claudia"), 0, "nobody put in and a facilitator with no place: nobody holds a place");
    assert.equal(dialogLib.startCount(view, [], "iris"), 1, "nobody put in: the facilitator the start places");
    assert.equal(counts.FEWEST_TO_START, 3);
    assert.equal(startWords.tooFewWords(2), "2 people is too few for a group to run. You can still start it.");
    assert.equal(startWords.tooFewWords(1), "1 person is too few for a group to run. You can still start it.");
  });

  test("an hour a group covers only partly: its free part drawn, pressed through the hour's whole cell, never a target under 44px", async () => {
    assert.deepEqual(weekLib.freePartsOf(18 * 60, []), [{ from: 1080, to: 1140 }]);
    assert.deepEqual(weekLib.freePartsOf(18 * 60, [{ from: 1110, to: 1230 }]), [{ from: 1080, to: 1110 }]);
    assert.deepEqual(weekLib.freePartsOf(19 * 60, [{ from: 1110, to: 1230 }]), []);
    assert.deepEqual(weekLib.freePartsOf(20 * 60, [{ from: 1110, to: 1230 }]), [{ from: 1230, to: 1260 }]);
    assert.deepEqual(weekLib.freePartsOf(18 * 60, [{ from: 1095, to: 1125 }]), [{ from: 1080, to: 1095 }, { from: 1125, to: 1140 }]);
    reset(
      seed({
        "courseGroups/agi-spring-wed__grp00073": groupDoc({ runId: SPRING, name: "Group C", session: { ...slot(3, "18:30", "Room 2") }, campus: "sutton-bonington", facilitatorUids: [], capacity: null }),
      }),
    );
    const drawn = await draw("tess", { show: "week", campus: "sutton-bonington" });
    assert.ok(drawn.text.includes("Start a group here: Wednesdays, 6pm to 8pm."), "the half hour before it");
    assert.ok(drawn.text.includes("Start a group here: Wednesdays, 8:30pm to 10:30pm."), "the half hour after it");
    assert.ok(!drawn.text.includes("Start a group here: Wednesdays, 7pm to 9pm."), "the hour wholly under it");
    // Every button on the calendar is at least an hour's cell: four quarter rows of 0.75rem, 3rem, at every width.
    const spans = [...drawn.html.matchAll(/<button[^>]*style="[^"]*grid-row:(\d+) \/ (\d+)/g)].map((match) => Number(match[2]) - Number(match[1]));
    assert.equal(spans.length, 7 * 12 - 2 - 1, "every hour but the two under Group A and the one wholly under the new group");
    assert.ok(spans.every((span) => span >= 4), JSON.stringify(spans));
    // The free half hours themselves are drawn, and are not buttons.
    const parts = [...drawn.html.matchAll(/<div[^>]*class="[^"]*\bpart\b[^"]*"[^>]*style="[^"]*grid-row:(\d+) \/ (\d+)/g)].map((match) => Number(match[2]) - Number(match[1]));
    assert.deepEqual(parts, [2, 2]);
  });

  test("nobody starts a group without the questions asked: startGroup takes only a start cleared for exactly it, and once", async () => {
    reset(seed());
    const before = everything();
    const door = doors();
    const start = wanted({ place: ["iris"] });
    const refused = { ok: false, status: 409, error: startWords.START_NOT_ASKED };
    assert.deepEqual(await startLib.startGroup(world.db, SPRING, start, door), refused, "none");
    assert.deepEqual(await startLib.startGroup(world.db, SPRING, start, door, { kind: "clear" }), refused, "one made by hand");
    assert.deepEqual(await startLib.startGroup(world.db, SPRING, start, door, await clearedFor(wanted({ place: ["leon"] }))), refused, "cleared for other people");
    assert.deepEqual(await startLib.startGroup(world.db, SPRING, { ...start, campus: "online" }, door, await clearedFor(start)), refused, "cleared for another campus");
    assert.deepEqual(await startLib.startGroup(world.db, RUN_TWO, start, door, await clearedFor(start)), refused, "cleared for another run");
    assert.deepEqual(door.calls, [], "no door opened");
    assert.equal(everything(), before, "nothing made");
    const once = await clearedFor(start);
    const went = await startLib.startGroup(world.db, SPRING, start, door, once);
    assert.equal(went.ok, true, JSON.stringify(went));
    assert.deepEqual(await startLib.startGroup(world.db, SPRING, start, door, once), refused, "taken once: refused before its name is even asked about");
    // A start the questions would refuse is never cleared: there is nothing to hand the function.
    holdBack(["leon"]);
    assert.equal((await slotLoadLib.askBeforeStart(world.db, made.sessionOf("tess"), { termId: TERM, intakeId: INTAKE }, SPRING, wanted({ name: "Group D", place: ["leon"] }), new Map(), NOW)).kind, "refused");
  });

  test("a question's bar never shows an old group name: renamed, it is dropped and asked again at the next press", async () => {
    const bar = { uid: "joel", kind: "two-groups", words: boardWords.twoGroupsBar("Joel Pratt", "Alignment Research") };
    const asked = { query: "q1", name: "Group C", bars: [bar] };
    assert.deepEqual(dialogLib.questionBars(asked, { query: "q1", name: "Group C", putIn: true }, []), [bar]);
    assert.deepEqual(dialogLib.questionBars(asked, { query: "q1", name: "Group K", putIn: true }, []), [], "renamed");
    assert.deepEqual(dialogLib.questionBars(asked, { query: "q2", name: "Group C", putIn: true }, []), [], "another slot");
    assert.deepEqual(dialogLib.questionBars(asked, { query: "q1", name: "Group C", putIn: false }, []), [], "nobody put in");
    assert.deepEqual(dialogLib.questionBars(asked, { query: "q1", name: "Group C", putIn: true }, [bar]), [], "never twice beside a bar already shown");
    // Dropped, the next press does not name it as shown, and the route asks again in the new name.
    reset(seed());
    const before = everything();
    const first = await start("tess", newGroup({ place: ["kira"] }));
    assert.equal(first.body.error, "Kira Ford’s main campus is Jubilee. Group C is at Sutton Bonington. Nobody is emailed.");
    const renamed = await start("tess", newGroup({ name: "Group K", place: ["kira"], warningsSeen: dialogLib.seenOf(dialogLib.questionBars({ query: "q", name: "Group C", bars: dialogLib.startWarningsFrom(first.body.warnings) }, { query: "q", name: "Group K", putIn: true }, [])) }));
    assert.deepEqual([renamed.status, renamed.body.error], [409, "Kira Ford’s main campus is Jubilee. Group K is at Sutton Bonington. Nobody is emailed."]);
    assert.equal(everything(), before);
  });
});
