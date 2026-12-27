/**
 * THE MENU IN SECTIONS, AND THE COURSES IN IT (run via `npm test`).
 *
 *  1. READER BY READER: the exact sections and entries each kind of reader
 *     is drawn, in order, with their addresses and counts, for a combined
 *     form's term and a per-course term: a member, a participant, a
 *     facilitator, a committee member, SU committee, a reviewer of an
 *     intake, the lead of an intake, the lead of a combined form's
 *     programme, a course-permission holder, somebody who looks after SU
 *     membership, and an admin. A section with nothing in it for a reader is
 *     not drawn for them.
 *  2. WHICH SECTION STARTS OPEN: the one holding the current page, for an
 *     address in each section; on a page no section holds, a person's own
 *     work, and for an admin nothing.
 *  3. A PARTICIPANT'S COURSES, from the answer `/learn` draws from: only the
 *     courses somebody is on now as a participant, and This week only while
 *     the run is under way. The shell's ask never throws and keeps nothing.
 *  4. THE INTAKES UNDER COURSES, ON THE SERVER, as every kind of reader: an
 *     admin every intake, a lead and a reviewer their own, nobody else any,
 *     nobody whose standing has lapsed; a reviewer's Review N is their own
 *     queue and never a decider's; the count is read only while the intake
 *     takes applications, and a slow count leaves the entries standing.
 *  5. THE SHELL: a heading is a button with `aria-expanded`, a closed
 *     section's entries are hidden, the phone's Close goes through the
 *     drawer's own dismiss, and nothing about a section is kept in the
 *     browser.
 *
 * Real: the menu's data and rules, the intakes reader, the menu route, the
 * Review tab's own reader. Faked: the session, the Admin SDK handle.
 */
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createLoader } from "./lib/tsLoader.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";
import { INTAKE, INTAKE_TWO, TERM, appPath, applySeed, settingsPath } from "./lib/intakeApplyWorld.mjs";

const SRC = join(import.meta.dirname, "..", "src");
const read = (...parts) => readFileSync(join(SRC, ...parts), "utf8");

const { loadTs: loadPure } = createLoader({ stubs: [] });
const {
  APP_NAV,
  COURSES_SECTION,
  FACILITATING_SECTION,
  bottomBarFor,
  currentEntry,
  fillAddress,
  menuFor,
  openingOnPage,
  PROGRAMME_ADDRESSES,
  sectionReview,
  sectionStartingOpen,
  sectionWaiting,
  shownMenu,
} = await loadPure("layout/appNav.ts");
const { learningCoursesOf, askLearningMenu, UNNAMED_COURSE_WORDS } = await loadPure("lib/courses/learningMenu.ts");
const { askMyRuns } = await loadPure("features/courses/askMyRuns.ts");

// ---------------------------------------------------------------------------
// The readers, as the shell's rules see them
// ---------------------------------------------------------------------------

/**
 * Each kind of reader: the rules of `AppShell.tsx` their session passes
 * (`tests/app-frame.test.mjs` holds those rules to their text), and the three
 * answers the shell asks for. The names and addresses are this file's own.
 */
const SPRING = "spring-t3";
const AUTUMN = "autumn-f2";
const bare = (round, programme) => `/admin/admissions/forms/${round}/programmes/${programme}`;
const GROUP_C = { groupId: "g-c", runId: "r-agi", name: "Group C", slot: "Wednesdays 3pm", room: "Room B8", courseId: "c-agi", courseTitle: "AGI Strategy" };
const ON_TAIS = { runId: "r-tais", title: "Technical AI Safety", week: 4 };

/** A per-course term as the route answers it for each reader. */
const SPRING_FOR = {
  admin: { heading: "Spring 2027", programmes: [
    { name: "Technical AI Safety", href: bare(SPRING, "tais"), review: 0 },
    { name: "AGI Strategy", href: bare(SPRING, "agi"), review: 7 },
  ] },
  lead: { heading: "Spring 2027", programmes: [{ name: "Technical AI Safety", href: bare(SPRING, "tais"), review: 0 }] },
  reviewer: { heading: "Spring 2027", programmes: [{ name: "AGI Strategy", href: `${bare(SPRING, "agi")}/review`, review: 4 }] },
};
/** A combined form's term as the route answers it. */
const AUTUMN_FOR = {
  admin: { heading: "Autumn 2026", programmes: [{ name: "AGI Strategy", href: `${bare(AUTUMN, "agi")}/overview`, review: 0 }] },
  lead: { heading: "Autumn 2026", programmes: [{ name: "AGI Strategy", href: `${bare(AUTUMN, "agi")}/overview`, review: 0 }] },
};

const MEMBER = ["memberAndUp"];
const COMMITTEE = [...MEMBER, "committeeAndUp", "events"];
const SU = [...COMMITTEE, "suCommitteeAndUp"];
const ADMIN = [...SU, "adminOnly", "newsletter", "admissions", "courseAdmin", "membership", "messages"];

const READERS = {
  member: { rules: MEMBER },
  participant: { rules: [...MEMBER, "learning"], courses: [ON_TAIS] },
  facilitator: { rules: [...MEMBER, "facilitating", "messages"], groups: [GROUP_C] },
  committee: { rules: COMMITTEE },
  suCommittee: { rules: SU },
  reviewerOfAnIntake: { rules: [...SU, "admissions"], terms: [SPRING_FOR.reviewer] },
  leadOfAnIntake: { rules: [...SU, "admissions"], terms: [SPRING_FOR.lead] },
  leadOfAnAutumnProgramme: { rules: [...SU, "admissions", "messages"], terms: [AUTUMN_FOR.lead] },
  coursePermission: { rules: [...MEMBER, "courseAdmin"] },
  suMembership: { rules: [...SU, "membership"] },
  admin: { rules: ADMIN, terms: [AUTUMN_FOR.admin, SPRING_FOR.admin] },
};

/** One reader's menu, as drawn: each section's name (null for the first group) and its entries. */
function menuOf({ rules, groups = [], terms = [], courses = [] }) {
  return shownMenu(menuFor(groups, terms, courses), (rule) => rules.includes(rule));
}

