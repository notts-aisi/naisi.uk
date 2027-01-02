/**
 * ONE ANSWER TO "WHICH WEEK IS THIS WEEK FOR A PERSON". Every place that tells
 * a person their week now (the menu's This week, Home's card and its "Week N
 * of M", the course page, the week and progress pages, "See it as" drawing
 * them) asks `ownCurrentWeek` in `src/lib/courses/ownWeek.ts`: on a course of
 * a per-course term, the week of the person's next session that has not
 * ended; the calendar for everybody else. A reader that worked the week out of
 * the calendar for itself would tell a person a different week from the rest
 * of the site, which is the class of fault that function exists to close: the
 * site said "week 2" on the day the week 3 email arrived.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The guard walks every `.ts` and `.tsx` under `src` for a CALL of a function
 * that works a week out of a calendar (`currentWeekFor`, `memberCurrentWeek`,
 * `resolveGroupCalendar(s)`, `joinedWeekFor`, the public course page's
 * `currentWeekOf`, and the programme's run-level week, `programmeWeekNow`
 * and `runThisWeek`, which wrap the calendar's) or of the one function
 * itself. A file that makes one must be in `READERS`: either it ASKS the one
 * function (and is held to calling it), or it goes by the calendar with why
 * (a staff tool that plans by the calendar, a reader of dates only, a week
 * stored when a seat is made, a page read by anybody). Checked both ways: an
 * entry whose file no longer makes such a call fails, and so does a file
 * calling the one function that is not listed as asking it.
 *
 * A file that asks the one function may still resolve a calendar (the one the
 * function is asked over), so its entry lists those calls exactly, function
 * by function (`calls`): a second reader written inside it, one more call of
 * a calendar's week, fails until it is listed with why. What the walk cannot
 * resolve it reports rather than passes: one of those functions imported
 * under another name, a module of them imported whole (`import * as`, whose
 * calls read as a property, not a name), or handed on wholesale (`export *`,
 * through which a whole import of the module handing it on reaches them).
 * Each of those three ways round the walk has a red case below, on files the
 * test writes for itself.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { callsOf, walkSource } from "./lib/functionScan.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

/**
 * The functions that work a week out of a calendar, and the one function. `programmeWeekNow` and `runThisWeek`
 * (`src/lib/courses/programmeAttendance.ts`) wrap the calendar's week for the programme's run-level week.
 */
const CALENDAR_WEEK = [
  "currentWeekFor",
  "memberCurrentWeek",
  "resolveGroupCalendar",
  "resolveGroupCalendars",
  "joinedWeekFor",
  "currentWeekOf",
  "programmeWeekNow",
  "runThisWeek",
];
const THE_ONE = "ownCurrentWeek";

/** The modules they live in, as an import names them. */
const MODULES = "(?:\\/weekPlan|\\/groupResolve|\\/ownWeek|\\/timelineWords|\\/programmeAttendance)";

/**
 * What the walk cannot follow: one of them under another name, a module of them imported whole (its calls are
 * `module.currentWeekFor(...)`, a property and not a name), or a module handed on wholesale.
 */
const UNRESOLVED = [
  new RegExp(`\\b(?:${[...CALENDAR_WEEK, THE_ONE].join("|")})\\s+as\\s+\\w+`),
  new RegExp(`import\\s+\\*\\s+as\\s+\\w+\\s+from\\s+["'][^"']*${MODULES}["']`),
  new RegExp(`export\\s+\\*\\s+from\\s+["'][^"']*${MODULES}["']`),
];

const DEFINES = "defines";
const ASKS = "asks";
const CALENDAR = "calendar";

