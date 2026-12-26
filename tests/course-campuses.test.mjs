/**
 * CAMPUSES (run via `npm test`): a group's four, a person's main three, and
 * whether one matches the other.
 *
 * Held here:
 *
 *  - a group meets at Jubilee, University Park, Sutton Bonington or online, in
 *    that order wherever a control offers them; a person's main campus is one
 *    of the first three and never Online;
 *  - the match placing will show: a match, a mismatch, or nothing to say when
 *    either side is not set or the group meets online (never a mismatch);
 *  - where else a person can get to: two lists, each not said or said (an
 *    empty one included), read with anything unknown dropped, and the form's
 *    ticks, their defaults and what a save or a send stores;
 *  - whether a person can be placed in a group (`placingFit`), its whole
 *    table: a weekday group, a weekend group, an online group, lists not said,
 *    an empty said list, no campus on either side, and a group whose London
 *    day is not its day in UTC;
 *  - the access rules hold a group's campus to exactly the code's list, so a
 *    group saved with a campus the code knows is never refused in a browser;
 *  - no file but the campus module spells a campus's stored value, so the
 *    list has one home.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createLoader } from "./lib/tsLoader.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const loader = createLoader({ stubs: new Map() });
const campus = await loader.loadTs("lib/courses/campus.ts");
const words = await loader.loadTs("lib/courses/campusWords.ts");
const form = await loader.loadTs("lib/courses/campusForm.ts");
const placing = await loader.loadTs("lib/courses/campusPlacing.ts");
const painted = await loader.loadTs("lib/applications/handover/paintedWeek.ts");
const grid = await loader.loadTs("lib/admissions/availability.ts");

describe("the campuses", () => {
  test("a group's four, in the order a control offers them, each with its name", () => {
    assert.deepEqual([...campus.GROUP_CAMPUSES], ["jubilee", "university-park", "sutton-bonington", "online"]);
    assert.deepEqual(
      campus.GROUP_CAMPUSES.map((each) => words.CAMPUS_LABEL[each]),
      ["Jubilee", "University Park", "Sutton Bonington", "Online"],
    );
    assert.equal(campus.campusOf("sutton-bonington"), "sutton-bonington");
    assert.equal(campus.campusLabel("sutton-bonington"), "Sutton Bonington");
    assert.equal(words.campusWhereWords("sutton-bonington"), "on Sutton Bonington campus");
  });

  test("a person's main three: the group's less Online, in the same order, and nothing else reads as one", () => {
    assert.deepEqual([...campus.MAIN_CAMPUSES], ["jubilee", "university-park", "sutton-bonington"]);
    assert.deepEqual([...campus.MAIN_CAMPUSES], campus.GROUP_CAMPUSES.filter((each) => each !== "online"));
    for (const each of campus.MAIN_CAMPUSES) assert.equal(campus.mainCampusOf(each), each);
    for (const value of ["online", "Online", "Jubilee", "Sutton Bonington", "", null, undefined, 3, {}, ["jubilee"]]) {
      assert.equal(campus.mainCampusOf(value), null, String(value));
      assert.equal(campus.isMainCampus(value), false, String(value));
    }
  });
});

describe("does a person's main campus match a group's", () => {
  test("the same campus matches; another campus does not", () => {
    for (const main of campus.MAIN_CAMPUSES) {
      for (const group of campus.MAIN_CAMPUSES) {
        assert.equal(campus.mainCampusMatch(main, group), main === group ? "matches" : "does-not-match", `${main} and ${group}`);
      }
    }
  });

  test("an online group is never a mismatch, whatever the person's campus", () => {
    for (const main of [...campus.MAIN_CAMPUSES, null]) {
      assert.equal(campus.mainCampusMatch(main, "online"), "nothing-to-say", String(main));
    }
  });

  test("nothing to say while the person has not said, or the group has no campus yet", () => {
    for (const main of campus.MAIN_CAMPUSES) assert.equal(campus.mainCampusMatch(main, null), "nothing-to-say");
    for (const group of campus.GROUP_CAMPUSES) assert.equal(campus.mainCampusMatch(null, group), "nothing-to-say");
    assert.equal(campus.mainCampusMatch(null, null), "nothing-to-say");
    assert.equal(campus.mainCampusMatch(undefined, undefined), "nothing-to-say");
  });

  test("a value that is not a campus says nothing, never a mismatch", () => {
    for (const garbled of ["Jubilee", "online", "", 3, {}]) {
      assert.equal(campus.mainCampusMatch(garbled, "jubilee"), "nothing-to-say", `person ${String(garbled)}`);
      assert.equal(campus.mainCampusMatch("jubilee", garbled === "online" ? "Online" : garbled), "nothing-to-say", `group ${String(garbled)}`);
    }
  });
});

describe("where else a person can get to: two lists, each not said or said", () => {
  const [J, U, S] = campus.MAIN_CAMPUSES;

  test("not a list is not said; a said list may be empty; unknown values are dropped; each campus once, in order", () => {
    for (const raw of [null, undefined, "jubilee", 3, {}, { 0: "jubilee" }]) assert.equal(campus.campusListOf(raw), null, String(raw));
    assert.deepEqual(campus.campusListOf([]), []);
    assert.deepEqual(campus.campusListOf(["online", "Online", "Jubilee", 3, null]), [], "said, and nothing in it is a campus");
    assert.deepEqual(campus.campusListOf([S, J, S, "online"]), [J, S]);
  });

  test("the weekday list never holds the main campus; the weekend list may", () => {
    assert.deepEqual(campus.weekdayCampusesOf([J, U, S], U), [J, S]);
    assert.deepEqual(campus.weekdayCampusesOf([J, U, S], null), [J, U, S]);
    assert.equal(campus.weekdayCampusesOf(undefined, U), null);
    const answer = campus.campusAnswerOf({ mainCampus: J, weekdayCampuses: [J, S], weekendCampuses: [J] });
    assert.deepEqual(answer, { mainCampus: J, weekdayCampuses: [S], weekendCampuses: [J] });
    assert.deepEqual(campus.campusAnswerOf({ mainCampus: J }), { mainCampus: J, weekdayCampuses: null, weekendCampuses: null });
    assert.deepEqual(campus.campusAnswerOf(null), { mainCampus: null, weekdayCampuses: null, weekendCampuses: null });
  });

  test("a new main campus leaves the weekday list; the weekend list stays as said; a list not carried stays as it was", () => {
    const current = { mainCampus: J, weekdayCampuses: [U, S], weekendCampuses: [J] };
    assert.deepEqual(campus.withCampusAnswer(current, { mainCampus: U, weekdayCampuses: null, weekendCampuses: null }), {
      mainCampus: U,
      weekdayCampuses: [S],
      weekendCampuses: [J],
    });
    const notSaid = { mainCampus: J, weekdayCampuses: null, weekendCampuses: null };
    assert.deepEqual(campus.withCampusAnswer(notSaid, { mainCampus: S, weekdayCampuses: null, weekendCampuses: null }), {
      mainCampus: S,
      weekdayCampuses: null,
      weekendCampuses: null,
    });
    assert.deepEqual(campus.withCampusAnswer(notSaid, { mainCampus: S, weekdayCampuses: [S, J], weekendCampuses: [] }), {
      mainCampus: S,
      weekdayCampuses: [J],
      weekendCampuses: [],
    });
  });
});

describe("the campus questions as a form holds them", () => {
  const [J, U, S] = campus.MAIN_CAMPUSES;
  const open = (mainCampus, weekdayCampuses = null, weekendCampuses = null) => form.campusFormOf({ mainCampus, weekdayCampuses, weekendCampuses });

  test("the weekday question offers the other two (all three before a main campus); the weekend question all three", () => {
    assert.deepEqual(form.weekdayChoices(J), [U, S]);
    assert.deepEqual(form.weekdayChoices(U), [J, S]);
    assert.deepEqual(form.weekdayChoices(null), [J, U, S]);
  });

  test("as it opens: weekdays none ticked, weekends the main campus ticked, while not said; as said once said", () => {
    assert.deepEqual(open(null), { mainCampus: null, weekday: [], weekend: [], weekendOwn: false });
    assert.deepEqual(open(S), { mainCampus: S, weekday: [], weekend: [S], weekendOwn: false });
    assert.deepEqual(open(S, [J], [U]), { mainCampus: S, weekday: [J], weekend: [U], weekendOwn: true });
    assert.deepEqual(open(S, [], []), { mainCampus: S, weekday: [], weekend: [], weekendOwn: true }, "nowhere, said, ticks nothing");
  });

  test("changing the main campus moves the weekend default only while the weekend ticks are untouched, and leaves the weekday ticks", () => {
    let f = form.formWithMain(open(null), J);
    assert.deepEqual(f.weekend, [J]);
    f = form.formWithWeekday(f, [U, S]);
    f = form.formWithMain(f, U);
    assert.deepEqual(f.weekend, [U], "untouched: the default moves");
    assert.deepEqual(f.weekday, [S], "the new main campus leaves the weekday ticks");
    f = form.formWithWeekend(f, [U, J]);
    f = form.formWithMain(f, S);
    assert.deepEqual(f.weekend, [J, U], "touched: it stays as the person left it");
    // Unticking the main one at weekends is allowed, and stays.
    f = form.formWithWeekend(f, []);
    assert.deepEqual(form.formWithMain(f, J).weekend, []);
    // Said before: theirs, so a new main campus leaves it.
    assert.deepEqual(form.formWithMain(open(J, [], [J]), S).weekend, [J]);
  });

  test("a tick shown by default is what a save or a send stores, as said; nothing is stored without a main campus", () => {
    assert.equal(form.campusSaveOfForm(open(null)), null);
    assert.equal(form.campusSaveOfForm(form.formWithWeekday(open(null), [J])), null);
    assert.deepEqual(form.campusSaveOfForm(open(S)), { campus: S, weekdayCampuses: [], weekendCampuses: [S] });
    assert.deepEqual(form.campusSaveOfForm(form.formWithWeekend(open(S), [])), { campus: S, weekdayCampuses: [], weekendCampuses: [] });
    assert.deepEqual(form.campusSaveOfForm(form.formWithWeekday(open(U), [J, U, "online"])), { campus: U, weekdayCampuses: [J], weekendCampuses: [U] });
  });

  test("a default alone is no change; a tick is", () => {
    assert.equal(form.sameTicks(open(S), open(S)), true);
    assert.equal(form.sameTicks(open(S), form.formWithWeekend(open(S), [S])), true, "ticking what was ticked changes nothing");
    assert.equal(form.sameTicks(open(S), form.formWithWeekday(open(S), [J])), false);
    assert.equal(form.sameTicks(open(S), form.formWithMain(open(S), J)), false);
  });
});

describe("can this person be placed in this group", () => {
  const [J, U, S] = campus.MAIN_CAMPUSES;
  const GRID = grid.DEFAULT_AVAILABILITY_GRID;
  /** A week painted on the form: `[weekday, from, to]` stretches, in quarter-hour slots from 09:00. */
  const weekOf = (runs) => {
    const columns = Array.from({ length: 7 }, () => new Array(grid.slotCountFor(GRID)).fill(false));
    for (const [day, from, to] of runs) for (let at = from; at < to; at += 1) columns[day][at] = true;
    return painted.paintedWeekOf(GRID, { sent: { availability: { ...GRID, days: grid.encodeMask(columns, GRID) } } });
  };
  // Free every day from 09:00 to 21:00.
  const FREE = weekOf([0, 1, 2, 3, 4, 5, 6].map((day) => [day, 0, 48]));
  // Free on Wednesdays 6pm to 7pm, and Mondays 9am to 1pm: five hours, so read as marked.
  const AN_HOUR = weekOf([[3, 36, 40], [1, 0, 16]]);
  // Free on Wednesdays 6pm to 7pm and nothing else: under four hours, so read "from then on".
  const LITTLE = weekOf([[3, 36, 40]]);
  const session = (weekday, start = "18:00", minutes = 120) => ({ weekday, startTimeLocal: start, durationMinutes: minutes });
  const WEDNESDAY = session(3);
  const SATURDAY = session(6, "11:00");
  const SUNDAY = session(0, "14:00");
  const person = (mainCampus, weekdayCampuses = null, weekendCampuses = null, week = FREE) => ({ week, mainCampus, weekdayCampuses, weekendCampuses });
  const fit = (who, when, where) => placing.placingFit(who, { session: when, campus: where });

  test("the closed set of answers", () => {
    const answers = new Set();
    for (const who of [person(J), person(J, [U], []), person(null), person(J, null, null, AN_HOUR)]) {
      for (const when of [WEDNESDAY, SATURDAY]) for (const where of [...campus.GROUP_CAMPUSES, null]) answers.add(fit(who, when, where));
    }
    assert.deepEqual([...answers].sort(), ["can-also-get-to", "cannot-get-to", "main-campus", "not-free", "nothing-to-say", "online"]);
  });

  test("a weekday group: the main campus, then the weekday list", () => {
    const who = person(J, [S], [U]);
    assert.equal(fit(who, WEDNESDAY, J), "main-campus");
    assert.equal(fit(who, WEDNESDAY, S), "can-also-get-to", "a quiet note");
    assert.equal(fit(who, WEDNESDAY, U), "cannot-get-to", "ticked for weekends is not ticked for weekdays");
  });

  test("a weekend group: the weekend list alone, once it is said", () => {
    const who = person(J, [S], [U, J]);
    for (const when of [SATURDAY, SUNDAY]) {
      assert.equal(fit(who, when, J), "main-campus");
      assert.equal(fit(who, when, U), "can-also-get-to");
      assert.equal(fit(who, when, S), "cannot-get-to", "ticked for weekdays is not ticked for weekends");
    }
    // The main campus unticked for weekends: they cannot get there then.
    assert.equal(fit(person(J, [], [U]), SATURDAY, J), "cannot-get-to");
  });

  test("lists not said: the main campus only, on any day", () => {
    const who = person(U);
    for (const when of [WEDNESDAY, SATURDAY, SUNDAY]) {
      assert.equal(fit(who, when, U), "main-campus");
      assert.equal(fit(who, when, J), "cannot-get-to");
      assert.equal(fit(who, when, S), "cannot-get-to");
    }
    // One said and one not: each day reads its own.
    assert.equal(fit(person(U, [J], null), WEDNESDAY, J), "can-also-get-to");
    assert.equal(fit(person(U, [J], null), SATURDAY, J), "cannot-get-to");
    assert.equal(fit(person(U, null, [J]), SATURDAY, J), "can-also-get-to");
    assert.equal(fit(person(U, null, [J]), WEDNESDAY, J), "cannot-get-to");
  });

  test("an empty said list: nowhere else on weekdays, and nowhere at all at weekends", () => {
    const who = person(S, [], []);
    assert.equal(fit(who, WEDNESDAY, S), "main-campus");
    assert.equal(fit(who, WEDNESDAY, J), "cannot-get-to");
    for (const where of campus.MAIN_CAMPUSES) assert.equal(fit(who, SATURDAY, where), "cannot-get-to", where);
  });

  test("an online group needs no campus: the answer is about time alone", () => {
    for (const who of [person(J), person(null), person(J, [], [])]) {
      assert.equal(fit(who, WEDNESDAY, "online"), "online");
      assert.equal(fit(who, SATURDAY, "online"), "online");
    }
    assert.equal(fit(person(J, null, null, AN_HOUR), WEDNESDAY, "online"), "not-free");
  });

  test("nothing to say: the group has no campus set, or the person has no main campus", () => {
    for (const when of [WEDNESDAY, SATURDAY]) {
      assert.equal(fit(person(J, [U], [U]), when, null), "nothing-to-say");
      for (const where of campus.MAIN_CAMPUSES) assert.equal(fit(person(null, [where], [where]), when, where), "nothing-to-say");
    }
    // A value that is not a campus says nothing rather than warning.
    assert.equal(fit(person("Jubilee"), WEDNESDAY, J), "nothing-to-say");
    assert.equal(fit(person("online"), WEDNESDAY, J), "nothing-to-say");
    assert.equal(fit(person(J), WEDNESDAY, "Jubilee"), "nothing-to-say");
  });

  test("not free is asked first, and free means every minute of the session, by the arranging code's own reading", () => {
    // Free 6pm to 7pm on Wednesdays: a two-hour group then is not made, a one-hour one is.
    const hour = person(J, [U], [U], AN_HOUR);
    for (const where of [...campus.GROUP_CAMPUSES, null]) assert.equal(fit(hour, WEDNESDAY, where), "not-free", String(where));
    assert.equal(fit(hour, session(3, "18:00", 60), J), "main-campus");
    assert.equal(fit(person(null, null, null, AN_HOUR), SATURDAY, null), "not-free");
    // Under four hours marked in the week: read from the first mark on each day it marks, to the grid's end.
    assert.equal(fit(person(J, null, null, LITTLE), WEDNESDAY, J), "main-campus");
    assert.equal(fit(person(J, null, null, LITTLE), SATURDAY, J), "not-free");
    // Nothing painted, or nothing on file: free at no time.
    for (const week of [{ kind: "none-given" }, { kind: "not-on-file" }]) assert.equal(fit(person(J, null, null, week), WEDNESDAY, J), "not-free");
    // A session outside the form's hours is never free.
    assert.equal(fit(person(J), session(3, "20:00", 120), J), "not-free");
  });

  test("weekday or weekend is the group's day in London, never its day in UTC", () => {
    // In summer London is an hour ahead of UTC, so just after midnight in London is the day before in UTC.
    const londonDay = (instant) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long" }).format(instant);
    const saturdayNight = new Date("2027-06-11T23:30:00Z");
    const mondayNight = new Date("2027-06-13T23:30:00Z");
    assert.equal(londonDay(saturdayNight), "Saturday");
    assert.equal(saturdayNight.getUTCDay(), 5, "a Friday in UTC");
    assert.equal(londonDay(mondayNight), "Monday");
    assert.equal(mondayNight.getUTCDay(), 0, "a Sunday in UTC");
    // A group meeting at 00:30 London time on each of those days. Nobody's painted week reaches that hour, so the
    // question of time is answered "free" here to ask only the question of the day.
    const always = { kind: "given", covers: () => true };
    const who = person(J, [U], [S], always);
    const saturday = session(6, "00:30", 60);
    const monday = session(1, "00:30", 60);
    assert.equal(fit(who, saturday, S), "can-also-get-to", "a weekend group: the weekend list");
    assert.equal(fit(who, saturday, U), "cannot-get-to");
    assert.equal(fit(who, monday, U), "can-also-get-to", "a weekday group: the weekday list");
    assert.equal(fit(who, monday, S), "cannot-get-to");
    assert.equal(placing.isWeekendDay(6) && placing.isWeekendDay(0) && !placing.isWeekendDay(1) && !placing.isWeekendDay(5), true);
  });

  test("the first match keeps working for its callers, beside this", () => {
    assert.equal(campus.mainCampusMatch(J, J), "matches");
    assert.equal(campus.mainCampusMatch(J, U), "does-not-match");
    assert.equal(campus.mainCampusMatch(J, "online"), "nothing-to-say");
  });
});

