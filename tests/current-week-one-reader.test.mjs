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
 * `currentWeekOf`) or of the one function itself. A file that makes one must be
 * in `READERS`: either it ASKS the one function (and is held to calling it),
 * or it goes by the calendar with why (a staff tool that plans by the
 * calendar, a reader of dates only, a week stored when a seat is made, a page
 * read by anybody). Checked both ways: an entry whose file no longer makes such
 * a call fails, and so does a file calling the one function that is not listed
 * as asking it. What the walk cannot resolve it reports rather than passes: one
 * of those functions imported under another name, or handed on wholesale.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { callsOf, walkSource } from "./lib/functionScan.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

/** The functions that work a week out of a calendar, and the one function. */
const CALENDAR_WEEK = ["currentWeekFor", "memberCurrentWeek", "resolveGroupCalendar", "resolveGroupCalendars", "joinedWeekFor", "currentWeekOf"];
const THE_ONE = "ownCurrentWeek";

/** What the walk cannot follow: one of them under another name, or a module handed on wholesale. */
const UNRESOLVED = [
  /\b(?:currentWeekFor|memberCurrentWeek|resolveGroupCalendars?|joinedWeekFor|currentWeekOf|ownCurrentWeek)\s+as\s+\w+/,
  /export\s+\*\s+from\s+["'][^"']*(?:\/weekPlan|\/groupResolve|\/ownWeek|\/timelineWords)["']/,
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
  ["app/api/courses/runs/[runId]/overview/route.ts", { kind: ASKS, why: "the course page, the week pages and the progress page: the top-level week and the caller's own group's card" }],
  ["app/api/courses/me/route.ts", { kind: ASKS, why: "the menu's This week, Home's card and its \"Week N of M\", and the cards on My programmes" }],
  ["lib/courses/seeItAs/payload.ts", { kind: ASKS, why: "\"See it as\" drawing the course and its weeks for a participant of a chosen group or its facilitator, as the overview does" }],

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
  ["lib/courses/programmeAttendance.ts", { kind: CALENDAR, why: "the programme's attendance for staff: the run's calendar week, across every group" }],
  [
    "lib/courses/teamPage/load.ts",
    { kind: CALENDAR, why: "a team's weekly update: one entry for the whole team, which every member writes to, opened by the group's calendar week so two members never write to different weeks' entries" },
  ],
  ["lib/courses/teamPage/write.ts", { kind: CALENDAR, why: "the save of a team's weekly update, held to the same calendar week the page opens, for the same reason" }],
  [
    "app/api/courses/runs/[runId]/sync-tasks/route.ts",
    { kind: CALENDAR, why: "My work's weekly card: made only for a week written before blocks, due at the end of the calendar's slot; it orders nothing by This week" },
  ],
  ["app/api/courses/runs/[runId]/allocate/route.ts", { kind: CALENDAR, why: "the week a seat is stored as joining at (`joinedWeekFor`), the register's floor, by the calendar of the group it joins" }],
  ["app/api/courses/runs/[runId]/enrol/route.ts", { kind: CALENDAR, why: "the week a seat taken by its owner is stored as joining at (`joinedWeekFor`), by the group's calendar" }],
  ["app/api/courses/groups/[groupId]/facilitators/route.ts", { kind: CALENDAR, why: "the week a facilitator's seat is stored as joining at (`joinedWeekFor`), by the group's calendar" }],
  ["lib/courses/facilitatorAsks/answer.ts", { kind: CALENDAR, why: "the week a seat made by a facilitator's answered ask is stored as joining at (`joinedWeekFor`)" }],
  ["lib/courses/firstPlacement.ts", { kind: CALENDAR, why: "the week a first placement is stored as joining at (`joinedWeekFor`)" }],
  ["lib/courses/joinedWeek.ts", { kind: CALENDAR, why: "staff correcting the week a seat joined at: the latest week the group's calendar has reached (`joinedWeekFor`)" }],
  ["app/(app)/learn/pairs/[groupId]/page.tsx", { kind: CALENDAR, why: "reads only the group's resolved dates, to list its sessions; it decides no week" }],
  ["app/api/courses/groups/[groupId]/draw/route.ts", { kind: CALENDAR, why: "reads only the group's resolved dates, to list its sessions for the draw; it decides no week" }],
  ["app/api/courses/groups/[groupId]/summary/route.ts", { kind: CALENDAR, why: "reads only the group's resolved dates, for its next session; it decides no week" }],
  ["app/api/courses/groups/[groupId]/shared-notes/route.ts", { kind: CALENDAR, why: "reads only how many taught weeks the group's calendar holds, to refuse a week past them; it decides no week" }],
  ["lib/courses/drawCard/overviewReads.ts", { kind: CALENDAR, why: "reads only a group's resolved dates, to list its sessions for the draw card; it decides no week" }],
  ["lib/courses/drawCard/reads.ts", { kind: CALENDAR, why: "reads only a group's resolved dates, to list its sessions for the draw card; it decides no week" }],
  ["lib/courses/packsAndCases/readers.ts", { kind: CALENDAR, why: "reads only a group's resolved dates, to list the sessions a pick closes at; it decides no week" }],
]);

