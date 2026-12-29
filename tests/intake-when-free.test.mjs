/**
 * WHEN THE PEOPLE ON AN INTAKE ARE FREE, FOR STAFF (run via `npm test`).
 *
 * The one staff reader of the weeks and campuses of the people holding a
 * place on an intake, what it counts, the sideways week, the Groups tab's
 * "When people are free", and "Ask N people", run for real against an
 * in-memory world of Spring 2027's AGI Strategy intake. Held here:
 *
 * 1. WHO READS: an admin and the intake's lead, and nobody else (a reviewer
 *    is told the tab is not theirs; the lead of the term's other intake, a
 *    facilitator of one of the run's groups, the run's track lead, a member,
 *    signed out and a view-as session are told nothing), and a combined
 *    form's programme is not an intake.
 * 2. WHAT IS READ: the people holding a place for placing, each with the
 *    usual week (else the week they sent, else nothing), the campuses, and
 *    whether their week is confirmed for this place (never with no time
 *    marked); the run's groups; the facilitators' weeks.
 * 3. WHAT LEAVES: the view is counts and words, field by field.
 * 4. THE COUNTS, as tables: hours, groups, the best time, "Can make", where
 *    else, "Worth knowing" and "No group possible at their campus" each way.
 * 5. THE PAGE AND THE VIEWS ROW, for an intake and for a combined form.
 * 6. "ASK N PEOPLE": the day (the person's own page's, else the run's), the
 *    test, the count, who is left out and why (told, capped, no address we
 *    can email, an offer not answered), the screen after a press, two
 *    presses at once, the caps, the email's words, the link that records
 *    nothing, the deletion.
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
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
globalThis.__whenFreeReact = { h: createElement };
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
/** Every stylesheet any file under `src` imports, by the specifier it is imported by. */
const STYLESHEETS = new Set();
for (const file of walkSource(SRC)) {
  for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) STYLESHEETS.add(specifier);
}
/** The Admin SDK's sentinels, with the `FieldPath` the account deletion's sweeps ask for. */
const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp { static now() { return new Date(); } static fromDate(date) { return date; } static fromMillis(ms) { return new Date(ms); } }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const made = makeWorld("__intakeWhenFree", [
  ["firebase-admin/firestore", FIRESTORE],
  ...[...STYLESHEETS].map((path) => [path, CLASS_NAMES]),
  ["next/link", "export default ({ href, className, children, ...rest }) => globalThis.__whenFreeReact.h('a', { href, className, 'aria-current': rest['aria-current'] }, children);"],
  [
    "next/navigation",
    "export const useRouter = () => ({ refresh() {}, push() {}, replace() {} });\n" +
      "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { redirectTo: to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export const usePathname = () => '/';\nexport const useSearchParams = () => new URLSearchParams();",
  ],
]);
const { world, reset, loadTs, call, everything, formRoute } = made;

/**
 * THE PAGE'S OWN PRESS, run without a browser: the staff view's client part loaded a second time, through its own
 * loader, with React's hooks stood in for by a few lines that keep each `useState` in order between draws. A draw
 * is the component called as a function, which hands back its tree of elements; a press is the handler on the
 * element, called as the browser would. Nothing is mounted, so no effect runs (the page has none that the press needs).
 */
const HOOKS = "const H = (globalThis.__whenFreeHooks ??= { state: [], at: 0, refreshed: 0 });\n" +
  "export const Fragment = Symbol.for('react.fragment');\n" +
  "export function createElement(type, props, ...children) { return { type, props: { ...(props ?? {}), children: children.length <= 1 ? children[0] : children } }; }\n" +
  "export function useState(first) { const at = H.at++; if (!(at in H.state)) H.state[at] = typeof first === 'function' ? first() : first;\n" +
  "  return [H.state[at], (next) => { H.state[at] = typeof next === 'function' ? next(H.state[at]) : next; }]; }\n" +
  "export const useMemo = (make) => make();\nexport const useCallback = (fn) => fn;\nexport const useRef = (first) => ({ current: first ?? null });\n" +
  "export const useEffect = () => {};\nexport const useLayoutEffect = () => {};\nexport const useId = () => 'id';\n" +
  "export const useSyncExternalStore = (_subscribe, read) => read();\nexport const createContext = (value) => ({ value });\n" +
  "export const useContext = (context) => context.value;\nexport const forwardRef = (render) => render;\nexport const memo = (component) => component;\n" +
  "export const Children = { map: (list, fn) => [].concat(list ?? []).map(fn), toArray: (list) => [].concat(list ?? []), count: (list) => [].concat(list ?? []).length };\n" +
  "export const isValidElement = (node) => Boolean(node && typeof node === 'object' && 'props' in node);\nexport const cloneElement = (node, props) => ({ ...node, props: { ...node.props, ...props } });\n" +
  "export const useReducer = (reduce, first) => { const [state, set] = useState(first); return [state, (action) => set((now) => reduce(now, action))]; };\n" +
  "export const useTransition = () => [false, (fn) => fn()];\nexport const startTransition = (fn) => fn();\nexport const useDeferredValue = (value) => value;\nexport const useImperativeHandle = () => {};\n" +
  "export default { createElement, Fragment, useState, useMemo, useCallback, useRef, useEffect, useLayoutEffect, useId, useSyncExternalStore, createContext, useContext, forwardRef, memo, Children, isValidElement, cloneElement, useReducer, useTransition, startTransition, useDeferredValue, useImperativeHandle };";
const JSX = "export const Fragment = Symbol.for('react.fragment');\n" +
  "export function jsx(type, props) { return { type, props: props ?? {} }; }\nexport const jsxs = jsx;\nexport const jsxDEV = jsx;";
const pressed = makeWorld("__intakeWhenFreePress", [
  ...[...STYLESHEETS].map((path) => [path, CLASS_NAMES]),
  ["react", HOOKS],
  ["react/jsx-runtime", JSX],
  ["next/navigation", "export const useRouter = () => ({ refresh() { globalThis.__whenFreeHooks.refreshed += 1; }, push() {}, replace() {} });"],
]);
const pressPage = await pressed.loadTs(join("features", "applications", "groups", "WhenPeopleFree.tsx"));

const reader = await loadTs(join("lib", "applications", "intakes", "whenFree", "read.ts"));
const viewLib = await loadTs(join("lib", "applications", "intakes", "whenFree", "view.ts"));
const counts = await loadTs(join("lib", "applications", "intakes", "whenFree", "counts.ts"));
const words = await loadTs(join("lib", "applications", "intakes", "whenFree", "words.ts"));
const askLib = await loadTs(join("lib", "applications", "intakes", "whenFree", "ask.ts"));
const askEmail = await loadTs(join("lib", "applications", "intakes", "whenFree", "askEmail.ts"));
const askTest = await loadTs(join("lib", "applications", "intakes", "whenFree", "askTest.ts"));
const freeAsks = await loadTs(join("lib", "firestore", "courseFreeAsks.ts"));
const model = await loadTs(join("lib", "applications", "availability", "model.ts"));
const weeks = await loadTs(join("lib", "applications", "handover", "paintedWeekOfAvailability.ts"));
const accountDeletion = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const placing = await loadTs(join("lib", "applications", "intakes", "apply", "placing.ts"));
const sessionLength = await loadTs(join("lib", "courses", "sessionLength.ts"));
const freePageLib = await loadTs(join("lib", "applications", "intakes", "apply", "freePage.ts"));
const { AskedLine } = await loadTs(join("features", "applications", "groups", "WhenPeopleFree.tsx"));
const TABS = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)");
const { default: FreePage } = await loadTs(join(TABS, "groups", "free", "page.tsx"));
const { default: GroupsViews } = await loadTs(join("features", "applications", "groups", "GroupsViews.tsx"));
const { default: ConfirmPage } = await loadTs(join("app", "(public)", "applications", "[roundId]", "[intakeId]", "free", "page.tsx"));
const askRoute = await formRoute("programmes", "[programmeId]", "when-free", "ask");
const testRoute = await formRoute("programmes", "[programmeId]", "when-free", "ask", "test");

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------

const PEOPLE = {
  pia: "Pia Stone",
  rui: "Rui Lane",
  sol: "Sol Marsh",
  tam: "Tam Reed",
  uma: "Uma Cole",
  vic: "Vic Hart",
  wes: "Wes Grove",
  xia: "Xia Moor",
};
for (const [uid, name] of Object.entries(PEOPLE)) CAST[uid] ??= session(uid, "member", false, name);

const DAY = 24 * 60 * 60 * 1000;
/** The suite's own days: places sent on day 1. */
const t = (days) => new Date(Date.UTC(2027, 0, 12, 10) + days * DAY);
const NOW = t(5);
const G = { mon: "agi-spring-mon__grp00041", wed: "agi-spring-wed__grp00042", sun: "agi-spring-sun__grp00043", online: "agi-spring-online__grp00044" };
const slot = (weekday, startTimeLocal) => ({ weekday, startTimeLocal, durationMinutes: 120, location: "", meetingUrl: null, notes: "" });
const PARAMS = { roundId: TERM, programmeId: INTAKE };

