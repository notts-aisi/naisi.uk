/**
 * SUGGEST GROUPS, CAMPUS BY CAMPUS, ON AN INTAKE'S PLACING BOARD (run via `npm test`).
 *
 * 1. THE CAMPUS PLANNER (`src/lib/applications/arrange/campusPlan.ts`), its
 *    rules as tables: each campus's groups from its own people first; people
 *    who can also get to a campus only to bring a group up to three or when
 *    they would otherwise have no group; a weekday and a weekend group; lists
 *    not said; a campus with two people; a group that stays empty; a new
 *    group from three; an online group; nobody placed moves and nobody held
 *    back is placed; a group's size counting the offers that name it, aimed
 *    at and never a wall; part of a group only when nothing else fits; never
 *    two groups at once.
 * 2. WHAT THE DIALOG SAYS (`suggestView.ts`, drawn by `SuggestionShown`).
 * 3. THE ROUTE, run for real against an in-memory intake through the real
 *    start and allocate routes: who may read it and use it (an admin, the
 *    intake's lead; a reviewer refused; the lead of the term's other intake,
 *    a facilitator, the run's track lead, a member, signed out and a view-as
 *    session told nothing), what "Use these groups" makes and places, a
 *    refusal said by name, a suggestion stale since it was shown refused and
 *    drawn again, and nobody emailed by any of it.
 * 4. THE BUTTON in the board's foot.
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
import { GROUPS_OUT, INTAKE, INTAKE_TWO, TERM, appPath, applySeed } from "./lib/intakeApplyWorld.mjs";
import { AGI, CAST, GRID, ROUND, RUN, groupDoc, makeWorld, runDoc, week } from "./lib/handoverWorld.mjs";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
globalThis.__suggestGroupsReact = { h: createElement };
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
const made = makeWorld("__intakeSuggestGroups", [
  ["firebase-admin/firestore", FIRESTORE],
  ...[...STYLESHEETS].map((path) => [path, CLASS_NAMES]),
  ["next/link", "export default ({ href, className, children }) => globalThis.__suggestGroupsReact.h('a', { href, className }, children);"],
  [
    "next/navigation",
    "export const useRouter = () => ({ refresh() {}, push() {}, replace() {} });\n" +
      "export function redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { redirectTo: to }); }\n" +
      "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }\n" +
      "export const usePathname = () => '/';\nexport const useSearchParams = () => new URLSearchParams();",
  ],
  [
    "@/features/applications/editor/controls",
    "export function DialogFrame({ title, children, actions }) { const h = globalThis.__suggestGroupsReact.h; return h('section', { 'data-dialog': title }, h('h2', null, title), children, h('footer', null, actions)); }",
  ],
]);
const { world, reset, loadTs, call, everything, formRoute } = made;

const planLib = await loadTs(join("lib", "applications", "arrange", "campusPlan.ts"));
const viewLib = await loadTs(join("lib", "applications", "intakes", "placing", "suggestView.ts"));
const modelLib = await loadTs(join("lib", "applications", "intakes", "placing", "model.ts"));
const words = await loadTs(join("lib", "applications", "intakes", "placing", "suggestWords.ts"));
const dialogLib = await loadTs(join("features", "applications", "groups", "SuggestGroups.tsx"));
const TABS = join("app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "(tabs)");
const { default: GroupsPage } = await loadTs(join(TABS, "groups", "page.tsx"));
const R = { suggest: await formRoute("programmes", "[programmeId]", "placing", "suggest") };
const suggestLib = await made.lib("applications", "intakes", "placing", "suggest.ts");
const loadLib = await made.lib("applications", "intakes", "placing", "load.ts");
const boardWords = await made.lib("applications", "intakes", "placing", "words.ts");
const sizeLib = await made.lib("applications", "intakes", "placing", "size.ts");
const doorsLib = await made.lib("courses", "groupTimes", "startDoors.ts");
const { default: AskElsewhere } = await loadTs(join("features", "applications", "groups", "AskElsewhere.tsx"));

const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/\s+/g, " ")
    .trim();

// ---------------------------------------------------------------------------
// 1. The planner, as tables
// ---------------------------------------------------------------------------

const toMinutes = (clock) => {
  const [h, m] = clock.split(":").map(Number);
  return h * 60 + m;
};
/** A week free in these spans, by weekday (0 is Sunday): the one reading's shape, a predicate. */
const freeIn = (spans) => ({
  kind: "given",
  covers: (session) => {
    const start = toMinutes(session.startTimeLocal);
    const end = start + session.durationMinutes;
    return (spans[session.weekday] ?? []).some(([from, to]) => toMinutes(from) <= start && end <= toMinutes(to));
  },
});
const NAMES = {
  ada: "Ada Moss",
  bo: "Bo Linden",
  cy: "Cy Hollis",
  di: "Di Marsh",
  ed: "Ed Quill",
  fay: "Fay Orme",
  gus: "Gus Penn",
  hal: "Hal Vane",
  ivy: "Ivy Crane",
  jo: "Jo Teal",
  kit: "Kit Rowe",
  lu: "Lu Shaw",
};
const UP = "university-park";
const JU = "jubilee";
const SB = "sutton-bonington";
/** Somebody to place: their week, their main campus, where else on weekdays and at weekends ("" for not said). */
const person = (uid, spans, main, weekday = [], weekend = main ? [main] : [], extra = {}) => ({
  uid,
  name: NAMES[uid] ?? uid,
  week: freeIn(spans),
  campuses: { mainCampus: main, weekdayCampuses: weekday === "" ? null : weekday, weekendCampuses: weekend === "" ? null : weekend },
  groupId: null,
  heldBack: false,
  otherSessions: [],
  ...extra,
});
const group = (id, weekday, start, campus, extra = {}) => ({
  id,
  name: `Group ${id.toUpperCase()}`,
  session: { weekday, startTimeLocal: start, durationMinutes: 120 },
  campus,
  count: 0,
  size: 15,
  offers: 0,
  memberUids: [],
  ...extra,
});
/** Somebody placed already, in `id`, free at its time: counted in it, as the board counts. */
const member = (uid, groupId, spans, main) => person(uid, spans, main, [], main ? [main] : [], { groupId });
const NEXT = ["Group N", "Group O", "Group P", "Group Q"];
const plan = (groups, people, over = {}) =>
  planLib.planByCampus({ groups, people, grid: GRID, minutes: 120, newSize: 15, names: (taken) => NEXT.find((name) => !taken.includes(name)) ?? "Group Z", ...over });