/** A menu in words: [section, [label, href, extra]...]. */
const words = (menu, joinRequests = 0) =>
  menu.map((group) => [
    group.label,
    group.entries.map((entry) => [
      entry.label,
      entry.href,
      ...(entry.heading ? [`term: ${entry.heading}`] : []),
      ...(entry.review ? [`Review ${entry.review}`] : []),
      ...(entry.count === "joinRequests" && joinRequests > 0 ? [`${joinRequests} waiting`] : []),
    ]),
  ]);

const TOP = [null, [["Home", "/dashboard"], ["My courses", "/learn"], ["My work", "/tasks"], ["Profile", "/profile"]]];

describe("1. reader by reader: the sections and entries, in order", () => {
  test("a member: the four entries with no heading, and no section", () => {
    assert.deepEqual(words(menuOf(READERS.member)), [TOP]);
  });

  test("a participant: their course is a section named after it, with its home and This week", () => {
    assert.deepEqual(words(menuOf(READERS.participant)), [
      TOP,
      ["Technical AI Safety", [["Course home", "/learn/r-tais"], ["This week", "/learn/r-tais/weeks/4"]]],
    ]);
    // Somebody on two courses gets a section each; a course in a break has no This week.
    const two = menuOf({ ...READERS.participant, courses: [ON_TAIS, { runId: "r-gov", title: "AI Governance", week: null }] });
    assert.deepEqual(words(two).slice(1), [
      ["Technical AI Safety", [["Course home", "/learn/r-tais"], ["This week", "/learn/r-tais/weeks/4"]]],
      ["AI Governance", [["Course home", "/learn/r-gov"]]],
    ]);
  });

  test("a facilitator: Facilitating, then Writing to people", () => {
    assert.deepEqual(words(menuOf(READERS.facilitator)), [
      TOP,
      ["Facilitating", [["Group C", "/learn/r-agi/group/g-c"], ["Facilitator guide", "/learn/facilitator-guide/c-agi"]]],
      ["Writing to people", [["Messages", "/messages"]]],
    ]);
  });

  test("a committee member: Events and Committee, with Worksheets alone", () => {
    assert.deepEqual(words(menuOf(READERS.committee)), [
      TOP,
      ["Events", [["Manage events", "/events/manage"]]],
      ["Committee", [["Worksheets", "/worksheets"]]],
    ]);
  });

  test("SU-recognised committee: the task board too", () => {
    assert.deepEqual(words(menuOf(READERS.suCommittee)).slice(-1), [["Committee", [["Tasks", "/committee/tasks"], ["Worksheets", "/worksheets"]]]]);
  });

  test("a reviewer of an intake: Courses, with the intake by name opening its Review tab, Review N, then All courses", () => {
    assert.deepEqual(words(menuOf(READERS.reviewerOfAnIntake)).slice(0, 2), [
      TOP,
      ["Courses", [["AGI Strategy", `${bare(SPRING, "agi")}/review`, "term: Spring 2027", "Review 4"], ["All courses", "/admin/admissions/programmes"]]],
    ]);
  });

  test("the lead of an intake: Courses, with the intake at its own address, then All courses", () => {
    assert.deepEqual(words(menuOf(READERS.leadOfAnIntake)).slice(0, 2), [
      TOP,
      ["Courses", [["Technical AI Safety", bare(SPRING, "tais"), "term: Spring 2027"], ["All courses", "/admin/admissions/programmes"]]],
    ]);
  });

  test("the lead of an Autumn programme: as before, the Overview, now under Courses; and Writing to people", () => {
    const menu = words(menuOf(READERS.leadOfAnAutumnProgramme));
    assert.deepEqual(menu[1], ["Courses", [["AGI Strategy", `${bare(AUTUMN, "agi")}/overview`, "term: Autumn 2026"], ["All courses", "/admin/admissions/programmes"]]]);
    assert.deepEqual(menu[2], ["Writing to people", [["Messages", "/messages"]]]);
  });

  test("a course-permission holder: Courses with Edit courses alone", () => {
    assert.deepEqual(words(menuOf(READERS.coursePermission)), [TOP, ["Courses", [["Edit courses", "/admin/courses"]]]]);
  });

  test("somebody who looks after SU membership: People with SU membership alone", () => {
    assert.deepEqual(words(menuOf(READERS.suMembership)).find(([label]) => label === "People"), ["People", [["SU membership", "/admin/membership"]]]);
  });

  test("an admin: every section, Autumn's programmes then Spring's intakes, and the join requests on their entry", () => {
    assert.deepEqual(words(menuOf(READERS.admin), 5), [
      TOP,
      [
        "Courses",
        [
          ["AGI Strategy", `${bare(AUTUMN, "agi")}/overview`, "term: Autumn 2026"],
          ["Technical AI Safety", bare(SPRING, "tais"), "term: Spring 2027"],
          ["AGI Strategy", bare(SPRING, "agi"), "Review 7"],
          ["All courses", "/admin/admissions/programmes"],
          ["Edit courses", "/admin/courses"],
        ],
      ],
      ["People", [["Accounts", "/admin/members"], ["Join requests", "/admin", "5 waiting"], ["SU membership", "/admin/membership"], ["Mailing list", "/admin/subscriptions"], ["Flags", "/admin/flags"]]],
      ["Writing to people", [["Messages", "/messages"], ["Newsletter", "/newsletter"]]],
      ["Events", [["Manage events", "/events/manage"]]],
      ["Committee", [["Tasks", "/committee/tasks"], ["Worksheets", "/worksheets"]]],
      ["Numbers", [["Surveys", "/admin/surveys"], ["Reports", "/admin/reports"]]],
      ["Site", [["Settings", "/admin/site-status"], ["Publicity", "/admin/links"]]],
    ]);
  });

  test("nobody is shown an entry their rules do not give them, and no section is drawn empty", () => {
    for (const [who, reader] of Object.entries(READERS)) {
      for (const group of menuOf(reader)) {
        assert.ok(group.entries.length > 0, `${who}: ${group.label} is drawn empty`);
        for (const entry of group.entries) assert.ok(reader.rules.includes(entry.rule), `${who} is shown ${entry.label}`);
      }
    }
    // Who is shown each fixed entry is the rule it always had: Edit courses is
    // the old Courses entry's, All courses the old Programmes entry's.
    const fixed = APP_NAV.flatMap((group) => group.entries);
    assert.deepEqual(
      Object.fromEntries(fixed.map((entry) => [entry.label, entry.rule])),
      {
        Home: "memberAndUp",
        "My courses": "memberAndUp",
        "My work": "memberAndUp",
        Profile: "memberAndUp",
        "All courses": "admissions",
        "Edit courses": "courseAdmin",
        Accounts: "adminOnly",
        "Join requests": "adminOnly",
        "SU membership": "membership",
        "Mailing list": "adminOnly",
        Flags: "adminOnly",
        Messages: "messages",
        Newsletter: "newsletter",
        "Manage events": "events",
        Tasks: "suCommitteeAndUp",
        Worksheets: "committeeAndUp",
        Surveys: "adminOnly",
        Reports: "adminOnly",
        Settings: "adminOnly",
        Publicity: "adminOnly",
      },
    );
  });

  test("a closed section's heading carries its count: the people waiting to join, and Review N across its courses", () => {
    const admin = menuOf(READERS.admin);
    const people = admin.find((group) => group.id === "people");
    const courses = admin.find((group) => group.id === COURSES_SECTION);
    assert.deepEqual([sectionWaiting(people, 5), sectionWaiting(courses, 5)], [5, 0]);
    assert.deepEqual([sectionReview(courses), sectionReview(people)], [7, 0]);
    assert.equal(sectionReview(menuOf(READERS.reviewerOfAnIntake).find((group) => group.id === COURSES_SECTION)), 4);
  });

  test("the bar never offers a page the menu does not: a member's is Home and Course, a facilitator's adds Group and Guide", () => {
    for (const [who, reader] of Object.entries(READERS)) {
      const menu = menuOf(reader);
      const entries = menu.flatMap((group) => group.entries);
      const part = menu.find((group) => group.id === FACILITATING_SECTION) ?? null;
      const learning = menu.filter((group) => group.id.startsWith("course:")).flatMap((group) => group.entries);
      const bar = bottomBarFor(entries, part, learning);
      for (const word of bar) assert.ok(entries.some((entry) => entry.href === word.href), `${who}'s bar offers ${word.href}`);
      assert.deepEqual(bar.map((word) => word.label), who === "facilitator" ? ["Home", "Course", "Group", "Guide"] : ["Home", "Course"], who);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. Which section starts open
// ---------------------------------------------------------------------------

describe("2. the section holding the current page starts open", () => {
  const openOn = (reader, path, isAdmin = false) => {
    const menu = menuOf(reader);
    return sectionStartingOpen(menu, currentEntry(menu.flatMap((group) => group.entries), path), isAdmin);
  };

  test("an admin: the section of each address, and none on Home or Profile", () => {
    const cases = {
      "/admin/admissions/programmes": COURSES_SECTION,
      "/admin/admissions/requests": COURSES_SECTION,
      "/admin/courses/c1": COURSES_SECTION,
      [`${bare(SPRING, "agi")}/review`]: COURSES_SECTION,
      [`${bare(AUTUMN, "agi")}/people`]: COURSES_SECTION,
      "/admin": "people",
      "/admin/members/u1": "people",
      "/admin/collaborators": "people",
      "/admin/membership": "people",
      "/admin/subscriptions": "people",
      "/messages": "writing",
      "/newsletter/n1": "writing",
      "/events/manage": "events",
      "/committee/tasks": "committee",
      "/worksheets/w1": "committee",
      "/admin/surveys/s1": "numbers",
      "/admin/surveys/term": "numbers",
      "/admin/reports": "numbers",
      "/admin/site-status": "site",
      "/admin/deliverability": "site",
      "/admin/links": "site",
      "/admin/sources/s": "site",
      "/dashboard": null,
      "/profile": null,
      "/tasks": null,
      "/learn": null,
    };
    for (const [path, section] of Object.entries(cases)) assert.equal(openOn(READERS.admin, path, true), section, path);
  });

  test("on a page no section holds, a person's own work starts open: their course, Facilitating, or Courses", () => {
    assert.equal(openOn(READERS.participant, "/dashboard"), "course:r-tais");
    assert.equal(openOn(READERS.participant, "/learn/r-tais/weeks/4"), "course:r-tais");
    assert.equal(openOn(READERS.facilitator, "/dashboard"), FACILITATING_SECTION);
    assert.equal(openOn(READERS.facilitator, "/learn/r-agi/group/g-c/register"), FACILITATING_SECTION);
    assert.equal(openOn(READERS.facilitator, "/messages"), "writing");
    assert.equal(openOn(READERS.leadOfAnIntake, "/dashboard"), COURSES_SECTION);
    assert.equal(openOn(READERS.reviewerOfAnIntake, "/profile"), COURSES_SECTION);
    assert.equal(openOn(READERS.leadOfAnIntake, "/events/manage"), "events");
    // Courses with no course listed in it is nobody's own work.
    assert.equal(openOn(READERS.coursePermission, "/dashboard"), null);
    assert.equal(openOn(READERS.coursePermission, "/admin/courses"), COURSES_SECTION);
    assert.equal(openOn(READERS.member, "/dashboard"), null);
    assert.equal(openOn(READERS.committee, "/dashboard"), null);
  });

  test("a section open on a page does not close under somebody when a late answer arrives", () => {
    // Somebody who facilitates and is on a course: the groups answer first, the courses later.
    const early = menuOf({ rules: [...MEMBER, "facilitating", "learning"], groups: [GROUP_C] });
    const late = menuOf({ rules: [...MEMBER, "facilitating", "learning"], groups: [GROUP_C], courses: [ON_TAIS] });
    const currentOn = (menu, path) => currentEntry(menu.flatMap((group) => group.entries), path);
    const first = openingOnPage(null, "/dashboard", early, currentOn(early, "/dashboard"), false);
    assert.equal(first.open, FACILITATING_SECTION);
    // On their own, the courses would open first; drawn on the page already, Facilitating stays.
    assert.equal(sectionStartingOpen(late, currentOn(late, "/dashboard"), false), "course:r-tais");
    const after = openingOnPage(first, "/dashboard", late, currentOn(late, "/dashboard"), false);
    assert.equal(after, first, "the section that started open closed when the courses came");
    // Nothing was open yet: the late answer opens its section.
    const nothing = openingOnPage(null, "/dashboard", menuOf(READERS.member), null, false);
    assert.equal(nothing.open, null);
    assert.equal(openingOnPage(nothing, "/dashboard", late, currentOn(late, "/dashboard"), false).open, "course:r-tais");
    // The answer brings the page's own entry, in another section: worked out afresh.
    const onWeek = openingOnPage(first, "/learn/r-tais/weeks/4", early, currentOn(early, "/learn/r-tais/weeks/4"), false);
    assert.equal(onWeek.open, FACILITATING_SECTION, "My courses holds the page until the courses come");
    assert.equal(openingOnPage(onWeek, "/learn/r-tais/weeks/4", late, currentOn(late, "/learn/r-tais/weeks/4"), false).open, "course:r-tais");
    // Another page: afresh.
    assert.equal(openingOnPage(after, "/learn/r-agi/group/g-c", late, currentOn(late, "/learn/r-agi/group/g-c"), false).open, FACILITATING_SECTION);
    assert.equal(openingOnPage(after, "/profile", late, currentOn(late, "/profile"), false).open, "course:r-tais");
    // The shell keeps it from one render to the next.
    assert.match(read("layout", "AppShell.tsx"), /const nextOpening = openingOnPage\(opening, pathname, visibleGroups, current, role === "admin"\);/);
  });
});

// ---------------------------------------------------------------------------
// 3. A participant's courses
// ---------------------------------------------------------------------------

/** A row as `GET /api/courses/me` answers it, with `over` laid on top. */
const row = (over = {}) => ({
  runId: "r-tais",
  courseId: "c-tais",
  courseTitle: "Technical AI Safety",
  label: "Spring 2027",
  academicYear: "2026/27",
  status: "running",
  roles: ["learner"],
  membership: "enrolled",
  archived: false,
  currentWeek: { phase: "running", weekNumber: 4, anchorWeekNumber: 4, breakLabel: null },
  totalWeeks: 8,
  pacedByGroup: false,
  groupName: "Group C",
  finished: false,
  shownCrest: null,
  ...over,
});

describe("3. a participant's courses, from the answer /learn draws from", () => {
  test("a course somebody learns on now, with the week their group is on", () => {
    assert.deepEqual(learningCoursesOf([row()]), [{ runId: "r-tais", title: "Technical AI Safety", week: 4 }]);
  });

  test("not a course they are on now: an offer, a facilitator's run, a reviewer's, archived, completed, cancelled, past its last week", () => {
    for (const [why, over] of Object.entries({
      offered: { membership: "offered", roles: [] },
      facilitating: { roles: ["learner", "facilitator"] },
      reviewing: { roles: ["reviewer"], membership: "none" },
      archived: { archived: true },
      completed: { status: "completed" },
      cancelled: { status: "cancelled" },
      over: { currentWeek: { phase: "after", weekNumber: null, anchorWeekNumber: 8, breakLabel: null } },
    })) {
      assert.deepEqual(learningCoursesOf([row(over)]), [], why);
    }
  });

  test("no This week before the run, in a break, or with no week known", () => {
    for (const currentWeek of [
      { phase: "before", weekNumber: null, anchorWeekNumber: 0, breakLabel: null },
      { phase: "running", weekNumber: null, anchorWeekNumber: 3, breakLabel: "Reading week" },
      null,
    ]) {
      assert.deepEqual(learningCoursesOf([row({ currentWeek })]).map((course) => course.week), [null]);
    }
  });

  test("an answer that is not one is none; a row named nothing reads as the course's label, then the menu's own words", () => {
    for (const raw of [null, "nope", { runs: [] }, [null, 3, "x"], [row({ runId: "a/b" })], [row({ runId: "" })]]) {
      assert.deepEqual(learningCoursesOf(raw), []);
    }
    assert.equal(learningCoursesOf([row({ courseTitle: "  " })])[0].title, "Spring 2027");
    assert.equal(learningCoursesOf([row({ courseTitle: "", label: "" })])[0].title, UNNAMED_COURSE_WORDS);
    assert.equal(learningCoursesOf([row(), row()]).length, 1, "one run drawn twice");
  });

  /** The shared request as the hooks get it: what the route answered, or a request that failed. */
  const answered = (ok, body) => async () => ({ ok, status: ok ? 200 : 401, body });

  test("the shell's ask: an answer is drawn, and a refusal, a failure and a slow one are no courses", async () => {
    assert.deepEqual(await askLearningMenu(answered(true, { runs: [row()] })), [{ runId: "r-tais", title: "Technical AI Safety", week: 4 }]);
    assert.deepEqual(await askLearningMenu(answered(false, { runs: [row()] })), []);
    assert.deepEqual(await askLearningMenu(async () => { throw new Error("offline"); }), []);
    assert.deepEqual(await askLearningMenu(() => new Promise(() => {}), 20), []);
    // The shell letting go answers nothing at once.
    const shell = new AbortController();
    const asked = askLearningMenu(() => new Promise(() => {}), 60_000, shell.signal);
    shell.abort();
    assert.deepEqual(await asked, []);
  });

  test("one request on a page: the menu and Home share one on its way, and the next ask after it starts afresh", async () => {
    const real = globalThis.fetch;
    const calls = [];
    let land;
    globalThis.fetch = (url, init) => {
      calls.push([url, init?.cache ?? null, init?.signal ?? null]);
      return new Promise((resolve) => (land = () => resolve({ ok: true, status: 200, json: async () => ({ runs: [row()] }) })));
    };
    try {
      const menu = askMyRuns();
      const home = askMyRuns();
      assert.equal(menu, home, "Home asked again while the menu's request was on its way");
      assert.deepEqual(calls, [["/api/courses/me", "no-store", null]], "the shared request can be called off by one of the two");
      land();
      assert.deepEqual((await home).body, { runs: [row()] });
      // Back: the next ask (a later page, a manual refresh) asks afresh.
      const later = askMyRuns();
      assert.equal(calls.length, 2);
      land();
      await later;
    } finally {
      globalThis.fetch = real;
    }
    // A request that fails is an answer that is not ok, never a throw.
    globalThis.fetch = async () => {
      throw new Error("offline");
    };
    try {
      assert.deepEqual(await askMyRuns(), { ok: false, status: 0, body: null });
    } finally {
      globalThis.fetch = real;
    }
  });

  test("the menu, Home and /learn ask through the one shared request, and keep nothing in the browser", () => {
    const shared = read("features", "courses", "askMyRuns.ts");
    assert.match(shared, /fetch\("\/api\/courses\/me", \{ cache: "no-store" \}\)/);
    const hook = read("features", "courses", "useLearningMenu.ts");
    assert.match(hook, /askLearningMenu\(askMyRuns, undefined, controller\.signal\)/);
    assert.match(hook, /\}, \[asks, uid, role\]\);/);
    const runs = read("features", "courses", "useMyRuns.ts");
    assert.match(runs, /askMyRuns\(\)/);
    assert.doesNotMatch(runs, /fetch\(/, "useMyRuns asks the route itself, beside the shared request");
    const lib = read("lib", "courses", "learningMenu.ts");
    assert.doesNotMatch(lib, /fetch\(/, "the menu's reader asks the route itself, beside the shared request");
    assert.doesNotMatch(`${hook}\n${lib}\n${shared}\n${runs}`, /localStorage|sessionStorage|indexedDB|document\.cookie/);
    assert.match(read("layout", "AppShell.tsx"), /const learningCourses = useLearningMenu\(\);/);
  });
});

// ---------------------------------------------------------------------------
// 4. The intakes under Courses, on the server
// ---------------------------------------------------------------------------

/**
 * Next's data cache, standing in: a result is stored only once the function
 * it wraps has returned, under the call's own key, and handed back to the
 * next call with that key. Emptied before each test, as a minute passing
 * would empty it; `kept` says what it holds.
 */
globalThis.__menuCache = { store: new Map() };
const CACHE_STAND_IN = `
export function unstable_cache(cb, keys) {
  return async (...args) => {
    const store = globalThis.__menuCache.store;
    const key = JSON.stringify([keys, args]);
    if (store.has(key)) return store.get(key);
    const value = await cb(...args);
    store.set(key, value);
    return value;
  };
}`;
const kept = () => [...globalThis.__menuCache.store.keys()].map((key) => JSON.parse(key)[1]);

const made = makeWorld("__menuCourses", [
  ["next/cache", CACHE_STAND_IN],
  ["next/navigation", "export function unstable_rethrow() {}"],
]);
const { world, reset, loadTs, sessionOf } = made;
const { loadIntakesMenu, intakeHrefFor } = await loadTs(join("lib", "applications", "intakes", "menu.ts"));
const { GET } = await loadTs(join("app", "api", "admissions", "programmes", "menu", "route.ts"));
const { loadProgrammesMenu } = await loadTs(join("lib", "applications", "programmes", "list.ts"));

const HUB = `/admin/admissions/forms/${TERM}/programmes`;
const HOUR = 60 * 60 * 1000;

/** A sent application to one intake. */
const sent = (uid, name, intakeId = INTAKE) => ({
  termId: TERM,
  intakeId,
  uid,
  email: `${uid}@example.com`,
  displayName: name,
  via: "form",
  stage: "sent",
  answers: {},
  sharedSnapshot: null,
  sentAt: new Date(Date.now() - 2 * HOUR),
  afterDeadline: false,
  createdAt: new Date(Date.now() - 3 * HOUR),
  updatedAt: new Date(Date.now() - 2 * HOUR),
});

/**
 * Spring 2027 taking applications: AGI Strategy (Tess leads, Lloyd reviews)
 * with Bea's and Ines's applications, Lloyd's batch holding Bea's alone; the
 * second intake (Nadia leads) with Omar's.
 */
function seedSpring({ intake = {}, term = {} } = {}) {
  const seed = applySeed({ intake, term });
  seed[appPath("bea")] = sent("bea", "Bea Lindqvist");
  seed[appPath("ines")] = sent("ines", "Ines Carvalho");
  seed[appPath("omar", INTAKE_TWO)] = sent("omar", "Omar Haddad", INTAKE_TWO);
  seed[settingsPath(INTAKE)] = {
    ...seed[settingsPath(INTAKE)],
    reviewMode: "batches",
    batches: [{ id: "b1", label: "First batch", applicantUids: ["bea"], reviewerUids: ["lloyd"] }],
  };
  reset(seed);
}

const menuAs = (uid, budget) => loadIntakesMenu(world.db, sessionOf(uid), new Date(), budget);

/** Run `fn` with every collection a query or a document read touches written down. */
async function touched(fn) {
  const paths = [];
  const collection = world.db.collection;
  world.db.collection = (path) => {
    paths.push(path);
    return collection(path);
  };
  try {
    return { value: await fn(), paths };
  } finally {
    world.db.collection = collection;
  }
}

/**
 * The intake applications' query, counted and, for the intakes `holds` picks,
 * held until `let()`. `release()` lets everything go and puts the database
 * back, and waits for anything still running to come back.
 */
function holdApplications(holds = () => false) {
  const collection = world.db.collection;
  let asked = 0;
  let open;
  const gate = new Promise((resolve) => (open = resolve));
  const waiting = [];
  world.db.collection = (path) => {
    const ref = collection(path);
    if (path !== "intakeApplications") return ref;
    return {
      where: (...first) => ({
        where: (...second) => {
          const query = ref.where(...first).where(...second);
          return {
            get: () => {
              asked += 1;
              if (!holds(second[2])) return query.get();
              const answer = gate.then(() => query.get());
              waiting.push(answer);
              return answer;
            },
          };
        },
      }),
    };
  };
  return {
    asked: () => asked,
    let: () => open(),
    release: async () => {
      open();
      await Promise.allSettled(waiting);
      // What the counts do after their reads come back, before the next test.
      await new Promise((resolve) => setTimeout(resolve, 20));
      world.db.collection = collection;
    },
  };
}

/** How many times the intake applications were asked for while `fn` ran. */
async function applicationsAsked(fn) {
  const held = holdApplications();
  try {
    await fn();
    return held.asked();
  } finally {
    await held.release();
  }
}

beforeEach(() => {
  seedSpring();
  globalThis.__menuCache.store.clear();
});

describe("4. the intakes under Courses, as every kind of reader", () => {
  test("an admin: every intake, at its own address, with their own queue on each", async () => {
    assert.deepEqual(await menuAs("zach"), [
      {
        heading: "Spring 2027",
        programmes: [
          { name: "AGI Strategy", href: `${HUB}/${INTAKE}`, review: 2 },
          { name: "Alignment Research", href: `${HUB}/${INTAKE_TWO}`, review: 1 },
        ],
      },
    ]);
  });

  test("the lead of an intake: their own, at its own address, and not the other", async () => {
    assert.deepEqual(await menuAs("tess"), [{ heading: "Spring 2027", programmes: [{ name: "AGI Strategy", href: `${HUB}/${INTAKE}`, review: 2 }] }]);
    assert.deepEqual(await menuAs("nadia"), [{ heading: "Spring 2027", programmes: [{ name: "Alignment Research", href: `${HUB}/${INTAKE_TWO}`, review: 1 }] }]);
  });

  test("a reviewer: their own intake, opening its Review tab, with their own queue and never a decider's", async () => {
    const [term] = await menuAs("lloyd");
    assert.deepEqual(term.programmes, [{ name: "AGI Strategy", href: `${HUB}/${INTAKE}/review`, review: 1 }]);
    // The decider's count on the same intake is 2: the reviewer's batch holds one.
    assert.equal((await menuAs("tess"))[0].programmes[0].review, 2);
  });

  test("a reviewer of a course people join by invitation is shown no entry for it: it has no Review to open", async () => {
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.reviewerUids`]: ["lloyd"] });
    assert.deepEqual((await menuAs("lloyd"))[0].programmes.map((p) => p.href), [`${HUB}/${INTAKE}/review`, `${HUB}/${INTAKE_TWO}/review`]);
    globalThis.__menuCache.store.clear();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.joinMode`]: "invitation" });
    assert.deepEqual((await menuAs("lloyd"))[0].programmes.map((p) => p.href), [`${HUB}/${INTAKE}/review`]);
    // Its lead and an admin keep its entry, at its own address.
    assert.ok((await menuAs("nadia"))[0].programmes.some((p) => p.href === `${HUB}/${INTAKE_TWO}`));
    assert.ok((await menuAs("zach"))[0].programmes.some((p) => p.href === `${HUB}/${INTAKE_TWO}`));
  });

  test("nobody is shown an intake they are not on: a member, another course's lead, a committee member on nothing", async () => {
    for (const uid of ["nobody", "claudia", "yusuf"]) assert.deepEqual(await menuAs(uid), [], uid);
  });

  test("a lead or a reviewer whose standing has lapsed is shown nothing", async () => {
    world.db.poke("users/tess", { role: "member", suRecognised: false });
    world.db.poke("users/lloyd", { suRecognised: false });
    assert.deepEqual(await menuAs("tess"), []);
    assert.deepEqual(await menuAs("lloyd"), []);
  });

  test("an intake taken off its term, and a term archived, are listed for nobody", async () => {
    seedSpring({ term: { archived: true } });
    assert.deepEqual(await menuAs("zach"), []);
    seedSpring();
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE_TWO}.closed`]: true });
    assert.deepEqual((await menuAs("zach"))[0].programmes.map((p) => p.name), ["AGI Strategy"]);
  });

  test("Review N is read only while the intake takes applications: closed, nothing past the terms is read", async () => {
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applications`]: "closed", [`programmes.${INTAKE_TWO}.applications`]: "draft" });
    const { value, paths } = await touched(() => menuAs("zach"));
    assert.deepEqual(value[0].programmes.map((p) => [p.name, p.review]), [["AGI Strategy", 0], ["Alignment Research", 0]]);
    assert.deepEqual([...new Set(paths)], ["admissionRounds"], "the menu read past the terms for an intake taking no applications");
  });

  test("past its apply-by date with applications still switched on, the count is still read", async () => {
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.applyBy`]: new Date(Date.now() - HOUR) });
    assert.equal((await menuAs("tess"))[0].programmes[0].review, 2);
  });

  test("a slow count leaves the entries standing, each intake on its own: one slow intake costs no other its number", async () => {
    const held = holdApplications((intakeId) => intakeId === INTAKE);
    try {
      assert.deepEqual(await menuAs("zach", 20), [
        {
          heading: "Spring 2027",
          programmes: [
            { name: "AGI Strategy", href: `${HUB}/${INTAKE}`, review: 0 },
            { name: "Alignment Research", href: `${HUB}/${INTAKE_TWO}`, review: 1 },
          ],
        },
      ]);
    } finally {
      await held.release();
    }
  });

  test("a count it stopped waiting for is not asked again while it runs, and once back the minute's copy answers", async () => {
    const held = holdApplications((intakeId) => intakeId === INTAKE);
    try {
      assert.equal((await menuAs("tess", 20))[0].programmes[0].review, 0, "a count not back in time is drawn as none");
      assert.equal(held.asked(), 1);
      assert.equal((await menuAs("tess", 20))[0].programmes[0].review, 0);
      assert.equal(held.asked(), 1, "the count was asked again while the first was still running");
      held.let();
      // The next load waits on the same count, still running, and has its number.
      assert.equal((await menuAs("tess"))[0].programmes[0].review, 2);
      assert.equal(held.asked(), 1);
      // And the load after that is answered from the minute's copy, reading nothing.
      assert.equal((await menuAs("tess"))[0].programmes[0].review, 2);
      assert.equal(held.asked(), 1);
    } finally {
      await held.release();
    }
  });

  // The intake's home is drawn at the intake's own address, by the page that
  // answers PROGRAMME_ADDRESSES.programme. The menu sends an admin and the lead
  // there and a reviewer to the Review tab: held here so the two cannot drift.
  test("an admin's and the lead's entry opens the intake's own address, where its home is drawn; a reviewer's its Review tab", async () => {
    const own = fillAddress(PROGRAMME_ADDRESSES.programme, { roundId: TERM, programmeId: INTAKE });
    const review = fillAddress(PROGRAMME_ADDRESSES.review, { roundId: TERM, programmeId: INTAKE });
    assert.equal((await menuAs("zach"))[0].programmes[0].href, own);
    assert.equal((await menuAs("tess"))[0].programmes[0].href, own);
    assert.equal((await menuAs("lloyd"))[0].programmes[0].href, review);
    for (const [role, href] of [["admin", own], ["lead", own], ["reviewer", review]]) {
      assert.equal(intakeHrefFor({ termId: TERM, intakeId: INTAKE, role }), href, role);
    }
    const programmePage = join(SRC, "app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]", "page.tsx");
    assert.ok(existsSync(programmePage), "no page answers the intake's own address");
  });

  test("a decider's Review N is what is still to be read or decided, as the deciders' list stages it; a reviewer's is their queue", async () => {
    const decide = (uid, over = {}) =>
      world.db.collection("intakeDecisions").doc(`${TERM}__${INTAKE}__${uid}`).set({ termId: TERM, intakeId: INTAKE, uid, ...over });
    // Bea's decided and not yet sent (Ready to send): waiting for nobody's reading.
    await decide("bea", { outcome: "accept", decidedByUid: "tess", decidedAt: new Date() });
    assert.equal((await menuAs("tess"))[0].programmes[0].review, 1, "a decided, unsent application counted for the lead");
    assert.equal((await menuAs("zach"))[0].programmes[0].review, 1, "a decided, unsent application counted for an admin");
    // A reviewer's number is their own queue, as the tab draws it: Bea's is still in Lloyd's batch, unread by him.
    assert.equal((await menuAs("lloyd"))[0].programmes[0].review, 1);
    // Ines's decision sent too: nothing waits for a decider; Lloyd's queue is as it was.
    globalThis.__menuCache.store.clear();
    await decide("ines", { outcome: "not-this-time", decidedByUid: "tess", decidedAt: new Date(), sentAt: new Date(), sentByUid: "tess" });
    assert.equal((await menuAs("tess"))[0].programmes[0].review, 0);
    assert.equal((await menuAs("zach"))[0].programmes[0].review, 0);
    assert.equal((await menuAs("lloyd"))[0].programmes[0].review, 1);
  });

  test("each reader's count is kept for a minute, theirs alone: a load inside the minute reads no application", async () => {
    // A first load reads the applications, once per counted intake.
    assert.equal(await applicationsAsked(() => menuAs("tess")), 1);
    // Inside the minute: the minute's copy, nothing read.
    assert.equal(await applicationsAsked(() => menuAs("tess")), 0);
    // Another reader on the same intake has an entry of their own, never the lead's number.
    let lloyd = null;
    assert.equal(await applicationsAsked(async () => (lloyd = await menuAs("lloyd"))), 1);
    assert.equal(lloyd[0].programmes[0].review, 1);
    assert.equal((await menuAs("tess"))[0].programmes[0].review, 2);
    // Kept per reader and intake, keyed by the account and the two facts its standing rests on.
    assert.deepEqual(
      kept().map(([who, termId, intakeId]) => [who.uid, who.role, who.suRecognised, termId, intakeId]).sort(),
      [
        ["lloyd", "committee", true, TERM, INTAKE],
        ["tess", "committee", true, TERM, INTAKE],
      ],
    );
    // Standing changed is another key: never the number the account had.
    world.db.poke("users/tess", { role: "admin" });
    assert.equal(await applicationsAsked(() => menuAs("tess")), 2, "an admin's two intakes are counted afresh");
  });

  test("a count that fails is never kept: the next load asks again", async () => {
    const collection = world.db.collection;
    world.db.collection = (path) => {
      if (path === "intakeApplications") throw new Error("unavailable");
      return collection(path);
    };
    try {
      assert.equal((await menuAs("tess"))[0].programmes[0].review, 0);
    } finally {
      world.db.collection = collection;
    }
    assert.deepEqual(kept(), [], "a failed count was kept");
    assert.equal(await applicationsAsked(() => menuAs("tess")), 1);
    assert.equal((await menuAs("tess"))[0].programmes[0].review, 2);
  });

  test("nothing is kept for an intake the reader has no role on, and the rest of the menu is never kept", async () => {
    await menuAs("nobody");
    await menuAs("claudia");
    assert.deepEqual(kept(), []);
    const source = read("lib", "applications", "intakes", "menu.ts");
    assert.match(source, /const count = keptIntakeWaiting\(who, listed\.termId, listed\.intakeId\)/);
    assert.doesNotMatch(source, /keptForAMinute/, "the list of intakes is kept, not only its counts");
  });

  test("nothing in the answer names a person, and nothing is written", async () => {
    const before = made.everything();
    for (const uid of ["zach", "tess", "lloyd", "nadia"]) {
      const json = JSON.stringify(await menuAs(uid));
      for (const word of ["Bea", "Ines", "Omar", "Tess", "Lloyd", "Nadia", "@example.com"]) assert.ok(!json.includes(word), `${uid}'s menu names ${word}`);
    }
    assert.equal(made.everything(), before);
  });
});