const accepted = (outcome = "accept") => ({ outcome, sentAt: t(1), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: outcome === "accept" ? GROUPS_OUT : null });
const said = (answer) => ({ answer, at: t(2), reason: "" });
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
  reply: said("coming"),
  ...extra,
});
/** A saved week, with a mark of "Yes, this is right" at `mark` when given. */
const saved = ({ usual, main, weekday = null, weekend = null, mark = null }) => ({
  grid: { ...GRID },
  usualWeek: { ...usual },
  weeks: {},
  mainCampus: main,
  weekdayCampuses: weekday,
  weekendCampuses: weekend,
  ...(mark ? { usualConfirmedAt: mark, usualConfirmedReading: usual.days.join("") } : {}),
});

const WEEK = {
  pia: week({ 1: [["09:00", "13:00"]] }),
  rui: week({ 1: [["09:00", "12:00"]], 3: [["18:00", "21:00"]] }),
  sol: week({ 0: [["13:00", "17:00"]] }),
  tam: week({ 3: [["19:00", "21:00"]] }),
  uma: week({ 4: [["09:00", "11:00"]] }),
  wes: week({ 1: [["11:00", "13:00"]], 2: [["14:00", "17:00"]] }),
};

/**
 * Spring 2027 with its run under way and four groups (Mondays 10am at Jubilee, Wednesdays 7pm at Sutton Bonington,
 * Sundays 2pm at Jubilee, Fridays at noon online), all two hours. Seven people hold a place: Pia and Wes have
 * confirmed (Wes is in the Monday group); Rui, Sol, Tam, Uma and Vic have not (Uma's mark is older than her place,
 * Vic's week has no time marked, Tam has no saved week and is read from what he sent, Sol has not said where else
 * he can get to), so five are Not yet and every one of them can be asked. Xia was offered a place and has not
 * answered.
 */
function seed({ groupsOut = GROUPS_OUT, over = {} } = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`courseRuns/${RUN.agiSpring}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", trackLeadUids: ["yusuf"], ...(groupsOut ? { groupsGoOutOn: groupsOut } : {}) });
  base[`courseGroups/${G.mon}`] = groupDoc({ runId: RUN.agiSpring, name: "Group Mon", session: slot(1, "10:00"), campus: "jubilee", facilitatorUids: ["claudia"] });
  base[`courseGroups/${G.wed}`] = groupDoc({ runId: RUN.agiSpring, name: "Group Wed", session: slot(3, "19:00"), campus: "sutton-bonington", facilitatorUids: [] });
  base[`courseGroups/${G.sun}`] = groupDoc({ runId: RUN.agiSpring, name: "Group Sun", session: slot(0, "14:00"), campus: "jubilee", facilitatorUids: [] });
  base[`courseGroups/${G.online}`] = groupDoc({ runId: RUN.agiSpring, name: "Group Online", session: slot(5, "12:00"), campus: "online", facilitatorUids: [] });
  for (const uid of Object.keys(PEOPLE)) base[`users/${uid}`] = userDoc(CAST[uid]);
  // The flag the admissions tree reads for somebody named on a form, as the roles writer keeps it.
  for (const uid of ["tess", "lloyd", "nadia"]) base[`users/${uid}`] = { ...base[`users/${uid}`], admissionsReviewer: true };
  for (const uid of ["pia", "rui", "sol", "tam", "uma", "vic", "wes"]) base[appPath(uid)] = sentApp(uid);
  base[appPath("vic")] = sentApp("vic", { via: "invitation", result: accepted("invitation"), reply: said("accepted") });
  base[appPath("xia")] = sentApp("xia", { reply: null });
  base[appPath("tam")] = sentApp("tam", {
    sharedSnapshot: {
      aboutYou: { fullName: "Tam Reed", preferredName: "Tam", universityEmail: "", subject: "Maths" },
      answers: {},
      availability: { ...WEEK.tam },
      mainCampus: "sutton-bonington",
      weekdayCampuses: ["university-park"],
      weekendCampuses: ["university-park"],
      takenAt: t(0),
    },
  });
  base["availability/pia"] = saved({ usual: WEEK.pia, main: "jubilee", weekday: [], weekend: ["jubilee"], mark: t(2) });
  base["availability/rui"] = saved({ usual: WEEK.rui, main: "sutton-bonington", weekday: ["jubilee"], weekend: [] });
  base["availability/sol"] = saved({ usual: WEEK.sol, main: "university-park" });
  base["availability/uma"] = saved({ usual: WEEK.uma, main: "jubilee", weekday: [], weekend: ["jubilee"], mark: t(0) });
  base["availability/vic"] = saved({ usual: week({}), main: "sutton-bonington", weekday: [], weekend: [], mark: t(3) });
  base["availability/wes"] = saved({ usual: WEEK.wes, main: "jubilee", weekday: ["sutton-bonington"], weekend: ["jubilee", "university-park"], mark: t(3) });
  base["availability/claudia"] = saved({ usual: week({ 1: [["09:00", "21:00"]] }), main: "jubilee", weekday: [], weekend: [] });
  base[`courseEnrolments/${RUN.agiSpring}__wes`] = { runId: RUN.agiSpring, uid: "wes", courseId: "c", groupId: G.mon, status: "active", role: "learner" };
  return { ...base, ...over };
}

const read = (who, { viewAs = false, termId = TERM, intakeId = INTAKE } = {}) => {
  world.user = who ? made.sessionOf(who) : null;
  world.viewAs = viewAs;
  return reader.readPlacingWeeks(world.db, world.user, termId, intakeId, NOW).finally(() => {
    world.viewAs = false;
  });
};
const viewAs = async (who) => {
  world.user = made.sessionOf(who);
  return viewLib.loadWhenFreeView(world.db, world.user, TERM, INTAKE, NOW);
};
const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/\s+/g, " ")
    .trim();
const draw = async (page, who, params = PARAMS) => {
  world.user = who ? made.sessionOf(who) : null;
  try {
    return { html: renderToStaticMarkup(await page({ params: Promise.resolve(params) })) };
  } catch (err) {
    if (err?.redirectTo) return { redirect: err.redirectTo };
    throw err;
  }
};
const markTested = () =>
  world.db.seed(settingsPath(INTAKE), {
    ...world.db.read(settingsPath(INTAKE)),
    emailTests: { "free-confirm": { byUid: "tess", at: t(3), wording: askTest.freeAskFingerprint(), to: "me" } },
  });

// ---------------------------------------------------------------------------
// 1. Who reads
// ---------------------------------------------------------------------------

describe("1. who reads a person's week and campuses on an intake", () => {
  test("an admin and the intake's lead, and nobody else; nothing is written", async () => {
    reset(seed());
    const before = everything();
    assert.equal((await read("zach")).status, "ok");
    assert.equal((await read("zach")).reading.reader, "admin");
    assert.equal((await read("tess")).reading.reader, "lead");
    assert.deepEqual(await read("lloyd"), { status: "not-yours" }, "the intake's reviewer");
    for (const who of ["nadia", "claudia", "yusuf", "nobody", "pia", null]) {
      assert.equal((await read(who)).status, "none", `${who}: the lead of the other intake, a facilitator, the run's track lead, a member, a person with a place, signed out`);
    }
    assert.deepEqual(await read("tess", { viewAs: true }), { status: "none" }, "a view-as session, whoever it views as");
    assert.deepEqual(await read("lloyd", { viewAs: true }), { status: "none" }, "viewing as the reviewer is told nothing either");
    assert.equal(everything(), before);
  });

  test("a combined form's programme, another intake, and an intake that is not there are none", async () => {
    reset(seed());
    assert.deepEqual(await read("zach", { termId: ROUND, intakeId: AGI }), { status: "none" });
    assert.deepEqual(await read("claudia", { termId: ROUND, intakeId: AGI }), { status: "none" }, "Autumn's own lead");
    assert.deepEqual(await read("tess", { intakeId: INTAKE_TWO }), { status: "none" }, "the lead of this intake, on the other");
    assert.deepEqual(await read("zach", { intakeId: "no-such-intake" }), { status: "none" });
  });
});

// ---------------------------------------------------------------------------
// 2. What is read
// ---------------------------------------------------------------------------