/** Every file under `src` that makes such a call: what it is, and why. Paths are relative to `src`. */
const READERS = new Map([
  // Where the weeks are worked out.
  ["lib/courses/weekPlan.ts", { kind: DEFINES, why: "the calendar's own week (`currentWeekFor`): which slot of a plan a day falls in, the one place a slot is worked out" }],
  ["lib/courses/groupResolve.ts", { kind: DEFINES, why: "a group's calendar (`resolveGroupCalendar`, `memberCurrentWeek`, `joinedWeekFor`), which every reader resolves a group's dates through" }],
  ["lib/courses/ownWeek.ts", { kind: DEFINES, why: "the one function, which asks the calendar's own week for the slot it names" }],
  ["features/courses/perCourse/timelineWords.ts", { kind: DEFINES, why: "the public course page's timeline mark (`currentWeekOf`), from the intake's first week, for anybody reading the page" }],

  // A person's This week: each asks the one function.
  [
    "app/api/courses/runs/[runId]/overview/route.ts",
    {
      kind: ASKS,
      why: "the course page, the week pages and the progress page: the top-level week and the caller's own placement's card",
      calls: { GET: ["resolveGroupCalendar", "resolveGroupCalendar", "resolveGroupCalendars"], placeNoGroupPayloadOf: ["resolveGroupCalendar"] },
      callsWhy:
        "GET: each card's group calendar, resolved once a group, and the run's for a caller with none (the second " +
        "call resolves a group missing from the map); the one function is asked over the caller's own. " +
        "placeNoGroupPayloadOf: a place and no group, with no session of their own, whose week is the calendar's",
    },
  ],
  [
    "app/api/courses/me/route.ts",
    {
      kind: ASKS,
      why: "the menu's This week, Home's card and its \"Week N of M\", and the cards on My programmes",
      calls: { currentWeekSummary: ["memberCurrentWeek"] },
      callsWhy: "the calendar's answer for the row, handed to the one function in the same expression",
    },
  ],
  [
    "lib/courses/seeItAs/payload.ts",
    {
      kind: ASKS,
      why: "\"See it as\" drawing the course and its weeks for a participant of a chosen group or its facilitator, as the overview does",
      calls: { seeAsPayload: ["resolveGroupCalendar", "resolveGroupCalendar", "resolveGroupCalendars"] },
      callsWhy: "the chosen group's calendar and the run's, as the route resolves them; the one function is asked over the group's",
    },
  ],

  // Left on the calendar, each with why.
  ["features/courses/perCourse/PerCoursePage.tsx", { kind: CALENDAR, why: "the public course page, read by anybody signed in or not: it marks the intake's week on its timeline and knows nobody's sessions" }],
  ["features/courses/WeekPlanBuilder.tsx", { kind: CALENDAR, why: "the week plan builder: staff plan the run's weeks by the calendar, and its preview says which calendar week a day is in" }],
  ["features/courses/GroupPaceEditor.tsx", { kind: CALENDAR, why: "a group's pace editor: staff set the group's own calendar and see where it puts the group, by that calendar" }],
  ["app/api/courses/groups/[groupId]/pace/route.ts", { kind: CALENDAR, why: "the pace editor's save, which keeps people's joined weeks inside the new calendar: a staff tool on the group's calendar" }],
  ["app/api/courses/groups/[groupId]/attendance/route.ts", { kind: CALENDAR, why: "the register (attendance): which of the group's sessions its staff are shown, up to the calendar's week; a staff tool" }],
  ["app/(app)/learn/[runId]/group/[groupId]/page.tsx", { kind: CALENDAR, why: "the facilitators' group page: where the group is by its calendar, a staff page about a group and not one person's week" }],
  ["app/(app)/learn/[runId]/group/[groupId]/edit/page.tsx", { kind: CALENDAR, why: "the facilitators' group editor: the group's calendar week, beside its pace and sessions; a staff page" }],
  ["app/(app)/learn/[runId]/group/[groupId]/review/page.tsx", { kind: CALENDAR, why: "the facilitators' review of a group's written work: which week it opens on, by the group's calendar; a staff page" }],
  ["lib/courses/writtenAnswers/reviewPage.ts", { kind: CALENDAR, why: "the review page's week to open on, by the group's calendar; a staff page" }],
  ["lib/courses/facilitatorGroup.ts", { kind: CALENDAR, why: "the facilitators' group pages: how many weeks a group is behind the run, calendar against calendar" }],
  ["lib/courses/coursework/tabLoad.ts", { kind: CALENDAR, why: "the Coursework tab: how far each group's calendar has reached, for staff reading everybody's work" }],
  ["lib/courses/coursework/readingLoad.ts", { kind: CALENDAR, why: "the Coursework tab's reading view: how far a group's calendar has reached, for staff" }],
  ["lib/courses/coursework/questionLoad.ts", { kind: CALENDAR, why: "the Coursework tab's question view: how far a group's calendar has reached, for staff" }],
  ["lib/courses/personPage/load.ts", { kind: CALENDAR, why: "one person's page for staff: how far their group's calendar has reached, beside their work" }],
  [
    "lib/courses/programmeAttendance.ts",
    {
      kind: CALENDAR,
      why: "the programme's attendance for staff: the run's calendar week, across every group; it defines `programmeWeekNow` and `runThisWeek`, the programme's run-level week on its lead's tabs",
    },
  ],
  ["lib/courses/programmeOverview.ts", { kind: CALENDAR, why: "the lead's Overview tab: its week card and This week are the programme's run-level week (`programmeWeekNow`, `runThisWeek`), for staff" }],
  ["lib/courses/allGroups/load.ts", { kind: CALENDAR, why: "the lead's every-group table: the column of the programme's week (`programmeWeekNow`) and its seven days, for staff" }],
  ["lib/applications/intakes/home/standing.ts", { kind: CALENDAR, why: "an intake's Home tab for staff: where the run's own plan is now (`programmeWeekNow`), beside the intake's standing" }],
  [
    "lib/applications/programmes/list.ts",
    { kind: CALENDAR, why: "the list of programmes and intakes for staff: whether a run has begun and its \"Week N of M\" (`programmeWeekNow`), by the run's own calendar" },
  ],
  ["lib/surveys/checkIns/weekTable.ts", { kind: CALENDAR, why: "the lead's check-ins table: the week it opens on and marks as this week (`runThisWeek`), the programme's run-level week, for staff" }],
  [
    "lib/courses/teamPage/load.ts",
    { kind: CALENDAR, why: "a team's weekly update: one entry for the whole team, which every member writes to, opened by the group's calendar week so two members never write to different weeks' entries" },
  ],
  ["lib/courses/teamPage/write.ts", { kind: CALENDAR, why: "the save of a team's weekly update, held to the same calendar week the page opens, for the same reason" }],
  [
    "app/api/courses/runs/[runId]/sync-tasks/route.ts",
    { kind: CALENDAR, why: "My work's weekly card: made only for a week written before blocks, due at the end of the calendar's slot; it orders nothing by This week" },
  ],
  ["app/api/courses/runs/[runId]/enrol/route.ts", { kind: CALENDAR, why: "the week a seat taken by its owner is stored as joining at (`joinedWeekFor`), by the group's calendar" }],
  ["lib/courses/firstPlacement.ts", { kind: CALENDAR, why: "the week a first placement is stored as joining at (`joinedWeekFor`)" }],
  ["lib/courses/joinedWeek.ts", { kind: CALENDAR, why: "staff correcting the week a seat joined at: the latest week the group's calendar has reached (`joinedWeekFor`)" }],
  ["app/(app)/learn/pairs/[groupId]/page.tsx", { kind: CALENDAR, why: "reads only the group's resolved dates, to list its sessions; it decides no week" }],
  ["app/api/courses/groups/[groupId]/draw/route.ts", { kind: CALENDAR, why: "reads only the group's resolved dates, to list its sessions for the draw; it decides no week" }],
  ["app/api/courses/groups/[groupId]/summary/route.ts", { kind: CALENDAR, why: "reads only the group's resolved dates, for its next session; it decides no week" }],
  ["app/api/courses/groups/[groupId]/shared-notes/route.ts", { kind: CALENDAR, why: "reads only how many taught weeks the group's calendar holds, to refuse a week past them; it decides no week" }],
  ["lib/courses/drawCard/overviewReads.ts", { kind: CALENDAR, why: "reads only a group's resolved dates, to list its sessions for the draw card; it decides no week" }],
  ["lib/courses/drawCard/reads.ts", { kind: CALENDAR, why: "reads only a group's resolved dates, to list its sessions for the draw card; it decides no week" }],
  ["lib/courses/packsAndCases/readers.ts", { kind: CALENDAR, why: "reads only a group's resolved dates, to list the sessions a pick closes at; it decides no week" }],
  ["lib/courses/coursework/gridLoad.ts", { kind: CALENDAR, why: "an intake's Coursework grid: how far each group's calendar has reached, for staff reading everybody's work, as the combined form's tab reads it" }],
  // ADDED (a seat's first week on an intake's course). The allocate route came off this list with it: the week a seat
  // the board places is stored as joining at is worked out here now, and the route makes no calendar call of its own.
  // CHANGED ON PURPOSE, later: the facilitators route and an answered ask to facilitate came off it too, for the same
  // reason: the seat of a facilitator who holds a place starts at `firstWeekFor`, worked out here.
  ["lib/courses/joinedWeekOnIntake.ts", { kind: CALENDAR, why: "the week a seat is stored as joining at, the register's floor: the calendar of the group it joins (`joinedWeekFor`), or on an intake's course the first week whose session had not started" }],
  ["lib/courses/sessionsTab/load.ts", { kind: CALENDAR, why: "an intake's Sessions tab for its lead and admins: the run's own week (runThisWeek), which column is now and whose swap is this week's, as the Attendance tab and the head say it; each session's own date is its group's calendar" }],
  ["lib/courses/coursework/byQuestionLoad.ts", { kind: CALENDAR, why: "reading by question on an intake: how far each group's calendar has reached, for the week it opens on, for staff" }],
]);