describe("4b. the route: the combined form's programmes, then the intakes", () => {
  async function ask(uid) {
    world.user = uid ? { ...sessionOf(uid), admissionsReviewer: true } : null;
    try {
      const res = await GET();
      return { status: res.status, body: await res.json() };
    } finally {
      world.user = null;
    }
  }

  test("an admin: exactly what the combined form's reader gives, then Spring's intakes", async () => {
    const { status, body } = await ask("zach");
    assert.equal(status, 200);
    const autumn = await loadProgrammesMenu(world.db, sessionOf("zach"), new Date());
    assert.deepEqual(body.terms.slice(0, autumn.length), autumn);
    assert.deepEqual(body.terms.slice(autumn.length), await menuAs("zach"));
  });

  test("a reviewer of an intake who reviews nothing on Autumn: Spring's intake alone, with their own queue", async () => {
    world.db.poke(`admissionRounds/${TERM}`, { [`programmes.${INTAKE}.reviewerUids`]: ["yusuf"] });
    // In no batch, so their queue is empty: the two applications are the deciders' to read.
    const { body } = await ask("yusuf");
    assert.deepEqual(body.terms, [{ heading: "Spring 2027", programmes: [{ name: "AGI Strategy", href: `${HUB}/${INTAKE}/review`, review: 0 }] }]);
    // Put in the batch, the one application in it is theirs (once the minute's copy has gone).
    globalThis.__menuCache.store.clear();
    world.db.poke(settingsPath(INTAKE), { batches: [{ id: "b1", label: "First batch", applicantUids: ["bea"], reviewerUids: ["yusuf"] }] });
    assert.equal((await ask("yusuf")).body.terms[0].programmes[0].review, 1);
  });

  test("a failed read of the intakes leaves the combined form's programmes standing", async () => {
    const original = world.db.collection;
    let calls = 0;
    world.db.collection = (path) => {
      // The combined form's reader asks first; every later read of the rounds fails.
      if (path === "admissionRounds" && (calls += 1) > 1) throw new Error("unavailable");
      return original(path);
    };
    try {
      const { status, body } = await ask("zach");
      assert.equal(status, 200);
      assert.ok(body.terms.every((term) => term.heading !== "Spring 2027"), "Spring was drawn from a failed read");
    } finally {
      world.db.collection = original;
    }
  });
});