describe("2. what the reader reads", () => {
  test("the people holding a place for placing, each with their week, campuses and confirmation", async () => {
    reset(seed());
    const { reading } = await read("tess");
    const byUid = new Map(reading.people.map((person) => [person.uid, person]));
    assert.deepEqual([...byUid.keys()].sort(), ["pia", "rui", "sol", "tam", "uma", "vic", "wes"], "an offer not answered is not here");
    assert.equal(byUid.get("wes").status, "placed");
    assert.equal(byUid.get("wes").group.id, G.mon);
    assert.equal(byUid.get("pia").status, "coming");
    // Confirmed: the mark holds, was made after the place was sent, and both lists are said.
    assert.equal(byUid.get("pia").confirmedAt, t(2).toISOString());
    assert.equal(byUid.get("wes").confirmedAt, t(3).toISOString());
    assert.equal(byUid.get("uma").confirmedAt, null, "a mark made before the place was given");
    assert.equal(byUid.get("rui").confirmedAt, null, "no mark");
    assert.equal(byUid.get("tam").confirmedAt, null, "no saved week at all");
    assert.equal(byUid.get("vic").confirmedAt, null, "a week with no time marked is never confirmed, whatever mark is stored");
    // The week: the saved usual week, else the week sent, else nothing.
    assert.equal(byUid.get("tam").week.kind, "given");
    assert.equal(byUid.get("tam").week.covers({ weekday: 3, startTimeLocal: "19:00", durationMinutes: 120 }), true);
    assert.equal(byUid.get("vic").week.kind, "none-given");
    assert.deepEqual(byUid.get("tam").campuses, { mainCampus: "sutton-bonington", weekdayCampuses: ["university-park"], weekendCampuses: ["university-park"] });
    assert.deepEqual(byUid.get("sol").campuses, { mainCampus: "university-park", weekdayCampuses: null, weekendCampuses: null });
    // The groups and the facilitators' weeks.
    assert.deepEqual(reading.groups.map((group) => group.id), [G.mon, G.wed, G.online, G.sun], "Monday first");
    assert.deepEqual(reading.facilitators.map((each) => [each.uid, each.groupIds, each.standing, each.week.kind]), [["claudia", [G.mon], "holds", "given"]]);
    assert.deepEqual(reading.run, { id: RUN.agiSpring, groupsGoOutOn: GROUPS_OUT });
    // The day each one's own page names, and whether an offer is still to answer.
    assert.equal(byUid.get("rui").placeBy, "Wed 28 Jan", "the day his offer promised");
    assert.equal(byUid.get("vic").placeBy, "Wed 28 Jan", "an invitation: the run's day");
    assert.ok([...byUid.values()].every((person) => person.offerUnanswered === false), "everybody read here has answered");
  });

  test("somebody seated by staff before answering their offer is read as placed, and marked as not having answered", async () => {
    reset(seed());
    world.db.seed(`courseEnrolments/${RUN.agiSpring}__xia`, { runId: RUN.agiSpring, uid: "xia", courseId: "c", groupId: G.sun, status: "active", role: "learner" });
    const xia = (await read("tess")).reading.people.find((person) => person.uid === "xia");
    assert.deepEqual([xia.status, xia.group.id, xia.offerUnanswered], ["placed", G.sun, true]);
  });

  test("a week changed for one week is not read: placing reads the usual week", async () => {
    reset(seed());
    const stored = world.db.read("availability/rui");
    world.db.seed("availability/rui", { ...stored, weeks: { "2027-01-18": { added: week({ 5: [["09:00", "21:00"]] }).days, removed: week({}).days, confirmedAt: null, confirmedReading: null } } });
    const { reading } = await read("tess");
    const rui = reading.people.find((person) => person.uid === "rui");
    assert.equal(rui.week.covers({ weekday: 5, startTimeLocal: "10:00", durationMinutes: 120 }), false);
    assert.equal(rui.week.covers({ weekday: 3, startTimeLocal: "18:00", durationMinutes: 120 }), true);
  });

  test("a saved week, when there is one, wins over the week sent; with neither, nothing is on file", async () => {
    reset(seed());
    world.db.seed("availability/tam", saved({ usual: week({ 2: [["09:00", "13:00"]] }), main: "jubilee", weekday: [], weekend: [] }));
    const tam = (await read("tess")).reading.people.find((person) => person.uid === "tam");
    assert.equal(tam.week.covers({ weekday: 3, startTimeLocal: "19:00", durationMinutes: 120 }), false);
    assert.equal(tam.campuses.mainCampus, "jubilee");
    assert.equal(weeks.placingWeekOf(null, null).kind, "not-on-file");
  });
});

// ---------------------------------------------------------------------------
// 3. What leaves the server
// ---------------------------------------------------------------------------

/** Every key the view may carry, by path ("rows.*.name"). A key not listed fails. */
const VIEW_FIELDS = new Set([
  "roundId",
  "programmeId",
  "title",
  "people",
  "hours", "hours.*.start", "hours.*.label",
  "days", "days.*.weekday", "days.*.label",
  "choices", "choices.*.choice", "choices.*.label", "choices.*.count", "choices.*.cells", "choices.*.cells.*", "choices.*.cells.*.*.main", "choices.*.cells.*.*.also",
  "choices.*.groups", "choices.*.groups.*.id", "choices.*.groups.*.name", "choices.*.groups.*.weekday", "choices.*.groups.*.start", "choices.*.groups.*.end", "choices.*.groups.*.main", "choices.*.groups.*.also",
  "choices.*.outlines", "choices.*.best", "choices.*.best.before", "choices.*.best.slot", "choices.*.best.after",
  "confirmedLine",
  "rows", "rows.*.uid", "rows.*.name", "rows.*.mainCampus", "rows.*.campusLine", "rows.*.campusNotSaid", "rows.*.confirmed", "rows.*.canMake", "rows.*.canMakeCount", "rows.*.group", "rows.*.placed", "rows.*.worth", "rows.*.worthTone", "rows.*.few",
  "filters", "filters.*.key", "filters.*.label", "filters.*.count",
  "length",
  "ask", "ask.state", "ask.count", "ask.names", "ask.names.*", "ask.notEmailed", "ask.refusal", "ask.reasons", "ask.reasons.*",
]);

function keysOf(value, path = "", out = new Set()) {
  if (Array.isArray(value)) {
    out.add(path);
    for (const item of value) keysOf(item, path ? `${path}.*` : "*", out);
  } else if (value && typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) keysOf(inner, path ? `${path}.${key}` : key, out);
  } else if (path) out.add(path);
  return out;
}