const seatsOf = (planned) =>
  Object.fromEntries(planned.groups.filter((each) => each.adds.length > 0).map((each) => [each.key, each.adds.map((seat) => `${seat.uid}:${seat.how}${seat.part ? `:${seat.part}` : ""}`).sort()]));
/** The placing board over the same groups and people, by the board's own function: what its panel says of each. */
const boardOf = (people, groups) =>
  modelLib.placingBoardOf({
    roundId: TERM,
    programmeId: INTAKE,
    runId: "run-1",
    choice: "all",
    kind: "fellowship",
    grid: GRID,
    peoplePerGroup: 15,
    groups: groups.map((each) => ({ id: each.id, name: each.name, session: each.session, campus: each.campus, facilitatorUids: [], room: each.room ?? "Room 1", capacity: each.size ?? null })),
    people: people.map((each) => ({
      uid: each.uid,
      name: each.name,
      status: each.groupId === null ? "coming" : "placed",
      group: each.groupId === null ? null : { id: each.groupId, name: groups.find((g) => g.id === each.groupId)?.name ?? "" },
      week: each.week,
      campuses: each.campuses,
      confirmedAt: null,
    })),
    facilitators: [],
    offered: [],
    heldBack: new Set(people.filter((each) => each.heldBack).map((each) => each.uid)),
    otherPlaces: new Map(people.filter((each) => each.otherSessions.length > 0).map((each) => [each.uid, [{ courseName: each.otherCourse ?? "", sessions: each.otherSessions }]])),
    askElsewhereTested: true,
  });
const shown = (planned, people, groups = []) =>
  viewLib.suggestViewOf({
    plan: planned,
    people: people.map((each) => ({ uid: each.uid, name: each.name, campuses: each.campuses, week: each.week, placed: each.groupId !== null, heldBack: each.heldBack })),
    groups: groups.map((each) => ({ id: each.id, name: each.name, room: each.room ?? "Room 1", campus: each.campus, session: each.session })),
    board: boardOf(people, groups),
    grid: GRID,
    askTested: true,
  });
const rowsOf = (view) => Object.fromEntries(view.tables.flatMap((table) => table.rows.map((row) => [row.name, row])));