const relOf = (file) => relative(SRC, file).split(sep).join("/");

/** The files making a call of each kind, by the parser (a name in a comment is not a call). */
function scan() {
  const calendar = new Set();
  const asking = new Set();
  for (const file of walkSource(SRC)) {
    const text = readFileSync(file, "utf8");
    const rel = relOf(file);
    if (CALENDAR_WEEK.some((name) => text.includes(`${name}(`)) && CALENDAR_WEEK.some((name) => callsOf(file, name).length > 0)) calendar.add(rel);
    if (text.includes(`${THE_ONE}(`) && callsOf(file, THE_ONE).length > 0) asking.add(rel);
  }
  return { calendar, asking };
}

const found = scan();

test("every file that works a week out of a calendar is listed, with what it is", () => {
  const unlisted = [...found.calendar, ...found.asking].filter((rel) => !READERS.has(rel));
  assert.deepEqual(
    [...new Set(unlisted)],
    [],
    "these work a week out of a calendar: a reader that tells a person their week asks `ownCurrentWeek` in " +
      "src/lib/courses/ownWeek.ts; anything else is listed here with why it goes by the calendar",
  );
  // Both ways: an entry whose file is gone, or no longer makes such a call (or, where it defines one, defines it), is a stale entry.
  const defining = new RegExp(`export function (?:${[...CALENDAR_WEEK, THE_ONE].join("|")})\\b`);
  for (const [rel, entry] of READERS) {
    assert.ok(existsSync(join(SRC, rel)), `listed and not there: ${rel}`);
    const defines = entry.kind === DEFINES && defining.test(readFileSync(join(SRC, rel), "utf8"));
    assert.ok(defines || found.calendar.has(rel) || found.asking.has(rel), `listed and no longer makes such a call: ${rel}`);
    assert.ok([DEFINES, ASKS, CALENDAR].includes(entry.kind), `no kind for ${rel}`);
  }
});

test("every reader of a person's This week asks the one function, and nothing else calls it", () => {
  for (const [rel, entry] of READERS) {
    if (entry.kind === ASKS) assert.ok(found.asking.has(rel), `${rel} tells a person their week and does not ask ownCurrentWeek`);
  }
  for (const rel of found.asking) {
    const entry = READERS.get(rel);
    assert.ok(entry && (entry.kind === ASKS || rel === "lib/courses/ownWeek.ts"), `${rel} asks ownCurrentWeek and is not listed as a reader that does`);
  }
});

test("nothing hands the calendar's week on under another name, or wholesale, where the walk cannot follow", () => {
  const unresolved = [];
  for (const file of walkSource(SRC)) {
    const text = readFileSync(file, "utf8");
    for (const pattern of UNRESOLVED) {
      const hit = pattern.exec(text);
      if (hit) unresolved.push(`${relOf(file)}: ${hit[0]}`);
    }
  }
  assert.deepEqual(unresolved, [], "the walk cannot tell what these read: import the functions by their own names");
});

test("every reason is written, and the one function is defined once", () => {
  for (const [rel, entry] of READERS) assert.ok(entry.why.trim().length > 20, `no reason given for ${rel}`);
  const definitions = [];
  for (const file of walkSource(SRC)) {
    if (/export function ownCurrentWeek\b/.test(readFileSync(file, "utf8"))) definitions.push(relOf(file));
  }
  assert.deepEqual(definitions, ["lib/courses/ownWeek.ts"]);
});