describe("3. nothing of a week leaves the server but counts and words", () => {
  test("the view carries only the fields listed, no function, no mask, no address", async () => {
    reset(seed());
    markTested();
    const outcome = await viewAs("tess");
    assert.equal(outcome.status, "ok");
    const view = outcome.view;
    for (const key of keysOf(view)) assert.ok(VIEW_FIELDS.has(key), `the view carries ${key}, which no test lists`);
    const json = JSON.stringify(view);
    assert.equal(JSON.stringify(JSON.parse(json)), json, "nothing that does not survive the wire (a function, a date)");
    assert.ok(!/[0-9a-f]{12}/.test(json.replace(/"(?:roundId|programmeId|uid|id)":"[^"]*"/g, "")), "no mask's hex day");
    assert.ok(!json.includes("@example.com"), "no address");
    assert.ok(!json.includes("covers"));
  });

  test("a reviewer, the other intake's lead and a member get no view", async () => {
    reset(seed());
    assert.deepEqual(await viewAs("lloyd"), { status: "not-yours" });
    for (const who of ["nadia", "claudia", "nobody", "yusuf"]) assert.deepEqual(await viewAs(who), { status: "none" }, who);
  });
});

// ---------------------------------------------------------------------------
// 4. The counts
// ---------------------------------------------------------------------------

describe("4. the counts, for the seeded intake", () => {
  test("each person's row: campus line, confirmed, can make, group, worth knowing, in the table's order", async () => {
    reset(seed());
    const { view } = await viewAs("tess");
    const rows = view.rows.map((row) => [row.name, row.mainCampus, row.campusLine, row.confirmed, row.canMake, row.group, row.worth, row.worthTone]);
    assert.deepEqual(rows, [
      ["Vic Hart", "Sutton Bonington", "Nowhere at weekends", null, "No availability given", "Not placed", "No availability given", "quiet"],
      ["Tam Reed", "Sutton Bonington", "also: University Park (weekdays and weekends). Not Sutton Bonington at weekends", null, "1 of 77", "Not placed", "Only Wednesdays after 7pm", "quiet"],
      ["Sol Marsh", "University Park", "Other campuses: not said yet", null, "3 of 77", "Not placed", "Only Sundays after 1pm. No group fits", "warn"],
      ["Rui Lane", "Sutton Bonington", "also: Jubilee (weekdays). Nowhere at weekends", null, "4 of 77", "Not placed", "Only Mondays and Wednesdays", "quiet"],
      ["Uma Cole", "Jubilee", "Nowhere else", null, "11 of 77", "Not placed", "No group possible at their campus", "warn"],
      ["Pia Stone", "Jubilee", "Nowhere else", "Yes, Thu 14 Jan", "3 of 77", "Not placed", "Only Mondays", "quiet"],
      ["Wes Grove", "Jubilee", "also: Sutton Bonington (weekdays), University Park (weekends)", "Yes, Fri 15 Jan", "3 of 77", "Group Mon", "Can’t make Group Mon’s first hour", "caution"],
    ]);
    assert.equal(view.title, "When the 7 people coming are free");
    assert.equal(view.confirmedLine, "2 of 7 have. 5 haven’t yet said which campuses they can get to, or that their week is still right.");
    assert.deepEqual(view.filters.map((each) => [each.label, each.count]), [["Everybody", 7], ["Not yet", 5], ["Confirmed", 2], ["5 times or fewer", 5]]);
    assert.equal(view.length, "two-hour");
    assert.equal(words.showingLine(7, 7, view.length), "Showing 7 of 7. “Can make” counts the times in the week a two-hour session could start.");
  });

  test("the grid, the groups and the best time, for every campus and for one", async () => {
    reset(seed());
    const { view } = await viewAs("tess");
    assert.deepEqual(view.choices.map((each) => [each.label, each.count]), [["All", 7], ["Jubilee", 3], ["University Park", 1], ["Sutton Bonington", 3]]);
    assert.deepEqual(view.days.map((day) => day.label), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    assert.equal(view.hours[0].label, "9am");
    assert.equal(view.hours.length, 12);
    const all = view.choices[0];
    const cell = (choice, day, hour) => choice.cells[day][view.hours.findIndex((each) => each.label === hour)];
    assert.deepEqual(cell(all, 0, "9am"), { main: 2, also: 0 }, "Monday 9am: Pia and Rui");
    assert.deepEqual(cell(all, 0, "11am"), { main: 3, also: 0 }, "Monday 11am: Pia, Rui and Wes");
    assert.deepEqual(cell(all, 3, "6pm"), { main: 1, also: 0 }, "Thursday 6pm: Uma, read from her first mark on");
    assert.deepEqual(all.groups.map((group) => [group.name, group.main]), [["Group Mon", 2], ["Group Wed", 2], ["Group Online", 0], ["Group Sun", 1]]);
    assert.equal(all.outlines, "The outlines are the four groups.");
    // Tuesday 2pm to 4pm (Wes): a Thursday slot that only Uma, who marked under four hours, can make does not choose it.
    assert.deepEqual(all.best, { before: "The best time without a group is ", slot: "Tuesdays, 2pm to 4pm", after: ": 1 of the 7 can make all of it." });
    const jubilee = view.choices[1];
    assert.deepEqual(cell(jubilee, 0, "9am"), { main: 1, also: 1 }, "Pia's main campus; Rui can also get there on weekdays");
    assert.deepEqual(cell(jubilee, 6, "2pm"), { main: 0, also: 0 }, "Sol is free on Sundays and has not said he can get to Jubilee");
    assert.deepEqual(jubilee.groups.map((group) => [group.name, group.main, group.also]), [["Group Mon", 1, 1], ["Group Sun", 0, 0]], "only the groups at Jubilee");
  });
});

/** A person for the pure counts: a week painted on the grid, and what they said of campuses. */
const person = (uid, spans, campuses = {}, extra = {}) => ({
  uid,
  name: uid,
  status: "coming",
  group: null,
  week: weeks.placingWeekOf(model.normaliseAvailability(saved({ usual: week(spans), main: null })), null),
  campuses: { mainCampus: null, weekdayCampuses: null, weekendCampuses: null, ...campuses },
  confirmedAt: null,
  ...extra,
});
const grp = (id, weekday, start, campus, minutes = 120) => ({ id, name: id, session: { weekday, startTimeLocal: start, durationMinutes: minutes }, campus });

describe("4. the counts, as tables", () => {
  test("a weekday group, a weekend group and an online group, split by campus", () => {
    const people = [
      person("a", { 2: [["10:00", "14:00"]], 6: [["10:00", "14:00"]] }, { mainCampus: "sutton-bonington", weekdayCampuses: ["jubilee"], weekendCampuses: ["jubilee"] }),
      person("b", { 2: [["10:00", "14:00"]], 6: [["10:00", "14:00"]] }, { mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] }),
      person("c", { 2: [["10:00", "14:00"]], 6: [["10:00", "14:00"]] }),
    ];
    const groups = [grp("tue", 2, "11:00", "jubilee"), grp("sat", 6, "11:00", "jubilee"), grp("onl", 2, "12:00", "online")];
    const all = counts.choiceCounts(people, groups, GRID, 120, "all");
    assert.deepEqual(all.groups.map((g) => [g.id, g.main, g.also]), [["tue", 3, 0], ["onl", 3, 0], ["sat", 3, 0]]);
    const jub = counts.choiceCounts(people, groups, GRID, 120, "jubilee");
    assert.deepEqual(jub.groups.map((g) => [g.id, g.main, g.also]), [["tue", 1, 1], ["sat", 0, 1]], "B said nowhere at weekends, so not their main campus either; C has no main campus; the online group is at no campus");
  });

  test("a list not said counts at the main campus only; an empty list is nowhere else", () => {
    const notSaid = person("n", { 1: [["09:00", "21:00"]], 0: [["09:00", "21:00"]] }, { mainCampus: "jubilee" });
    const nowhere = person("e", { 1: [["09:00", "21:00"]], 0: [["09:00", "21:00"]] }, { mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] });
    const mon = counts.choiceCounts([notSaid, nowhere], [], GRID, 120, "jubilee").cells[0][0];
    assert.deepEqual(mon, { main: 2, also: 0 });
    const sun = counts.choiceCounts([notSaid, nowhere], [], GRID, 120, "jubilee").cells[6][0];
    assert.deepEqual(sun, { main: 1, also: 0 }, "a weekend list said empty: not even the main campus at weekends");
    assert.deepEqual(counts.campusLine(notSaid.campuses), { text: words.OTHER_CAMPUSES_NOT_SAID, notSaid: true });
    assert.deepEqual(counts.campusLine({ mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: ["jubilee"] }), { text: "Nowhere else", notSaid: false });
    assert.deepEqual(counts.campusLine(nowhere.campuses), { text: "Nowhere at weekends", notSaid: false });
    assert.deepEqual(counts.campusLine({ mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: ["sutton-bonington"] }), {
      text: "also: Sutton Bonington (weekends). Not Jubilee at weekends",
      notSaid: false,
    });
    assert.deepEqual(counts.campusLine({ mainCampus: null, weekdayCampuses: ["jubilee"], weekendCampuses: [] }), { text: "also: Jubilee (weekdays). Nowhere at weekends", notSaid: false }, "a person with no main campus");
  });

  test("a week with under four hours marked is read from its first mark on, and does not choose the best time", () => {
    const little = person("l", { 6: [["15:00", "16:00"]] });
    assert.equal(counts.canMakeCount(little, GRID, 120), 5, "Saturday 3pm to 9pm: starts at 3, 4, 5, 6 and 7pm");
    assert.equal(counts.weekSummary(little, GRID), "Only Saturdays after 3pm");
    const plenty = person("p", { 2: [["09:00", "13:00"]] });
    const best = counts.choiceCounts([little, plenty], [], GRID, 120, "all").best;
    assert.deepEqual([best.weekday, best.start, best.main], [2, 540, 1], "Tuesday morning, chosen by the week that is not little");
    assert.equal(counts.choiceCounts([little], [], GRID, 120, "all").best.weekday, 6, "with nobody else, the little week's count still finds a time");
  });

  test("Can make counts start times by time alone, and is nothing with no week to read", () => {
    const none = { ...person("x", {}), week: { kind: "none-given" } };
    assert.equal(counts.canMakeCount(none, GRID, 120), null);
    assert.equal(counts.canMakeCount({ ...none, week: { kind: "not-on-file" } }, GRID, 120), null);
    const said = { text: "No availability given", tone: "quiet" };
    assert.deepEqual(counts.worthKnowing(none, [none], [grp("g", 1, "10:00", "jubilee")], GRID, 120), said, "never said is not free at no time: it says so, and nothing else");
    assert.deepEqual(counts.worthKnowing({ ...none, week: { kind: "not-on-file" } }, [none], [], GRID, 120), said);
    assert.equal(counts.startTimesInWeek(GRID, 120), 77);
    assert.equal(counts.startTimesInWeek(GRID, 90), 77, "a 90-minute session starts on the hour up to 7pm");
    assert.equal(counts.fewTimes(5), true);
    assert.equal(counts.fewTimes(6), false);
    assert.equal(counts.fewTimes(null), false);
  });

  test("worth knowing about a placed person's own group: none of it, its first hour, its last hour, some of its hours", () => {
    const g = grp("g", 2, "10:00", "jubilee", 180);
    const placed = (spans) => ({ ...person("q", spans, { mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] }), status: "placed", group: { id: "g", name: "g" } });
    const at = (spans) => counts.worthKnowing(placed(spans), [], [g], GRID, 180);
    assert.deepEqual(at({ 2: [["14:00", "21:00"]] }), { text: "None of g falls in their time", tone: "warn" });
    assert.deepEqual(at({ 2: [["11:00", "21:00"]] }), { text: "Can’t make g’s first hour", tone: "caution" });
    assert.deepEqual(at({ 2: [["09:00", "12:00"]], 1: [["09:00", "21:00"]] }), { text: "Can’t make g’s last hour", tone: "caution" });
    assert.deepEqual(at({ 2: [["10:00", "11:00"], ["12:00", "21:00"]] }), { text: "Can make 2 of 3 hours of g", tone: "caution" });
    assert.notEqual(at({ 2: [["09:00", "21:00"]] })?.tone, "warn", "all of it: nothing about the group");
  });

  test("an hour of the group counts as made only when every quarter of it is free; minutes free and no whole hour say nothing about the group", () => {
    const placedIn = (id, spans) => ({ ...person("q", spans, { mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] }), status: "placed", group: { id, name: id } });
    // Friday morning takes each week past four hours, so none of them is read as a little week (from its first mark on).
    // Nothing else is free on the group's own day: the line that answers must still not say they are never free then.
    const friday = ["09:00", "13:00"];
    const two = [grp("g", 2, "10:00", "jubilee", 120)];
    const half = counts.worthKnowing(placedIn("g", { 2: [["10:30", "11:30"]], 5: [friday] }), [], two, GRID, 120);
    assert.ok(!/^Can make 0 of|^None of g/.test(half?.text ?? ""), JSON.stringify(half));
    assert.deepEqual(half, { text: "Only Tuesdays and Fridays. No group fits", tone: "warn" }, "free for an hour across two of the group's: the next rules answer, naming the Tuesday");
    const quarters = counts.worthKnowing(placedIn("g", { 2: [["10:15", "11:00"], ["11:15", "12:00"]], 5: [friday] }), [], two, GRID, 120);
    assert.deepEqual(quarters, { text: "Only Tuesdays and Fridays. No group fits", tone: "warn" }, "every hour missing a quarter: no hour made");
    // A one-hour group, and nothing else free that day.
    const one = [grp("o", 4, "15:00", "jubilee", 60)];
    const oneAt = (spans) => counts.worthKnowing(placedIn("o", { ...spans, 5: [friday] }), [], one, GRID, 60);
    assert.deepEqual(oneAt({ 4: [["15:15", "16:00"]] }), { text: "Only Thursdays and Fridays. No group fits", tone: "warn" }, "part of its one hour: nothing about the group");
    assert.deepEqual(oneAt({}), { text: "None of o falls in their time", tone: "warn" });
    assert.deepEqual(oneAt({ 4: [["15:00", "16:00"]] }), { text: "Only Thursdays and Fridays", tone: "quiet" }, "all of it: nothing about the group");
  });

  test("the summary reads a day as free when any quarter of it is free: part of an hour is never no time that day", () => {
    const friday = ["09:00", "13:00"];
    // Not placed, part-hours on one day and whole hours on another.
    const part = person("p", { 2: [["10:30", "11:30"]], 5: [friday] });
    assert.equal(counts.weekSummary(part, GRID), "Only Tuesdays and Fridays");
    assert.deepEqual(counts.worthKnowing(part, [part], [], GRID, 120), { text: "Only Tuesdays and Fridays", tone: "quiet" });
    // One day, its first free quarter after the grid opens: that quarter's own time.
    assert.equal(counts.weekSummary(person("q", { 3: [["14:30", "21:00"]] }), GRID), "Only Wednesdays after 2:30pm");
    // One quarter past noon is not "before noon"; a quarter that ends at noon is.
    const mornings = (friday) => person("r", { 1: [["09:00", "11:00"]], 3: [["09:00", "11:00"]], 5: [["09:00", "10:00"], friday] });
    assert.equal(counts.weekSummary(mornings(["11:45", "12:00"]), GRID), "Only before noon");
    assert.equal(counts.weekSummary(mornings(["11:45", "12:15"]), GRID), "No Tuesdays or Thursdays");
    // A weekday free for half an hour only is a day they are free on: not "No" that day.
    const allButOne = { 1: [["09:00", "21:00"]], 2: [["09:00", "21:00"]], 3: [["13:15", "13:45"]], 4: [["09:00", "21:00"]], 6: [["09:00", "21:00"]] };
    assert.equal(counts.weekSummary(person("s", allButOne), GRID), "No Fridays");
  });

  test("the summary of a week: one day, two days, before noon, every weekday but one or two", () => {
    const say = (spans) => counts.weekSummary(person("s", spans), GRID);
    assert.equal(say({ 3: [["09:00", "21:00"]] }), "Only Wednesdays");
    assert.equal(say({ 3: [["15:00", "21:00"]] }), "Only Wednesdays after 3pm");
    assert.equal(say({ 2: [["09:00", "21:00"]], 5: [["09:00", "21:00"]] }), "Only Tuesdays and Fridays");
    assert.equal(say({ 1: [["09:00", "11:00"]], 3: [["09:00", "12:00"]], 5: [["10:00", "12:00"]] }), "Only before noon");
    assert.equal(say({ 1: [["09:00", "21:00"]], 4: [["09:00", "21:00"]], 5: [["09:00", "21:00"]], 6: [["09:00", "21:00"]] }), "No Tuesdays or Wednesdays");
    assert.equal(say({ 1: [["09:00", "21:00"]], 2: [["09:00", "21:00"]], 3: [["09:00", "21:00"]], 4: [["09:00", "21:00"]], 5: [["09:00", "21:00"]] }), null, "every weekday");
    assert.equal(say({}), null);
  });

  test("No group possible at their campus: true, and false each way it can be", () => {
    const lone = (extra = {}) => person("me", { 4: [["09:00", "21:00"]] }, { mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] }, extra);
    const other = (uid, campuses = { mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] }) => person(uid, { 4: [["09:00", "21:00"]] }, campuses);
    const groups = [grp("mon", 1, "10:00", "jubilee")];
    const ask = (me, everyone, gs = groups) => counts.noGroupPossible(me, everyone, gs, GRID, 120);
    const me = lone();
    assert.equal(ask(me, [me, other("o1")]), true, "two are too few to start a group");
    assert.equal(ask(me, [me, other("o1"), other("o2")]), false, "three at a time at their campus");
    assert.equal(ask(me, [me, other("o1"), other("o2", { mainCampus: "university-park", weekdayCampuses: ["jubilee"], weekendCampuses: [] })]), false, "the third can also get there on that day");
    assert.equal(ask(me, [me, other("o1"), { ...other("o2"), status: "placed", group: { id: "mon", name: "mon" } }]), true, "somebody placed does not count towards a new group");
    assert.equal(ask({ ...me, status: "placed", group: { id: "mon", name: "mon" } }, [me]), false, "placed");
    assert.equal(ask(me, [me], [grp("thu", 4, "10:00", "jubilee")]), false, "can be placed in a group that meets");
    assert.equal(ask(lone({ campuses: { mainCampus: "jubilee", weekdayCampuses: null, weekendCampuses: [] } }), [me]), false, "a list not said");
    assert.equal(ask(lone({ campuses: { mainCampus: "jubilee", weekdayCampuses: ["university-park"], weekendCampuses: [] } }), [me]), false, "names another campus");
    assert.equal(ask(lone({ campuses: { mainCampus: null, weekdayCampuses: [], weekendCampuses: [] } }), [me]), false, "no main campus");
    assert.equal(ask({ ...me, week: { kind: "none-given" } }, [me]), false, "no week to read");
    assert.deepEqual(counts.worthKnowing(me, [me], groups, GRID, 120), { text: "No group possible at their campus", tone: "warn" });
  });

  test("the best time says when not all of the people who can make it can get to one campus", () => {
    const a = person("a", { 2: [["09:00", "13:00"]] }, { mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] });
    const b = person("b", { 2: [["09:00", "13:00"]] }, { mainCampus: "sutton-bonington", weekdayCampuses: [], weekendCampuses: [] });
    assert.equal(counts.choiceCounts([a, b], [], GRID, 120, "all").best.notOneCampus, true);
    const c = person("c", { 2: [["09:00", "13:00"]] }, { mainCampus: "sutton-bonington", weekdayCampuses: ["jubilee"], weekendCampuses: [] });
    assert.equal(counts.choiceCounts([a, c], [], GRID, 120, "all").best.notOneCampus, false);
    // Somebody with no main campus on file is left out of the test: nothing they said says they cannot get there.
    const unknown = person("u", { 2: [["09:00", "13:00"]] });
    assert.equal(counts.choiceCounts([a, unknown], [], GRID, 120, "all").best.notOneCampus, false);
    assert.equal(counts.choiceCounts([a, b, unknown], [], GRID, 120, "all").best.notOneCampus, true, "the two who said still cannot");
    assert.equal(counts.choiceCounts([unknown], [], GRID, 120, "all").best.notOneCampus, false, "nobody said: nothing to say");
    const sentence = words.bestTimeParts("Tuesdays, 9am to 11am", 2, 9, true);
    assert.equal(`${sentence.before}${sentence.slot}${sentence.after}`, "The best time without a group is Tuesdays, 9am to 11am: 2 of the 9 can make all of it, but not all of them can get to the same campus.");
    assert.equal(sessionLength.lengthBeforeNoun(90), "90-minute");
    assert.equal(sessionLength.lengthBeforeNoun(180), "three-hour");
  });

  test("a campus's best time is chosen and counted by the people whose main campus it is, alone", () => {
    // Two who can also get to Jubilee on weekdays, free on Tuesday morning; one whose main campus it is, free on Wednesday afternoon.
    const alsoOne = person("a1", { 2: [["09:00", "11:00"]] }, { mainCampus: "sutton-bonington", weekdayCampuses: ["jubilee"], weekendCampuses: ["sutton-bonington"] });
    const alsoTwo = person("a2", { 2: [["09:00", "11:00"]] }, { mainCampus: "sutton-bonington", weekdayCampuses: ["jubilee"], weekendCampuses: [] });
    const own = person("j", { 3: [["14:00", "16:00"]] }, { mainCampus: "jubilee", weekdayCampuses: [], weekendCampuses: [] });
    const best = counts.choiceCounts([alsoOne, alsoTwo, own], [], GRID, 120, "jubilee").best;
    assert.deepEqual([best.weekday, best.start, best.main], [3, 14 * 60, 1], "Wednesday 2pm, made by Jubilee's own person, not Tuesday's two who can also get there");
    // Drawn as the view draws it: one of the campus's own, out of the campus's count.
    const shown = words.bestTimeParts(words.weeklySlotWords(best.weekday, best.start, best.minutes), best.main, 1, best.notOneCampus);
    assert.equal(`${shown.before}${shown.slot}${shown.after}`, "The best time without a group is Wednesdays, 2pm to 4pm: 1 of the 1 can make all of it.");
    // A slot none of the campus's own people can make is never the best time: with only the "+n", there is none.
    assert.equal(counts.choiceCounts([alsoOne, alsoTwo], [], GRID, 120, "jubilee").best, null);
    assert.equal(counts.choiceCounts([alsoOne, alsoTwo], [], GRID, 120, "all").best.main, 2, "with every campus counted, they count");
  });
});