describe("1. the campus planner", () => {
  test("each campus's groups take their own people first: somebody who could also get elsewhere stays at their own", () => {
    const groups = [group("a", 1, "10:00", UP, { count: 4 }), group("b", 1, "10:00", JU, { count: 4 })];
    const people = [person("ada", { 1: [["10:00", "12:00"]] }, UP), person("bo", { 1: [["10:00", "12:00"]] }, JU, [UP])];
    const planned = plan(groups, people);
    assert.deepEqual(seatsOf(planned), { a: ["ada:main"], b: ["bo:main"] });
    assert.deepEqual(planned.leftOut, []);
    assert.deepEqual(planned.tooFew, []);
    const rows = rowsOf(shown(planned, people, groups));
    assert.deepEqual(rows["Group A"].changes, [{ text: "Adds Ada Moss", sub: "Main campus is here" }]);
    assert.deepEqual(rows["Group B"].changes, [{ text: "Adds Bo Linden", sub: "Main campus is here" }]);
  });

  test("a weekday group: somebody from another campus goes there only when they would otherwise have no group, and the row says so", () => {
    const groups = [group("a", 2, "14:00", JU, { count: 5 }), group("b", 5, "13:00", UP, { count: 4 })];
    const people = [person("cy", { 2: [["14:00", "16:00"]] }, UP, [JU])];
    const planned = plan(groups, people);
    assert.deepEqual(seatsOf(planned), { a: ["cy:also"] });
    assert.deepEqual(planned.tooFew, [{ campus: UP, uids: ["cy"] }]);
    const view = shown(planned, people, groups);
    assert.deepEqual(rowsOf(view)["Group A"].changes, [{ text: "Adds Cy Hollis", sub: "From University Park: can get here on weekdays" }]);
    assert.deepEqual(view.boxes, [
      {
        heading: "University Park: 1 person, too few for a new group.",
        lines: [{ strong: null, text: "Cy Hollis can get to Jubilee on weekdays, so they’re in Group A above.", ask: null }],
      },
    ]);
  });

  test("a weekend group: the weekend list once said; a main campus left out of weekends is never used; lists not said count the main campus only", () => {
    const groups = [group("a", 0, "14:00", UP, { count: 3 })];
    const sunday = { 0: [["14:00", "16:00"]] };
    const people = [
      person("ada", sunday, UP, [], [UP]),
      person("bo", sunday, UP, [], []),
      person("cy", sunday, JU, [], [JU, UP]),
      person("di", sunday, JU, "", ""),
    ];
    const planned = plan(groups, people);
    assert.deepEqual(seatsOf(planned), { a: ["ada:main", "cy:also"] });
    assert.deepEqual(
      planned.leftOut.map((each) => [each.uid, each.reason]),
      [["bo", "no-group-possible"], ["di", "nothing-fits"]],
      "Bo said nowhere at weekends and nowhere else on weekdays; Di has said no list, so Di counts at Jubilee alone",
    );
    const row = rowsOf(shown(planned, people, groups))["Group A"];
    assert.deepEqual(row.changes, [
      { text: "Adds Ada Moss", sub: "Main campus is here" },
      { text: "Adds Cy Hollis", sub: "From Jubilee: can get here at weekends" },
    ]);
  });

  test("a campus with two people: too few for a new group, each with no group possible at their campus and the board's ask", () => {
    const wednesday = { 3: [["10:00", "12:00"]] };
    const people = [person("ed", wednesday, JU), person("fay", wednesday, JU)];
    const planned = plan([], people);
    assert.deepEqual(seatsOf(planned), {});
    assert.deepEqual(planned.groups, [], "two are too few to start a group");
    assert.deepEqual(planned.leftOut.map((each) => [each.uid, each.reason]), [["ed", "no-group-possible"], ["fay", "no-group-possible"]]);
    const view = shown(planned, people);
    assert.deepEqual(view.boxes, [
      {
        heading: "Jubilee: 2 people, too few for a new group.",
        lines: [
          { strong: "Ed Quill: no group possible at their campus.", text: " They ticked nowhere else.", ask: { uid: "ed", name: "Ed Quill" } },
          { strong: "Fay Orme: no group possible at their campus.", text: " They ticked nowhere else.", ask: { uid: "fay", name: "Fay Orme" } },
        ],
      },
    ]);
    assert.deepEqual(view.couldnt, [], "said in the box, not again below");
    assert.equal(view.places, 0);
  });

  test("a group that stays empty: one person could make it, and goes to a group with people in it", () => {
    const groups = [group("a", 1, "10:00", UP, { count: 5 }), group("b", 3, "16:00", UP)];
    const people = [person("gus", { 1: [["10:00", "12:00"]], 3: [["16:00", "18:00"]] }, UP)];
    const planned = plan(groups, people);
    assert.deepEqual(seatsOf(planned), { a: ["gus:main"] });
    const row = rowsOf(shown(planned, people, groups))["Group B"];
    assert.deepEqual([row.people, row.fits, row.empty, row.changes], ["0 of 15", "Nobody in it", true, [{ text: "Nothing. Only Gus Penn could make it", sub: null }]]);
  });

  test("a new group, only from three who can make one time at their own campus, made only when used", () => {
    const tuesday = { 2: [["17:00", "19:00"]] };
    const three = [person("ada", tuesday, JU), person("bo", tuesday, JU), person("cy", tuesday, JU)];
    const planned = plan([], three);
    assert.equal(planned.groups.length, 1);
    const [made] = planned.groups;
    assert.deepEqual([made.key, made.id, made.name, made.campus, made.session], ["new-1", null, "Group N", JU, { weekday: 2, startTimeLocal: "17:00", durationMinutes: 120 }]);
    assert.deepEqual(seatsOf(planned), { "new-1": ["ada:main", "bo:main", "cy:main"] });
    const row = rowsOf(shown(planned, three))["Group N"];
    assert.deepEqual([row.when, row.people, row.fits, row.changes], [
      "New group, Tuesdays, 5pm to 7pm",
      "3 of 15",
      "All of it for 3",
      [{ text: "Starts with Ada Moss, Bo Linden and Cy Hollis", sub: null }],
    ]);
    assert.deepEqual(plan([], three.slice(0, 2)).groups, [], "two are too few");
  });

  test("up to three with somebody who can also get there: two of the campus's own and one from another", () => {
    const tuesday = { 2: [["17:00", "19:00"]] };
    const people = [person("ada", tuesday, JU), person("bo", tuesday, JU), person("hal", tuesday, UP, [JU])];
    const planned = plan([], people);
    assert.deepEqual(seatsOf(planned), { "new-1": ["ada:main", "bo:main", "hal:also"] });
    const view = shown(planned, people);
    assert.deepEqual(rowsOf(view)["Group N"].changes, [
      { text: "Starts with Ada Moss and Bo Linden", sub: null },
      { text: "Adds Hal Vane", sub: "From University Park: can get here on weekdays" },
    ]);
    assert.deepEqual(view.boxes, [
      { heading: "University Park: 1 person, too few for a new group.", lines: [{ strong: null, text: "Hal Vane can get to Jubilee on weekdays, so they’re in Group N above.", ask: null }] },
    ]);
  });

  test("an online group takes anybody free then, after their own campus's groups", () => {
    const groups = [group("o", 4, "12:00", "online", { count: 3 }), group("s", 4, "12:00", SB, { count: 3 })];
    const thursday = { 4: [["12:00", "14:00"]] };
    const people = [person("ivy", thursday, SB), person("jo", thursday, JU)];
    const planned = plan(groups, people);
    assert.deepEqual(seatsOf(planned), { s: ["ivy:main"], o: ["jo:online"] });
    const view = shown(planned, people, groups);
    assert.deepEqual(rowsOf(view)["Group O"].changes, [{ text: "Adds Jo Teal", sub: null }]);
    assert.deepEqual(view.boxes, [{ heading: "Jubilee: 1 person, too few for a new group.", lines: [{ strong: null, text: "Jo Teal is in Group O above, which meets online.", ask: null }] }]);
  });

  test("nobody already placed moves, nobody held back is placed, and nobody is put in a group meeting at the time of their other course's", () => {
    const groups = [group("a", 1, "10:00", UP, { count: 1, memberUids: ["kit"] })];
    const monday = { 1: [["10:00", "12:00"]] };
    const people = [
      member("kit", "a", { 3: [["10:00", "12:00"]] }, UP),
      person("lu", monday, UP, [], [UP], { heldBack: true }),
      person("ada", monday, UP, [], [UP], { otherSessions: [{ weekday: 1, startTimeLocal: "11:00", durationMinutes: 60 }] }),
    ];
    const planned = plan(groups, people);
    assert.deepEqual(seatsOf(planned), {});
    assert.deepEqual(planned.leftOut.map((each) => each.uid), ["ada"], "the held back are not listed: they are held on purpose");
    const row = rowsOf(shown(planned, people, groups))["Group A"];
    assert.deepEqual([row.fits, row.changes], ["None for Kit Rowe", [{ text: "Nothing.", sub: null }]]);
  });

  test("a group's size counts the offers naming it, is aimed at and never a wall: past it only where nothing else fits, with the board's warning", () => {
    const monday = { 1: [["10:00", "12:00"]] };
    const people = [person("ada", monday, UP), person("bo", monday, UP)];
    const open = plan([group("a", 1, "10:00", UP, { count: 2, size: 4 })], people);
    assert.deepEqual(rowsOf(shown(open, people, [group("a", 1, "10:00", UP)]))["Group A"].over, null);
    const offered = plan([group("a", 1, "10:00", UP, { count: 2, size: 4, offers: 1 })], people);
    assert.deepEqual(seatsOf(offered), { a: ["ada:main", "bo:main"] }, "one seat left after the offer, and the second goes past it");
    const row = rowsOf(shown(offered, people, [group("a", 1, "10:00", UP)]))["Group A"];
    assert.deepEqual([row.people, row.over], ["4 of 4", "1 over"]);
  });

  test("part of a group only when nothing else fits, and the row says how much", () => {
    const groups = [group("a", 1, "10:00", UP, { count: 2, memberUids: ["kit", "lu"] })];
    const people = [
      member("kit", "a", { 1: [["10:00", "12:00"]] }, UP),
      member("lu", "a", { 1: [["10:00", "12:00"]] }, UP),
      person("ada", { 1: [["10:00", "11:00"]] }, UP),
    ];
    const planned = plan(groups, people);
    assert.deepEqual(seatsOf(planned), { a: ["ada:main:60"] });
    assert.equal(rowsOf(shown(planned, people, groups))["Group A"].fits, "All of it for 2, 1 hour for Ada Moss");
  });

  test("somebody already in a group who can't get there; groups with no room or no campus; why somebody is left", () => {
    const groups = [group("a", 1, "10:00", SB, { count: 1, memberUids: ["kit"], room: "" }), { ...group("z", 2, "10:00", null), room: "Room 2" }];
    const people = [
      person("kit", { 1: [["10:00", "12:00"]] }, UP, [], [UP], { groupId: "a" }),
      person("ada", { 1: [["09:00", "11:30"]] }, UP, [JU]),
      { ...person("bo", {}, UP), week: { kind: "not-on-file" } },
    ];
    const planned = plan(groups, people);
    assert.deepEqual(planned.untouched, ["z"]);
    const view = shown(planned, people, groups);
    assert.deepEqual(rowsOf(view)["Group A"].changes, [{ text: "Nothing. Kit Rowe, already in it, can’t get here", sub: null }]);
    assert.deepEqual(
      view.couldnt.map((each) => [each.text, each.room?.groupId ?? null, each.campus?.groupId ?? null]),
      [
        ["Place Ada Moss, who is only free on Mondays.", null, null],
        ["Place Bo Linden, who is yet to say when they’re free.", null, null],
        ["Find a room for Group A.", "a", null],
        ["Choose a campus for Group Z.", null, "z"],
      ],
    );
  });

  test("the words for why somebody is left, from what Worth knowing says of their week", () => {
    const why = (over) => words.whoIsWords({ noWeek: false, summary: null, mainCampus: true, freeAtNoGroupTime: false, ...over });
    assert.equal(why({ summary: "Only before noon" }), "only free before noon");
    assert.equal(why({ summary: "Only Saturdays after 2pm" }), "only free on Saturdays after 2pm");
    assert.equal(why({ summary: "No Tuesdays or Wednesdays" }), "not free on Tuesdays or Wednesdays");
    assert.equal(why({ mainCampus: false }), "yet to say a main campus");
    assert.equal(why({ freeAtNoGroupTime: true }), "free at no time a group meets");
    assert.equal(why({}), null, "none of those is the reason: the board's own words instead");
    assert.equal(words.noGroupFitsWords("Ada Moss"), "Place Ada Moss. No group fits.");
  });

  // A week with no summary to say: free on every weekday, morning and afternoon.
  const EVERY_WEEKDAY = Object.fromEntries([1, 2, 3, 4, 5].map((day) => [day, [["10:00", "12:00"], ["14:00", "16:00"]]]));
  const leftLine = (groups, people) => shown(plan(groups, people), people, groups).couldnt.map((each) => each.text);

  /** What the board's panel says of somebody it would place: its "Place in {group}", then what that placement asks, by the board's own functions. */
  const boardWouldSay = (board, uid) => {
    const best = board.people[uid].best;
    return [`${board.people[uid].name}: ${boardWords.placeInWords(board.groups[best].name)}.`, ...modelLib.barsOfPlacing(board, uid, best).map((bar) => bar.lead)].join(" ");
  };

  test("somebody the suggestion leaves, said in the board's own words: the group its Place in names and what that asks, its campus reason, Worth knowing", () => {
    // Free when Group A meets, at their own campus, which is when their group on another course meets: the board names
    // Group A, and placing them there asks its two-groups bar.
    const fay = person("fay", EVERY_WEEKDAY, UP, [], [UP], { otherSessions: [{ weekday: 3, startTimeLocal: "10:00", durationMinutes: 120 }], otherCourse: "Second Course" });
    const atA = [group("a", 3, "10:00", UP, { count: 3 })];
    const clashBoard = boardOf([fay], atA);
    assert.equal(clashBoard.people.fay.best, "a", "the board's Place in names Group A");
    assert.deepEqual(leftLine(atA, [fay]), [boardWouldSay(clashBoard, "fay")], "the dialog's line is the board's");
    assert.deepEqual(leftLine(atA, [fay]), ["Fay Orme: Place in Group A. Fay Orme also has a place on Second Course, and that group meets at the same time."]);

    // Free when the only group meets, and it has no campus set: the board names it; the suggestion leaves it as it is.
    const ed = person("ed", EVERY_WEEKDAY, UP);
    const noCampus = [group("z", 2, "14:00", null, { count: 3 })];
    const noCampusBoard = boardOf([ed], noCampus);
    assert.equal(noCampusBoard.people.ed.best, "z", "the board's Place in names Group Z");
    assert.deepEqual(leftLine(noCampus, [ed]), [boardWouldSay(noCampusBoard, "ed"), "Choose a campus for Group Z."], "the dialog's line is the board's");
    assert.deepEqual(leftLine(noCampus, [ed]), ["Ed Quill: Place in Group Z.", "Choose a campus for Group Z."]);

    // Free for the whole of an empty group at their own campus, too few to start it: the board names it.
    const ivy = person("ivy", EVERY_WEEKDAY, JU, "", "");
    const empty = [group("e", 4, "14:00", JU)];
    assert.deepEqual(leftLine(empty, [ivy]), [boardWouldSay(boardOf([ivy], empty), "ivy")]);
    assert.deepEqual(leftLine(empty, [ivy]), ["Ivy Crane: Place in Group E."]);

    // Free when Group A meets, at a campus they are counted out of (lists not said: their main campus only): the
    // board's own reason for them, Send groups' words.
    const di = person("di", EVERY_WEEKDAY, UP, "", "");
    const atSb = [group("a", 1, "10:00", SB, { count: 3 })];
    assert.equal(boardOf([di], atSb).people.di.best, null, "the board names no group");
    assert.equal(modelLib.whyNoGroupOf(di, atSb).noneTheyCanGetTo, true);
    assert.deepEqual(leftLine(atSb, [di]), [words.noCampusFitsWords("Di Marsh")]);
    assert.deepEqual(leftLine(atSb, [di]), ["Place Di Marsh. Every group that fits when they’re free is at a campus they said they can’t get to."]);

    // Free for part of the one group, which nobody is in: Worth knowing says no group fits, and so does the dialog.
    const jo = person("jo", EVERY_WEEKDAY, UP, "", "");
    const late = [group("a", 1, "11:00", UP)];
    assert.equal(boardOf([jo], late).people.jo.worth.text, "No group fits");
    assert.deepEqual(leftLine(late, [jo]), ["Place Jo Teal. No group fits."]);

    // No group to set them against and too few for one: the board says nothing of why, so neither does the dialog.
    const lu = person("lu", EVERY_WEEKDAY, UP, "", "");
    assert.equal(boardOf([lu], []).people.lu.worth, null);
    assert.deepEqual(leftLine([], [lu]), ["Place Lu Shaw."]);

    // Not a minute of any group's time in their week.
    const afternoons = Object.fromEntries([1, 2, 3, 4, 5].map((day) => [day, [["14:00", "16:00"]]]));
    assert.deepEqual(leftLine([group("a", 3, "10:00", UP, { count: 3 })], [person("gus", afternoons, UP, "", "")]), ["Place Gus Penn, who is free at no time a group meets."]);
  });

  test("\"free at no time a group meets\" counts the new groups the suggestion makes: never said under a new group at a time they are free", () => {
    // The run's one group meets on Saturday mornings; three of Jubilee's own start a new group on Wednesdays at 2pm.
    const wednesday = { 3: [["14:00", "16:00"]] };
    const people = [person("ada", wednesday, JU), person("bo", wednesday, JU), person("cy", wednesday, JU), person("lu", EVERY_WEEKDAY, UP, "", "")];
    const groups = [group("s", 6, "10:00", JU)];
    const planned = plan(groups, people);
    const view = shown(planned, people, groups);
    const made = view.tables.flatMap((table) => table.rows).find((row) => row.when.startsWith("New group"));
    assert.equal(made?.when, "New group, Wednesdays, 2pm to 4pm", JSON.stringify(view.tables));
    assert.deepEqual(planned.leftOut, [{ uid: "lu", reason: "nothing-fits" }]);
    // Free when the new group meets, at a campus they are counted out of: not "free at no time"; the board's own words.
    assert.deepEqual(view.couldnt.map((each) => each.text), ["Place Lu Shaw. No group fits.", "Find a room for Group N."]);
  });

  test("nothing to suggest: \"Everybody is placed\" only when everybody is; somebody held back and not placed, nobody left to place", () => {
    const groups = [group("a", 1, "10:00", UP, { count: 1, memberUids: ["kit"] })];
    const kit = member("kit", "a", { 1: [["10:00", "12:00"]] }, UP);
    const drawn = (view) =>
      text(renderToStaticMarkup(createElement(dialogLib.SuggestionShown, { view: { ...view, print: "0".repeat(64) }, roundId: TERM, programmeId: INTAKE, onChanged() {} })));
    const everybody = shown(plan(groups, [kit]), [kit], groups);
    assert.equal(everybody.nothing, words.EVERYBODY_PLACED);
    assert.equal(drawn(everybody), "Everybody is placed. There is nothing to suggest.");
    const people = [kit, person("lu", {}, UP, [], [UP], { heldBack: true })];
    const held = shown(plan(groups, people), people, groups);
    assert.equal(held.nothing, words.NOBODY_LEFT_TO_PLACE);
    assert.equal(drawn(held), "Nobody is left to place. There is nothing to suggest.");
    assert.equal(shown(plan(groups, []), [], groups).nothing, words.NOBODY_LEFT_TO_PLACE, "nobody holds a place");
    const one = person("ada", { 1: [["10:00", "12:00"]] }, UP);
    assert.equal(shown(plan(groups, [kit, one]), [kit, one], groups).nothing, null, "somebody is left to place");
  });

  test("a campus's too-few box names only those who went elsewhere or have no group possible, and is not drawn with nobody to name", () => {
    // Two of Jubilee's own left after its group is full: one goes past its size there, the other only fits part of it.
    const groups = [group("a", 4, "10:00", JU, { count: 3, size: 3, memberUids: [] })];
    const people = [person("ivy", { 4: [["10:00", "12:00"]] }, JU), person("jo", { 4: [["10:00", "11:00"]] }, JU)];
    const planned = plan(groups, people);
    assert.deepEqual(seatsOf(planned), { a: ["ivy:main", "jo:main:60"] });
    assert.deepEqual(shown(planned, people, groups).boxes, [], "both are at their own campus: no box");
    // Two of University Park's own whom no group they can get to fits: no box with a heading alone; each is under what
    // else it couldn't do, with the board's own reason.
    const nowhere = [person("hal", EVERY_WEEKDAY, UP, "", ""), person("kit", EVERY_WEEKDAY, UP, "", "")];
    const view = shown(plan([group("s", 2, "10:00", SB, { count: 3 })], nowhere), nowhere, [group("s", 2, "10:00", SB)]);
    assert.deepEqual(view.boxes, []);
    assert.deepEqual(view.couldnt.map((each) => each.text), [words.noCampusFitsWords("Hal Vane"), words.noCampusFitsWords("Kit Rowe")]);
  });
});