/**
 * Everything the walk finds wrong under `root` against `readers`, by kind: the guard's tests below ask it of `src`,
 * and its red cases of files the test writes for itself.
 */
function problemsIn(root, readers) {
  const relOf = (file) => relative(root, file).split(sep).join("/");
  // The files making a call of each kind, by the parser (a name in a comment is not a call), and in each file the
  // calls of a calendar's week, by the function they are in.
  const calendar = new Set();
  const asking = new Set();
  const callsByFile = new Map();
  const unresolved = [];
  for (const file of walkSource(root)) {
    const text = readFileSync(file, "utf8");
    const rel = relOf(file);
    if (CALENDAR_WEEK.some((name) => text.includes(`${name}(`))) {
      const calls = {};
      for (const name of CALENDAR_WEEK) {
        for (const call of callsOf(file, name)) (calls[call.inFunction ?? "(module)"] ??= []).push(name);
      }
      if (Object.keys(calls).length > 0) {
        calendar.add(rel);
        callsByFile.set(rel, calls);
      }
    }
    if (text.includes(`${THE_ONE}(`) && callsOf(file, THE_ONE).length > 0) asking.add(rel);
    for (const pattern of UNRESOLVED) {
      const hit = pattern.exec(text);
      if (hit) unresolved.push(`${rel}: ${hit[0]}`);
    }
  }

  const unlisted = [...new Set([...calendar, ...asking])].filter((rel) => !readers.has(rel));
  // Both ways: an entry whose file is gone, or no longer makes such a call (or, where it defines one, defines it), is a stale entry.
  const defining = new RegExp(`export function (?:${[...CALENDAR_WEEK, THE_ONE].join("|")})\\b`);
  const stale = [];
  for (const [rel, entry] of readers) {
    if (!existsSync(join(root, rel))) {
      stale.push(`listed and not there: ${rel}`);
      continue;
    }
    const defines = entry.kind === DEFINES && defining.test(readFileSync(join(root, rel), "utf8"));
    if (!(defines || calendar.has(rel) || asking.has(rel))) stale.push(`listed and no longer makes such a call: ${rel}`);
    if (![DEFINES, ASKS, CALENDAR].includes(entry.kind)) stale.push(`no kind for ${rel}`);
  }
  const notAsking = [...readers].filter(([rel, entry]) => entry.kind === ASKS && !asking.has(rel)).map(([rel]) => rel);
  const askingUnlisted = [...asking].filter((rel) => {
    const entry = readers.get(rel);
    return !(entry && (entry.kind === ASKS || rel === "lib/courses/ownWeek.ts"));
  });
  // A file that asks the one function makes exactly the calendar calls its entry lists, function by function.
  const sorted = (calls) => Object.fromEntries(Object.entries(calls).map(([fn, names]) => [fn, [...names].sort()]).sort(([a], [b]) => a.localeCompare(b)));
  const extraCalls = [...readers]
    .filter(([, entry]) => entry.kind === ASKS)
    .filter(([rel, entry]) => JSON.stringify(sorted(callsByFile.get(rel) ?? {})) !== JSON.stringify(sorted(entry.calls ?? {})))
    .map(([rel]) => `${rel}: makes ${JSON.stringify(sorted(callsByFile.get(rel) ?? {}))}, listed ${JSON.stringify(sorted(readers.get(rel).calls ?? {}))}`);
  return { unlisted, stale, notAsking, askingUnlisted, extraCalls, unresolved };
}

