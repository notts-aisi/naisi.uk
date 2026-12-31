/**
 * AN INTAKE'S PLACING BOARD (run via `npm test`).
 *
 * The board the Groups tab draws for an intake of a per-course term, placing
 * people one campus at a time, run for real against an in-memory world of
 * Spring 2027's AGI Strategy intake. Held here:
 *
 * 1. WHO READS: the board, the panel's chart and every route are an admin's
 *    and the intake's lead's; a reviewer is told the tab is not theirs; the
 *    lead of the term's other intake, a facilitator, the run's track lead, a
 *    member, somebody signed out and a view-as session are told nothing;
 *    mutations are refused to a view-as session first.
 * 2. WHAT LEAVES THE SERVER: counts, names and words, field by field.
 * 3. THE BOARD: the line over it, the week for every campus and for one,
 *    Not placed (main campus, can also get here, the line about who can't
 *    get here, the offers waiting), each column (facilitators first, the
 *    count against the group's size, the drop place, each person's time and
 *    campus lines, the weekend note), the short cards at another campus with
 *    each problem, and the foot; an intake with no groups.
 * 4. PICKING SOMEBODY: what lights, the panel's words, the best group, Move
 *    to, and the chart read through its own route.
 * 5. THE WARNINGS: a campus they said they cannot get to (weekday and
 *    weekend), a group at its size, two groups at once; "Leave unplaced"
 *    writes nothing, "Place anyway" places; a campus they can also get to
 *    is never a bar.
 * 6. THE ALLOCATE ROUTE: size never refuses on an intake's run, a move made
 *    once a group has met included; a combined form's run still refuses at
 *    its capacity, on every path.
 * 7. HOLDING BACK: written, read, ended by placing in the same write as the
 *    seat (so it never comes back), ended by "Stop holding back", refused
 *    for others, taken out with an account.
 * 8. "ASK IF THEY CAN GET ELSEWHERE": the approved words, test first, one
 *    email to the one person, two presses at once, refused where it does
 *    not hold, the claims deleted with the account and the presser taken
 *    off them.
 * 9. THE WARNINGS ASKED AGAIN AT THE PRESS: two staff into the last place
 *    at once, campuses changed since the board was drawn, a second group at
 *    the same time made meanwhile, a change found inside the write's own
 *    transaction, a warning named that no longer applies, a press with no
 *    list, and every refusal of who may place unchanged.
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
import { GROUPS_OUT, INTAKE, INTAKE_TWO, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";
import { AGI, CAST, GRID, ROUND, RUN, groupDoc, makeWorld, runDoc, week } from "./lib/handoverWorld.mjs";
import { RUN_TWO } from "./lib/perCourseTermWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
globalThis.__placingReact = { h: createElement };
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
const made = makeWorld("__intakePlacing", [
  ["firebase-admin/firestore", FIRESTORE],
  ...[...STYLESHEETS].map((path) => [path, CLASS_NAMES]),
  ["next/link", "export default ({ href, className, children }) => globalThis.__placingReact.h('a', { href, className }, children);"],
  [
    "next/navigation",
    "export const useRouter = () => ({ refresh() {}, push() {}, replace() {} });\n" +
      "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { redirectTo: to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export const usePathname = () => '/';\nexport const useSearchParams = () => new URLSearchParams();",
  ],
]);
const { world, reset, loadTs, call, everything, formRoute, courseRoute } = made;

const loader = await loadTs(join("lib", "applications", "intakes", "placing", "load.ts"));
const modelLib = await loadTs(join("lib", "applications", "intakes", "placing", "model.ts"));
const words = await loadTs(join("lib", "applications", "intakes", "placing", "words.ts"));
const sizeLib = await loadTs(join("lib", "applications", "intakes", "placing", "size.ts"));
const heldLib = await loadTs(join("lib", "applications", "intakes", "placing", "heldBack.ts"));
const elsewhereEmailLib = await loadTs(join("lib", "applications", "intakes", "placing", "elsewhereEmail.ts"));
const elsewhereTestLib = await loadTs(join("lib", "applications", "intakes", "placing", "elsewhereTest.ts"));
const accountDeletion = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const TABS = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)");
const { default: GroupsPage } = await loadTs(join(TABS, "groups", "page.tsx"));
const R = {
  hold: await formRoute("programmes", "[programmeId]", "placing", "hold"),
  weeks: await formRoute("programmes", "[programmeId]", "placing", "weeks"),
  ask: await formRoute("programmes", "[programmeId]", "placing", "ask-elsewhere"),
  askTest: await formRoute("programmes", "[programmeId]", "placing", "ask-elsewhere", "test"),
  allocate: await courseRoute("runs", "[runId]", "allocate"),
};

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const PEOPLE = {
  ada: "Ada Finch",
  ben: "Ben Holt",
  cai: "Cai Moss",
  dee: "Dee Park",
  eli: "Eli Shaw",
  fay: "Fay Wren",
  gus: "Gus Lowe",
  hal: "Hal Rook",
};
for (const [uid, name] of Object.entries(PEOPLE)) CAST[uid] ??= session(uid, "member", false, name);

const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12, 10) + days * DAY);
const NOW = t(5);
const SPRING = RUN.agiSpring;
const G = {
  mon: "agi-spring-mon__grp00051",
  thu: "agi-spring-thu__grp00052",
  sun: "agi-spring-sun__grp00053",
  fri: "agi-spring-fri__grp00054",
};
const OTHER_GROUP = "alignment-spring-mon__grp00061";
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
const saved = ({ usual, main, weekday = null, weekend = null, mark = null }) => ({
  grid: { ...GRID },
  usualWeek: { ...usual },
  weeks: {},
  mainCampus: main,
  weekdayCampuses: weekday,
  weekendCampuses: weekend,
  ...(mark ? { usualConfirmedAt: mark, usualConfirmedReading: usual.days.join("") } : {}),
});
const seat = (uid, groupId, runId = SPRING) => ({ runId, uid, courseId: "c", groupId, status: "active", role: "learner" });
const row = (uid, runId = SPRING, programmeId = INTAKE) => ({
  runId,
  courseId: "c",
  uid,
  displayName: PEOPLE[uid] ?? uid,
  status: "accepted",
  fromForm: { roundId: TERM, programmeId },
  createdAt: t(0),
  updatedAt: t(0),
});

/**
 * Spring 2027's AGI Strategy with four groups, each two hours: Mondays 10am at
 * Jubilee (Claudia facilitates, holding no place; three places), Thursdays 2pm at Sutton
 * Bonington (no room, no facilitator), Sundays 1pm at Jubilee, Fridays at noon
 * online. Seven hold a place:
 *  - Ada (Jubilee, free Monday mornings) and Ben (Sutton Bonington, also
 *    Jubilee on weekdays; free Monday mornings and Thursday afternoons; in a
 *    Monday morning group on the term's other course) are not placed;
 *  - Cai (University Park, nowhere else, free Wednesday evenings) is not
 *    placed and no group is possible at Cai's campus;
 *  - Dee (Jubilee, nowhere at weekends, free Sunday afternoons) is not placed;
 *  - Eli (Sutton Bonington, nowhere else) sits in the Monday group;
 *  - Fay (Jubilee, free only on Tuesdays) sits in the Monday group;
 *  - Hal (Sutton Bonington, free for one hour of the Thursday group) is not placed.
 * Gus was offered a place and has not answered.
 */
function seed(over = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", trackLeadUids: ["yusuf"], groupsGoOutOn: GROUPS_OUT });
  base[`courseRuns/${RUN_TWO}`] = runDoc({ courseId: "alignment-research__c0urse04", courseTitle: "Alignment Research", label: "Spring 2027", status: "running", startDate: "2027-02-15" });
  base[`courseGroups/${G.mon}`] = groupDoc({ runId: SPRING, name: "Group Mon", session: slot(1, "10:00", "Room 1"), campus: "jubilee", facilitatorUids: ["claudia"], capacity: 3, memberCount: 2 });
  base[`courseGroups/${G.thu}`] = groupDoc({ runId: SPRING, name: "Group Thu", session: slot(4, "14:00"), campus: "sutton-bonington", facilitatorUids: [], capacity: null });
  base[`courseGroups/${G.sun}`] = groupDoc({ runId: SPRING, name: "Group Sun", session: slot(0, "13:00", "Room 3"), campus: "jubilee", facilitatorUids: [], capacity: null });
  base[`courseGroups/${G.fri}`] = groupDoc({ runId: SPRING, name: "Group Fri", session: slot(5, "12:00", "Call link"), campus: "online", facilitatorUids: [], capacity: null });
  base[`courseGroups/${OTHER_GROUP}`] = groupDoc({ runId: RUN_TWO, courseId: "alignment-research__c0urse04", name: "Other Mon", session: slot(1, "11:00", "Room 9"), campus: "jubilee", facilitatorUids: [] });
  for (const uid of Object.keys(PEOPLE)) base[`users/${uid}`] = userDoc(CAST[uid]);
  for (const uid of ["tess", "lloyd", "nadia"]) base[`users/${uid}`] = { ...base[`users/${uid}`], admissionsReviewer: true };
  for (const uid of ["ada", "ben", "cai", "dee", "eli", "fay", "hal"]) {
    base[appPath(uid)] = sentApp(uid);
    base[`courseApplications/${SPRING}__${uid}`] = row(uid);
  }
  base[appPath("gus")] = sentApp("gus", { reply: null });
  base["availability/ada"] = saved({ usual: week({ 1: [["09:00", "13:00"]] }), main: "jubilee", weekday: [], weekend: ["jubilee"], mark: t(3) });
  base["availability/ben"] = saved({ usual: week({ 1: [["09:00", "13:00"]], 4: [["13:00", "17:00"]] }), main: "sutton-bonington", weekday: ["jubilee"], weekend: [] });
  base["availability/cai"] = saved({ usual: week({ 3: [["17:00", "21:00"]] }), main: "university-park", weekday: [], weekend: ["university-park"] });
  base["availability/dee"] = saved({ usual: week({ 0: [["12:00", "16:00"]] }), main: "jubilee", weekday: [], weekend: [] });
  base["availability/eli"] = saved({ usual: week({ 1: [["09:00", "13:00"]] }), main: "sutton-bonington", weekday: [], weekend: ["sutton-bonington"] });
  base["availability/fay"] = saved({ usual: week({ 2: [["09:00", "17:00"]] }), main: "jubilee", weekday: [], weekend: ["jubilee"] });
  base["availability/hal"] = saved({ usual: week({ 4: [["15:00", "21:00"]] }), main: "sutton-bonington", weekday: [], weekend: ["sutton-bonington"] });
  base["availability/claudia"] = saved({ usual: week({ 1: [["09:00", "21:00"]] }), main: "jubilee", weekday: [], weekend: [] });
  base[`courseEnrolments/${SPRING}__eli`] = seat("eli", G.mon);
  base[`courseEnrolments/${SPRING}__fay`] = seat("fay", G.mon);
  // Ben's place on the term's other course, in a group that meets on Monday mornings too.
  base[`courseEnrolments/${RUN_TWO}__ben`] = seat("ben", OTHER_GROUP, RUN_TWO);
  return { ...base, ...over };
}