// ---------------------------------------------------------------------------
// 2. The world, for the route
// ---------------------------------------------------------------------------

for (const [uid, name] of Object.entries(NAMES)) CAST[uid] ??= session(uid, "member", false, name);

const DAY = 24 * 60 * 60 * 1000;
const t = (days) => new Date(Date.UTC(2027, 0, 12, 10) + days * DAY);
const SPRING = RUN.agiSpring;
const G = { mon: "agi-spring-mon__grp00081", sun: "agi-spring-sun__grp00082" };
const slot = (weekday, startTimeLocal, location = "") => ({ weekday, startTimeLocal, durationMinutes: 120, location, meetingUrl: null, notes: "" });
const PARAMS = { roundId: TERM, programmeId: INTAKE };

const sentApp = (uid, extra = {}) => ({
  termId: TERM,
  intakeId: INTAKE,
  uid,
  courseId: null,
  email: `${uid}@example.com`,
  displayName: NAMES[uid],
  via: "form",
  stage: "sent",
  answers: {},
  sharedSnapshot: null,
  sentAt: t(0),
  afterDeadline: false,
  createdAt: t(0),
  updatedAt: t(1),
  result: { outcome: "accept", sentAt: t(1), message: "", bookingLink: null, suggestedIntake: null, replyBy: null, groupsBy: GROUPS_OUT },
  reply: { answer: "coming", at: t(2), reason: "" },
  ...extra,
});
const saved = ({ usual, main, weekday = [], weekend = [main] }) => ({ grid: { ...GRID }, usualWeek: { ...usual }, weeks: {}, mainCampus: main, weekdayCampuses: weekday, weekendCampuses: weekend });
const row = (uid) => ({ runId: SPRING, courseId: "c", uid, displayName: NAMES[uid] ?? uid, status: "accepted", fromForm: { roundId: TERM, programmeId: INTAKE }, createdAt: t(0), updatedAt: t(0) });