// ---------------------------------------------------------------------------
// 5. The page and the views row
// ---------------------------------------------------------------------------

describe("5. When people are free, drawn", () => {
  test("for the intake's lead and an admin: the view's words, the grid and the table", async () => {
    reset(seed());
    markTested();
    for (const who of ["tess", "zach"]) {
      const shown = text((await draw(FreePage, who)).html);
      for (const line of [
        "When the 7 people coming are free",
        "How many can make each hour. The outlines are the four groups.",
        "Choose a campus to count only the people who can get there.",
        "The best time without a group is Tuesdays, 2pm to 4pm : 1 of the 7 can make all of it.",
        "Who has confirmed, and where they can get to",
        "2 of 7 have. 5 haven’t yet said which campuses they can get to, or that their week is still right.",
        "Emails them a link to the form",
        "Ask 5 people",
        "Find a person",
        "Group Mon 2 of 7",
        "Showing 7 of 7. “Can make” counts the times in the week a two-hour session could start.",
        "Can’t make Group Mon’s first hour",
        "Not yet",
      ]) {
        assert.ok(shown.includes(line), `${who}: ${line}\n${shown}`);
      }
      assert.ok(!shown.includes("Show everybody"), "everybody is shown already");
    }
  });

  test("before the email is tested, Send a test to me stands where Ask N people would, saying the test comes first and how many could then be asked", async () => {
    reset(seed());
    const shown = text((await draw(FreePage, "tess")).html);
    assert.ok(shown.includes("Send a test to me"));
    assert.ok(
      shown.includes(
        "Send yourself the “Two quick things before we place you in a group” test first. Each kind of email needs one test to yourself per intake. Then you can ask 5 people.",
      ),
      shown,
    );
    assert.ok(!shown.includes("Ask 5 people"));
    assert.equal(words.askAfterTestWords("First.", 1), "First. Then you can ask 1 person.");
  });

  test("a person with no week on file and no main campus says so in their cells", async () => {
    reset(seed());
    world.db.seed("availability/vic", { ...world.db.read("availability/vic"), mainCampus: null });
    const { view } = await viewAs("tess");
    const vic = view.rows.find((row) => row.uid === "vic");
    assert.deepEqual([vic.mainCampus, vic.canMake, vic.worth], ["Not said", "No availability given", "No availability given"]);
    const shown = text((await draw(FreePage, "tess")).html);
    assert.ok(shown.includes("Vic Hart Not said Nowhere at weekends Not yet No availability given Not placed No availability given"), shown);
  });

  test("the intake's reviewer is told the tab is the lead's and an admin's; a combined form has no such view", async () => {
    reset(seed());
    const reviewer = text((await draw(FreePage, "lloyd")).html);
    assert.ok(reviewer.includes("Only the programme’s lead and admins can open Groups"), reviewer);
    assert.ok(!reviewer.includes("Pia Stone"));
    const autumn = text((await draw(FreePage, "zach", { roundId: ROUND, programmeId: AGI })).html);
    assert.ok(autumn.includes("There is no programme here"), autumn);
  });

  test("the views row: an intake reads Placing, When people are free, All groups, Facilitators; a combined form as before", () => {
    const labels = (html) => [...html.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((match) => match[1]);
    const intake = renderToStaticMarkup(createElement(GroupsViews, { roundId: TERM, programmeId: INTAKE, current: "free", perCourse: true }));
    assert.deepEqual(labels(intake), ["Placing", "When people are free", "All groups", "Facilitators"]);
    assert.match(intake, /href="[^"]*\/groups\/free" [^>]*aria-current="page"/);
    const combined = renderToStaticMarkup(createElement(GroupsViews, { roundId: ROUND, programmeId: AGI, current: "people" }));
    assert.deepEqual(labels(combined), ["People in groups", "All groups", "Times", "Facilitators"]);
  });
});

// ---------------------------------------------------------------------------
// 6. Ask N people
// ---------------------------------------------------------------------------

const ask = (who, body = { emails: 5 }, options = {}) => call(who, askRoute.POST, PARAMS, { body, ...options });
/** Rui on the do-not-email list, and Sol with no address on his account. */
const unreachable = () => {
  world.db.seed("suppressedEmails/rui@example.com", { email: "rui@example.com", reason: "bounce", source: "manual", addedAt: t(0) });
  world.db.seed("users/sol", { ...world.db.read("users/sol"), email: "" });
};
const claimOf = (uid) => world.db.read(`courseNudges/${freeAsks.freeAskId(RUN.agiSpring, uid)}`);

describe("6. Ask N people", () => {
  test("who may press: the intake's lead and an admin; nobody else, and a view-as session is refused first", async () => {
    reset(seed());
    markTested();
    const before = everything();
    assert.equal((await ask(null)).status, 401);
    assert.equal((await ask("tess", { emails: 5 }, { viewAs: true })).status, 403);
    assert.equal((await ask("lloyd")).status, 403, "the reviewer");
    for (const who of ["nadia", "claudia", "yusuf", "nobody", "pia"]) assert.equal((await ask(who)).status, 404, who);
    assert.equal((await ask("tess", {})).status, 400, "no count");
    assert.equal(everything(), before, "nothing written, nobody emailed");
    assert.equal(world.mail.length, 0);
  });

  test("refused before the first test of the email as it is worded now", async () => {
    reset(seed());
    const answer = await ask("tess");
    assert.equal(answer.status, 409);
    assert.equal(answer.body.error, "Send yourself the “Two quick things before we place you in a group” test first. Each kind of email needs one test to yourself per intake.");
    assert.equal(world.mail.length, 0);
  });

  test("refused with no day for groups going out, and once it has passed", async () => {
    reset(seed({ groupsOut: null }));
    markTested();
    const none = await ask("tess");
    assert.deepEqual([none.status, none.body.error], [409, "Set when groups go out, in Settings under Dates, before you ask people: the email tells them when they’ll be placed."]);
    reset(seed({ groupsOut: "2020-03-04" }));
    markTested();
    const passed = await ask("tess");
    assert.deepEqual([passed.status, passed.body.error], [409, "Groups were due to go out on Wed 4 Mar, so this email can’t promise a day."]);
    assert.equal(world.mail.length, 0);
    // The day on a pinned clock.
    assert.deepEqual(askLib.askDayOf("2027-06-15", new Date("2027-06-15T22:30:00Z")), { ok: true, day: "Tue 15 Jun" }, "the day itself, still to come in London");
    assert.equal(askLib.askDayOf("2027-06-15", new Date("2027-06-15T23:30:00Z")).ok, false, "the next London day: midnight in summer time is 11pm GMT");
    assert.equal(askLib.askDayOf(null, NOW).state, "no-day");
  });

  test("the view says the same: the refusal in place of the button", async () => {
    reset(seed({ groupsOut: null }));
    markTested();
    assert.deepEqual((await viewAs("tess")).view.ask, { state: "refused", refusal: words.ASK_NEEDS_A_DAY });
    reset(seed());
    assert.deepEqual((await viewAs("tess")).view.ask, { state: "test-first", count: 5 });
    markTested();
    const ready = (await viewAs("tess")).view.ask;
    assert.deepEqual(
      { ...ready, names: [...ready.names].sort() },
      { state: "ready", count: 5, names: ["Rui Lane", "Sol Marsh", "Tam Reed", "Uma Cole", "Vic Hart"], notEmailed: 0, reasons: [] },
    );
  });

  test("emails everybody Not yet who can be emailed, once each, in the approved words, with the link to their own page", async () => {
    reset(seed());
    markTested();
    const answer = await ask("tess");
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(answer.body, { sent: 5, held: 0, suppressed: 0, failed: 0, justAsked: 0 });
    assert.deepEqual(
      world.mail.map((mail) => mail.to).sort(),
      ["rui@example.com", "sol@example.com", "tam@example.com", "uma@example.com", "vic@example.com"],
      "never the confirmed, never an offer not answered",
    );
    const rui = world.mail.find((mail) => mail.to === "rui@example.com");
    assert.equal(rui.subject, "Two quick things before we place you in a group");
    assert.equal(rui.kind, "application");
    const body = text(renderToStaticMarkup(rui.react));
    assert.ok(
      body.includes(
        "Hi Rui, we’re about to put people into groups for AGI Strategy. Please check that the times you gave us are still right, and tell us which campuses you can get to. It takes a minute. We’ll place you by Wed 28 Jan.",
      ),
      body,
    );
    assert.ok(body.includes("Check my times and campuses"));
    const link = `https://naisi.invalid${placing.freeConfirmPath(TERM, INTAKE)}`;
    assert.ok(renderToStaticMarkup(rui.react).includes(`href="${link}"`));
    // Each claim says how many and when, never an address.
    const claim = claimOf("rui");
    assert.equal(claim.kind, "free-confirm-reminder");
    assert.equal(claim.count, 1);
    assert.equal(claim.byUid, "tess");
    assert.ok(!JSON.stringify(claim).includes("@"));
  });

  test("the email's words, exactly", () => {
    // CHANGED ON PURPOSE: the email has a version for somebody with no times on file, so each call says which it draws.
    const email = askEmail.freeAskEmail({ firstName: "Ola", courseName: "A course", day: "Tue 13 Jul", link: "https://x.invalid/free", timesOnFile: true });
    assert.deepEqual(email, {
      subject: "Two quick things before we place you in a group",
      greeting: "",
      paragraphs: [
        "Hi Ola, we’re about to put people into groups for A course. Please check that the times you gave us are still right, and tell us which campuses you can get to. It takes a minute. We’ll place you by Tue 13 Jul.",
      ],
      button: { label: "Check my times and campuses", href: "https://x.invalid/free" },
      signOff: { name: "NAISI", role: "" },
    });
    assert.ok(askEmail.freeAskEmail({ firstName: "", courseName: "C", day: "D", link: "L", timesOnFile: true }).paragraphs[0].startsWith("Hi there, "));
    // ADDED: the version for somebody with no times on file, its approved words.
    assert.deepEqual(askEmail.freeAskEmail({ firstName: "Ola", courseName: "A course", day: "Tue 13 Jul", link: "https://x.invalid/free", timesOnFile: false }), {
      subject: "Two quick things before we place you in a group",
      greeting: "",
      paragraphs: [
        "Hi Ola, we’re about to put people into groups for A course. Please tell us when you’re free and which campuses you can get to. It takes a minute. We’ll place you by Tue 13 Jul.",
      ],
      button: { label: "Add my times and campuses", href: "https://x.invalid/free" },
      signOff: { name: "NAISI", role: "" },
    });
  });

  test("two presses at once email each person once", async () => {
    reset(seed());
    markTested();
    const [first, second] = await Promise.all([ask("tess"), ask("zach")]);
    assert.ok([first.status, second.status].includes(200));
    assert.equal(world.mail.length, 5, "one email each");
    for (const uid of ["rui", "sol", "tam", "uma", "vic"]) assert.equal(claimOf(uid).count, 1, uid);
  });

  test("the caps: one a day, three in all, to one person for one course; the count leaves them out and the page says why", async () => {
    reset(seed());
    markTested();
    await ask("tess");
    const again = await ask("tess");
    assert.deepEqual([again.status, again.body.error], [409, words.ASK_REFUSAL.countMoved], "asked today: nobody is left to ask");
    assert.equal(world.mail.length, 5);
    world.user = made.sessionOf("tess");
    assert.deepEqual(
      (await viewLib.loadWhenFreeView(world.db, world.user, TERM, INTAKE, new Date())).view.ask,
      { state: "nobody", reasons: ["5 asked already today."] },
      "the view, today: nobody can be asked, and why",
    );
    const nobody = text((await draw(FreePage, "tess")).html);
    assert.ok(nobody.includes("Nobody can be asked just now. 5 asked already today."), nobody);
    assert.ok(!nobody.includes("Ask 5 people"));
    // Three in all, on other days.
    world.db.seed(`courseNudges/${freeAsks.freeAskId(RUN.agiSpring, "rui")}`, { kind: "free-confirm-reminder", runId: RUN.agiSpring, uid: "rui", count: 3, day: "2027-01-01", dayCount: 1 });
    world.db.seed(`courseNudges/${freeAsks.freeAskId(RUN.agiSpring, "tam")}`, { kind: "free-confirm-reminder", runId: RUN.agiSpring, uid: "tam", count: 2, day: "2027-01-01", dayCount: 1 });
    const { reading } = await read("tess");
    const audience = await askLib.readAskAudience(world.db, reading, new Date("2027-01-20T12:00:00Z"), "Wed 28 Jan");
    assert.deepEqual(audience.sendable.map((each) => each.uid).sort(), ["sol", "tam", "uma", "vic"], "Rui has had three; Tam has had two");
    assert.equal(audience.notEmailed, 1, "Rui at the cap");
    assert.deepEqual(words.leftOutLines(audience.leftOut), ["1 asked three times already, the most for one course."]);
    assert.equal(freeAsks.FREE_ASKS_PER_DAY, 1);
    assert.equal(freeAsks.FREE_ASKS_IN_ALL, 3);
    assert.equal(freeAsks.freeAskAtCap({ count: 1, day: "2027-01-20", dayCount: 1 }, "2027-01-20"), true);
    assert.equal(freeAsks.freeAskAtCap({ count: 1, day: "2027-01-19", dayCount: 1 }, "2027-01-20"), false);
    assert.equal(freeAsks.freeAskAtCap(null, "2027-01-20"), false);
  });

  test("an email that did not go lets its claim go, so it counts against no cap", async () => {
    reset(seed());
    markTested();
    world.mailFate = (args) => (args.to === "rui@example.com" ? "suppressed" : "sent");
    const answer = await ask("tess");
    assert.deepEqual(answer.body, { sent: 4, held: 0, suppressed: 1, failed: 0, justAsked: 0 });
    assert.equal(claimOf("rui").count, 0);
    assert.equal(claimOf("rui").claimedAt, null);
  });

  test("somebody told their group by Publish is not asked: the email's day is no promise to them", async () => {
    reset(seed());
    markTested();
    for (const uid of ["rui", "tam"]) {
      world.db.seed(`courseEnrolments/${RUN.agiSpring}__${uid}`, { runId: RUN.agiSpring, uid, courseId: "c", groupId: G.wed, status: "active", role: "learner", allocatedEmailAt: t(4) });
    }
    const { view } = await viewAs("tess");
    assert.deepEqual([view.ask.state, view.ask.count, view.ask.notEmailed, view.ask.reasons], ["ready", 3, 2, ["2 already told their group."]]);
  });

  test("left out and why, each counted once under the first reason: told, no address we can email (none, or the do-not-email list), an offer not answered", async () => {
    reset(seed());
    markTested();
    unreachable();
    // Sol is also told his group: he is counted there, not again under no address.
    world.db.seed(`courseEnrolments/${RUN.agiSpring}__sol`, { runId: RUN.agiSpring, uid: "sol", courseId: "c", groupId: G.sun, status: "active", role: "learner", allocatedEmailAt: t(4) });
    // Xia was offered a place and has not answered; staff put her in a group all the same.
    world.db.seed(`courseEnrolments/${RUN.agiSpring}__xia`, { runId: RUN.agiSpring, uid: "xia", courseId: "c", groupId: G.sun, status: "active", role: "learner" });
    const { view } = await viewAs("tess");
    assert.deepEqual({ ...view.ask, names: [...view.ask.names].sort() }, {
      state: "ready",
      count: 3,
      names: ["Tam Reed", "Uma Cole", "Vic Hart"],
      notEmailed: 3,
      reasons: ["1 already told their group.", "1 with no address we can email.", "1 who haven’t answered their offer yet."],
    });
    const answer = await ask("zach", { emails: 3 });
    assert.equal(answer.status, 200);
    assert.deepEqual(world.mail.map((mail) => mail.to).sort(), ["tam@example.com", "uma@example.com", "vic@example.com"], "never the suppressed address, never Xia");
    assert.deepEqual(
      words.leftOutLines({ told: 2, today: 3, inAll: 1, noAddress: 4, unanswered: 5 }),
      [
        "2 already told their group.",
        "3 asked already today.",
        "1 asked three times already, the most for one course.",
        "4 with no address we can email.",
        "5 who haven’t answered their offer yet.",
      ],
      "in this order, the count first",
    );
  });

  test("the screen after a press where one address is on the do-not-email list and one send throws: only what went is said to be sent", async () => {
    reset(seed());
    markTested();
    unreachable();
    const before = (await viewAs("tess")).view.ask;
    assert.deepEqual([before.state, before.count, before.reasons], ["ready", 3, ["2 with no address we can email."]], "the suppressed address is never counted");
    world.mailFate = (args) => (args.to === "tam@example.com" ? "fail" : "sent");
    const answer = await ask("zach", { emails: 3 });
    assert.equal(answer.status, 200);
    assert.deepEqual(answer.body, { sent: 2, held: 0, suppressed: 0, failed: 1, justAsked: 0 });
    assert.deepEqual(world.mail.map((mail) => mail.to).sort(), ["uma@example.com", "vic@example.com"]);
    // What the page says, from the route's answer, as it draws it.
    const said = renderToStaticMarkup(createElement(AskedLine, { answer: answer.body }));
    assert.match(said, /role="status"/);
    assert.equal(text(said), "Emailed 2 people. 1 couldn’t be sent just now. Try again in a few minutes.");
    // And the page read again, as the press reads it: Tam can be asked again; the rest say why not.
    world.user = made.sessionOf("tess");
    const after = (await viewLib.loadWhenFreeView(world.db, world.user, TERM, INTAKE, new Date())).view.ask;
    assert.deepEqual(after, { state: "ready", count: 1, names: ["Tam Reed"], notEmailed: 4, reasons: ["2 asked already today.", "2 with no address we can email."] });
    assert.equal(words.askedWords({ sent: 1, failed: 0, held: 0, suppressed: 0 }), "Emailed 1 person.");
    assert.equal(words.askedWords({ sent: 0, failed: 0, held: 1, suppressed: 1 }), "Emailed 0 people. 2 couldn’t be sent just now. Try again in a few minutes.");
  });

  test("the screen after a press, through the page's own press: one address on the do-not-email list, one send that throws", async () => {
    reset(seed());
    markTested();
    unreachable();
    world.mailFate = (args) => (args.to === "tam@example.com" ? "fail" : "sent");
    const { view } = await viewAs("tess");
    // The stand-in's own record of state, emptied for this page (it is the object the stand-in module holds).
    const hooks = globalThis.__whenFreeHooks;
    Object.assign(hooks, { state: [], at: 0, refreshed: 0 });
    const draw = () => {
      hooks.at = 0;
      return pressPage.default({ view });
    };
    /** Every element in a drawn tree that `test` holds for, children first to last. */
    const all = (node, test, out = []) => {
      if (Array.isArray(node)) for (const each of node) all(each, test, out);
      else if (node && typeof node === "object" && "props" in node) {
        if (test(node)) out.push(node);
        all(node.props.children, test, out);
      }
      return out;
    };
    const realFetch = globalThis.fetch;
    const posted = [];
    let answered = null;
    try {
      // The press goes to the route itself, as the admin pressing it; the test waits on the same answer the page does.
      globalThis.fetch = (url, init) => {
        posted.push([url, JSON.parse(init.body)]);
        answered = call("zach", askRoute.POST, PARAMS, { body: JSON.parse(init.body) }).then((answer) => ({
          ok: answer.status >= 200 && answer.status < 300,
          json: async () => answer.body,
        }));
        return answered;
      };
      const [button] = all(draw(), (node) => node.props.children === "Ask 3 people" && typeof node.props.onClick === "function");
      assert.ok(button, "the button says how many it asks: the suppressed address is not counted");
      button.props.onClick();
      const [dialog] = all(draw(), (node) => typeof node.props.onConfirm === "function");
      assert.equal(dialog.props.open, true);
      let closed = false;
      dialog.props.onConfirm(null, () => {
        closed = true;
        dialog.props.onClose();
      });
      assert.ok(answered, "the press posted");
      await answered;
      for (let turn = 0; turn < 50 && !closed; turn += 1) await new Promise((resolve) => setImmediate(resolve));
      assert.ok(closed, "the press came back and closed the dialog");
      assert.deepEqual(posted, [["/api/admissions/forms/" + encodeURIComponent(TERM) + "/programmes/" + encodeURIComponent(INTAKE) + "/when-free/ask", { emails: 3 }]]);
      assert.equal(hooks.refreshed, 1, "the page is read again");
      const after = draw();
      const [line] = all(after, (node) => node.type === pressPage.AskedLine);
      assert.ok(line, "the page says how the press went");
      assert.deepEqual(line.props.answer, { sent: 2, held: 0, suppressed: 0, failed: 1, justAsked: 0 });
      const shown = pressPage.AskedLine(line.props);
      assert.deepEqual([shown.type, shown.props.role, shown.props.children], ["p", "status", "Emailed 2 people. 1 couldn’t be sent just now. Try again in a few minutes."]);
      assert.equal(all(after, (node) => typeof node.props.onConfirm === "function")[0].props.open, false);
      assert.deepEqual(world.mail.map((mail) => mail.to).sort(), ["uma@example.com", "vic@example.com"], "only what went is said to be sent");
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("each email names the day from the one function its confirm page asks: their own day ahead, their own day gone, none on their offer", async () => {
    // The run's day is later than the day the offers promised. Tam's own offer promised a day already gone; Sol's
    // promised none; Vic's place came by invitation.
    reset(seed({ groupsOut: "2099-02-06" }));
    world.db.seed(appPath("tam"), { ...world.db.read(appPath("tam")), result: { ...accepted(), groupsBy: "2020-03-04" } });
    world.db.seed(appPath("sol"), { ...world.db.read(appPath("sol")), result: { ...accepted(), groupsBy: null } });
    const { reading } = await read("tess");
    const audience = await askLib.readAskAudience(world.db, reading, NOW, "Fri 6 Feb");
    const days = Object.fromEntries(audience.sendable.map((person) => [person.uid, person.day]));
    assert.deepEqual(days, { rui: "Wed 28 Jan", sol: "Fri 6 Feb", tam: "Fri 6 Feb", uma: "Wed 28 Jan", vic: "Fri 6 Feb" });
    await askLib.sendFreeAsks(world.db, { reading, people: audience.sendable, actor: made.sessionOf("tess"), now: NOW });
    const said = (uid) => text(renderToStaticMarkup(world.mail.find((mail) => mail.to === `${uid}@example.com`).react));
    for (const [uid, why] of [["rui", "their own day ahead"], ["tam", "their own day gone"], ["sol", "none on their offer"], ["vic", "an invitation"]]) {
      const page = await freePageLib.loadFreeConfirmPage(world.db, uid, TERM, INTAKE, NOW);
      assert.equal(page.placeBy, days[uid], `${uid}, ${why}: the email and the page name one day`);
      assert.ok(said(uid).includes(`We’ll place you by ${page.placeBy}.`), `${uid}, ${why}`);
    }
  });

  test("somebody whose week has no time marked is Not yet, and is asked", async () => {
    reset(seed());
    markTested();
    await ask("tess");
    assert.ok(world.mail.some((mail) => mail.to === "vic@example.com"));
  });

  test("following the link records nothing", async () => {
    reset(seed());
    const before = everything();
    world.user = made.sessionOf("rui");
    const html = renderToStaticMarkup(await ConfirmPage({ params: Promise.resolve({ roundId: TERM, intakeId: INTAKE }) }));
    assert.ok(html.length > 0);
    assert.equal(everything(), before);
  });

  test("the test goes to the caller alone and is recorded; a reviewer and a view-as session are refused", async () => {
    reset(seed());
    assert.equal((await call("lloyd", testRoute.POST, PARAMS)).status, 404);
    assert.equal((await call("nadia", testRoute.POST, PARAMS)).status, 404);
    assert.equal((await call("tess", testRoute.POST, PARAMS, { viewAs: true })).status, 403);
    assert.equal(world.mail.length, 0);
    const answer = await call("tess", testRoute.POST, PARAMS);
    assert.deepEqual(answer.body, { ok: true, sentTo: "tess@example.com", standing: "fresh" });
    // CHANGED ON PURPOSE: the test is both versions of the email, with times on file and without, one email each.
    assert.deepEqual(world.mail.map((mail) => [mail.to, mail.subject, mail.kind]), [
      ["tess@example.com", "[Test] Two quick things before we place you in a group", "application-test"],
      ["tess@example.com", "[Test] Two quick things before we place you in a group", "application-test"],
    ]);
    const stored = world.db.read(settingsPath(INTAKE)).emailTests["free-confirm"];
    assert.equal(stored.byUid, "tess");
    assert.equal(stored.wording, askTest.freeAskFingerprint());
    assert.equal((await viewAs("tess")).view.ask.state, "ready");
  });

  test("the claims go with the person's account, and nobody else's do", async () => {
    reset(seed());
    markTested();
    // An admin presses here: the route's rate limit is per presser, and the lead has pressed often in this suite.
    assert.equal((await ask("zach")).status, 200);
    await accountDeletion.deleteCourseHandReminders(world.db, "rui");
    assert.equal(claimOf("rui"), undefined);
    assert.equal(claimOf("tam").count, 1);
  });
});