const readBoard = (who, { viewAs = false, choice = "all", termId = TERM, intakeId = INTAKE } = {}) => {
  world.user = who ? made.sessionOf(who) : null;
  world.viewAs = viewAs;
  return loader.loadPlacingBoard(world.db, world.user, termId, intakeId, choice, NOW).finally(() => {
    world.viewAs = false;
  });
};
const boardOf = async (who = "tess", options = {}) => {
  const outcome = await readBoard(who, options);
  assert.equal(outcome.status, "ok", JSON.stringify(outcome));
  return outcome.view;
};
const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/\s+/g, " ")
    .trim();
const draw = async (who, { params = PARAMS, search = {}, viewAs = false } = {}) => {
  world.user = who ? made.sessionOf(who) : null;
  world.viewAs = viewAs;
  try {
    const html = renderToStaticMarkup(await GroupsPage({ params: Promise.resolve(params), searchParams: Promise.resolve(search) }));
    return { html, text: text(html) };
  } catch (err) {
    if (err?.redirectTo) return { redirect: err.redirectTo };
    throw err;
  } finally {
    world.viewAs = false;
  }
};
const markTested = (kind = "free-elsewhere") =>
  world.db.seed(settingsPath(INTAKE), {
    ...world.db.read(settingsPath(INTAKE)),
    emailTests: { ...(world.db.read(settingsPath(INTAKE)).emailTests ?? {}), [kind]: { byUid: "tess", at: t(3), wording: elsewhereTestLib.elsewhereFingerprint(), to: "me" } },
  });
const hold = (who, body, { viewAs = false } = {}) => call(who, R.hold.POST, PARAMS, { body, viewAs });
const allocate = (who, placements, { viewAs = false, runId = SPRING } = {}) => call(who, R.allocate.POST, { runId }, { body: { placements }, course: true, viewAs });

/** Everybody the suite asks as, with what each is on Spring 2027. */
const OUTSIDERS = [
  ["nadia", "the lead of the term's other intake"],
  ["claudia", "a facilitator of one of the run's groups"],
  ["yusuf", "the run's track lead"],
  ["ada", "a person holding a place"],
  ["nobody", "a member on nothing"],
  [null, "somebody signed out"],
];

// ---------------------------------------------------------------------------
// 1. Who reads
// ---------------------------------------------------------------------------