/**
 * The intake's run with two groups of two hours: Mondays at 10am at
 * University Park (Room 3; Kit sits in it) and Sundays at 2pm at Jubilee (no
 * room, nobody in it). To place: Ada and Bo free Mondays 10am to noon at
 * University Park (into Group A); Cy, Di and Ed free Wednesdays 4pm to 6pm
 * at Sutton Bonington (a new group); Fay, Jubilee and nowhere else, free
 * Thursday mornings only (no group possible at their campus).
 */
function seed(over = {}) {
  const base = applySeed({ intake: { week1: "2027-02-15" } });
  base[`courseRuns/${SPRING}`] = runDoc({ label: "Spring 2027", status: "running", startDate: "2027-02-15", trackLeadUids: ["yusuf"], groupsGoOutOn: GROUPS_OUT });
  base[`courseGroups/${G.mon}`] = groupDoc({ runId: SPRING, name: "Group A", session: slot(1, "10:00", "Room 3"), campus: UP, facilitatorUids: ["claudia"], capacity: null, memberCount: 1 });
  base[`courseGroups/${G.sun}`] = groupDoc({ runId: SPRING, name: "Group B", session: slot(0, "14:00"), campus: JU, facilitatorUids: [], capacity: null });
  for (const uid of Object.keys(NAMES)) base[`users/${uid}`] = userDoc(CAST[uid]);
  for (const uid of ["tess", "lloyd", "nadia"]) base[`users/${uid}`] = { ...base[`users/${uid}`], admissionsReviewer: true };
  for (const uid of ["ada", "bo", "cy", "di", "ed", "fay", "kit"]) {
    base[appPath(uid)] = sentApp(uid);
    base[`courseApplications/${SPRING}__${uid}`] = row(uid);
  }
  const monday = week({ 1: [["10:00", "12:00"]] });
  const wednesday = week({ 3: [["16:00", "18:00"]] });
  base["availability/ada"] = saved({ usual: monday, main: UP });
  base["availability/bo"] = saved({ usual: monday, main: UP });
  base["availability/kit"] = saved({ usual: monday, main: UP });
  for (const uid of ["cy", "di", "ed"]) base[`availability/${uid}`] = saved({ usual: wednesday, main: SB });
  base["availability/fay"] = saved({ usual: week({ 4: [["09:00", "11:00"]] }), main: JU });
  base[`courseEnrolments/${SPRING}__kit`] = { runId: SPRING, uid: "kit", courseId: "c", groupId: G.mon, status: "active", role: "learner" };
  return { ...base, ...over };
}