const found = problemsIn(SRC, READERS);

test("every file that works a week out of a calendar is listed, with what it is", () => {
  assert.deepEqual(
    found.unlisted,
    [],
    "these work a week out of a calendar: a reader that tells a person their week asks `ownCurrentWeek` in " +
      "src/lib/courses/ownWeek.ts; anything else is listed here with why it goes by the calendar",
  );
  assert.deepEqual(found.stale, []);
});

test("every reader of a person's This week asks the one function, and nothing else calls it", () => {
  assert.deepEqual(found.notAsking, [], "these tell a person their week and do not ask ownCurrentWeek");
  assert.deepEqual(found.askingUnlisted, [], "these ask ownCurrentWeek and are not listed as a reader that does");
});

test("a reader that asks the one function makes no other calendar call than those it lists, with why", () => {
  assert.deepEqual(
    found.extraCalls,
    [],
    "a reader of a person's This week works a week out of a calendar where it is not listed: a second reader inside " +
      "it decides the week alone. Ask ownCurrentWeek, or list the call in the entry's `calls` with why",
  );
  for (const [rel, entry] of READERS) {
    if (entry.kind === ASKS) assert.ok((entry.callsWhy ?? "").trim().length > 20, `no reason given for the calls of ${rel}`);
  }
});

test("nothing hands the calendar's week on under another name, whole, or wholesale, where the walk cannot follow", () => {
  assert.deepEqual(found.unresolved, [], "the walk cannot tell what these read: import the functions by their own names");
});