describe("1. who reads the board, the chart and every route", () => {
  test("the board: an admin and the intake's lead; a reviewer not-yours; everybody else none; nothing written", async () => {
    reset(seed());
    const before = everything();
    assert.equal((await readBoard("zach")).status, "ok");
    assert.equal((await readBoard("tess")).status, "ok");
    assert.deepEqual(await readBoard("lloyd"), { status: "not-yours" });
    for (const [who, what] of OUTSIDERS) assert.deepEqual(await readBoard(who), { status: "none" }, what);
    assert.deepEqual(await readBoard("tess", { viewAs: true }), { status: "none" }, "a view-as session");
    assert.deepEqual(await readBoard("zach", { termId: ROUND, intakeId: AGI }), { status: "none" }, "a combined form's programme");
    assert.deepEqual(await readBoard("tess", { intakeId: INTAKE_TWO }), { status: "none" }, "the lead, on the other intake");
    assert.equal(everything(), before);
  });

  test("the page: the board for the lead and an admin, the refusal for a reviewer, no programme for the rest", async () => {
    reset(seed());
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(who);
      assert.ok(drawn.text.includes("When people not placed are free"), `${who}: ${drawn.text.slice(0, 300)}`);
      assert.ok(!drawn.text.includes("People hold a place once their offer is sent"), "the older board's line");
    }
    const reviewer = await draw("lloyd");
    assert.ok(reviewer.text.includes("Only the programme’s lead and admins can open Groups"), reviewer.text);
    for (const who of ["nadia", "claudia", "yusuf", "ada", "nobody"]) {
      const drawn = await draw(who);
      assert.ok(drawn.redirect || /There is no programme here|no programme/i.test(drawn.text), `${who}: ${JSON.stringify(drawn).slice(0, 200)}`);
      assert.ok(!drawn.text?.includes("When people not placed are free"), who);
    }
  });

  test("the chart route: the lead and an admin; a reviewer 403; everybody else 404; never kept", async () => {
    reset(seed());
    const lead = await call("tess", R.weeks.GET, PARAMS);
    assert.equal(lead.status, 200, JSON.stringify(lead.body));
    assert.ok(lead.body.charts.ada, "Ada's chart");
    assert.equal((await call("zach", R.weeks.GET, PARAMS)).status, 200);
    assert.equal((await call("lloyd", R.weeks.GET, PARAMS)).status, 403);
    for (const [who] of OUTSIDERS) assert.equal((await call(who, R.weeks.GET, PARAMS)).status, who ? 404 : 401, String(who));
    assert.equal((await call("tess", R.weeks.GET, PARAMS, { viewAs: true })).status, 404, "a view-as session");
  });

  test("every mutation refuses a view-as session first, and the others as the board does", async () => {
    reset(seed());
    markTested();
    const before = everything();
    assert.equal((await hold("tess", { uid: "ada", held: true }, { viewAs: true })).status, 403);
    assert.equal((await call("tess", R.ask.POST, PARAMS, { body: { uid: "cai" }, viewAs: true })).status, 403);
    assert.equal((await call("tess", R.askTest.POST, PARAMS, { viewAs: true })).status, 403);
    assert.equal((await allocate("tess", [{ uid: "ada", groupId: G.mon }], { viewAs: true })).status, 403);
    assert.equal((await hold("lloyd", { uid: "ada", held: true })).status, 403);
    assert.equal((await call("lloyd", R.ask.POST, PARAMS, { body: { uid: "cai" } })).status, 403);
    assert.equal((await call("lloyd", R.askTest.POST, PARAMS)).status, 404);
    for (const [who] of OUTSIDERS) {
      assert.equal((await hold(who, { uid: "ada", held: true })).status, who ? 404 : 401, String(who));
      assert.equal((await call(who, R.ask.POST, PARAMS, { body: { uid: "cai" } })).status, who ? 404 : 401, String(who));
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 2. What leaves the server
// ---------------------------------------------------------------------------

/** Every key the view may carry, by path ("people.*.fits.*.time.text"). A key not listed fails. */
const LINE = (path) => [path, `${path}.text`, `${path}.tone`];
const BAR = (path) => [path, `${path}.lead`, `${path}.rest`];
const VIEW_FIELDS = new Set([
  "roundId", "programmeId", "runId", "choice", "placedLine", "noGroups",
  "hours", "hours.*.start", "hours.*.label", "days", "days.*.weekday", "days.*.label",
  "choices", "choices.*.choice", "choices.*.label", "choices.*.count",
  "choices.*.cells", "choices.*.cells.*", "choices.*.cells.*.*.main", "choices.*.cells.*.*.also",
  "choices.*.outlines", "choices.*.outlines.*.id", "choices.*.outlines.*.name", "choices.*.outlines.*.weekday", "choices.*.outlines.*.start", "choices.*.outlines.*.end", "choices.*.outlines.*.main", "choices.*.outlines.*.also",
  "choices.*.of", "choices.*.split", "choices.*.best", "choices.*.best.slot", "choices.*.best.rest",
  // Starting a group: the best time's slot for its link, who could come at each start, a group's clashes, and what the dialog starts from.
  "choices.*.best.weekday", "choices.*.best.from", "choices.*.best.minutes",
  "choices.*.slots", "choices.*.slots.*", "choices.*.slots.*.*.main", "choices.*.slots.*.*.also", "groups.*.clashes",
  "start", "start.nextName", "start.places", "start.lengths", "start.lengths.*", "start.minutes", "start.starts", "start.starts.*.value", "start.starts.*.label",
  "start.facilitators", "start.facilitators.*.uid", "start.facilitators.*.name",
  "choices.*.notPlacedCount", "choices.*.notPlacedLine", "choices.*.noMainCampus", "choices.*.sections", "choices.*.sections.*.heading", "choices.*.sections.*.uids", "choices.*.sections.*.uids.*",
  "choices.*.elsewhere", "choices.*.elsewhere.*",
  ...LINE("choices.*.cards.*.status"), "choices.*.cards.*.groups", "choices.*.cards.*.campus",
  "choices.*.columns", "choices.*.columns.*", "choices.*.quiet", "choices.*.quiet.*",
  "groupOrder", "groupOrder.*",
  "groups.*.id", "groups.*.name", "groups.*.day", "groups.*.time", "groups.*.room", "groups.*.campus", "groups.*.count", "groups.*.size", "groups.*.countLine", "groups.*.left", "groups.*.over",
  "groups.*.members", "groups.*.members.*.uid", "groups.*.members.*.name", "groups.*.members.*.facilitator", "groups.*.members.*.movable", ...LINE("groups.*.members.*.time"), ...LINE("groups.*.members.*.campus"),
  "groups.*.note", "groups.*.note.heading", "groups.*.note.lines", "groups.*.note.lines.*",
  "groups.*.problems", "groups.*.problems.*.text", "groups.*.problems.*.tone", ...BAR("groups.*.sizeBar"),
  "people.*.uid", "people.*.name", "people.*.firstName", "people.*.where", "people.*.groupId", "people.*.told", "people.*.heldBack", "people.*.confirmed", ...LINE("people.*.worth"),
  ...LINE("people.*.fits.*.time"), "people.*.fits.*.lit", "people.*.fits.*.placeable", ...BAR("people.*.fits.*.campusBar"), "people.*.fits.*.twoGroups",
  "people.*.best", ...BAR("people.*.twoGroupsBar"), "people.*.noGroupPossible",
  "offers", "heldBackLine", "foot", "foot.pills", "foot.pills.*.text", "foot.pills.*.tone", "foot.sentence", "askElsewhereTested",
  // Sending groups: what stops it and what only warns, every campus counted, as counts and names (tests/intake-send-groups.test.mjs).
  "send.holding", "send.placed", "send.groups", "send.online",
  "send.unanswered", "send.unanswered.*.uid", "send.unanswered.*.name",
  // How each person placed came to hold their place, for the choice of the email that tells them their group, and the
  // day the last press asked people to answer about their group by, while it is still to come: staff's own facts.
  "send.places", "send.places.*.uid", "send.places.*.via", "send.places.*.namedGroup", "send.places.*.saidYes", "send.groupReplyBy",
  "send.notPlaced", "send.notPlaced.*.uid", "send.notPlaced.*.name",
  "send.heldBack", "send.heldBack.*.uid", "send.heldBack.*.name", "send.heldBack.*.noTimes", "send.heldBack.*.noGroupFits", "send.heldBack.*.noneTheyCanGetTo",
  "send.empty", "send.empty.*.id", "send.empty.*.name", "send.noRoom", "send.noRoom.*.id", "send.noRoom.*.name",
  "send.noFacilitator", "send.noFacilitator.*.id", "send.noFacilitator.*.name",
  "send.partFit", "send.partFit.*.minutes", "send.partFit.*.people", "send.partFit.*.people.*.uid", "send.partFit.*.people.*.name",
  "send.clashes", "send.clashes.*.uid", "send.clashes.*.name", "send.clashes.*.group",
  "send.cannotGetThere", "send.cannotGetThere.*.uid", "send.cannotGetThere.*.name",
]);

/** Keys by path, a record keyed by ids read as "*". */
function keysOf(value, path = "", out = new Set(), idKeyed = false) {
  if (Array.isArray(value)) {
    out.add(path);
    for (const item of value) keysOf(item, path ? `${path}.*` : "*", out);
  } else if (value && typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) {
      const byId = idKeyed || ["groups", "people", "cards", "fits"].includes(path.split(".").pop() ?? "");
      keysOf(inner, path ? `${path}.${byId ? "*" : key}` : key, out);
    }
  } else if (path) out.add(path);
  return out;
}

describe("2. nothing of a week leaves the server but counts and words", () => {
  test("the board's view carries only the fields listed: no function, no mask, no address, no other course's time", async () => {
    reset(seed());
    const view = await boardOf("tess");
    for (const key of keysOf(view)) assert.ok(VIEW_FIELDS.has(key), `the view carries ${key}, which no test lists`);
    const json = JSON.stringify(view);
    assert.equal(JSON.stringify(JSON.parse(json)), json, "nothing that does not survive the wire");
    assert.ok(!/[0-9a-f]{12}/.test(json.replace(/"(?:roundId|programmeId|runId|uid|id|groupId|best)":"[^"]*"/g, "").replace(/"[a-z-]+__grp\d+"/g, "")), "no mask's hex day");
    assert.ok(!json.includes("@example.com"), "no address");
    assert.ok(!json.includes("covers"));
    assert.ok(!json.includes("Other Mon") && !json.includes(OTHER_GROUP) && !json.includes("Room 9"), "nothing of the other course's group but that it clashes");
    assert.equal(json.split("Alignment Research").length - 1, 1, "the other course is named once, in the bar for two groups at once");
  });
});

// ---------------------------------------------------------------------------
// 3. The board
// ---------------------------------------------------------------------------

const choiceOf = (view, choice) => view.choices.find((each) => each.choice === choice);
const namesOf = (view, uids) => uids.map((uid) => view.people[uid].name);

describe("3. the board, as the seeded intake draws it", () => {
  test("over the board, the switch and the week: every campus, and one", async () => {
    reset(seed());
    const view = await boardOf("tess");
    assert.equal(view.placedLine, "2 of 7 placed");
    assert.deepEqual(view.choices.map((each) => [each.label, each.count]), [["All", 5], ["Jubilee", 2], ["University Park", 1], ["Sutton Bonington", 2]], "the switch counts the people not placed whose main campus it is");
    const all = choiceOf(view, "all");
    assert.equal(all.of, 5);
    assert.equal(all.split, false);
    assert.deepEqual(all.outlines.map((group) => [group.name, group.main]), [["Group Mon", 2], ["Group Thu", 1], ["Group Fri", 0], ["Group Sun", 1]]);
    assert.deepEqual(all.best, { slot: "Wednesdays, 5pm to 7pm", rest: " has no group yet, and 1 of the 5 can make all of it.", weekday: 3, from: 17 * 60, minutes: 120 });
    const jubilee = choiceOf(view, "jubilee");
    assert.equal(jubilee.of, null);
    assert.equal(jubilee.split, true);
    assert.deepEqual(jubilee.outlines.map((group) => [group.name, group.main, group.also]), [["Group Mon", 1, 1], ["Group Sun", 0, 0]], "only this campus's groups are outlined");
    const sb = choiceOf(view, "sutton-bonington");
    assert.deepEqual(sb.best, { slot: "Mondays, 9am to 11am", rest: " has no group here yet. 1 can make all of it.", weekday: 1, from: 9 * 60, minutes: 120 });
    assert.equal(words.bestHereParts("Fridays, 3pm to 5pm", 2, 3).rest, " has no group here yet. 2 can make all of it, and 3 more who can get here.");
  });

  test("Not placed for one campus: main campus, can also get here, who can't get here, the offers waiting", async () => {
    reset(seed());
    const view = await boardOf("tess");
    const jubilee = choiceOf(view, "jubilee");
    assert.equal(jubilee.notPlacedLine, "People who can get to Jubilee. Fewest options first. Drag somebody to a group, or press their name.");
    assert.deepEqual(jubilee.sections.map((section) => [section.heading, namesOf(view, section.uids)]), [
      ["Main campus is here", ["Dee Park", "Ada Finch"]],
      ["Can also get here", ["Ben Holt"]],
    ]);
    assert.equal(jubilee.notPlacedCount, 3);
    assert.deepEqual(jubilee.elsewhere, ["Cai Moss can’t get here. They’re under University Park.", "Hal Rook can’t get here. They’re under Sutton Bonington."]);
    assert.equal(view.offers, "1 offer is waiting for a reply: Gus Lowe. They join this list when they say yes.");
    assert.equal(words.offersWaitingWords(["A One", "B Two"]), "2 offers are waiting for a reply: A One and B Two. They join this list when they say yes.");
    const card = (choice, uid) => choiceOf(view, choice).cards[uid];
    assert.deepEqual(card("jubilee", "ada"), { status: { text: "Can make 1 of 4 groups", tone: "quiet" }, groups: "Group Mon", campus: "Jubilee" });
    assert.deepEqual(card("jubilee", "dee"), { status: { text: "Can make 0 of 4 groups", tone: "danger" }, groups: null, campus: "Jubilee, not at weekends" });
    assert.deepEqual(card("jubilee", "ben"), { status: { text: "Can make 2 of 4 groups", tone: "quiet" }, groups: "Group Mon, Group Thu, at Sutton Bonington", campus: "Sutton Bonington. Here on weekdays" });
    assert.equal(card("sutton-bonington", "ben").campus, "Sutton Bonington, not at weekends. Also Jubilee on weekdays");
    assert.equal(card("sutton-bonington", "ben").groups, "Group Thu, Group Mon, at Jubilee");
    assert.equal(card("all", "ben").groups, "Groups Mon and Thu");
    assert.equal(card("all", "hal").groups, "part of Group Thu");
    assert.equal(view.people.cai.worth.text, "No group possible at their campus");
    // Fewest options first, every campus.
    assert.deepEqual(namesOf(view, choiceOf(view, "all").sections[0].uids), ["Cai Moss", "Dee Park", "Hal Rook", "Ada Finch", "Ben Holt"]);
    assert.equal(choiceOf(view, "all").notPlacedLine, "Fewest options first. Drag somebody to a group, or press their name.");
  });

  test("a card's campus lines, as a table", () => {
    const line = modelLib.cardCampusLine;
    const said = (mainCampus, weekdayCampuses, weekendCampuses) => ({ mainCampus, weekdayCampuses, weekendCampuses });
    assert.equal(line(said("jubilee", null, null), "all"), "Jubilee", "lists not said: the main campus alone");
    assert.equal(line(said("jubilee", ["sutton-bonington"], ["jubilee"]), "jubilee"), "Jubilee. Also Sutton Bonington on weekdays");
    assert.equal(line(said("jubilee", [], []), "jubilee"), "Jubilee, not at weekends");
    assert.equal(line(said("sutton-bonington", ["jubilee"], ["sutton-bonington"]), "jubilee"), "Sutton Bonington. Here on weekdays");
    assert.equal(line(said("sutton-bonington", [], ["jubilee"]), "jubilee"), "Sutton Bonington. Here at weekends");
    assert.equal(line(said(null, null, null), "all"), null, "no main campus on file: no line");
  });

  test("each column: facilitators first, the count against the group's size, the drop place, each person's lines", async () => {
    reset(seed());
    const view = await boardOf("tess");
    const mon = view.groups[G.mon];
    // Eli and Fay hold places in it; Claudia facilitates it, holding none, so is drawn first and not counted.
    assert.deepEqual([mon.name, mon.day, mon.time, mon.room, mon.campus, mon.countLine, mon.left, mon.over], ["Group Mon", "Mondays", "10am to 12pm", "Room 1", "Jubilee", "2 of 3", "1 place left", false]);
    assert.deepEqual(
      mon.members.map((member) => [member.name, member.facilitator, member.time?.text, member.campus?.text, member.campus?.tone]),
      [
        ["Claudia Reyes", true, "All of it", "Jubilee", "quiet"],
        ["Eli Shaw", false, "All of it", "⚠ Sutton Bonington, group at Jubilee", "warn"],
        ["Fay Wren", false, "None of it", "Jubilee", "quiet"],
      ],
    );
    const thu = view.groups[G.thu];
    assert.deepEqual([thu.room, thu.countLine, thu.left, thu.note], [null, "0 of 15", "15 places left", { heading: "No facilitator yet", lines: ["Nobody is in it yet."] }]);
    assert.deepEqual(view.groups[G.sun].note.lines, ["Nobody is in it yet.", "At weekends, only people who ticked Jubilee for weekends can make it."], "a weekend group's note");
    assert.equal(view.groups[G.fri].campus, "Online");
    // A campus they can also get to is the column's quiet note.
    assert.equal(modelLib.campusFitOf({ mainCampus: "sutton-bonington", weekdayCampuses: ["jubilee"], weekendCampuses: [] }, { session: { weekday: 1, startTimeLocal: "10:00", durationMinutes: 120 }, campus: "jubilee" }), "can-also-get-to");
    assert.equal(words.canAlsoGetHereWords("jubilee"), "Jubilee, can also get here");
    // Placed where they said they cannot get to: on a weekday, their campus and the group's; at a weekend, the group's campus, not at weekends.
    const line = (said, session, campus) => modelLib.memberCampusLine(said, { session, campus })?.text;
    const sunday = { weekday: 0, startTimeLocal: "13:00", durationMinutes: 120 };
    const saturday = { weekday: 6, startTimeLocal: "11:00", durationMinutes: 120 };
    const thursday = { weekday: 4, startTimeLocal: "14:00", durationMinutes: 120 };
    assert.equal(line({ mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] }, sunday, "jubilee"), "⚠ Jubilee, not at weekends", "their own campus, which they left out of their weekends");
    assert.equal(line({ mainCampus: "university-park", weekdayCampuses: [], weekendCampuses: ["university-park"] }, saturday, "jubilee"), "⚠ Jubilee, not at weekends", "the group's campus, never theirs");
    assert.equal(line({ mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] }, thursday, "sutton-bonington"), "⚠ Jubilee, group at Sutton Bonington");
    assert.equal(line({ mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: ["jubilee"] }, sunday, "jubilee"), "Jubilee", "ticked for weekends: no mark");
    // Over the size.
    assert.equal(words.placesLeftWords(17, 15), "2 over");
    assert.equal(words.placesLeftWords(14, 15), "1 place left");
    assert.equal(words.partWords(60, 120), "1 hour of 2");
    assert.equal(words.partWords(30, 90), "30 minutes of 90 minutes");
  });

  test("somebody placed in a weekend group they cannot get to: the column's mark is the group's campus, not at weekends", async () => {
    reset(seed());
    assert.equal((await allocate("tess", [{ uid: "dee", groupId: G.sun }])).status, 200);
    const view = await boardOf("tess");
    assert.deepEqual(view.groups[G.sun].members.map((member) => [member.name, member.campus.text, member.campus.tone]), [["Dee Park", "⚠ Jubilee, not at weekends", "warn"]]);
    assert.ok(!JSON.stringify(view.groups[G.sun]).includes("group at"), "never their campus and the group's");
    assert.deepEqual(view.groups[G.sun].problems.map((problem) => problem.text), ["⚠ Dee Park can’t get there"]);
    assert.ok(view.foot.pills.some((pill) => pill.text === "2 can’t get to their group"));
    // A card in Not placed keeps the same words where they are true: their weekends leave out their main campus.
    assert.equal(choiceOf(view, "jubilee").cards.ada.campus, "Jubilee", "Ada ticked Jubilee for weekends");
  });

  test("with a campus chosen, a line names the people with no main campus on file, who are under All", async () => {
    reset(seed());
    world.db.poke("availability/hal", { mainCampus: null });
    world.db.poke("availability/cai", { mainCampus: null });
    const view = await boardOf("tess");
    for (const campus of ["jubilee", "university-park", "sutton-bonington"]) {
      const choice = choiceOf(view, campus);
      assert.equal(choice.noMainCampus, 2, campus);
      assert.ok(!choice.sections.some((section) => section.uids.includes("hal") || section.uids.includes("cai")), `${campus}: on no campus's list`);
    }
    assert.equal(choiceOf(view, "all").noMainCampus, 0);
    assert.ok(choiceOf(view, "all").sections[0].uids.includes("hal"), "under All");
    const say = (n) => Object.values(words.noMainCampusParts(n)).join("");
    assert.equal(say(2), "2 people haven’t said a main campus. They are under All.");
    assert.equal(say(1), "1 person hasn’t said a main campus. They are under All.");
    assert.equal(words.noMainCampusParts(1).all, "All");
    const drawn = await draw("tess", { search: { campus: "jubilee" } });
    assert.ok(drawn.text.includes("2 people haven’t said a main campus. They are under All ."), drawn.text);
    assert.match(drawn.html, /<button type="button" class="inlineLink"[^>]*>All<\/button>/, "All is the switch's own way there");
    assert.ok(!(await draw("tess")).text.includes("haven’t said a main campus"), "not under All");
  });

  test("the short cards at another campus, each with its problems, and Show all campuses' choice", async () => {
    reset(seed());
    const view = await boardOf("tess");
    const sb = choiceOf(view, "sutton-bonington");
    assert.deepEqual(sb.columns, [G.thu]);
    assert.deepEqual(sb.quiet, [G.mon, G.fri, G.sun]);
    assert.deepEqual(view.groups[G.mon].problems, [
      { text: "1 clash: Fay Wren", tone: "danger" },
      { text: "⚠ Eli Shaw can’t get there", tone: "warn" },
    ]);
    assert.deepEqual(view.groups[G.thu].problems, [{ text: "No room yet", tone: "warn" }]);
    assert.deepEqual(choiceOf(view, "all").quiet, [], "All shows every group as a column and no short cards");
    assert.deepEqual(choiceOf(view, "all").columns, [G.mon, G.thu, G.fri, G.sun]);
  });

  test("the foot counts every campus, and its sentence has only the clauses that hold", async () => {
    reset(seed());
    const view = await boardOf("tess", { choice: "university-park" });
    assert.deepEqual(view.foot.pills, [
      { text: "5 not placed", tone: "warn" },
      { text: "1 clash", tone: "danger" },
      { text: "Group Thu has no room", tone: "warn" },
      { text: "Group Thu is empty", tone: "warn" },
      { text: "Group Fri is empty", tone: "warn" },
      { text: "Group Sun is empty", tone: "warn" },
      { text: "1 can’t get to their group", tone: "warn" },
      { text: "3 groups with no facilitator", tone: "warn" },
    ]);
    assert.equal(view.foot.sentence, "This counts every campus. To send groups, place or hold back the 5, give Group Thu a room, and fill or remove Group Thu, Group Fri and Group Sun.");
    assert.equal(words.footSentence({ notPlaced: 6, noRoom: ["Group X"], empty: [] }), "This counts every campus. To send groups, place or hold back the 6 and give Group X a room.");
    assert.equal(words.footSentence({ notPlaced: 0, noRoom: [], empty: [] }), "This counts every campus.");
    assert.equal(words.noFacilitatorPill(1), "1 group with no facilitator");
    assert.equal(words.overPill("Group X", 15), "Group X is over 15");
  });

  test("an intake whose run has no groups: the Groups tab's empty card, and nobody can be placed", async () => {
    reset(seed());
    for (const id of Object.values(G)) world.db.seed(`courseGroups/${id}`, { ...world.db.read(`courseGroups/${id}`), archived: true });
    const view = await boardOf("tess");
    assert.equal(view.noGroups, true);
    assert.deepEqual(view.foot.pills.map((pill) => pill.text), ["7 not placed"], "Eli and Fay sit in a group that no longer meets: not placed");
    assert.equal(choiceOf(view, "all").cards.ada.status, null, "no group has a time, so no card says how many it can make");
    const drawn = await draw("tess");
    assert.ok(drawn.text.includes("This run has no groups yet. Add them on All groups."), drawn.text);
    assert.match(drawn.html, /href="[^"]*\/groups\/sessions"[^>]*>Go to All groups/);
  });

  test("drawn for the lead: the views row, the switch, Not placed, the columns, the foot; Board chosen and Week offered", async () => {
    reset(seed());
    const drawn = await draw("tess", { search: { campus: "jubilee" } });
    for (const words of [
      "Placing", "When people are free", "2 of 7 placed", "Board", "Week",
      "When people not placed are free", "Main campus is here", "More who can also get here",
      "Not placed", "People who can get to Jubilee.", "Can also get here", "Hal Rook can’t get here. They’re under Sutton Bonington.",
      "Group Mon", "Facilitator", "2 of 3", "1 place left", "At another campus", "Show all campuses", "Group Thu", "No room yet",
      "This counts every campus.",
    ]) {
      assert.ok(drawn.text.includes(words), `missing "${words}"`);
    }
    const elsewhere = await draw("tess", { search: { campus: "sutton-bonington" } });
    for (const words of ["1 clash: Fay Wren", "⚠ Eli Shaw can’t get there"]) assert.ok(elsewhere.text.includes(words), `missing "${words}"`);
    assert.match(drawn.html, /<button type="button" class="showAsChoice" aria-pressed="false"[^>]*>Week<\/button>/, "Week is offered, and not the one shown");
    assert.ok(drawn.text.includes("Press a free hour to start a group there."), "starting a group is offered from the week");
    // Suggest groups is in the foot beside Send groups (tests/intake-suggest-groups.test.mjs).
    assert.ok(drawn.text.includes("Suggest groups"), "Suggest groups, in the foot");
    // Send groups is in the foot: while something stops it, it names everybody holding a place (tests/intake-send-groups.test.mjs).
    assert.ok(drawn.text.includes("Send groups to 7 people"), "Send groups, in the foot");
    assert.ok(!drawn.text.includes("First choice"), "a ranking is never drawn here");
    const all = await draw("tess", { search: { campus: "anything" } });
    assert.ok(!all.text.includes("At another campus"), "an address that names no campus shows every campus");
  });
});

// ---------------------------------------------------------------------------
// 4. Picking somebody
// ---------------------------------------------------------------------------

describe("4. picking somebody", () => {
  test("lights the groups they can make, and the panel's facts: where they stand, confirmed, the best group", async () => {
    reset(seed());
    const view = await boardOf("tess");
    const lit = (uid) => view.groupOrder.filter((id) => view.people[uid].fits[id].lit);
    assert.deepEqual(lit("ben"), [G.mon, G.thu]);
    assert.deepEqual(lit("hal"), [G.thu], "part of a group lights it");
    assert.deepEqual(lit("dee"), [], "free at the time, and cannot get to the campus that day: folded");
    assert.equal(view.people.ben.best, G.thu, "Ben's main campus first");
    assert.equal(view.people.ada.best, G.mon);
    assert.equal(view.people.cai.best, null);
    assert.equal(view.people.ada.where, "Not placed");
    assert.equal(view.people.eli.where, "Group Mon");
    assert.equal(view.people.ada.confirmed, "Confirmed on Fri 15 Jan.");
    assert.equal(view.people.ben.confirmed, "Not confirmed since their place was offered.");
    assert.equal(view.people.ben.fits[G.thu].time.text, "All of it");
    assert.equal(view.people.hal.fits[G.thu].time.text, "1 hour of 2");
    assert.equal(words.placeInWords("Group Thu"), "Place in Group Thu");
    for (const [said, want] of [
      [words.HOLD_BACK, "Hold back for now"],
      [words.STOP_HOLDING_BACK, "Stop holding back"],
      [words.NOBODY_EMAILED_UNTIL_SENT, "Nobody is emailed until you send groups."],
      [words.FILLED_IS_FREE, "Filled is free, the outlines are the groups."],
      [words.WHEN_THEYRE_FREE, "When they’re free"],
      [words.MOVE_TO, "Move to"],
      [words.ASK_ELSEWHERE, "Ask if they can get elsewhere"],
      [words.emailsLinkWords("Cai Moss"), "Emails Cai Moss a link to the form"],
    ]) assert.equal(said, want);
  });

  test("the chart: each person's usual week, else what they sent, with the groups outlined; nothing written", async () => {
    reset(seed());
    world.db.seed(appPath("ada"), { ...world.db.read(appPath("ada")), sharedSnapshot: { availability: week({ 2: [["09:00", "21:00"]] }), mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] } });
    const before = everything();
    const { body } = await call("tess", R.weeks.GET, PARAMS);
    const chart = body.charts.ada;
    assert.ok(chart.days.find((day) => day.name === "Mon").free.length > 0, "Ada's usual week, not the week Ada sent");
    assert.equal(chart.days.find((day) => day.name === "Tue").free.length, 0);
    assert.deepEqual(chart.days.find((day) => day.name === "Mon").bars.map((bar) => [bar.letter, bar.fits]), [["Mon", true]]);
    assert.equal(body.charts.gus, undefined, "an offer not answered is not on the board");
    assert.equal(everything(), before, "reading the charts wrote nothing");
    // With no saved week, the week sent with the application.
    const fresh = seed();
    delete fresh["availability/ada"];
    fresh[appPath("ada")] = { ...fresh[appPath("ada")], sharedSnapshot: { availability: week({ 2: [["09:00", "21:00"]] }), mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] } };
    reset(fresh);
    const sent = (await call("tess", R.weeks.GET, PARAMS)).body.charts.ada;
    assert.ok(sent.days.find((day) => day.name === "Tue").free.length > 0);
    assert.equal(sent.days.find((day) => day.name === "Mon").free.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 5. The warnings
// ---------------------------------------------------------------------------

describe("5. the bars that ask before somebody is placed, and nothing written until Place anyway", () => {
  const barsOf = (view, uid, groupId) => modelLib.barsOfPlacing(view, uid, groupId).map((bar) => words.barSentence(bar));

  test("each bar's words: a campus they cannot get to on a weekday, at a weekend (in London), a group at its size, two groups at once", async () => {
    reset(seed());
    // Group Mon at its size: Eli and Fay in two places (Claudia, facilitating with no place, is not counted).
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 2 });
    const view = await boardOf("tess");
    assert.deepEqual(barsOf(view, "fay", G.thu), ["Fay Wren’s main campus is Jubilee. Group Thu is at Sutton Bonington. Nobody is emailed."]);
    assert.deepEqual(barsOf(view, "dee", G.sun), ["Dee Park hasn’t said they can get to Jubilee at weekends. Group Sun meets on Sundays. Nobody is emailed."]);
    assert.deepEqual(barsOf(view, "ada", G.mon), ["Group Mon already has 2, the group size for this course. Nobody is emailed."]);
    assert.deepEqual(barsOf(view, "ben", G.mon), [
      "Group Mon already has 2, the group size for this course. Nobody is emailed.",
      "Ben Holt also has a place on Alignment Research, and that group meets at the same time. Nobody is emailed.",
    ]);
    assert.deepEqual(barsOf(view, "ben", G.thu), [], "Ben's main campus, room in the group, no other group at that time");
    assert.deepEqual(barsOf(view, "eli", G.mon), [], "already there");
    // A Saturday group is a weekend's too: the London day the group is stored with.
    const saturday = modelLib.campusBarOf("Dee Park", { mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] }, { name: "Group Sat", session: { weekday: 6, startTimeLocal: "11:00", durationMinutes: 120 }, campus: "jubilee" });
    assert.equal(words.barSentence(saturday), "Dee Park hasn’t said they can get to Jubilee at weekends. Group Sat meets on Saturdays. Nobody is emailed.");
    assert.equal(words.leaveUnplacedWords(view.people.dee.firstName), "Leave Dee unplaced");
    assert.equal(words.PLACE_ANYWAY, "Place anyway");
    assert.equal(words.NOT_PLACED_YET, "Not placed yet");
  });

  test("a campus they said they can also get to is never a bar: the column's quiet note", async () => {
    const fresh = seed();
    fresh[`courseGroups/${G.mon}`] = { ...fresh[`courseGroups/${G.mon}`], capacity: 10 };
    delete fresh[`courseEnrolments/${RUN_TWO}__ben`];
    reset(fresh);
    const view = await boardOf("tess");
    assert.deepEqual(barsOf(view, "ben", G.mon), []);
    assert.equal(view.people.ben.fits[G.mon].campusBar, null);
    assert.equal(view.people.ben.twoGroupsBar, null, "no other place, no bar");
  });

  test("the two groups' bar asks only when the other group meets at the same time, read by id", async () => {
    const fresh = seed();
    fresh[`courseGroups/${OTHER_GROUP}`] = { ...fresh[`courseGroups/${OTHER_GROUP}`], session: slot(2, "11:00", "Room 9") };
    reset(fresh);
    const view = await boardOf("tess");
    assert.equal(view.people.ben.fits[G.mon].twoGroups, false, "the other group meets on Tuesdays");
    assert.equal(view.people.ben.twoGroupsBar, null);
    // A seat that has left the other course, or a group archived there, is no other group.
    const left = seed();
    left[`courseEnrolments/${RUN_TWO}__ben`] = { ...left[`courseEnrolments/${RUN_TWO}__ben`], status: "withdrawn" };
    reset(left);
    assert.equal((await boardOf("tess")).people.ben.twoGroupsBar, null);
    assert.equal(modelLib.meetAtOnce({ weekday: 1, startTimeLocal: "10:00", durationMinutes: 120 }, { weekday: 1, startTimeLocal: "11:30", durationMinutes: 60 }), true);
    assert.equal(modelLib.meetAtOnce({ weekday: 1, startTimeLocal: "10:00", durationMinutes: 120 }, { weekday: 1, startTimeLocal: "12:00", durationMinutes: 60 }), false, "one ends as the other starts");
  });

  test("Place anyway places through the run's own route, into a group at its size and one they cannot get to; nobody is emailed", async () => {
    reset(seed());
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 2 });
    const placed = await allocate("tess", [{ uid: "ada", groupId: G.mon }]);
    assert.deepEqual([placed.status, placed.body.placed, placed.body.rejected], [200, 1, []]);
    const moved = await allocate("tess", [{ uid: "fay", groupId: G.thu }]);
    assert.deepEqual([moved.status, moved.body.placed], [200, 1]);
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__fay`).groupId, G.thu);
    assert.equal(world.mail.length, 0);
    const view = await boardOf("tess");
    assert.equal(view.groups[G.mon].countLine, "2 of 2", "Eli and Ada; Claudia facilitates it holding no place, and is not counted");
    assert.equal(view.placedLine, "3 of 7 placed");
    assert.deepEqual(view.groups[G.thu].members.map((member) => [member.name, member.campus.text]), [["Fay Wren", "⚠ Jubilee, group at Sutton Bonington"]]);
    assert.ok(view.foot.pills.some((pill) => pill.text === "2 can’t get to their group"));
  });
});

// ---------------------------------------------------------------------------
// 6. The allocate route: size never refuses on an intake's run
// ---------------------------------------------------------------------------

describe("6. a group's places are never a wall on an intake's run, and still one on a combined form's", () => {
  test("an intake's run places somebody into a group over its places, and counts them", async () => {
    reset(seed());
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 2, memberCount: 2 });
    const answer = await allocate("zach", [{ uid: "ada", groupId: G.mon }, { uid: "ben", groupId: G.mon }]);
    assert.deepEqual([answer.status, answer.body.placed, answer.body.rejected], [200, 2, []]);
    assert.equal(world.db.read(`courseGroups/${G.mon}`).memberCount, 4);
    const view = await boardOf("tess");
    // Eli, Fay, Ada and Ben hold places in it; Claudia, facilitating it with no place, is not counted.
    assert.deepEqual([view.groups[G.mon].countLine, view.groups[G.mon].left, view.groups[G.mon].over], ["4 of 2", "2 over", true]);
    assert.ok(view.foot.pills.some((pill) => pill.text === "Group Mon is over 2"));
    // Over its size, the bar names both true numbers.
    assert.equal(words.barSentence(view.groups[G.mon].sizeBar), "Group Mon already has 4, over its size of 2. Nobody is emailed.");
    assert.equal(words.barSentence(words.sizeBar("Group X", 15, 15)), "Group X already has 15, the group size for this course. Nobody is emailed.", "at the size exactly, the approved sentence");
  });

  test("so does a move together, and the intake's lead may do it", async () => {
    reset(seed());
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 1 });
    const answer = await call("tess", R.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "ben", groupId: G.thu }, { uid: "hal", groupId: G.thu }], together: true }, course: true });
    assert.deepEqual([answer.status, answer.body.placed], [200, 2], JSON.stringify(answer.body));
  });

  test("a combined form's run still refuses at its capacity, as it always has", async () => {
    reset(seed());
    world.db.seed(`courseApplications/${RUN.agi}__amara`, { ...row("amara", RUN.agi), fromForm: { roundId: ROUND, programmeId: AGI } });
    world.db.poke(`courseGroups/agi-autumn-2026-monday__grp00001`, { capacity: 1, memberCount: 1 });
    const answer = await allocate("zach", [{ uid: "amara", groupId: "agi-autumn-2026-monday__grp00001" }], { runId: RUN.agi });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(answer.body.rejected, [{ uid: "amara", reason: "group-full" }]);
    assert.equal(world.db.read(`courseEnrolments/${RUN.agi}__amara`), undefined, "nobody placed");
    const intakeRun = await loadTs(join("lib", "applications", "intakes", "placing", "intakeRun.ts"));
    assert.equal(await intakeRun.runNamedByIntake(world.db, RUN.agi), false);
    assert.equal(await intakeRun.runNamedByIntake(world.db, SPRING), true);
    assert.equal(await intakeRun.runNamedByIntake(world.db, RUN.other), false, "a run nobody names");
  });

  /** Wed 17 Feb 2027 at noon: Group Mon met on Monday 15 February, week 1. */
  const AFTER_WEEK_ONE = new Date("2027-02-17T12:00:00Z");
  /** Tue 27 Oct 2026 at noon: Autumn's Monday group met the evening before, week 1. */
  const AFTER_AUTUMN_WEEK_ONE = new Date("2026-10-27T12:00:00Z");
  const AUTUMN = { monday: "agi-autumn-2026-monday__grp00001", thursday: "agi-autumn-2026-thursday__grp00002" };

  test("a told seat moved once its group has met, into a group at its places, is placed on an intake's run", async () => {
    mock.timers.enable({ apis: ["Date"], now: AFTER_WEEK_ONE });
    try {
      reset(seed());
      // Eli was told Group Mon, which has met; Group Thu has Hal in its one place.
      world.db.poke(`courseEnrolments/${SPRING}__eli`, { allocatedEmailAt: new Date("2027-02-03T10:00:00Z") });
      world.db.seed(`courseEnrolments/${SPRING}__hal`, seat("hal", G.thu));
      world.db.poke(`courseGroups/${G.thu}`, { capacity: 1, memberCount: 1 });
      assert.equal((await boardOf("tess")).people.eli.told, true, "the board knows Eli was told, so a move asks the mid-term question first");
      const shown = await call("tess", R.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "eli", groupId: G.thu }], preview: true }, course: true });
      assert.equal(shown.body.preview[0].fromWeek, 2, "a move made mid-term, from week 2");
      const moved = await allocate("tess", [{ uid: "eli", groupId: G.thu, fromWeek: 2 }]);
      assert.deepEqual([moved.status, moved.body.placed, moved.body.rejected], [200, 1, []], JSON.stringify(moved.body));
      const eli = world.db.read(`courseEnrolments/${SPRING}__eli`);
      assert.equal(eli.groupId, G.thu);
      assert.deepEqual(eli.groupsByWeek, [{ groupId: G.mon, fromWeek: 1 }, { groupId: G.thu, fromWeek: 2 }], "the week met stays with Group Mon");
      assert.equal(world.db.read(`courseGroups/${G.thu}`).memberCount, 2, "over its places, as the board warns and never blocks");
    } finally {
      mock.timers.reset();
    }
  });

  test("the same move on a combined form's run is refused at its capacity, as it always has been", async () => {
    mock.timers.enable({ apis: ["Date"], now: AFTER_AUTUMN_WEEK_ONE });
    try {
      reset(seed());
      world.db.seed(`courseApplications/${RUN.agi}__amara`, { ...row("amara", RUN.agi), fromForm: { roundId: ROUND, programmeId: AGI } });
      world.db.seed(`courseEnrolments/${RUN.agi}__amara`, { ...seat("amara", AUTUMN.monday, RUN.agi), allocatedEmailAt: new Date("2026-10-20T10:00:00Z") });
      world.db.poke(`courseGroups/${AUTUMN.monday}`, { memberCount: 1 });
      world.db.poke(`courseGroups/${AUTUMN.thursday}`, { capacity: 1, memberCount: 1 });
      const before = everything();
      const refused = await allocate("zach", [{ uid: "amara", groupId: AUTUMN.thursday }], { runId: RUN.agi });
      assert.deepEqual([refused.status, refused.body.placed, refused.body.rejected], [200, 0, [{ uid: "amara", reason: "group-full" }]], JSON.stringify(refused.body));
      assert.equal(everything(), before, "nothing written");
    } finally {
      mock.timers.reset();
    }
  });

  test("the group size: the group's own places, else the intake's, else 15", () => {
    assert.equal(sizeLib.groupSizeOf({ capacity: 9 }, 12), 9);
    assert.equal(sizeLib.groupSizeOf({ capacity: null }, 12), 12);
    assert.equal(sizeLib.groupSizeOf({ capacity: null }, null), 15);
    assert.equal(sizeLib.DEFAULT_GROUP_SIZE, 15);
  });
});

// ---------------------------------------------------------------------------
// 7. Holding back
// ---------------------------------------------------------------------------

describe("7. holding somebody back", () => {
  const heldOf = () => world.db.read(settingsPath(INTAKE)).heldBack ?? {};

  test("written by the lead, read by the board: the card, the line, the foot; nobody emailed", async () => {
    reset(seed());
    const answer = await hold("tess", { uid: "ada", held: true });
    assert.deepEqual([answer.status, answer.body], [200, { ok: true, held: true }]);
    assert.deepEqual(Object.keys(heldOf()), ["ada"]);
    assert.equal(heldOf().ada.byUid, "tess");
    const view = await boardOf("tess");
    assert.equal(view.people.ada.heldBack, true);
    assert.equal(view.people.ada.where, "Held back");
    assert.deepEqual(choiceOf(view, "all").cards.ada.status, { text: "Held back", tone: "quiet" });
    assert.equal(choiceOf(view, "all").sections[0].uids.at(-1), "ada", "held back, still in Not placed, last");
    assert.equal(view.heldBackLine, "Held back people get no email.");
    assert.equal(view.foot.pills[0].text, "4 not placed");
    assert.match(view.foot.sentence, /place or hold back the 4,/);
    assert.equal(world.mail.length, 0);
  });

  test("ended by Stop holding back, and by placing them; a hold on somebody in a group counts for nothing", async () => {
    reset(seed());
    assert.equal((await hold("zach", { uid: "ada", held: true })).status, 200);
    assert.deepEqual((await hold("tess", { uid: "ada", held: false })).body, { ok: true, held: false });
    assert.deepEqual(heldOf(), {});
    assert.equal((await hold("tess", { uid: "ada", held: true })).status, 200);
    assert.equal((await hold("zach", { uid: "ben", held: true })).status, 200);
    // Placing them through the run's own route ends the hold, in the same write as the seat; anybody else's hold stays.
    world.db.beforeCommit = () => assert.ok(heldOf().ada, "not before the seat's own write");
    assert.equal((await allocate("tess", [{ uid: "ada", groupId: G.mon }])).status, 200);
    assert.deepEqual(Object.keys(heldOf()), ["ben"]);
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__ada`).groupId, G.mon);
    let view = await boardOf("tess");
    assert.equal(view.people.ada.heldBack, false, "a hold on somebody in a group counts for nothing");
    assert.equal(view.people.ada.where, "Group Mon");
    // So it can never come back: out of the group again, they are not held back.
    assert.equal((await allocate("tess", [{ uid: "ada", groupId: null }])).status, 200);
    view = await boardOf("tess");
    assert.deepEqual([view.people.ada.heldBack, view.people.ada.where], [false, "Not placed"]);
    // On a combined form's run, nothing of any intake's holds is written.
    world.db.seed(`courseApplications/${RUN.agi}__amara`, { ...row("amara", RUN.agi), fromForm: { roundId: ROUND, programmeId: AGI } });
    assert.equal((await allocate("zach", [{ uid: "amara", groupId: "agi-autumn-2026-monday__grp00001" }], { runId: RUN.agi })).status, 200);
    assert.deepEqual(Object.keys(heldOf()), ["ben"]);
  });

  test("a hold on somebody named a facilitator of a group that still meets counts for nothing, whatever their seat says", async () => {
    reset(seed());
    assert.equal((await hold("tess", { uid: "ada", held: true })).status, 200);
    // Named Group Thu's facilitator with no seat in it (a facilitator's row, or none): the hold stays stored, and reads as none.
    world.db.poke(`courseGroups/${G.thu}`, { facilitatorUids: ["ada"] });
    let view = await boardOf("tess");
    assert.ok(heldOf().ada, "still stored");
    assert.deepEqual([view.people.ada.heldBack, view.heldBackLine], [false, null]);
    assert.equal(choiceOf(view, "all").cards.ada.status.text, "Can make 1 of 4 groups", "not \"Held back\"");
    // Seated in it as an appointment seats somebody who holds a place: the same.
    world.db.seed(`courseEnrolments/${SPRING}__ada`, seat("ada", G.thu));
    view = await boardOf("tess");
    assert.deepEqual([view.people.ada.heldBack, view.people.ada.where], [false, "Group Thu"]);
    // A group that no longer meets puts nobody in a group: the stored hold counts again.
    world.db.poke(`courseGroups/${G.thu}`, { archived: true });
    view = await boardOf("tess");
    assert.deepEqual([view.people.ada.heldBack, view.people.ada.where], [true, "Held back"]);
    // The one rule, as a table.
    const holds = new Set(["x"]);
    assert.deepEqual([modelLib.heldNow(holds, "x", false), modelLib.heldNow(holds, "x", true), modelLib.heldNow(holds, "y", false)], [true, false, false]);
  });

  test("refused for somebody in a group, somebody not holding a place, a body that does not say, and past fifty", async () => {
    reset(seed());
    const before = everything();
    assert.deepEqual([(await hold("tess", { uid: "eli", held: true })).status, (await hold("tess", { uid: "eli", held: true })).body.error], [409, words.HOLD_REFUSAL.placed]);
    assert.deepEqual((await hold("tess", { uid: "gus", held: true })).body.error, words.HOLD_REFUSAL.notHolding, "an offer not answered");
    assert.equal((await hold("tess", { uid: "ada" })).status, 400);
    assert.equal((await hold("tess", { uid: "a.b", held: true })).status, 400);
    assert.equal(everything(), before);
    const full = Object.fromEntries(Array.from({ length: heldLib.HELD_BACK_MOST }, (_, at) => [`someone${at}`, { byUid: "tess", at: t(1) }]));
    world.db.poke(settingsPath(INTAKE), { heldBack: full });
    const refused = await hold("tess", { uid: "ada", held: true });
    assert.deepEqual([refused.status, refused.body.error], [409, "At most 50 people can be held back at once."]);
  });

  test("taken out with an account: their key goes, and a hold they made names nobody", async () => {
    reset(seed());
    assert.equal((await hold("tess", { uid: "ada", held: true })).status, 200);
    assert.equal((await hold("zach", { uid: "ben", held: true })).status, 200);
    assert.equal(await accountDeletion.clearIntakeHeldBack(world.db, "ada"), 1);
    assert.deepEqual(Object.keys(heldOf()), ["ben"]);
    assert.equal(await accountDeletion.clearIntakeHeldBack(world.db, "zach"), 1);
    assert.equal(heldOf().ben.byUid, null, "the hold stays, with nobody named");
    assert.equal(await accountDeletion.clearIntakeHeldBack(world.db, "nobody"), 0);
    assert.deepEqual([...heldLib.heldBackOf({ ok: { byUid: "x" }, "a.b": { byUid: "y" }, bad: "nope" }).keys()], ["ok"], "a stored key that could not be a uid is read as nobody");
  });
});