// ---------------------------------------------------------------------------
// 5. The shell
// ---------------------------------------------------------------------------

describe("5. the shell draws sections that open and close, and keeps nothing about them", () => {
  const shell = read("layout", "AppShell.tsx");
  const css = read("layout", "AppShell.module.css");

  test("a heading is a button that says whether it is open and what it opens; a closed section's entries are hidden", () => {
    assert.match(shell, /<button\s+type="button"\s+className=\{styles\.sectionHead\}\s+aria-expanded=\{open\}\s+aria-controls=\{panelId\}/);
    assert.match(shell, /<div id=\{panelId\} className=\{styles\.sectionBody\} hidden=\{!open\}>/);
    // `hidden` holds over the display the class sets.
    assert.match(css, /\.sectionBody\[hidden\] \{\s*display: none;\s*\}/);
  });

  test("on a phone one section is open at a time, chosen afresh each time the menu opens; on a laptop several", () => {
    assert.match(shell, /isOpen: \(id\) => id === drawerSection,/);
    assert.match(shell, /open: drawerSection === id \? null : id/);
    assert.match(shell, /setDrawerChoice\(null\);\s*setDrawerOpen\(true\);/);
    assert.match(shell, /open: \{ \.\.\.sidebarOwn, \[id\]: !sidebarSectionOpen\(id\) \}/);
  });

  test("the phone's Close goes through the drawer's dismiss, as Escape, the scrim and Back do", () => {
    assert.match(shell, /\{\(dismiss\) => \(/);
    assert.match(shell, /className=\{styles\.drawerClose\} onClick=\{dismiss\} aria-label=\{CLOSE_MENU\}/);
    assert.match(read("components", "ui", "Drawer.tsx"), /typeof children === "function" \? children\(dismiss\) : children/);
  });

  test("nothing about a section is kept in the browser: the sidebar's collapse is the one key", () => {
    const keys = [...shell.matchAll(/(?:localStorage|sessionStorage)\.(?:getItem|setItem|removeItem)\("([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(keys)].sort(), ["naisi.sidebar.collapsed", "naisi:from-signin", "naisi:from-signout"]);
    assert.doesNotMatch(read("layout", "appNav.ts"), /localStorage|sessionStorage|document\.cookie/);
  });

  test("on a phone every row, heading and button of the menu is at least 44px, and only the list scrolls", () => {
    assert.match(css, /\.drawerBody \.navLink,\s*\.drawerBody \.sectionHead,\s*\.drawerBody \.signOut \{\s*min-height: 2\.75rem;/);
    assert.match(css, /\.drawerClose \{[^}]*width: 2\.75rem;[^}]*height: 2\.75rem;/);
    assert.match(css, /\.drawerBody \.nav \{\s*flex: 1 1 auto;\s*min-height: 0;\s*overflow-y: auto;/);
    // The phone's panel keeps only the device's insets and spaces the menu
    // itself; nothing in it is under 44px, the search box included.
    assert.match(shell, /closeAboveRem=\{60\}\s*flush\s*>/);
    assert.match(read("components", "ui", "Drawer.module.css"), /\.panelFlush \{\s*padding: env\(safe-area-inset-top, 0px\)/);
    assert.match(css, /\.drawerBody > button\[aria-keyshortcuts\] \{\s*flex: none;\s*margin: var\(--space-1\) 0 0;\s*\}/);
    assert.match(read("features", "search", "PeopleSearch.tsx"), /<button type="button" className=\{styles\.trigger\} onClick=\{onOpen\} aria-haspopup="dialog" aria-keyshortcuts=\{SEARCH_KEY\}>/);
    const heights = [...css.matchAll(/(\.drawer[A-Za-z]*[^{]*)\{([^}]*)\}/g)].flatMap(([, selector, body]) =>
      [...body.matchAll(/(?:^|;)\s*(min-height|height|width): ([^;]+);/g)].map(([, property, value]) => [selector.trim(), property, value.trim()]),
    );
    assert.ok(heights.length >= 4, "the phone menu's sizes were not read");
    for (const [selector, property, value] of heights) {
      // 0 lets a flexed list shrink and auto takes the content's own; every other size is a thumb's at least.
      assert.ok(value === "0" || value === "auto" || value === "2.75rem", `${selector} ${property}: ${value}`);
    }
    // The sidebar keeps its own fixed place, and its collapse.
    assert.match(css, /\.sidebar \{[^}]*position: fixed;/);
  });
});