const OUTSIDERS = [
  ["nadia", "the lead of the term's other intake"],
  ["claudia", "a facilitator of one of the run's groups"],
  ["yusuf", "the run's track lead"],
  ["ada", "a person holding a place"],
  ["nobody", "a member on nothing"],
];

const read = (who, options = {}) => call(who, R.suggest.GET, options.params ?? PARAMS, { viewAs: options.viewAs });
const use = (who, body, options = {}) => call(who, R.suggest.POST, options.params ?? PARAMS, { body, viewAs: options.viewAs });
const groupNamed = (name) =>
  world.db
    .paths()
    .filter((path) => path.startsWith("courseGroups/"))
    .map((path) => ({ id: path.slice("courseGroups/".length), ...world.db.read(path) }))
    .find((each) => each.name === name && each.runId === SPRING);
const seatOf = (uid) => world.db.read(`courseEnrolments/${SPRING}__${uid}`)?.groupId ?? null;

describe("3. the route", () => {
  test("the suggestion, read by the intake's lead and an admin: words and ids alone, nothing written", async () => {
    reset(seed());
    const before = everything();
    for (const who of ["tess", "zach"]) {
      const answer = await read(who);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.deepEqual(Object.keys(answer.body), ["suggestion"]);
      const view = answer.body.suggestion;
      assert.deepEqual(Object.keys(view).sort(), ["askTested", "boxes", "columns", "couldnt", "nothing", "placed", "places", "print", "tables"]);
      assert.equal(view.nothing, null, "people are left to place");
      assert.match(view.print, /^[0-9a-f]{64}$/);
      assert.deepEqual(view.placed, { strong: "6 of 7 placed.", rest: " Main campus first. People go to another campus they can get to only if they’d have no group." });
      const rows = rowsOf(view);
      assert.deepEqual(rows["Group A"].changes, [{ text: "Adds Ada Moss and Bo Linden", sub: "Main campus is here" }]);
      assert.deepEqual(rows["Group A"].people, "3 of 15");
      assert.deepEqual([rows["Group B"].fits, rows["Group B"].changes], ["Nobody in it", [{ text: "Nothing.", sub: null }]]);
      assert.deepEqual([rows["Group C"].when, rows["Group C"].changes], ["New group, Wednesdays, 4pm to 6pm", [{ text: "Starts with Cy Hollis, Di Marsh and Ed Quill", sub: null }]]);
      assert.deepEqual(view.boxes.map((box) => box.heading), ["Jubilee: 1 person, too few for a new group."]);
      assert.deepEqual(view.couldnt.map((each) => each.text), ["Find a room for Group B.", "Find a room for Group C."]);
      assert.equal(view.places, 5);
      const json = JSON.stringify(view);
      assert.doesNotMatch(json, /@example\.com|"covers"|"usualWeek"|"mainCampus"/, "no address, no week, no campus answer");
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("who may read it: a reviewer 403; everybody else, a view-as session and a combined form's programme 404; signed out 401", async () => {
    reset(seed());
    assert.equal((await read("lloyd")).status, 403, "a reviewer");
    for (const [who, what] of OUTSIDERS) assert.equal((await read(who)).status, 404, what);
    assert.equal((await read(null)).status, 401);
    assert.equal((await read("tess", { viewAs: true })).status, 404, "a view-as session");
    assert.equal((await read("tess", { params: { roundId: TERM, programmeId: INTAKE_TWO } })).status, 404, "the lead, on the other intake");
    assert.equal((await read("zach", { params: { roundId: ROUND, programmeId: AGI } })).status, 404, "a combined form's programme");
  });

  test("Use these groups, as the lead: the new group through the make-a-group function, the rest through the allocate route, nobody emailed", async () => {
    reset(seed());
    const { print } = (await read("tess")).body.suggestion;
    const answer = await use("tess", { print });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(Object.keys(answer.body), ["ok", "lines"]);
    const made = groupNamed("Group C");
    assert.ok(made, "made");
    assert.deepEqual([made.campus, made.session.weekday, made.session.startTimeLocal, made.session.durationMinutes, made.capacity, made.session.location, made.facilitatorUids], [SB, 3, "16:00", 120, null, "", []]);
    for (const uid of ["cy", "di", "ed"]) assert.equal(seatOf(uid), made.id, uid);
    for (const uid of ["ada", "bo"]) assert.equal(seatOf(uid), G.mon, uid);
    assert.equal(seatOf("kit"), G.mon, "nobody already placed moves");
    assert.equal(seatOf("fay"), null);
    assert.equal(answer.body.lines.at(-1), "6 of 7 placed. Nobody is emailed.");
    assert.ok(answer.body.lines[0].startsWith("Group C is added."), answer.body.lines[0]);
    assert.equal(world.mail.length, 0, "nobody is emailed");
    const again = (await read("tess")).body.suggestion;
    assert.equal(again.places, 0, "nothing more to place");
  });

  test("Use these groups, as an admin; refused for everybody else, a view-as session first; a body with no suggestion 400; nothing written", async () => {
    reset(seed());
    const { print } = (await read("zach")).body.suggestion;
    const before = everything();
    assert.equal((await use("tess", { print }, { viewAs: true })).status, 403, "a view-as session");
    assert.equal((await use("lloyd", { print })).status, 403, "a reviewer");
    for (const [who, what] of OUTSIDERS) assert.equal((await use(who, { print })).status, 404, what);
    assert.equal((await use(null, { print })).status, 401);
    assert.equal((await use("tess", { print }, { params: { roundId: TERM, programmeId: INTAKE_TWO } })).status, 404);
    assert.deepEqual(await use("tess", {}), { status: 400, body: { error: words.SUGGEST_REFUSAL.body } });
    assert.equal((await use("tess", { print: "abc" })).status, 400);
    assert.equal(everything(), before);
    const answer = await use("zach", { print });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(seatOf("ada"), G.mon);
    assert.equal(world.mail.length, 0);
  });

  test("a suggestion stale since it was shown is refused, nothing placed, and drawn again from the board as it is", async () => {
    reset(seed());
    const { print } = (await read("tess")).body.suggestion;
    // Somebody else placed Bo meanwhile.
    world.db.seed(`courseEnrolments/${SPRING}__bo`, { runId: SPRING, uid: "bo", courseId: "c", groupId: G.mon, status: "active", role: "learner" });
    const before = everything();
    const answer = await use("tess", { print });
    assert.equal(answer.status, 409);
    assert.equal(answer.body.error, words.SUGGESTION_CHANGED);
    assert.notEqual(answer.body.suggestion.print, print);
    assert.deepEqual(rowsOf(answer.body.suggestion)["Group A"].changes, [{ text: "Adds Ada Moss", sub: "Main campus is here" }]);
    assert.equal(everything(), before, "nothing written");
    assert.equal(world.mail.length, 0);
  });

  test("a refusal on one placement is said by name; the others go", async () => {
    // Bo's row on the run's own list does not say Accepted, so the allocate route refuses Bo alone.
    reset(seed({ [`courseApplications/${SPRING}__bo`]: { ...row("bo"), status: "withdrawn" } }));
    const { print } = (await read("tess")).body.suggestion;
    const answer = await use("tess", { print });
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(seatOf("ada"), G.mon);
    assert.equal(seatOf("bo"), null);
    assert.ok(answer.body.lines.some((line) => line.startsWith("Bo Linden wasn’t moved")), JSON.stringify(answer.body.lines));
    assert.equal(world.mail.length, 0);
  });

  test("an offer naming a group holds one of its places in the suggestion as on the board, by the board's one read; somebody offered a group and seated in another by staff holds a place in that other group and none in the offered one", async () => {
    const OFFER_A = { id: G.mon, name: "Group A", when: "Mondays, 10am to 12pm", campus: "University Park", room: "Room 3", firstSession: "2027-02-15" };
    const offered = (uid) => sentApp(uid, { reply: null, result: { ...sentApp(uid).result, group: OFFER_A } });
    reset(
      seed({
        // Gus has not answered an offer naming Group A; Hal neither, and staff have seated Hal in Group B since.
        [appPath("gus")]: offered("gus"),
        [`courseApplications/${SPRING}__gus`]: row("gus"),
        [appPath("hal")]: offered("hal"),
        [`courseApplications/${SPRING}__hal`]: row("hal"),
        [`courseEnrolments/${SPRING}__hal`]: { runId: SPRING, uid: "hal", courseId: "c", groupId: G.sun, status: "active", role: "learner" },
      }),
    );
    // Hal's application, read alone, is still an open offer naming Group A: only Hal's seat in Group B says otherwise.
    assert.equal(sizeLib.openOfferGroupOf(offered("hal")), G.mon);
    assert.equal(sizeLib.openOfferGroupOf(offered("hal"), G.sun), null);
    const actor = made.sessionOf("tess");
    const suggested = await suggestLib.readSuggestedGroups(world.db, actor, TERM, INTAKE);
    const board = await loadLib.loadPlacingBoard(world.db, actor, TERM, INTAKE, "all");
    assert.equal(suggested.status, "ok");
    assert.equal(board.status, "ok");
    const byId = Object.fromEntries(suggested.plan.groups.filter((each) => each.id).map((each) => [each.id, each]));
    assert.deepEqual([byId[G.mon].offers, byId[G.sun].offers], [1, 0], "Gus's offer is one of Group A's places; Hal's is none of them");
    assert.deepEqual([byId[G.mon].memberUids, byId[G.sun].memberUids], [["kit"], ["hal"]], "Hal holds a place in Group B, where staff seated them");
    assert.deepEqual([byId[G.mon].count, byId[G.sun].count], [1, 1]);
    assert.ok(!suggested.plan.groups.some((each) => each.adds.some((seat) => seat.uid === "hal")), "Hal is not placed again");
    assert.ok(!suggested.plan.leftOut.some((each) => each.uid === "hal"), "nor listed as left");
    for (const id of [G.mon, G.sun]) {
      const shownOnBoard = board.view.groups[id];
      assert.deepEqual([byId[id].count, byId[id].size], [shownOnBoard.count, shownOnBoard.size], id);
      assert.equal(boardWords.placesLeftWords(byId[id].count + byId[id].offers, byId[id].size), shownOnBoard.left, `${id}: the suggestion's places are the board's`);
    }
    assert.equal(world.mail.length, 0);
  });

  test("a press that stops part way says it, and its count is read again from the board: never one worked out before the writes", async (t) => {
    t.mock.method(console, "error", () => {});
    reset(seed());
    const { print } = (await read("tess")).body.suggestion;
    world.user = made.sessionOf("tess");
    const real = doorsLib.startDoorsFor(new Request("https://naisi.invalid/api", { method: "POST" }));
    let presses = 0;
    const doors = {
      facilitators: real.facilitators,
      // The new group's people go in; the request for the run's own groups places the first of them and then stops.
      place: async (runId, placements) => {
        presses += 1;
        if (presses === 1) return real.place(runId, placements);
        await real.place(runId, placements.slice(0, 1));
        throw new Error("stopped part way");
      },
    };
    const outcome = await suggestLib.placeSuggestedGroups(world.db, made.sessionOf("tess"), TERM, INTAKE, print, doors);
    assert.equal(outcome.ok, true, JSON.stringify(outcome));
    assert.equal(presses, 2);
    assert.equal([seatOf("ada"), seatOf("bo")].filter(Boolean).length, 1, "one of the two went in before it stopped");
    assert.deepEqual(outcome.lines.slice(-2), [words.PLACING_DIDNT_FINISH, "5 of 7 placed. Nobody is emailed."], JSON.stringify(outcome.lines));
    assert.equal(world.mail.length, 0);
  });

  test("the board's panel and the dialog draw the one Ask if they can get elsewhere, and neither asks of its own", async () => {
    const SRC_GROUPS = join(SRC, "features", "applications", "groups");
    const control = readFileSync(join(SRC_GROUPS, "AskElsewhere.tsx"), "utf8");
    assert.match(control, /placing\/ask-elsewhere`/);
    assert.match(control, /placing\/ask-elsewhere\/test`/);
    for (const file of ["PlacingBoard.tsx", "SuggestGroups.tsx"]) {
      const source = readFileSync(join(SRC_GROUPS, file), "utf8");
      assert.match(source, /^import AskElsewhere from "\.\/AskElsewhere";$/m, `${file} imports the one control`);
      assert.match(source, /<AskElsewhere\b/, `${file} draws it`);
      assert.doesNotMatch(source, /ask-elsewhere|ASK_ELSEWHERE|SEND_A_TEST|askedWords|testSentWords/, `${file} asks nothing of its own`);
    }
    // The dialog's line draws exactly what the control draws for the same person.
    reset(seed());
    const view = (await read("tess")).body.suggestion;
    const asked = view.boxes.flatMap((box) => box.lines).find((line) => line.ask);
    assert.ok(asked, JSON.stringify(view.boxes));
    const roundApi = `/api/admissions/forms/${encodeURIComponent(TERM)}/programmes/${encodeURIComponent(INTAKE)}`;
    const control1 = renderToStaticMarkup(createElement(AskElsewhere, { roundApi, uid: asked.ask.uid, name: asked.ask.name, tested: view.askTested, onTested() {} }));
    const dialog = renderToStaticMarkup(createElement(dialogLib.SuggestionShown, { view, roundId: TERM, programmeId: INTAKE, onChanged() {} }));
    assert.ok(dialog.includes(control1), `${control1}\n${dialog}`);
  });

  test("the dialog draws the suggestion in its own words", async () => {
    reset(seed());
    const view = (await read("tess")).body.suggestion;
    const said = text(renderToStaticMarkup(createElement(dialogLib.SuggestionShown, { view, roundId: TERM, programmeId: INTAKE, onChanged() {} })));
    for (const words of [
      "6 of 7 placed. Main campus first. People go to another campus they can get to only if they’d have no group.",
      "University Park People How well it fits What changes",
      "Group A Mondays, 10am to 12pm 3 of 15 All of it for 3 Adds Ada Moss and Bo Linden Main campus is here",
      "Group C New group, Wednesdays, 4pm to 6pm 3 of 15 All of it for 3 Starts with Cy Hollis, Di Marsh and Ed Quill",
      "Jubilee: 1 person, too few for a new group.",
      "Fay Orme: no group possible at their campus. They ticked nowhere else.",
      "Emails Fay Orme a link to the form",
      "What else it couldn’t do Find a room for Group B. Add a room Find a room for Group C.",
    ]) {
      assert.ok(said.includes(words), `${words}\n${said}`);
    }
    assert.doesNotMatch(said, /Claude/, "no Ask Claude");
  });
});

describe("4. the button", () => {
  test("the board's foot offers Suggest groups to the lead", async () => {
    reset(seed());
    world.user = made.sessionOf("tess");
    const html = renderToStaticMarkup(await GroupsPage({ params: Promise.resolve(PARAMS), searchParams: Promise.resolve({}) }));
    assert.ok(text(html).includes("Suggest groups"));
  });
});