// ---------------------------------------------------------------------------
// 8. Ask if they can get elsewhere
// ---------------------------------------------------------------------------

describe("8. Ask if they can get elsewhere", () => {
  const ask = (who, uid, options = {}) => call(who, R.ask.POST, PARAMS, { body: { uid }, ...options });
  const claimPath = (uid) => `courseNudges/freeelsewhere__${SPRING}__${uid}`;

  test("the email's words, exactly", () => {
    const email = elsewhereEmailLib.elsewhereEmail({ firstName: "Cai", campus: "University Park", link: "https://naisi.invalid/x" });
    assert.equal(email.subject, "Can you get to another campus?");
    assert.deepEqual(email.paragraphs, [
      "Hi Cai, there aren’t enough people at University Park at the times you’re free to make a group there. Could you get to another campus? Free buses run between campuses on weekdays. Please open the form and tick any you could reach.",
    ]);
    assert.deepEqual(email.button, { label: "Tell us where I can get to", href: "https://naisi.invalid/x" });
    assert.deepEqual(email.signOff, { name: "NAISI", role: "" });
    assert.equal(elsewhereEmailLib.elsewhereEmail({ firstName: "", campus: "Jubilee", link: "" }).paragraphs[0].startsWith("Hi there, "), true);
  });

  test("refused until the email is tested; the test goes to the caller alone and is recorded", async () => {
    reset(seed());
    const before = everything();
    const first = await ask("tess", "cai");
    assert.deepEqual([first.status, first.body.error], [409, words.ELSEWHERE_REFUSAL.testFirst]);
    assert.equal(first.body.error, "Send yourself the “Can you get to another campus?” test first. Each kind of email needs one test to yourself per intake.");
    assert.equal(everything(), before);
    assert.equal((await boardOf("tess")).askElsewhereTested, false);
    const tested = await call("tess", R.askTest.POST, PARAMS);
    assert.equal(tested.status, 200, JSON.stringify(tested.body));
    assert.equal(world.mail.length, 1);
    assert.equal(world.mail[0].to, CAST.tess.email);
    assert.match(world.mail[0].subject, /Can you get to another campus\?$/);
    assert.notEqual(world.mail[0].subject, "Can you get to another campus?", "the test's subject is marked");
    assert.equal(world.db.read(settingsPath(INTAKE)).emailTests["free-elsewhere"].wording, elsewhereTestLib.elsewhereFingerprint());
    assert.equal((await boardOf("tess")).askElsewhereTested, true);
  });

  test("emails the one person, once, with a link to their own confirm page; two presses at once email them once", async () => {
    reset(seed());
    markTested();
    const [a, b] = await Promise.all([ask("tess", "cai"), ask("zach", "cai")]);
    const statuses = [a.status, b.status].sort();
    assert.deepEqual(statuses, [200, 409], JSON.stringify([a.body, b.body]));
    const sent = [a, b].find((each) => each.status === 200);
    assert.deepEqual(sent.body, { sent: 1, held: 0, suppressed: 0, failed: 0 });
    assert.equal(world.mail.length, 1);
    assert.equal(world.mail[0].to, "cai@example.com");
    assert.equal(world.mail[0].subject, "Can you get to another campus?");
    assert.equal(world.mail[0].kind, "application");
    const claim = world.db.read(claimPath("cai"));
    assert.deepEqual([claim.kind, claim.uid, claim.runId, claim.count], ["campus-elsewhere-ask", "cai", SPRING, 1]);
    // Once today already.
    const again = await ask("tess", "cai");
    assert.deepEqual([again.status, again.body.error], [409, "1 asked already today."]);
    assert.equal(world.mail.length, 1);
  });

  test("refused for anybody it does not hold for: somebody a group fits, somebody in a group, an offer not answered", async () => {
    reset(seed());
    markTested();
    const before = everything();
    for (const uid of ["ada", "ben", "eli", "gus", "nobody"]) {
      const answer = await ask("tess", uid);
      assert.deepEqual([answer.status, answer.body.error], [409, words.ELSEWHERE_REFUSAL.doesNotHold], uid);
    }
    assert.equal((await ask("tess", "a.b")).status, 400);
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("an address we cannot email is refused and lets nothing be claimed; a send that did not go gives its claim back", async () => {
    reset(seed());
    markTested();
    world.db.poke("users/cai", { email: "" });
    const none = await ask("tess", "cai");
    assert.deepEqual([none.status, none.body.error], [409, "1 with no address we can email."]);
    assert.equal(world.db.read(claimPath("cai")), undefined);
    reset(seed());
    markTested();
    world.mailFate = () => "held";
    const held = await ask("tess", "cai");
    assert.deepEqual([held.status, held.body], [200, { sent: 0, held: 1, suppressed: 0, failed: 0 }]);
    assert.equal(world.db.read(claimPath("cai")).count, 0, "an email that did not go counts against no cap");
  });

  test("the claims go with the person's account", async () => {
    reset(seed());
    markTested();
    assert.equal((await ask("tess", "cai")).status, 200);
    assert.ok(world.db.read(claimPath("cai")));
    await accountDeletion.deleteCourseHandReminders(world.db, "cai");
    assert.equal(world.db.read(claimPath("cai")), undefined);
  });

  test("the staff account that pressed is taken off the claim, which stays with the person asked", async () => {
    reset(seed());
    markTested();
    // An admin presses here: the route's rate limit is per presser, and the lead has pressed often in this suite.
    assert.equal((await ask("zach", "cai")).status, 200);
    assert.deepEqual([world.db.read(claimPath("cai")).claimedByUid, world.db.read(claimPath("cai")).byUid], ["zach", "zach"]);
    assert.equal(await accountDeletion.unnameIntakeAsks(world.db, "zach"), 1);
    const kept = world.db.read(claimPath("cai"));
    assert.deepEqual([kept.claimedByUid, kept.byUid, kept.uid, kept.count], [null, null, "cai", 1], "nobody named; the caps still hold");
    assert.equal(await accountDeletion.unnameIntakeAsks(world.db, "zach"), 0);
  });
});

// ---------------------------------------------------------------------------
// 9. The warnings, asked again at the press
// ---------------------------------------------------------------------------

describe("9. the route asks the warnings again at the press, from what is stored then", () => {
  const press = (who, placement, seen, options = {}) =>
    call(who, R.allocate.POST, { runId: SPRING }, { body: { placements: [placement], warningsSeen: seen }, course: true, ...options });
  const kindsOf = (answer) => (answer.body.warnings ?? []).map((warning) => warning.kind);

  test("two staff placing into the last place of a group at once: one is placed, the other asked, then placed on yes", async () => {
    reset(seed());
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 1 });
    const [a, b] = await Promise.all([press("tess", { uid: "ben", groupId: G.thu }, []), press("zach", { uid: "hal", groupId: G.thu }, [])]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409], JSON.stringify([a.body, b.body]));
    const asked = a.status === 409 ? { answer: a, who: "tess", uid: "ben" } : { answer: b, who: "zach", uid: "hal" };
    assert.deepEqual(kindsOf(asked.answer), ["size"]);
    assert.equal(asked.answer.body.error, "Group Thu already has 1, the group size for this course. Nobody is emailed.");
    assert.deepEqual(asked.answer.body.warnings, [{ kind: "size", words: { lead: "Group Thu already has 1, the group size for this course.", rest: "Nobody is emailed." } }]);
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__${asked.uid}`), undefined, "nothing written for the one asked");
    const yes = await press(asked.who, { uid: asked.uid, groupId: G.thu }, ["size"]);
    assert.deepEqual([yes.status, yes.body.placed, yes.body.rejected], [200, 1, []]);
    assert.equal(world.db.read(`courseGroups/${G.thu}`).memberCount, 2);
    assert.equal(world.mail.length, 0);
  });

  test("a change between the asking and the write is found inside the write's own transaction, and asked about", async () => {
    reset(seed());
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 1 });
    // Somebody else seats Hal in the last place just as Ben's press is written.
    world.db.beforeCommit = () => {
      world.db.seed(`courseEnrolments/${SPRING}__hal`, seat("hal", G.thu));
      world.db.poke(`courseGroups/${G.thu}`, { memberCount: 1 });
    };
    const asked = await press("tess", { uid: "ben", groupId: G.thu }, []);
    assert.deepEqual([asked.status, kindsOf(asked)], [409, ["size"]], JSON.stringify(asked.body));
    assert.equal(world.db.read(`courseEnrolments/${SPRING}__ben`), undefined, "nothing written");
    assert.equal(world.db.read(`courseGroups/${G.thu}`).memberCount, 1);
  });

  test("a change before a move made mid-term is written is found inside that move's own transaction, and asked about", async () => {
    mock.timers.enable({ apis: ["Date"], now: new Date("2027-02-17T12:00:00Z") });
    try {
      reset(seed());
      world.db.poke(`courseEnrolments/${SPRING}__eli`, { allocatedEmailAt: new Date("2027-02-03T10:00:00Z") });
      world.db.poke(`courseGroups/${G.thu}`, { capacity: 1 });
      // The chunk's transaction commits first and writes nothing for a move made mid-term; Hal is seated just before the move's own.
      world.db.beforeCommit = () => {
        world.db.beforeCommit = () => {
          world.db.seed(`courseEnrolments/${SPRING}__hal`, seat("hal", G.thu));
          world.db.poke(`courseGroups/${G.thu}`, { memberCount: 1 });
        };
      };
      const asked = await press("tess", { uid: "eli", groupId: G.thu, fromWeek: 2 }, []);
      assert.deepEqual([asked.status, kindsOf(asked)], [409, ["size"]], JSON.stringify(asked.body));
      assert.equal(world.db.read(`courseEnrolments/${SPRING}__eli`).groupId, G.mon, "nothing written");
      const yes = await press("tess", { uid: "eli", groupId: G.thu, fromWeek: 2 }, ["size"]);
      assert.deepEqual([yes.status, yes.body.placed, yes.body.rejected], [200, 1, []], JSON.stringify(yes.body));
      assert.equal(world.db.read(`courseEnrolments/${SPRING}__eli`).groupId, G.thu);
    } finally {
      mock.timers.reset();
    }
  });

  test("a person who changed their campuses after the board was drawn is asked about, and placed on yes", async () => {
    reset(seed());
    const drawn = await boardOf("tess");
    assert.deepEqual(modelLib.warningsOfPlacing(drawn, "ben", G.thu), [], "the board as drawn asks nothing");
    world.db.poke("availability/ben", { mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] });
    const before = everything();
    const asked = await press("tess", { uid: "ben", groupId: G.thu }, []);
    assert.deepEqual([asked.status, kindsOf(asked)], [409, ["campus"]]);
    assert.equal(asked.body.error, "Ben Holt’s main campus is Jubilee. Group Thu is at Sutton Bonington. Nobody is emailed.");
    assert.equal(everything(), before, "nothing written");
    const yes = await press("tess", { uid: "ben", groupId: G.thu }, ["campus"]);
    assert.deepEqual([yes.status, yes.body.placed], [200, 1]);
  });

  test("a second group at the same time, made on the term's other course since the board was drawn, is asked about", async () => {
    reset(seed());
    assert.equal((await boardOf("tess")).people.hal.twoGroupsBar, null, "the board as drawn: no other place");
    const other = "alignment-spring-thu__grp00062";
    world.db.seed(`courseGroups/${other}`, groupDoc({ runId: RUN_TWO, courseId: "alignment-research__c0urse04", name: "Other Thu", session: slot(4, "15:00", "Room 8"), campus: "sutton-bonington", facilitatorUids: [] }));
    world.db.seed(`courseEnrolments/${RUN_TWO}__hal`, seat("hal", other, RUN_TWO));
    const asked = await press("zach", { uid: "hal", groupId: G.thu }, []);
    assert.deepEqual([asked.status, kindsOf(asked)], [409, ["two-groups"]]);
    assert.equal(asked.body.error, "Hal Rook also has a place on Alignment Research, and that group meets at the same time. Nobody is emailed.");
    assert.ok(!JSON.stringify(asked.body).includes("Other Thu"), "nothing of the other group but that it meets at the same time");
    const yes = await press("zach", { uid: "hal", groupId: G.thu }, ["two-groups"]);
    assert.deepEqual([yes.status, yes.body.placed], [200, 1]);
  });

  test("every warning that applies, named, places; a warning named that no longer applies places too", async () => {
    reset(seed());
    // Group Mon at its size: Eli and Fay in its two places.
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 2 });
    // Fay into Group Thu: a campus Fay cannot get to on a weekday. Ben into Group Mon: at its size, and at the time of Ben's other group.
    assert.deepEqual(kindsOf(await press("tess", { uid: "ben", groupId: G.mon }, [])), ["size", "two-groups"]);
    assert.deepEqual(kindsOf(await press("tess", { uid: "ben", groupId: G.mon }, ["size"])), ["two-groups"], "only the warning not yet seen is asked");
    const ben = await press("tess", { uid: "ben", groupId: G.mon }, ["two-groups", "size"]);
    assert.deepEqual([ben.status, ben.body.placed], [200, 1]);
    world.db.poke(`courseGroups/${G.thu}`, { capacity: 10 });
    const fay = await press("tess", { uid: "fay", groupId: G.thu }, ["campus", "size", "two-groups"]);
    assert.deepEqual([fay.status, fay.body.placed, fay.body.rejected], [200, 1, []], "size and two groups no longer apply: placed");
  });

  test("a press with no list is answered exactly as always: placed, with nothing asked", async () => {
    reset(seed());
    world.db.poke(`courseGroups/${G.mon}`, { capacity: 2 });
    assert.deepEqual((await allocate("tess", [{ uid: "fay", groupId: G.thu }])).body, { ok: true, placed: 1, rejected: [] }, "a campus Fay cannot get to");
    assert.deepEqual((await allocate("tess", [{ uid: "ada", groupId: G.mon }])).body, { ok: true, placed: 1, rejected: [] }, "a group at its size");
  });

  test("a list that is not one, with more than one placement, or with a preview is refused before anything is read", async () => {
    reset(seed());
    const before = everything();
    for (const body of [
      { placements: [{ uid: "ben", groupId: G.thu }], warningsSeen: ["nope"] },
      { placements: [{ uid: "ben", groupId: G.thu }], warningsSeen: "size" },
      { placements: [{ uid: "ben", groupId: G.thu }, { uid: "hal", groupId: G.thu }], warningsSeen: [] },
      { placements: [{ uid: "ben", groupId: G.thu }], warningsSeen: [], preview: true },
    ]) {
      const answer = await call("tess", R.allocate.POST, { runId: SPRING }, { body, course: true });
      assert.equal(answer.status, 400, JSON.stringify(body));
    }
    assert.equal(everything(), before);
  });

  test("every refusal of who may place is as it was, with a list or without; the track lead is asked nothing", async () => {
    reset(seed());
    const before = everything();
    for (const who of ["lloyd", "nadia", "claudia", "ada", "nobody", null]) {
      const without = await call(who, R.allocate.POST, { runId: SPRING }, { body: { placements: [{ uid: "ben", groupId: G.thu }] }, course: true });
      const withList = await press(who, { uid: "ben", groupId: G.thu }, []);
      assert.deepEqual([withList.status, withList.body], [without.status, without.body], String(who));
      assert.ok(withList.status === 401 || withList.status === 403, `${who}: ${withList.status}`);
    }
    assert.equal((await press("tess", { uid: "ben", groupId: G.thu }, [], { viewAs: true })).status, 403, "a view-as session");
    // The run's track lead may place on the run, but not a row the intake's form wrote, and reads nobody's week: answered as always.
    const yusuf = await press("yusuf", { uid: "ada", groupId: G.mon }, []);
    assert.deepEqual([yusuf.status, yusuf.body], [200, { ok: true, placed: 0, rejected: [{ uid: "ada", reason: "not-accepted" }] }]);
    assert.equal(everything(), before);
  });
});