/** A tree of source files the test writes for itself, `files` by path, and what the walk finds wrong in it. */
function redCase(t, files, readers) {
  const root = mkdtempSync(join(tmpdir(), "current-week-guard-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return problemsIn(root, new Map(Object.entries(readers)));
}

test("red: a new reader of the programme's run-level week, unlisted, fails", (t) => {
  const problems = redCase(t, {
    "lib/courses/newCard.ts": 'import { programmeWeekNow } from "@/lib/courses/programmeAttendance";\nexport function weekOf(run, now) {\n  return programmeWeekNow(run, now);\n}\n',
  }, {});
  assert.deepEqual(problems.unlisted, ["lib/courses/newCard.ts"]);
});

test("red: a module of the calendar's week imported whole is reported, its calls being unreadable as names", (t) => {
  const problems = redCase(t, {
    "lib/courses/newCard.ts": 'import * as plan from "@/lib/courses/weekPlan";\nexport function weekOf(run, now) {\n  return plan.currentWeekFor(run, now);\n}\n',
  }, {});
  assert.deepEqual(problems.unlisted, [], "the call through the module is not seen as one");
  assert.deepEqual(problems.unresolved, ['lib/courses/newCard.ts: import * as plan from "@/lib/courses/weekPlan"']);
});

test("red: one of them imported under another name is reported, its calls being under a name the walk does not know", (t) => {
  const problems = redCase(t, {
    "lib/courses/newCard.ts": 'import { currentWeekFor as weekNow } from "@/lib/courses/weekPlan";\nexport function weekOf(run, now) {\n  return weekNow(run, now);\n}\n',
  }, {});
  assert.deepEqual(problems.unlisted, [], "the call under its new name is not seen as one");
  assert.deepEqual(problems.unresolved, ["lib/courses/newCard.ts: currentWeekFor as weekNow"]);
});

test("red: a module of them handed on wholesale is reported, so a whole import of the module that hands it on is not a way round", (t) => {
  const problems = redCase(t, {
    "lib/courses/weeks.ts": 'export * from "./weekPlan";\n',
    "lib/courses/newCard.ts": 'import * as weeks from "@/lib/courses/weeks";\nexport function weekOf(run, now) {\n  return weeks.currentWeekFor(run, now);\n}\n',
  }, {});
  assert.deepEqual(problems.unlisted, [], "the call through the module that hands it on is not seen as one");
  assert.deepEqual(problems.unresolved, ['lib/courses/weeks.ts: export * from "./weekPlan"'], "only the hand-on is reported: the whole import names no module of them");
});

test("red: a second reader inside a file that asks the one function, deciding the week alone, fails", (t) => {
  const asks = {
    kind: ASKS,
    why: "a reader of a person's This week, as the real ones are listed",
    calls: { weekFor: ["memberCurrentWeek"] },
    callsWhy: "the calendar's answer, handed to the one function in the same expression",
  };
  const file = (extra) =>
    'import { memberCurrentWeek } from "@/lib/courses/groupResolve";\n' +
    'import { ownCurrentWeek } from "@/lib/courses/ownWeek";\n' +
    "export function weekFor(run, group, own, now) {\n" +
    "  return ownCurrentWeek({ calendar: memberCurrentWeek(run, group, now), ...own, now });\n" +
    "}\n" +
    extra;
  assert.deepEqual(redCase(t, { "app/api/thing/route.ts": file("") }, { "app/api/thing/route.ts": asks }).extraCalls, [], "as listed: green");
  const second = "export function headWeek(run, group, now) {\n  return memberCurrentWeek(run, group, now);\n}\n";
  const problems = redCase(t, { "app/api/thing/route.ts": file(second) }, { "app/api/thing/route.ts": asks });
  assert.equal(problems.extraCalls.length, 1);
  assert.match(problems.extraCalls[0], /^app\/api\/thing\/route\.ts: makes .*"headWeek":\["memberCurrentWeek"\]/);
});

test("every reason is written, and the one function is defined once", () => {
  for (const [rel, entry] of READERS) assert.ok(entry.why.trim().length > 20, `no reason given for ${rel}`);
  const definitions = [];
  for (const file of walkSource(SRC)) {
    if (/export function ownCurrentWeek\b/.test(readFileSync(file, "utf8"))) definitions.push(relative(SRC, file).split(sep).join("/"));
  }
  assert.deepEqual(definitions, ["lib/courses/ownWeek.ts"]);
});