describe("one list, in the code and in the rules", () => {
  test("the rules hold a group's campus to exactly the code's four, or none", () => {
    const rules = readFileSync(join(ROOT, "firestore.rules"), "utf8");
    const found = [...rules.matchAll(/request\.resource\.data\.get\('campus', null\) in \[([^\]]*)\]/g)];
    assert.equal(found.length, 1, "one place in the rules names the campuses");
    const listed = found[0][1].split(",").map((each) => each.trim()).map((each) => (each === "null" ? null : each.replace(/^'|'$/g, "")));
    assert.deepEqual(new Set(listed), new Set([null, ...campus.GROUP_CAMPUSES]));
    assert.equal(listed.length, campus.GROUP_CAMPUSES.length + 1, "no value twice");
  });

  test("no file in src but the campus module spells a campus's stored value", () => {
    const values = campus.GROUP_CAMPUSES.filter((each) => each !== "online");
    const pattern = values.map((each) => `["'\`]${each}["'\`]`).join("|");
    const hits = execFileSync("git", ["grep", "-l", "-E", pattern, "--", "src"], { cwd: ROOT, encoding: "utf8" })
      .split("\n")
      .filter(Boolean)
      .sort();
    assert.deepEqual(hits, ["src/lib/courses/campus.ts", "src/lib/courses/campusWords.ts"]);
  });
});
