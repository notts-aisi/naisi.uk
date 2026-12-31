/**
 * The signed-in frame: the menu, the admin area's sections and the phone's
 * bottom bar.
 *
 * The frame is drawn from data in `src/layout/appNav.ts`. This file holds that
 * data to the tree it describes, in the directions a person would not notice
 * until somebody could no longer find a page.
 *
 * 1. EVERY ADDRESS IS A PAGE. An entry or an admin page that names an address
 *    with no `page.tsx` behind it is a link to the not-found screen.
 *
 * 2. EVERY ADMIN PAGE HAS ONE PLACE. The admin area used to be one strip of
 *    seventeen tabs; it is now five sections, and the strip shows only the
 *    section somebody is in. A page file under `src/app/(app)/admin/` that no
 *    section claims can only be reached by typing its address, and one that
 *    two claim lights two tabs. The tree is walked, so a page added next
 *    month is held to this without anybody remembering.
 *
 * 3. EVERY PAGE SOMEBODY CAN OPEN IS LIT IN THEIR MENU. For each audience of
 *    the admin area, every page its own strip offers them marks one entry of
 *    their sidebar as the current page. Nothing is left where the menu goes
 *    dark.
 *
 * 4. THE BOTTOM BAR OFFERS NOTHING THE MENU DOES NOT, and what it leaves out is
 *    one press away, behind Menu.
 *
 * 5. WHO IS SHOWN WHAT DID NOT MOVE. The menu was regrouped and renamed on the
 *    promise that nobody's menu gained or lost a page by it. The rule behind
 *    each entry, and the text of each rule, is written down here.
 *
 * 6. NOTHING STICKS UNDER THE BOTTOM BAR. On a narrow screen the frame fixes a
 *    bar to the bottom of the window. Anything else stuck or fixed there has
 *    to add `--app-bottom-inset` to its own `bottom`, or it is drawn under the
 *    bar where nobody can press it. Every stylesheet is walked for one.
 *
 * 7. EVERY ADMIN PAGE HAS ONE HEADING. An admin page is headed by its own
 *    name, as the page's one <h1>, with the section as a crumb above it. A
 *    page marked `ownHead` draws that head itself and the shared head stands
 *    down; any other page is given it by the shared head. So a page marked
 *    and drawing nothing has no heading, and a page not marked that draws one
 *    has two. Every admin page file is walked, with what it imports, both
 *    ways.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const APP = join(SRC, "app", "(app)");

const { loadTs } = createLoader({ stubs: [] });
const {
  APP_NAV,
  BOTTOM_BAR,
  BOTTOM_BAR_MENU_LABEL,
  HOME_HREF,
  ADMIN_SECTIONS,
  adminSectionFor,
  adminPageFor,
  drawsOwnHead,
  currentEntry,
  barTitleFor,
  roleInWords,
  FACILITATING_ADDRESSES,
  FACILITATING_LABEL,
  BAR_GROUP_LABEL,
  BAR_GROUPS_LABEL,
  BAR_GUIDE_LABEL,
  bottomBarFor,
  facilitatingPartOf,
  fillAddress,
  menuFor,
  PROGRAMME_ADDRESSES,
  programmeEntriesOf,
  reviewWords,
  COURSES_SECTION,
  LEARNING_ADDRESSES,
  learningSectionsOf,
  bringCurrentIntoView,
  currentIntoView,
  menuRowsKey,
  menuUsedOn,
} = await loadTs("layout/appNav.ts");
const { facilitatorGuidePath } = await loadTs("lib/courses/facilitatorGuide/model.ts");

const read = (...parts) => readFileSync(join(SRC, ...parts), "utf8");
const posix = (path) => path.split(sep).join("/");

function walk(dir, keep) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full, keep));
    else if (keep(name)) out.push(full);
  }
  return out;
}

/** The address a page file answers at: route groups dropped, `[x]` kept. */
function routeOf(pageFile) {
  const segments = posix(relative(APP, dirname(pageFile)))
    .split("/")
    .filter((s) => s && !/^\(.*\)$/.test(s));
  return `/${segments.join("/")}`;
}

const PAGE_FILES = walk(APP, (name) => name === "page.tsx");
const ROUTES = PAGE_FILES.map(routeOf);
const ENTRIES = APP_NAV.flatMap((group) => group.entries);
const ADMIN_PAGES = ADMIN_SECTIONS.flatMap((section) => section.pages);

/**
 * THE FACILITATING PART, as built for three kinds of facilitator: one group,
 * two groups of one course, and two groups on two courses. Its entries are
 * made per person from `GET /api/messages`'s answer, so they are held here
 * through their address shapes (`FACILITATING_ADDRESSES`).
 */
const row = (groupId, runId, courseId, name, slot, room, courseTitle) => ({ groupId, runId, name, slot, room, courseId, courseTitle });
const C_ROW = row("g-c", "r-agi", "c-agi", "Group C", "Wednesdays 3pm", "Portland A21", "AGI Strategy");
const D_ROW = row("g-d", "r-agi", "c-agi", "Group D", "Thursdays 6pm", "", "AGI Strategy");
const B_ROW = row("g-b", "r-tais", "c-tais", "Group B", "Thursdays 6pm", "Room B8", "Technical AI Safety");
const PARTS = {
  oneGroup: facilitatingPartOf([C_ROW]),
  twoGroups: facilitatingPartOf([C_ROW, D_ROW]),
  twoCourses: facilitatingPartOf([C_ROW, B_ROW]),
};
const FACILITATING_ENTRIES = Object.values(PARTS).flatMap((part) => part.entries);

/**
 * THE PROGRAMMES UNDER PROGRAMMES, as built for an admin with two terms (one
 * running, one taking applications, a Review waiting on one programme).
 * They are made per person from `GET /api/admissions/programmes/menu`'s
 * answer, so they are held here through their address shapes
 * (`PROGRAMME_ADDRESSES`).
 */
const overviewOf = (roundId, programmeId) => fillAddress(PROGRAMME_ADDRESSES.overview, { roundId, programmeId });
const TERMS = [
  {
    heading: "Autumn 2026",
    programmes: [
      { name: "AGI Strategy", href: overviewOf("autumn", "agi"), review: 0 },
      { name: "Alignment", href: overviewOf("autumn", "align"), review: 0 },
    ],
  },
  {
    heading: "Spring 2027 · applying",
    programmes: [
      { name: "AGI Strategy", href: overviewOf("spring", "agi"), review: 3 },
      { name: "Technical AI Safety", href: overviewOf("spring", "tais"), review: 0 },
    ],
  },
];
const PROGRAMME_ENTRIES = programmeEntriesOf(TERMS);

/**
 * THE INTAKES UNDER COURSES, as built for a per-course term: one opening the
 * intake's own address (an admin's or its lead's), one its Review tab (a
 * reviewer's). Held through the same shapes.
 */
const intakeOf = (roundId, programmeId) => fillAddress(PROGRAMME_ADDRESSES.programme, { roundId, programmeId });
const INTAKE_TERMS = [
  {
    heading: "Spring 2027",
    programmes: [
      { name: "Technical AI Safety", href: intakeOf("spring-t3", "tais"), review: 0 },
      { name: "AGI Strategy", href: fillAddress(PROGRAMME_ADDRESSES.review, { roundId: "spring-t3", programmeId: "agi" }), review: 4 },
    ],
  },
];
const INTAKE_ENTRIES = programmeEntriesOf(INTAKE_TERMS);

/**
 * A COURSE SOMEBODY IS ON NOW, as a participant: a section of its own, made
 * per person from `GET /api/courses/me`'s answer, held through the shapes its
 * entries fill (`LEARNING_ADDRESSES`).
 */
const LEARNING_PARTS = learningSectionsOf([
  { runId: "r-tais", title: "Technical AI Safety", week: 3 },
  { runId: "r-agi", title: "AGI Strategy", week: null },
]);
const LEARNING_ENTRIES = LEARNING_PARTS.flatMap((part) => part.entries);

/** The shape of `LEARNING_ADDRESSES` an address fills, or null. */
function learningShapeOf(href) {
  for (const shape of Object.values(LEARNING_ADDRESSES)) {
    const pattern = new RegExp(`^${shape.replace(/\[\w+\]/g, "[^/]+")}$`);
    if (pattern.test(href)) return shape;
  }
  return null;
}

/** The shape of `PROGRAMME_ADDRESSES` an address fills, or null. */
function programmeShapeOf(href) {
  for (const shape of Object.values(PROGRAMME_ADDRESSES)) {
    const pattern = new RegExp(`^${shape.replace(/\[\w+\]/g, "[^/]+")}$`);
    if (pattern.test(href)) return shape;
  }
  return null;
}

/** The shape of `FACILITATING_ADDRESSES` an address fills, or null. */
function shapeOf(href) {
  for (const shape of Object.values(FACILITATING_ADDRESSES)) {
    const pattern = new RegExp(`^${shape.replace(/\[\w+\]/g, "[^/]+")}$`);
    if (pattern.test(href)) return shape;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 1. Every address is a page
// ---------------------------------------------------------------------------

describe("every address in the menu is a page", () => {
  test("the tree was read", () => {
    assert.ok(PAGE_FILES.length > 40, `expected the signed-in pages under ${APP}: was the tree moved?`);
    assert.ok(ENTRIES.length >= 10 && ADMIN_PAGES.length >= 15, "appNav.ts lost its tables");
  });

  test("each menu entry, bar word and admin page names an address with a page file", () => {
    const named = [
      ...ENTRIES.map((e) => ["menu entry", e.label, e.href]),
      ...BOTTOM_BAR.map((b) => ["bar word", b.label, b.href]),
      ...ADMIN_PAGES.map((p) => ["admin page", p.label, p.href]),
    ];
    const missing = named.filter(([, , href]) => !ROUTES.includes(href));
    assert.deepEqual(
      missing,
      [],
      "these name an address no page.tsx under src/app/(app) answers at:\n  " +
        missing.map((m) => m.join(" | ")).join("\n  "),
    );
  });

  test("each address the Facilitating part leads to is a page, and each entry fills one of its shapes", () => {
    for (const [name, shape] of Object.entries(FACILITATING_ADDRESSES)) {
      assert.ok(ROUTES.includes(shape), `${name}: no page.tsx under src/app/(app) answers at ${shape}`);
    }
    for (const entry of FACILITATING_ENTRIES) {
      assert.ok(shapeOf(entry.href), `${entry.label} leads to ${entry.href}, which fills no shape`);
      for (const also of entry.also ?? []) assert.ok(shapeOf(also), `${entry.label} is lit on ${also}, which fills no shape`);
    }
    // The guide's address is the guide's own, as its pages and the Home links build it.
    assert.equal(fillAddress(FACILITATING_ADDRESSES.guide, { courseId: "c-agi" }), facilitatorGuidePath("c-agi"));
    // A segment is filled as one segment, whatever an id holds.
    assert.equal(fillAddress(FACILITATING_ADDRESSES.group, { runId: "r 1", groupId: "g/2" }), "/learn/r%201/group/g%2F2");
  });

  test("each address a participant's course section leads to is a page, and each entry fills one of its shapes", () => {
    for (const [name, shape] of Object.entries(LEARNING_ADDRESSES)) {
      assert.ok(ROUTES.includes(shape), `${name}: no page.tsx under src/app/(app) answers at ${shape}`);
    }
    assert.ok(LEARNING_ENTRIES.length === 3, "the course sections were not built");
    for (const entry of LEARNING_ENTRIES) {
      assert.ok(learningShapeOf(entry.href), `${entry.label} leads to ${entry.href}, which fills no shape`);
      assert.ok(!ENTRIES.some((e) => e.href === entry.href), `${entry.href} is also a fixed entry`);
    }
  });

  test("no two entries share an address, and no group is empty", () => {
    const hrefs = ENTRIES.map((e) => e.href);
    assert.equal(new Set(hrefs).size, hrefs.length, "two menu entries lead to the same address");
    for (const group of APP_NAV) assert.ok(group.entries.length > 0, `the group ${group.label} is empty`);
    const adminHrefs = ADMIN_PAGES.map((p) => p.href);
    assert.equal(new Set(adminHrefs).size, adminHrefs.length, "two admin pages share an address");
  });
});

// ---------------------------------------------------------------------------
// 2. Every admin page has one place
// ---------------------------------------------------------------------------

describe("every admin page file belongs to exactly one page of one section", () => {
  const adminRoutes = ROUTES.filter((r) => r === "/admin" || r.startsWith("/admin/"));

  test("the admin tree was read", () => {
    assert.ok(adminRoutes.length >= 30, "expected the admin pages: was the tree moved?");
  });

  test("each page file is claimed once", () => {
    const wrong = [];
    for (const route of adminRoutes) {
      // A sample address for a pattern: each `[x]` becomes a plain segment.
      const sample = route.replace(/\[[^\]]+\]/g, "sample");
      const claims = ADMIN_PAGES.filter((p) => p.match(sample)).map((p) => p.label);
      if (claims.length !== 1) wrong.push(`${route} is claimed by ${claims.length ? claims.join(" and ") : "no page"}`);
    }
    assert.deepEqual(
      wrong,
      [],
      "an admin page file needs exactly one place in ADMIN_SECTIONS (src/layout/appNav.ts), " +
        "or it cannot be reached from the strip:\n  " + wrong.join("\n  "),
    );
  });

  test("each page claims its own address, and the lookups agree", () => {
    for (const section of ADMIN_SECTIONS) {
      for (const page of section.pages) {
        assert.ok(page.match(page.href), `${page.label} does not match its own address`);
        assert.equal(adminSectionFor(page.href)?.id, section.id, `${page.href} resolves to another section`);
        assert.equal(adminPageFor(section, page.href)?.href, page.href);
      }
    }
    assert.equal(adminSectionFor("/dashboard"), null, "an address outside the admin area is in no section");
    // The trap the old strip had a comment about: one address is a prefix of another.
    assert.equal(adminPageFor(adminSectionFor("/admin/membership"), "/admin/membership").label, "SU membership");
    assert.equal(adminPageFor(adminSectionFor("/admin/members"), "/admin/members").label, "Accounts");
    assert.equal(adminPageFor(adminSectionFor("/admin/links/page-content"), "/admin/links/page-content").label, "The /links page");
    // CHANGED ON PURPOSE (November 2026): the Programmes page came first in
    // the section, and holds a term's page and everything of the term's
    // beneath it (its programmes, its pooled applicants); Application forms
    // keeps the list of forms and the form editor.
    // CHANGED ON PURPOSE: that page's tab reads "Courses" (it lists the courses and their terms), and the
    // page that edits courses' content reads "Edit courses", as the menu names it. No address changes.
    assert.equal(adminPageFor(adminSectionFor("/admin/admissions/forms/x/pool"), "/admin/admissions/forms/x/pool").label, "Courses");
    for (const path of ["/admin/admissions/programmes", "/admin/admissions/forms/x", "/admin/admissions/forms/x/programmes/p", "/admin/admissions/forms/x/programmes/p/overview", "/admin/admissions/forms/x/next-term"]) {
      assert.equal(adminPageFor(adminSectionFor(path), path).label, "Courses", path);
    }
    assert.equal(adminPageFor(adminSectionFor("/admin/courses/c1"), "/admin/courses/c1").label, "Edit courses");
    assert.equal(adminPageFor(adminSectionFor("/admin/courses/c1"), "/admin/courses/c1").href, "/admin/courses");
    // CHANGED ON PURPOSE: the section itself is "Courses" too (the phone sheet's heading over its pages, the
    // strip's name for a screen reader, and the crumb of a page with no head of its own, Older rounds), as the
    // menu's group above All courses names it. No section is called Programmes.
    assert.equal(adminSectionFor("/admin/admissions/programmes").label, "Courses");
    assert.equal(adminSectionFor("/admin/admissions").label, "Courses");
    assert.ok(!ADMIN_SECTIONS.some((section) => /programmes/i.test(section.label)));
    for (const path of ["/admin/admissions/forms", "/admin/admissions/forms/x/form", "/admin/admissions/forms/x/form/questions"]) {
      assert.equal(adminPageFor(adminSectionFor(path), path).label, "Application forms", path);
    }
    // A term's form named "form" is still the term's page, not the editor.
    assert.equal(adminPageFor(adminSectionFor("/admin/admissions/forms/form"), "/admin/admissions/forms/form").label, "Courses");
    // The course pages are a section of their own.
    assert.equal(adminSectionFor("/admin/courses/c1/runs/r1").id, "courses");
    assert.equal(adminPageFor(adminSectionFor("/admin/admissions/x/appointments"), "/admin/admissions/x/appointments").label, "Older rounds");
  });

  test("each section has a way in from the sidebar, to one of its own pages", () => {
    for (const section of ADMIN_SECTIONS) {
      const ways = ENTRIES.filter((e) => e.section === section.id);
      assert.ok(ways.length > 0, `no menu entry leads into ${section.label}`);
      for (const way of ways) {
        assert.ok(
          section.pages.some((p) => p.href === way.href),
          `${way.label} (${way.href}) claims to lead into ${section.label} but lands outside it`,
        );
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 3. Every page somebody can open is lit in their menu
// ---------------------------------------------------------------------------

/**
 * The audiences of the admin area: what its layout resolves for each
 * (`AdminTabAccess`), and which menu rules each passes.
 *
 * `rules` restates the predicates in `AppShell.tsx` for one kind of person,
 * and section 5 below holds those predicates to their text, so the two cannot
 * part quietly.
 *
 * CHANGED ON PURPOSE (December 2026): the menu is in sections, and People is
 * a section of its pages for an admin, SU membership among them, so the rule
 * that left admins out of the membership entry (`membershipAdmin`) became
 * the page's own gate (`membership`), which admits an admin as well.
 */
const NO_ACCESS = {
  isAdmin: false,
  canAuthorCourses: false,
  canAuthorRounds: false,
  isAdmissionsReviewer: false,
  canManageMembership: false,
};
const AUDIENCES = [
  {
    who: "an admin",
    access: { isAdmin: true, canAuthorCourses: true, canAuthorRounds: true, isAdmissionsReviewer: false, canManageMembership: true },
    rules: ["memberAndUp", "committeeAndUp", "suCommitteeAndUp", "adminOnly", "newsletter", "events", "admissions", "courseAdmin", "membership"],
  },
  {
    who: "a member who drafts courses",
    access: { ...NO_ACCESS, canAuthorCourses: true },
    rules: ["memberAndUp", "courseAdmin"],
  },
  {
    who: "a member who approves courses, and so authors rounds",
    access: { ...NO_ACCESS, canAuthorCourses: true, canAuthorRounds: true },
    rules: ["memberAndUp", "courseAdmin"],
    // CHANGED ON PURPOSE (November 2026). The course pages left the
    // Programmes section, and they light this person's Courses entry. The
    // admissions pages their approval lets them open lit that entry too while
    // the course pages shared their section. They are not given a Programmes
    // entry for them, which for somebody named on no form would open an empty
    // page; named on a form, the flag gives them the entry, as the next row
    // shows. So these four are reached by their addresses, and are listed
    // here exactly.
    darkOnPurpose: ["/admin/admissions/programmes", "/admin/admissions/forms", "/admin/admissions/requests", "/admin/admissions"],
  },
  {
    who: "a member who approves courses and is named on a form",
    access: { ...NO_ACCESS, canAuthorCourses: true, canAuthorRounds: true, isAdmissionsReviewer: true },
    rules: ["memberAndUp", "courseAdmin", "admissions"],
  },
  {
    who: "an SU-recognised committee member named on a form",
    access: { ...NO_ACCESS, isAdmissionsReviewer: true },
    rules: ["memberAndUp", "committeeAndUp", "suCommitteeAndUp", "events", "admissions"],
  },
  {
    who: "an SU-recognised committee member who looks after SU membership",
    access: { ...NO_ACCESS, canManageMembership: true },
    rules: ["memberAndUp", "committeeAndUp", "suCommitteeAndUp", "events", "membership"],
  },
];

describe("every admin page somebody can open is lit in their own menu", () => {
  for (const { who, access, rules, darkOnPurpose = [] } of AUDIENCES) {
    test(who, () => {
      const entries = ENTRIES.filter((e) => rules.includes(e.rule));
      const open = ADMIN_PAGES.filter((p) => p.visible(access));
      assert.ok(open.length > 0, `${who} is let into the admin area and offered no page of it`);
      const dark = open.filter((p) => currentEntry(entries, p.href) === null).map((p) => p.href);
      assert.deepEqual(dark, darkOnPurpose, `${who} can open these pages and no entry of their menu is marked on them`);
      // And the entry lit is one that leads into the admin area, not Home.
      for (const page of open.filter((p) => !darkOnPurpose.includes(p.href))) {
        assert.ok(currentEntry(entries, page.href).href.startsWith("/admin"), `${page.href} lights an entry outside the admin area`);
      }
    });
  }

  test("the most particular entry wins, then the section's", () => {
    const all = ENTRIES;
    // CHANGED ON PURPOSE (December 2026): the menu's words for the same
    // entries, in sections. Nothing here is lit on another page than before
    // but the four People pages, each now its own entry.
    assert.equal(currentEntry(all, "/learn/run-1/weeks/2").label, "My courses");
    assert.equal(currentEntry(all, "/committee/tasks").label, "Tasks");
    assert.equal(currentEntry(all, "/tasks").label, "My work");
    // Somebody shown both: the course pages belong to Edit courses, the rounds to All courses.
    assert.equal(currentEntry(all, "/admin/courses/c1/runs/r1").href, "/admin/courses");
    assert.equal(currentEntry(all, "/admin/admissions").href, "/admin/admissions/programmes");
    // CHANGED ON PURPOSE (November 2026): the course pages left the
    // Programmes strip for a section of their own, and an admin is shown
    // Courses in the menu, lit on them; Programmes is lit on a term's pages.
    const admin = ENTRIES.filter((e) => AUDIENCES[0].rules.includes(e.rule));
    assert.equal(currentEntry(admin, "/admin/courses/c1").label, "Edit courses");
    for (const path of ["/admin/admissions/programmes", "/admin/admissions/forms/x", "/admin/admissions/forms/x/programmes/p/overview", "/admin/admissions/forms", "/admin/admissions/forms/x/form", "/admin/admissions/requests"]) {
      assert.equal(currentEntry(admin, path).label, "All courses", path);
    }
    // People's pages, each its own entry: Join requests on its own address
    // and nowhere beneath it, Accounts for the page of People with no entry.
    assert.equal(currentEntry(admin, "/admin").label, "Join requests");
    assert.equal(currentEntry(admin, "/admin/members").label, "Accounts");
    assert.equal(currentEntry(admin, "/admin/members/u1").label, "Accounts");
    assert.equal(currentEntry(admin, "/admin/membership").label, "SU membership");
    assert.equal(currentEntry(admin, "/admin/subscriptions").label, "Mailing list");
    assert.equal(currentEntry(admin, "/admin/collaborators").label, "Accounts");
    assert.equal(currentEntry(admin, "/admin/deliverability").label, "Settings");
    // A course listed under Courses is lit on its own pages and never on a
    // page of the section it is not under; All courses on the rest.
    const listed = [...admin, ...PROGRAMME_ENTRIES, ...INTAKE_ENTRIES];
    assert.equal(currentEntry(listed, "/admin/admissions/requests").label, "All courses");
    assert.equal(currentEntry(listed, "/admin/admissions/forms/spring-t3/programmes/tais/review").label, "Technical AI Safety");
    assert.equal(currentEntry(listed, "/admin/admissions/forms/spring-t3/programmes/agi/weeks/w01").label, "AGI Strategy");
    assert.equal(currentEntry(admin, "/admin/sources/some-slug").label, "Publicity");
    // The three reports kept their addresses beneath Surveys' and belong to
    // Reports: an entry that leads into one section is never lit on another's
    // page, whatever its address holds.
    for (const report of ["/admin/surveys/term", "/admin/surveys/public-numbers", "/admin/surveys/kairos", "/admin/surveys/kairos/r1/p1"]) {
      assert.equal(currentEntry(admin, report).label, "Reports", report);
    }
    assert.equal(currentEntry(admin, "/admin/reports").label, "Reports");
    assert.equal(currentEntry(admin, "/admin/surveys").label, "Surveys");
    for (const survey of ["/admin/surveys/new", "/admin/surveys/s1/results", "/admin/surveys/termly/send"]) {
      assert.equal(currentEntry(admin, survey).label, "Surveys", survey);
    }
    // A page the menu does not hold marks nothing.
    assert.equal(currentEntry(all, "/credentials"), null);
    assert.equal(currentEntry(ENTRIES.filter((e) => e.rule === "memberAndUp"), "/admin/members"), null);
  });

  test("a facilitator's group is lit on its page, its register, its draw and its pairs; the guide on the guide", () => {
    const member = ENTRIES.filter((e) => e.rule === "memberAndUp");
    const label = (entries, path) => currentEntry(entries, path)?.label ?? null;
    const one = [...member, ...PARTS.oneGroup.entries];
    for (const path of [
      "/learn/r-agi/group/g-c",
      "/learn/r-agi/group/g-c/register",
      "/learn/r-agi/group/g-c/sessions",
      "/learn/draw/g-c",
      "/learn/pairs/g-c",
    ]) {
      assert.equal(label(one, path), "Group C", path);
    }
    // My courses keeps the rest of the course area, another group's draw among it.
    for (const path of ["/learn", "/learn/r-agi", "/learn/r-agi/weeks/2", "/learn/draw/g-other", "/learn/r-agi/group/g-other"]) {
      assert.equal(label(one, path), "My courses", path);
    }
    // The guide, on every page of the course's guide.
    for (const path of ["/learn/facilitator-guide/c-agi", "/learn/facilitator-guide/c-agi/week-2"]) {
      assert.equal(currentEntry(one, path).href, "/learn/facilitator-guide/c-agi", path);
    }
    // Two groups: each its own.
    const two = [...member, ...PARTS.twoGroups.entries];
    assert.equal(label(two, "/learn/r-agi/group/g-d/register"), "Group D");
    assert.equal(label(two, "/learn/pairs/g-c"), "Group C");
    // Two courses: the list of guides, and each course's guide beneath it.
    const courses = [...member, ...PARTS.twoCourses.entries];
    for (const path of ["/learn/facilitator-guide", "/learn/facilitator-guide/c-tais", "/learn/facilitator-guide/c-agi/week-1"]) {
      assert.equal(currentEntry(courses, path).href, "/learn/facilitator-guide", path);
    }
    // Somebody who facilitates nothing: the course area is My courses, as it always was.
    for (const path of ["/learn/r-agi/group/g-c", "/learn/draw/g-c", "/learn/facilitator-guide/c-agi"]) {
      assert.equal(label(member, path), "My courses", path);
    }
  });

  test("a participant's course is lit on its own pages: This week on the week their group is on, Course home on the rest", () => {
    const member = ENTRIES.filter((e) => e.rule === "memberAndUp");
    const on = [...member, ...LEARNING_ENTRIES];
    const label = (path) => currentEntry(on, path)?.href ?? null;
    assert.equal(label("/learn/r-tais/weeks/3"), "/learn/r-tais/weeks/3");
    assert.equal(label("/learn/r-tais/weeks/3/feedback"), "/learn/r-tais/weeks/3");
    for (const path of ["/learn/r-tais", "/learn/r-tais/weeks/2", "/learn/r-tais/glossary", "/learn/r-tais/progress"]) {
      assert.equal(label(path), "/learn/r-tais", path);
    }
    // The other course, in a break: its home, and no This week.
    assert.equal(label("/learn/r-agi/weeks/1"), "/learn/r-agi");
    // A course they are not on, and the list of every course, are My courses'.
    assert.equal(label("/learn/r-other"), "/learn");
    assert.equal(label("/learn"), "/learn");
  });
});

// ---------------------------------------------------------------------------
// 3b. The Facilitating part
// ---------------------------------------------------------------------------

describe("the programmes under Programmes", () => {
  test("nobody with no programme listed, or whose answer has not come, is drawn anything new", () => {
    assert.deepEqual(programmeEntriesOf([]), []);
    assert.equal(menuFor([], []), APP_NAV, "the menu with no programmes is not APP_NAV itself");
    assert.equal(menuFor([]), APP_NAV, "the menu with the answer missing is not APP_NAV itself");
  });

  // CHANGED ON PURPOSE (December 2026): the courses are listed first in the
  // Courses section, above All courses (the Programmes page) and Edit courses
  // (the course pages), as the menu in sections draws them.
  test("first in Courses: each term's heading on its first course, each opening the address it was given", () => {
    const menu = menuFor([], TERMS);
    assert.equal(menu.length, APP_NAV.length);
    const at = menu.findIndex((group) => group.id === COURSES_SECTION);
    const courses = menu[at].entries;
    assert.deepEqual(
      courses.slice(0, 4).map((entry) => [entry.label, entry.heading ?? null, entry.review ?? null, entry.nested, entry.rule, entry.section]),
      [
        ["AGI Strategy", "Autumn 2026", null, true, "admissions", "programmes"],
        ["Alignment", null, null, true, "admissions", "programmes"],
        ["AGI Strategy", "Spring 2027 · applying", 3, true, "admissions", "programmes"],
        ["Technical AI Safety", null, null, true, "admissions", "programmes"],
      ],
    );
    // Every other entry is where it was.
    assert.deepEqual(courses.filter((entry) => !entry.nested), APP_NAV[at].entries);
    assert.deepEqual(courses.slice(4).map((entry) => entry.label), ["All courses", "Edit courses"]);
    assert.deepEqual(menu.filter((group) => group.id !== COURSES_SECTION), APP_NAV.filter((group) => group.id !== COURSES_SECTION));
    assert.equal(reviewWords(3), "Review 3");
    // With the Facilitating part too, both are drawn and nothing else moves.
    const both = menuFor([C_ROW], TERMS);
    assert.deepEqual(
      [both.length, both[1].label, both.find((group) => group.id === COURSES_SECTION).entries.length],
      [APP_NAV.length + 1, FACILITATING_LABEL, APP_NAV[at].entries.length + 4],
    );
  });

  test("each address is a page, and each entry is lit anywhere under its programme and nowhere else", () => {
    for (const [name, shape] of Object.entries(PROGRAMME_ADDRESSES)) {
      assert.ok(ROUTES.includes(shape), `${name}: no page.tsx under src/app/(app) answers at ${shape}`);
    }
    for (const entry of PROGRAMME_ENTRIES) {
      assert.equal(programmeShapeOf(entry.href), PROGRAMME_ADDRESSES.overview, `${entry.label} leads to ${entry.href}`);
      for (const also of entry.also ?? []) assert.equal(programmeShapeOf(also), PROGRAMME_ADDRESSES.programme, also);
    }
    // An intake: its own address for an admin and its lead, lit beneath it;
    // its Review tab for a reviewer, lit anywhere under the intake's address.
    assert.deepEqual(
      INTAKE_ENTRIES.map((entry) => [programmeShapeOf(entry.href), (entry.also ?? []).map(programmeShapeOf)]),
      [
        [PROGRAMME_ADDRESSES.programme, []],
        [PROGRAMME_ADDRESSES.review, [PROGRAMME_ADDRESSES.programme]],
      ],
    );
    const programmes = ENTRIES.find((e) => e.href === "/admin/admissions/programmes");
    const entries = [...ENTRIES.filter((e) => e.rule === "memberAndUp"), programmes, ...PROGRAMME_ENTRIES];
    const lit = (path) => currentEntry(entries, path);
    const base = "/admin/admissions/forms/spring/programmes/agi";
    for (const path of [`${base}/overview`, `${base}/applications`, `${base}/weeks/w02`, base]) {
      assert.equal(lit(path), PROGRAMME_ENTRIES[2], path);
    }
    // Two programmes by one name on two terms are two entries, each lit on its own.
    assert.equal(lit("/admin/admissions/forms/autumn/programmes/agi/people"), PROGRAMME_ENTRIES[0]);
    // The Programmes page and a term's page light Programmes itself.
    assert.equal(lit("/admin/admissions/programmes"), programmes);
    assert.equal(lit("/admin/admissions/forms/spring"), programmes);
    assert.equal(lit("/admin/admissions/forms/spring/pool"), programmes);
    // The phone's top bar names the programme.
    assert.equal(barTitleFor(lit(`${base}/overview`)), "AGI Strategy");
    // The bar's own words; Menu holds a programme's page.
    assert.deepEqual(bottomBarFor(entries, null).map((word) => word.label), ["Home", "Course"]);
  });

  test("the shell draws a term's heading, the nested row and Review, and asks only for somebody Programmes is drawn for", () => {
    const shell = read("layout", "AppShell.tsx");
    assert.match(shell, /useProgrammesMenu\(role === "admin" \|\| admissionsReviewer\)/);
    // CHANGED ON PURPOSE (December 2026): the courses facilitated with no group yet are handed in too.
    assert.match(shell, /menuFor\(facilitating, programmeTerms, learningCourses, noGroupYet\)/);
    assert.match(shell, /\{entry\.heading && \(\s*<div className=\{`meta \$\{styles\.navTermLabel\}`\}>\{entry\.heading\}<\/div>/);
    assert.match(shell, /entry\.nested \? styles\.navNested : ""/);
    assert.match(shell, /<span className=\{styles\.navReview\}>\{reviewWords\(entry\.review\)\}<\/span>/);
    const css = read("layout", "AppShell.module.css");
    assert.match(css, /\.navReview \{[^}]*white-space: nowrap;/);
  });
});

describe("the Facilitating part of the menu", () => {
  test("nobody who facilitates nothing is drawn anything new", () => {
    assert.equal(facilitatingPartOf([]), null);
    assert.equal(menuFor([]), APP_NAV, "the menu for somebody who facilitates nothing is not APP_NAV itself");
  });

  test("after the first group: each group by name, in the answer's order, then the guide", () => {
    const menu = menuFor([C_ROW, D_ROW]);
    assert.equal(menu.length, APP_NAV.length + 1);
    assert.equal(menu[0], APP_NAV[0]);
    assert.deepEqual(menu.slice(2), APP_NAV.slice(1), "an entry of the menu moved");
    assert.equal(menu[1].label, FACILITATING_LABEL);
    assert.deepEqual(
      menu[1].entries.map((entry) => [entry.label, entry.href, entry.rule, entry.detail]),
      [
        ["Group C", "/learn/r-agi/group/g-c", "facilitating", "Wednesdays 3pm · Portland A21"],
        ["Group D", "/learn/r-agi/group/g-d", "facilitating", "Thursdays 6pm"],
        ["Facilitator guide", "/learn/facilitator-guide/c-agi", "facilitating", "AGI Strategy"],
      ],
    );
    assert.deepEqual(menu[1].entries[0].also, ["/learn/draw/g-c", "/learn/pairs/g-c"]);
    // Two courses: the guide opens the list, and names both.
    const guide = PARTS.twoCourses.entries.at(-1);
    assert.deepEqual([guide.label, guide.href, guide.detail], ["Facilitator guide", "/learn/facilitator-guide", "AGI Strategy and Technical AI Safety"]);
    // Only groups that share a name show their line in the sidebar too.
    assert.ok(FACILITATING_ENTRIES.every((entry) => entry.detailInSidebar === undefined), "a group with a name of its own shows its line in the sidebar");
    // Two of a person's groups by one name, on two courses: told apart in the
    // sidebar by when and where they meet, and by the course when that is the same too.
    const twins = facilitatingPartOf([C_ROW, { ...B_ROW, name: "Group C" }]).entries;
    assert.deepEqual(
      twins.slice(0, 2).map((entry) => [entry.label, entry.detail, entry.detailInSidebar]),
      [
        ["Group C", "Wednesdays 3pm · Portland A21", true],
        ["Group C", "Thursdays 6pm · Room B8", true],
      ],
    );
    assert.equal(twins[2].detailInSidebar, undefined, "the guide's line is the phone Menu's alone");
    const sameSlot = facilitatingPartOf([C_ROW, { ...C_ROW, groupId: "g-c2", runId: "r-tais", courseId: "c-tais", courseTitle: "Technical AI Safety" }]).entries;
    assert.deepEqual(sameSlot.slice(0, 2).map((entry) => entry.detail), [
      "Wednesdays 3pm · Portland A21 · AGI Strategy",
      "Wednesdays 3pm · Portland A21 · Technical AI Safety",
    ]);
    // A group with no name: the menu's own word, and two of them are told apart too.
    const unnamed = facilitatingPartOf([{ ...C_ROW, name: "" }, { ...D_ROW, name: " " }]).entries;
    assert.deepEqual(unnamed.slice(0, 2).map((entry) => [entry.label, entry.detailInSidebar]), [
      ["Your group", true],
      ["Your group", true],
    ]);
    const shell = read("layout", "AppShell.tsx");
    assert.match(shell, /\{\(opts\.details \|\| entry\.detailInSidebar\) && entry\.detail \? \(/);
    // A long name wraps inside its row: the sidebar is 15rem and the phone 390px.
    // CHANGED ON PURPOSE: it wraps between its words, and a word breaks only when it is wider than the row (the rule
    // and its reasons are held in "a row's name and its count" below); the line under a name still wraps anywhere.
    const css = read("layout", "AppShell.module.css");
    assert.match(css, /\.navLink > span:first-child \{[^}]*overflow-wrap: break-word;/);
    assert.match(css, /\.navDetail \{[^}]*overflow-wrap: anywhere;/);
    // Messages is not one of the part's: it keeps its own place and its own rule.
    assert.ok(!FACILITATING_ENTRIES.some((entry) => entry.href === "/messages"));
    for (const part of Object.values(PARTS)) {
      const hrefs = part.entries.map((entry) => entry.href);
      assert.equal(new Set(hrefs).size, hrefs.length, "two of the part's entries lead to one address");
      for (const entry of part.entries) assert.ok(!ENTRIES.some((e) => e.href === entry.href), `${entry.href} is also a fixed entry`);
    }
  });
});

// ---------------------------------------------------------------------------
// A row's name and its count, and the current page in view
// ---------------------------------------------------------------------------

/** One rule of a stylesheet, by its exact selector at the start of a line: its declarations, or null. */
function ruleIn(css, selector) {
  const at = css.indexOf(`\n${selector} {`);
  if (at === -1) return null;
  const open = css.indexOf("{", at);
  return css.slice(open + 1, css.indexOf("}", open));
}

describe("a row's name and its count", () => {
  // What a unit test can hold is the rule each part carries, and the markup. What the rule draws for each kind of name
  // is worked through in the stylesheet's own comment and has to be seen on a screen.
  const css = read("layout", "AppShell.module.css");
  const row = ruleIn(css, ".navLink");
  const name = ruleIn(css, ".navLink > span:first-child");
  const counts = ruleIn(css, ".navLink > .navBadge,\n.navLink > .navReview");
  const width = ruleIn(css, ".navNameWidth");
  const shell = read("layout", "AppShell.tsx");
  const link = shell.slice(shell.indexOf("className={`${styles.navLink}"), shell.indexOf("</Link>", shell.indexOf("className={`${styles.navLink}")));

  test("the name wraps between its words, and breaks a word only when it is wider than the whole row", () => {
    assert.ok(row && name, "the row's rules are missing");
    // `anywhere` lets a word break wherever the count leaves too little room: "Foundation" then "s".
    assert.ok(!/overflow-wrap:\s*anywhere/.test(row), "the row breaks its name's words anywhere");
    assert.ok(!/overflow-wrap:\s*anywhere/.test(name), "the name breaks its words anywhere");
    assert.match(name, /overflow-wrap: break-word;/);
    // Its narrowest is its longest word (no min-width of 0), capped at the row, so only a word wider than the row breaks.
    assert.ok(!/min-width:\s*0/.test(name), "the name may shrink below its longest word");
    assert.match(name, /max-width: 100%;/);
    // It takes what the count leaves, and wraps its words inside that.
    assert.match(name, /flex: 1 1 0%;/);
    // The line under a facilitator's group in the phone's Menu holds its own name to the same rule.
    assert.ok(!/min-width:\s*0/.test(ruleIn(css, ".navText") ?? ""), "the name with a line under it may shrink below its longest word");
  });

  test("the name comes first; the count sits beside its first line, or on a line of its own beneath it, and never shrinks", () => {
    assert.ok(counts, "the counts' rule is missing");
    for (const pill of [".navBadge", ".navReview"]) assert.match(ruleIn(css, pill) ?? "", /flex-shrink: 0;/, pill);
    assert.match(ruleIn(css, ".navReview") ?? "", /white-space: nowrap;/);
    // The row runs from its start, in the markup's order: the name, then the count. Nothing reorders them, so the
    // count can never be drawn above the name.
    assert.ok(!/flex-direction:\s*row-reverse|wrap-reverse/.test(row), "the row runs from its end");
    assert.ok(!/order:/.test(counts), "the count is reordered");
    // When the name's longest word cannot sit beside the count, the count wraps onto the next line, at the row's end.
    assert.match(row, /flex-wrap: wrap;/);
    assert.match(counts, /margin-inline-start: auto;/);
    // Beside a name on two lines, the count is level with its first; a row of one line is centred in its height.
    assert.match(row, /align-items: flex-start;/);
    assert.match(row, /align-content: center;/);
    // A screen reader reads the name, then the count's words.
    assert.ok(link.indexOf("entry.label") < link.indexOf("styles.navBadge") && link.indexOf("styles.navBadge") < link.indexOf("styles.navReview"));
  });

  test("a name asks for the same room current or not: its width at the current page's weight, seen and heard by nobody", () => {
    assert.ok(width, "the name's width rule is missing");
    // The current page's weight, and the copy's: one number.
    const current = /font-weight: (\d+);/.exec(ruleIn(css, ".active,\n.active:hover") ?? "")?.[1];
    assert.ok(current, "the current page's weight is missing");
    assert.match(width, new RegExp(`font-weight: ${current};`));
    // Width and no height, nothing to see, press or select.
    for (const declaration of ["display: block;", "height: 0;", "overflow: hidden;", "visibility: hidden;", "user-select: none;", "pointer-events: none;"]) {
      assert.ok(width.includes(declaration), declaration);
    }
    // Every name carries one, after itself, hidden from a screen reader: with and without a line under it.
    const copies = [...link.matchAll(/<span className=\{styles\.navNameWidth\} aria-hidden="true">\s*\{entry\.label\}\s*<\/span>/g)];
    assert.equal(copies.length, 2, link);
    assert.ok(link.indexOf("{entry.label}") < link.indexOf("styles.navNameWidth"), "the copy is drawn before the name it measures, which a screen reader would meet first");
  });
});

describe("the current page, in view", () => {
  /**
   * A list in a window `height` tall, scrolled by `scrollTop`, with its current row at `top` to `bottom` on the
   * screen, inside a closed section when `closed`.
   */
  function list({ height, scrollTop = 0, row, closed = false }) {
    return {
      scrollTop,
      getBoundingClientRect: () => ({ top: 100, bottom: 100 + height }),
      querySelector: (selector) =>
        row && selector === '[aria-current="page"]' ? { getBoundingClientRect: () => row, closest: (at) => (closed && at === "[hidden]" ? {} : null) } : null,
    };
  }

  test("the list scrolls by just enough to show its current row, and only the list moves", () => {
    // Half hidden behind the foot: the row runs 20px past the window's bottom.
    const below = list({ height: 400, row: { top: 480, bottom: 520 } });
    bringCurrentIntoView(below);
    assert.equal(below.scrollTop, 20);
    // Above the window: scrolled back up to its top.
    const above = list({ height: 400, scrollTop: 300, row: { top: 60, bottom: 100 } });
    bringCurrentIntoView(above);
    assert.equal(above.scrollTop, 260);
    // In view, or with no current row: nothing moves.
    const inView = list({ height: 400, scrollTop: 5, row: { top: 200, bottom: 240 } });
    bringCurrentIntoView(inView);
    assert.equal(inView.scrollTop, 5);
    const none = list({ height: 400, scrollTop: 5, row: null });
    bringCurrentIntoView(none);
    assert.equal(none.scrollTop, 5);
    bringCurrentIntoView(null);
    // At once, never animated: nothing in it asks for a smooth scroll, or moves anything but the list.
    const source = read("layout", "appNav.ts");
    const body = source.slice(source.indexOf("export function bringCurrentIntoView"), source.indexOf("export function menuRowsKey"));
    assert.ok(!/smooth|scrollIntoView|scrollTo\(|window\./.test(body), body);
  });

  test("it never scrolls to an entry inside a section that is closed", () => {
    // In a closed section (`hidden`), whatever its box says.
    const closed = list({ height: 400, scrollTop: 50, row: { top: 480, bottom: 520 }, closed: true });
    bringCurrentIntoView(closed);
    assert.equal(closed.scrollTop, 50);
    // Not drawn at all: a box of no height, which reads as above the window. Nothing moves.
    const undrawn = list({ height: 400, scrollTop: 50, row: { top: 0, bottom: 0 } });
    bringCurrentIntoView(undrawn);
    assert.equal(undrawn.scrollTop, 50);
  });

  test("on arriving at a page, yes; once the list is complete, no more; once the person has used it, never again for that page", () => {
    const rows = (terms) => `${menuRowsKey(menuFor([], terms))}#courses`;
    const before = rows([]);
    const after = rows(TERMS);
    // Arriving at a page: brought into view.
    let step = currentIntoView(null, "/a", before);
    assert.equal(step.bring, true);
    // Drawn again with the same rows: no.
    step = currentIntoView(step.memory, "/a", before);
    assert.equal(step.bring, false);
    // The courses under Courses arrive and push the current entry down, nobody has touched the list: once more.
    step = currentIntoView(step.memory, "/a", after);
    assert.equal(step.bring, true);
    // The list is complete: drawn again, no.
    assert.equal(currentIntoView(step.memory, "/a", after).bring, false);

    // DOES NOT RUN 1: the person scrolled the list (or pressed or typed in it) before the late answer came.
    let used = menuUsedOn(currentIntoView(null, "/a", before).memory, "/a");
    assert.equal(currentIntoView(used, "/a", after).bring, false, "it fought a person who had scrolled the list");
    // DOES NOT RUN 2: the person opened or closed a section, which changes which rows are drawn.
    used = menuUsedOn(currentIntoView(null, "/a", after).memory, "/a");
    assert.equal(currentIntoView(used, "/a", `${menuRowsKey(menuFor([], TERMS))}#`).bring, false, "it fought a person who had closed a section");
    // DOES NOT RUN 3: the person used the list before this copy had read the page at all.
    assert.equal(currentIntoView(menuUsedOn(null, "/a"), "/a", after).bring, false);
    // The next page is a new arrival: brought into view again.
    assert.equal(currentIntoView(used, "/b", after).bring, true);

    const shell = read("layout", "AppShell.tsx");
    // The call beside the decision: each copy of the menu keeps its own memory, steps it on every page, on the rows
    // and on the section that started open, and only then brings the current page into view; using the list, by
    // scroll wheel, touch, press or key, or opening or closing a section, marks it used.
    assert.match(shell, /const inViewRows = `\$\{menuRowsKey\(visibleGroups\)\}#\$\{startsOpen \?\? ""\}`;/);
    assert.match(
      shell,
      /const step = currentIntoView\(sidebarInView\.current, pathname, inViewRows\);\s*sidebarInView\.current = step\.memory;\s*if \(step\.bring\) bringCurrentIntoView\(sidebarNav\.current\);\s*\}, \[pathname, inViewRows\]\);/,
    );
    assert.match(
      shell,
      /const step = currentIntoView\(drawerInView\.current, pathname, inViewRows\);\s*drawerInView\.current = step\.memory;\s*if \(step\.bring\) bringCurrentIntoView\(drawerNav\.current\);\s*\}, \[drawerOpen, pathname, inViewRows\]\);/,
    );
    for (const handler of ["onWheel", "onTouchStart", "onPointerDown", "onKeyDown"]) assert.match(shell, new RegExp(`${handler}=\\{opts\\.onUse\\}`), handler);
    assert.match(shell, /onToggle: \(id\) => \{\s*sidebarUsed\(\);\s*toggleSidebarSection\(id\);/);
    assert.match(shell, /onToggle: \(id\) => \{\s*drawerUsed\(\);\s*toggleDrawerSection\(id\);/);
    assert.match(shell, /onUse: sidebarUsed,/);
    assert.match(shell, /onUse: drawerUsed,/);
    assert.ok(!/function bringCurrentIntoView/.test(shell), "the shell keeps a copy of its own");
  });
});

// ---------------------------------------------------------------------------
// 4. The bottom bar
// ---------------------------------------------------------------------------

describe("the phone's bottom bar offers nothing the menu does not", () => {
  test("each word is a short name for a menu entry every signed-in person has", () => {
    for (const word of BOTTOM_BAR) {
      const entry = ENTRIES.find((e) => e.href === word.href);
      assert.ok(entry, `the bar's ${word.label} leads to ${word.href}, which is not a menu entry`);
      assert.equal(
        entry.rule,
        "memberAndUp",
        `the bar's ${word.label} would be missing for some people, and the bar is the same for everybody`,
      );
    }
  });

  // CHANGED ON PURPOSE (December 2026): a member's bar is Home, Course,
  // then Menu, as the design draws it. Course is the word Programme was, to
  // the same address; Profile moved into Menu, the menu's first group.
  test("for everybody who facilitates nothing, the bar is Home, Course, then Menu", () => {
    for (const { who, rules } of [...AUDIENCES, { who: "a member", rules: ["memberAndUp"] }]) {
      const entries = ENTRIES.filter((e) => rules.includes(e.rule));
      assert.deepEqual(
        bottomBarFor(entries, null),
        BOTTOM_BAR.filter((word) => entries.some((e) => e.href === word.href)).map((word) => ({ ...word, lights: [word.href] })),
        who,
      );
    }
    assert.deepEqual(
      bottomBarFor(ENTRIES.filter((e) => e.rule === "memberAndUp"), null).map((word) => [word.label, word.href]),
      [
        ["Home", HOME_HREF],
        ["Course", "/learn"],
      ],
    );
    assert.ok(APP_NAV[0].entries.some((entry) => entry.href === "/profile"), "Profile is in nobody's menu");
  });

  test("a participant's bar: Course is lit on the pages of their course sections too", () => {
    const member = ENTRIES.filter((e) => e.rule === "memberAndUp");
    const on = [...member, ...LEARNING_ENTRIES];
    const bar = bottomBarFor(on, null, LEARNING_ENTRIES);
    assert.deepEqual(bar.map((word) => word.label), ["Home", "Course"]);
    const lit = (path) => bar.filter((word) => word.lights.includes(currentEntry(on, path)?.href)).map((word) => word.label);
    for (const path of ["/learn", "/learn/r-tais", "/learn/r-tais/weeks/3", "/learn/r-agi/weeks/2"]) assert.deepEqual(lit(path), ["Course"], path);
    assert.deepEqual(lit("/dashboard"), ["Home"]);
    assert.deepEqual(lit("/profile"), [], "Profile is not in the bar: Menu holds it");
  });

  test("a facilitator's bar: Home, Course, Group, Guide, then Menu, with Profile inside Menu", () => {
    const member = ENTRIES.filter((e) => e.rule === "memberAndUp");
    const one = bottomBarFor([...member, ...PARTS.oneGroup.entries], PARTS.oneGroup);
    assert.deepEqual(
      one.map((word) => [word.label, word.href, word.lights]),
      [
        ["Home", HOME_HREF, [HOME_HREF]],
        ["Course", "/learn", ["/learn"]],
        [BAR_GROUP_LABEL, "/learn/r-agi/group/g-c", ["/learn/r-agi/group/g-c"]],
        [BAR_GUIDE_LABEL, "/learn/facilitator-guide/c-agi", ["/learn/facilitator-guide/c-agi"]],
      ],
    );
    assert.deepEqual([BAR_GROUP_LABEL, BAR_GROUPS_LABEL, BAR_GUIDE_LABEL], ["Group", "Groups", "Guide"]);
    // Profile is in Menu: the sidebar's own first group, which the drawer draws.
    assert.ok(APP_NAV[0].entries.some((entry) => entry.href === "/profile"));
    // Five places with Menu, the most the bar holds at 360px.
    assert.ok(one.length + 1 <= 5);
    // Two groups: Groups opens My programmes, which lists them, and is lit on either.
    const two = bottomBarFor([...member, ...PARTS.twoGroups.entries], PARTS.twoGroups);
    assert.deepEqual(two[2], { label: BAR_GROUPS_LABEL, href: "/learn", lights: ["/learn/r-agi/group/g-c", "/learn/r-agi/group/g-d"] });
    assert.deepEqual(two[3], { label: BAR_GUIDE_LABEL, href: "/learn/facilitator-guide/c-agi", lights: ["/learn/facilitator-guide/c-agi"] });
    const courses = bottomBarFor([...member, ...PARTS.twoCourses.entries], PARTS.twoCourses);
    assert.equal(courses[3].href, "/learn/facilitator-guide");
    // The word lit is the one for the page, and only one is.
    const lit = (bar, entries, path) => bar.filter((word) => word.lights.includes(currentEntry(entries, path)?.href)).map((word) => word.label);
    const oneEntries = [...member, ...PARTS.oneGroup.entries];
    assert.deepEqual(lit(one, oneEntries, "/learn/r-agi/group/g-c/register"), ["Group"]);
    assert.deepEqual(lit(one, oneEntries, "/learn/draw/g-c"), ["Group"]);
    assert.deepEqual(lit(one, oneEntries, "/learn/r-agi/weeks/2"), ["Course"]);
    assert.deepEqual(lit(one, oneEntries, "/learn/facilitator-guide/c-agi/week-2"), ["Guide"]);
    assert.deepEqual(lit(one, oneEntries, "/profile"), [], "Profile is not in a facilitator's bar: Menu holds it");
    const twoEntries = [...member, ...PARTS.twoGroups.entries];
    assert.deepEqual(lit(two, twoEntries, "/learn/pairs/g-d"), ["Groups"]);
    assert.deepEqual(lit(two, twoEntries, "/learn"), ["Course"]);
  });

  test("it starts at Home and leaves room for Menu at 360px", () => {
    assert.equal(BOTTOM_BAR[0].href, HOME_HREF);
    assert.equal(BOTTOM_BAR_MENU_LABEL, "Menu");
    // Five words across 360px is 72px each, still wider than a 44px target.
    assert.ok(BOTTOM_BAR.length + 1 <= 5, "more than five words in the bar: each target drops under 72px at 360px");
    const words = [...BOTTOM_BAR.map((b) => b.label), BOTTOM_BAR_MENU_LABEL];
    assert.equal(new Set(words).size, words.length, "two words in the bar read the same");
  });

  test("the top bar names the current entry, and stays quiet on Home", () => {
    assert.equal(barTitleFor(null), null);
    assert.equal(barTitleFor(ENTRIES.find((e) => e.href === HOME_HREF)), null);
    assert.equal(barTitleFor(ENTRIES.find((e) => e.href === "/tasks")), "My work");
  });

  test("the role under a name is said in words", () => {
    assert.equal(roleInWords("admin", false), "Admin");
    assert.equal(roleInWords("committee", true), "SU-recognised committee");
    assert.equal(roleInWords("committee", false), "Committee");
    assert.equal(roleInWords("member", false), "Member");
    assert.equal(roleInWords("pending", false), null);
    assert.equal(roleInWords(null, false), null);
  });
});

// ---------------------------------------------------------------------------
// 5. Who is shown what did not move
// ---------------------------------------------------------------------------

/**
 * address -> the rule that decides who is shown its entry, and why that rule.
 *
 * Checked both ways against `APP_NAV`. A new entry fails here until somebody
 * writes down which gate its page has; an entry taken out leaves a stale line.
 */
const ENTRY_RULES = {
  "/dashboard": ["memberAndUp", "The signed-in layout admits every approved account."],
  "/learn": ["memberAndUp", "Every approved account has a course area, empty or not."],
  "/tasks": ["memberAndUp", "My work lists the tasks a person is on; anybody can be on one."],
  "/profile": ["memberAndUp", "Everybody edits their own profile."],
  "/admin/admissions/programmes": ["admissions", "The admissions tree admits admins and whoever is named on a form or a round."],
  "/admin/courses": ["courseAdmin", "The course tree admits admins and a course grant; the course pages are a section of their own."],
  "/admin/members": ["adminOnly", "The (admin-only) group admits admins."],
  // Added with the menu in sections (December 2026): People is a section of
  // its pages, each the (admin-only) group's or the membership tree's.
  "/admin": ["adminOnly", "Join requests is the (admin-only) group's own first page, which admits admins."],
  "/admin/subscriptions": ["adminOnly", "The mailing list is in the (admin-only) group, which admits admins."],
  "/admin/flags": ["adminOnly", "The Flags page is in the (admin-only) group, which admits admins, and a flag is read by admins alone."],
  "/admin/membership": [
    "membership",
    "The membership tree admits an admin and the manageMembership grant, as the admin strip's own gate for the page says.",
  ],
  "/events/manage": ["events", "The events area is open to the committee and to a draft or approve grant."],
  "/messages": [
    "messages",
    "Messages writes for admins, a programme's lead and a group's facilitator, as the records say; anybody else reaching it by its address reads who it is for.",
  ],
  "/newsletter": ["newsletter", "The newsletter tools need a draft or approve grant."],
  "/admin/links": ["adminOnly", "The (admin-only) group admits admins."],
  "/committee/tasks": ["suCommitteeAndUp", "The committee layout admits admins and SU-recognised committee."],
  "/worksheets": ["committeeAndUp", "Every committee member drafts worksheets."],
  "/admin/surveys": ["adminOnly", "The (admin-only) group admits admins, and only admins make, send and read surveys."],
  "/admin/reports": ["adminOnly", "The (admin-only) group admits admins, and the term's numbers, public numbers and Kairos are admins' alone."],
  "/admin/site-status": ["adminOnly", "The (admin-only) group admits admins."],
  // The Facilitating part, made per person: held by the shapes its entries fill.
  [FACILITATING_ADDRESSES.group]: [
    "facilitating",
    "A group's page admits the group's live facilitators (and admins); the entry is drawn only for its own facilitators, from the records.",
  ],
  [FACILITATING_ADDRESSES.guide]: [
    "facilitating",
    "The guide's gate admits a facilitator of a live group on a run of the course, which every group listed is, and somebody with a standing on a live run of it, which every course listed with no group is.",
  ],
  [FACILITATING_ADDRESSES.guides]: [
    "facilitating",
    "The list of guides is drawn for the same people the part is, and gives anybody else the guide's own sentence.",
  ],
  // The courses under Courses, made per person: held by the shape their entries fill.
  [PROGRAMME_ADDRESSES.overview]: [
    "admissions",
    "The Overview admits an admin and the programme's lead; the entry is drawn only for programmes the server lists for the reader, under the All courses entry's own rule.",
  ],
  [PROGRAMME_ADDRESSES.programme]: [
    "admissions",
    "An intake's own address, for an admin and its lead, whom the server lists it for (roleOnIntake), under the All courses entry's own rule.",
  ],
  [PROGRAMME_ADDRESSES.review]: [
    "admissions",
    "An intake's Review tab, for a reviewer of it with standing, whom the server lists it for (roleOnIntake), under the All courses entry's own rule.",
  ],
  // A participant's course, made per person: held by the shapes its entries fill.
  [LEARNING_ADDRESSES.home]: [
    "learning",
    "A course's home admits its learners; the section is drawn only for a course the caller's own rows say they are on now.",
  ],
  [LEARNING_ADDRESSES.week]: [
    "learning",
    "A week's page admits the course's learners; the entry is the week the caller's own group is on, from their own rows.",
  ],
};

/**
 * rule -> the constant that implements it in `AppShell.tsx`, and that
 * constant's body, as it stood when the menu was regrouped (7 Oct 2026).
 *
 * The bodies are compared with whitespace collapsed. Changing who is shown an
 * entry is a decision; make it here and there together.
 */
const RULE_BODIES = {
  memberAndUp: ["MEMBER_AND_UP", '(v: Viewer) => v.role === "member" || v.role === "committee" || v.role === "admin"'],
  committeeAndUp: ["COMMITTEE_AND_UP", '(v: Viewer) => v.role === "committee" || v.role === "admin"'],
  suCommitteeAndUp: ["SU_COMMITTEE_AND_UP", '(v: Viewer) => v.role === "admin" || (v.role === "committee" && v.suRecognised)'],
  adminOnly: ["ADMIN_ONLY", '(v: Viewer) => v.role === "admin"'],
  newsletter: [
    "NEWSLETTER_ACCESS",
    '(v: Viewer) => v.role === "admin" || Boolean(v.permissions.draftNewsletter) || Boolean(v.permissions.approveNewsletter)',
  ],
  events: [
    "EVENTS_ACCESS",
    '(v: Viewer) => v.role === "admin" || v.role === "committee" || Boolean(v.permissions.draftEvent) || Boolean(v.permissions.approveEvent)',
  ],
  // CHANGED ON PURPOSE (November 2026): the course pages left the
  // Programmes strip for a section of their own, so an admin is shown Courses.
  admissions: ["ADMISSIONS_ACCESS", '(v: Viewer) => v.role === "admin" || v.admissionsReviewer'],
  courseAdmin: [
    "COURSE_ADMIN_ACCESS",
    '(v: Viewer) => v.role === "admin" || Boolean(v.permissions.draftCourse) || Boolean(v.permissions.approveCourse)',
  ],
  // CHANGED ON PURPOSE (December 2026): SU membership is an entry of People,
  // a section of its pages, for an admin too: the page's own gate.
  membership: ["MEMBERSHIP_ACCESS", '(v: Viewer) => v.role === "admin" || Boolean(v.permissions.manageMembership)'],
  // Added with Messages (November 2026): who leads and who facilitates is in
  // the records, not on the session, so the shell asks once (`useWritesMessages`).
  messages: ["MESSAGES_ACCESS", '(v: Viewer) => v.role === "admin" || v.writesMessages'],
  // Added with the Facilitating part (November 2026): who facilitates a live
  // group is in the records, so the shell asks once, in the same request.
  // CHANGED ON PURPOSE (December 2026): and who facilitates a course with no
  // group yet (a standing), whose part holds the guide alone.
  facilitating: ["FACILITATING_ACCESS", "(v: Viewer) => v.facilitatesGroups > 0 || v.facilitatesWithNoGroup > 0"],
  // Added with the menu in sections (December 2026): the courses somebody is
  // on now are in their own rows, so the shell asks once (`useLearningMenu`).
  learning: ["LEARNING_ACCESS", "(v: Viewer) => v.learnsCourses > 0"],
};

describe("regrouping the menu did not change who is shown what", () => {
  const shell = read("layout", "AppShell.tsx");
  const flat = (text) => text.replace(/\s+/g, " ").trim();

  test("every entry is decided by the rule written down for its address", () => {
    assert.deepEqual(
      Object.fromEntries([
        ...ENTRIES.map((e) => [e.href, e.rule]),
        ...FACILITATING_ENTRIES.map((e) => [shapeOf(e.href), e.rule]),
        ...PROGRAMME_ENTRIES.map((e) => [programmeShapeOf(e.href), e.rule]),
        ...INTAKE_ENTRIES.map((e) => [programmeShapeOf(e.href), e.rule]),
        ...LEARNING_ENTRIES.map((e) => [learningShapeOf(e.href), e.rule]),
      ]),
      Object.fromEntries(Object.entries(ENTRY_RULES).map(([href, [rule]]) => [href, rule])),
      "APP_NAV and ENTRY_RULES disagree: a new entry needs its rule and its reason here, and a removed one leaves a stale line",
    );
    for (const [href, [, why]] of Object.entries(ENTRY_RULES)) {
      assert.ok(typeof why === "string" && why.length > 30, `${href}: needs a written reason, not a placeholder`);
    }
  });

  test("every rule is one constant in AppShell.tsx, and each constant reads as written", () => {
    const used = new Set([...ENTRIES, ...FACILITATING_ENTRIES, ...PROGRAMME_ENTRIES, ...INTAKE_ENTRIES, ...LEARNING_ENTRIES].map((e) => e.rule));
    assert.deepEqual([...used].sort(), Object.keys(RULE_BODIES).sort(), "a rule is used that is not written down here, or the other way round");
    for (const [rule, [constant, body]] of Object.entries(RULE_BODIES)) {
      assert.match(
        shell,
        new RegExp(`\\b${rule}: ${constant},`),
        `AppShell.tsx no longer maps ${rule} to ${constant}`,
      );
      const start = shell.indexOf(`const ${constant} = `);
      assert.ok(start >= 0, `AppShell.tsx no longer defines ${constant}`);
      const found = flat(shell.slice(start + `const ${constant} = `.length, shell.indexOf(";", start)));
      assert.equal(found, body, `${constant} no longer reads as it did when the menu was regrouped`);
    }
  });

  test("the admin strip shows a page only to the callers its own gate admits", () => {
    const visibleTo = (access) => ADMIN_PAGES.filter((p) => p.visible(access)).map((p) => p.href).sort();
    assert.deepEqual(visibleTo({ ...NO_ACCESS }), [], "somebody with no way into the admin area is offered a page of it");
    assert.deepEqual(visibleTo({ ...NO_ACCESS, canAuthorCourses: true }), ["/admin/courses"]);
    assert.deepEqual(visibleTo({ ...NO_ACCESS, canManageMembership: true }), ["/admin/membership"]);
    // CHANGED ON PURPOSE (November 2026): the Requests page sits in the
    // admissions tree, whose gate admits a programme's lead, so everybody
    // that tree admits is offered it.
    // And the Programmes page beside them (November 2026), behind the same gate.
    assert.deepEqual(visibleTo({ ...NO_ACCESS, isAdmissionsReviewer: true }), ["/admin/admissions", "/admin/admissions/forms", "/admin/admissions/programmes", "/admin/admissions/requests"]);
    assert.deepEqual(visibleTo({ ...NO_ACCESS, canAuthorRounds: true }), ["/admin/admissions", "/admin/admissions/forms", "/admin/admissions/programmes", "/admin/admissions/requests"]);
    assert.deepEqual(
      visibleTo({ ...NO_ACCESS, isAdmin: true }),
      ADMIN_PAGES.map((p) => p.href).sort(),
      "an admin is offered every page of the admin area",
    );
  });
});

// ---------------------------------------------------------------------------
// 6. Nothing sticks under the bottom bar
// ---------------------------------------------------------------------------

/**
 * Rules that fix or stick something to the bottom of the window and do NOT
 * read `--app-bottom-inset`, each with the reason it need not.
 *
 * Keyed `<stylesheet under src> <selector>`. Checked both ways: an entry that
 * matches nothing any more fails as stale.
 */
const WHOLE_SCREEN = "It covers the whole window (`inset: 0`), the bar included, and is stacked above it.";
const OUTSIDE = "It is drawn outside the signed-in frame, where there is no bottom bar.";
const NOT_UNDER_THE_BAR = {
  "layout/AppShell.module.css .bottomBar": "This is the bar.",
  "components/ui/Drawer.module.css .root": WHOLE_SCREEN,
  "components/ui/Modal.module.css .root": WHOLE_SCREEN,
  "components/ui/Dropdown.module.css .sheetRoot": WHOLE_SCREEN,
  "components/ui/PersonSelector.module.css .sheetRoot": WHOLE_SCREEN,
  "components/blocks/ImageCropModal.module.css .overlay": WHOLE_SCREEN,
  "features/tasks/components/TaskDetailModal.module.css .overlay": WHOLE_SCREEN,
  "features/tasks/components/SubtaskDetailModal.module.css .overlay": WHOLE_SCREEN,
  "features/events/CoverBrandingModal.module.css .overlay": WHOLE_SCREEN,
  "features/events/EventEditor.module.css .modalOverlay": WHOLE_SCREEN,
  "features/qr/QrFullScreen.module.css .overlay": WHOLE_SCREEN,
  "features/admin/adminLock.module.css .overlay": WHOLE_SCREEN,
  "features/maintenance/StatusPage.module.css .modalBackdrop": OUTSIDE,
  "features/applications/apply/form.module.css .bottomBar": OUTSIDE,
  // The confirm page a place leads to (`/applications/<term>/<course>/free`), in the public tree beside the form.
  "features/applications/applyIntake/free.module.css .foot": OUTSIDE,
  "app/(auth)/register/registerSignIn.module.css .navPane": OUTSIDE,
  "features/courses/perCourse/perCourse.module.css .barSlot": OUTSIDE,
  // The week editor's See it as, over the whole editor (a page with a frame of its own, and no bottom bar).
  "features/courses/seeItAs/seeTyped.module.css .view": WHOLE_SCREEN,
  // The week editor's Bring in a document, over the whole editor in the same way.
  "features/courses/weekEditor/bringIn.module.css .view": WHOLE_SCREEN,
};

/** Comments blanked, so a rule in a comment is not a rule. */
const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, " ");

/**
 * Every (selector, declaration) pair in a stylesheet. Reads the innermost
 * blocks, so a rule inside a media block is read like any other and keeps
 * its own selector.
 */
function declarations(css) {
  const out = [];
  for (const rule of withoutComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = rule[1].split(",").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
    for (const declaration of rule[2].split(";")) {
      const colon = declaration.indexOf(":");
      if (colon < 0) continue;
      const property = declaration.slice(0, colon).trim();
      const value = declaration.slice(colon + 1).replace(/\s+/g, " ").trim();
      for (const selector of selectors) out.push({ selector, property, value });
    }
  }
  return out;
}

const BOTTOM_EDGE = new Set(["bottom", "inset", "inset-block", "inset-block-end"]);

describe("nothing is stuck to the bottom of the window under the bottom bar", () => {
  const sheets = walk(SRC, (name) => name.endsWith(".css"));
  const stuck = new Map(); // key -> the bottom-edge values of a fixed or sticky selector
  for (const file of sheets) {
    const all = declarations(readFileSync(file, "utf8"));
    const pinned = new Set(
      all.filter((d) => d.property === "position" && /^(fixed|sticky)\b/.test(d.value)).map((d) => d.selector),
    );
    for (const d of all) {
      if (!pinned.has(d.selector) || !BOTTOM_EDGE.has(d.property)) continue;
      const key = `${posix(relative(SRC, file))} ${d.selector}`;
      stuck.set(key, [...(stuck.get(key) ?? []), d.value]);
    }
  }

  test("the stylesheets were read, and the scan sees the cases it is for", () => {
    assert.ok(sheets.length > 200, "expected every stylesheet under src");
    const sample = declarations(".a, .b { position: sticky; bottom: 0 }\n@media (max-width: 48rem) { .a { bottom: 4px; } }\n/* .c { position: fixed; bottom: 0 } */");
    assert.deepEqual(
      sample.filter((d) => d.property === "bottom").map((d) => `${d.selector}=${d.value}`),
      [".a=0", ".b=0", ".a=4px"],
    );
    assert.ok(stuck.has("layout/AppShell.module.css .bottomBar"), "the scan no longer sees the bar itself");
  });

  test("the profile's Save row is pinned to the bottom of the screen", () => {
    // OWNER DECISION, 7 October 2026: the profile page is long and nothing on
    // it saves by itself (the Push column apart), so its Save button stays in
    // reach: the row is stuck to the bottom of the screen for as long as the
    // form runs below it. The test under this one holds it above the phone's
    // bottom bar, as it holds every other pinned row.
    const row = stuck.get("features/profile/ProfileForm.module.css .saveRow");
    assert.ok(row, "the profile's Save row is no longer pinned to the bottom of the screen");
    assert.deepEqual(row, ["var(--app-bottom-inset, 0px)"]);
    const sheet = readFileSync(join(SRC, "features", "profile", "ProfileForm.module.css"), "utf8");
    const block = /\n\.saveRow \{([^}]*)\}/.exec(sheet);
    assert.ok(block, "could not find the Save row's rule");
    assert.match(block[1], /position: sticky;/);
    // Something has to be behind it, or the sections show through as they pass under.
    assert.match(block[1], /background: var\(--color-floor\);/);
  });

  test("each one adds the bar's height to its own bottom, or says why it need not", () => {
    const under = [];
    for (const [key, values] of stuck) {
      if (key in NOT_UNDER_THE_BAR) continue;
      const bare = values.filter((v) => !v.includes("var(--app-bottom-inset"));
      if (bare.length) under.push(`${key}  { bottom: ${bare.join(" | ")} }`);
    }
    assert.deepEqual(
      under,
      [],
      "these are fixed or stuck to the bottom of the window and would sit under the phone's bottom bar.\n" +
        "Add the bar's height to the value, for example\n" +
        "  bottom: calc(var(--space-4) + var(--app-bottom-inset, 0px));\n" +
        "or, for something outside the signed-in frame or covering the whole window, add it to\n" +
        "NOT_UNDER_THE_BAR in this file with the reason:\n\n  " + under.join("\n  "),
    );
  });

  test("every exception still exists and carries a reason", () => {
    const stale = Object.keys(NOT_UNDER_THE_BAR).filter((key) => !stuck.has(key));
    assert.deepEqual(stale, [], "these NOT_UNDER_THE_BAR entries match no rule any more. Delete them:\n  " + stale.join("\n  "));
    for (const [key, why] of Object.entries(NOT_UNDER_THE_BAR)) {
      assert.ok(typeof why === "string" && why.length > 10, `${key}: needs a written reason`);
    }
  });

  test("the frame publishes the property, zero where there is no bar", () => {
    const css = withoutComments(read("layout", "AppShell.module.css"));
    const wide = css.slice(0, css.lastIndexOf("@media (max-width: 60rem)"));
    const narrow = css.slice(css.lastIndexOf("@media (max-width: 60rem)"));
    assert.match(wide, /\.frame \{[^}]*--app-bottom-inset: 0px;/, "outside the phone layout the property has to be 0px");
    assert.match(
      narrow,
      /\.frame \{\s*--app-bottom-inset: calc\(var\(--frame-bar\) \+ env\(safe-area-inset-bottom, 0px\)\);/,
      "in the phone layout it is the bar and the home indicator beneath it",
    );
    assert.match(narrow, /\.bottomBar \{[^}]*height: var\(--app-bottom-inset\);/, "the bar is as tall as the space it says it takes");
    assert.match(
      narrow,
      /\.main \{[^}]*calc\(var\(--space-6\) \+ var\(--app-bottom-inset\)\)/,
      "the page pads its own bottom by the bar, so its last row is never under it",
    );
    assert.ok(!/\.bottomBar \{[^}]*display: (flex|grid|block)/.test(wide), "the bar must be hidden where the sidebar shows");
  });

  test("no component fixes itself to the window from an inline style without saying so", () => {
    // An inline `position: "fixed"` cannot be read by the stylesheet walk above.
    const INLINE = {
      "components/ui/ActionToast.tsx": WHOLE_SCREEN,
    };
    const found = walk(SRC, (name) => name.endsWith(".tsx"))
      .filter((file) => /position:\s*["'](fixed|sticky)["']/.test(readFileSync(file, "utf8")))
      .map((file) => posix(relative(SRC, file)));
    assert.deepEqual(found.sort(), Object.keys(INLINE).sort(), "an inline fixed or sticky position is not registered here, or an entry is stale");
  });
});

// ---------------------------------------------------------------------------
// 7. Every admin page has one heading
// ---------------------------------------------------------------------------

/**
 * A head: the shared component being USED, or an <h1> written out. The
 * component's own file has an <h1> in it and is reached by every page that
 * uses the component, so the two spellings find the same pages.
 */
const DRAWS_A_HEAD = /<PageHead\b|<h1\b/;

const ADMIN_DIR = join(APP, "admin");

/** Source with its comments gone, so a head written about is not a head drawn. */
function codeOf(file) {
  return readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

/** Every module a file pulls VALUES from. A type-only import draws nothing. */
function valueSpecifiers(code) {
  const out = [];
  const statement = /(?:^|\n)[ \t]*((?:import|export)\b[^;]*?\bfrom\s*["']([^"']+)["'])/g;
  for (const match of code.matchAll(statement)) {
    if (/^(?:import|export)\s+type\b/.test(match[1])) continue;
    out.push(match[2]);
  }
  for (const match of code.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) out.push(match[1]);
  return out;
}

function resolveLocal(specifier, fromFile) {
  let base;
  if (specifier.startsWith("@/")) base = join(SRC, specifier.slice(2));
  else if (specifier.startsWith(".")) base = resolve(dirname(fromFile), specifier);
  else return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

let headEdgesFollowed = 0;

/**
 * The files that draw a head, out of everything one admin page puts on the
 * screen: the page file, every layout between it and the admin area's own
 * layout, and whatever those import from `src`, all the way down.
 *
 * The admin area's own layout is left out on purpose. It mounts the shared
 * head for every page alike, which is the thing this section is checking the
 * pages against.
 */
function headsDrawnBy(pageFile) {
  const roots = [pageFile];
  for (let dir = dirname(pageFile); dir !== ADMIN_DIR; dir = dirname(dir)) {
    const layout = join(dir, "layout.tsx");
    if (existsSync(layout)) roots.push(layout);
  }
  const seen = new Set(roots);
  const queue = [...roots];
  const found = [];
  while (queue.length > 0) {
    const file = queue.shift();
    const code = codeOf(file);
    if (DRAWS_A_HEAD.test(code)) found.push(posix(relative(SRC, file)));
    for (const specifier of valueSpecifiers(code)) {
      const target = resolveLocal(specifier, file);
      if (!target || seen.has(target)) continue;
      headEdgesFollowed += 1;
      seen.add(target);
      queue.push(target);
    }
  }
  return found;
}

/**
 * Admin pages that draw a heading of their own and are NOT marked `ownHead`,
 * so they stand under the shared head with a second <h1>. Each was like that
 * before the shared head and the mark existed. An entry here is a page still
 * owed one of two things: its own heading stepped down a level, or a head of
 * its own in the agreed shape and the mark.
 *
 * A page cannot be marked by itself: the mark is on a section's entry and
 * covers every page under its address, and each of these shares its entry
 * with pages that draw no head.
 *
 * Checked both ways. A page here that stops drawing a head, or whose entry
 * gains the mark, makes its line stale and fails.
 */
const SECOND_HEADING_STILL_DRAWN = {
  "/admin/admissions/[roundId]":
    "The older round editor names the round in an <h1>, while the list of older rounds under the same entry draws no head. No redesign covers the older rounds.",
  "/admin/admissions/[roundId]/appointments":
    "The appointments queue of an older round writes its own <h1>, under the same entry as the list of older rounds, which draws none.",
  "/admin/courses/[courseId]/page":
    "The editor of a course's public page writes its own <h1>, under the same entry as the list of courses.",
  "/admin/courses/[courseId]/runs/[runId]/retrospective":
    "A run's retrospective writes its own <h1>, under the same entry as the list of courses and the run pages that draw none.",
};

/**
 * Admin pages that put nothing on the screen: each answers every request with
 * a forward (`redirect()`) worked out from its address alone, so there is no
 * screen to head. Checked both ways: each is a page here that calls
 * `redirect(` and draws no element at all, and one that starts drawing
 * anything, or is gone, fails.
 */
const FORWARDS_ONLY = {
  "/admin/admissions/forms/[roundId]/programmes/[programmeId]/written":
    "The written answer's review page on the programme's side, retired on 13 November 2026: it forwards to the reading view of a person's week or the page of one question (src/lib/courses/coursework/forwards.ts).",
  "/admin/admissions/forms/[roundId]/programmes/[programmeId]/reflections":
    "The programme's reflections with names, retired on 13 November 2026: it forwards to the page of one question at the week's first reflection (src/lib/courses/coursework/forwards.ts).",
};

describe("every admin page has one heading: its own, or the shared one", () => {
  const adminPageFiles = PAGE_FILES.filter((file) => {
    const route = routeOf(file);
    return route === "/admin" || route.startsWith("/admin/");
  });
  // route -> { marked, heads }
  const pages = new Map();
  for (const file of adminPageFiles) {
    const route = routeOf(file);
    const sample = route.replace(/\[[^\]]+\]/g, "sample");
    const entry = ADMIN_PAGES.find((p) => p.match(sample)) ?? null;
    pages.set(route, { entry, marked: drawsOwnHead(entry, sample), heads: headsDrawnBy(file) });
  }

  test("the admin pages were walked, and the walk sees a head where there is one", () => {
    assert.ok(pages.size >= 30, "expected the admin pages: was the tree moved?");
    assert.ok(headEdgesFollowed > 400, `only ${headEdgesFollowed} imports were followed from the admin pages: the resolver is broken`);
    assert.ok(ADMIN_PAGES.some((p) => p.ownHead === true), "no admin page is marked ownHead, so one direction below is about nothing");
    assert.ok(ADMIN_PAGES.some((p) => p.ownHead !== true), "every admin page is marked ownHead, so the other direction is about nothing");
    // The mark for some addresses under an entry: the Courses list and a
    // course's page are marked, and the older pages beneath a course are not.
    const courses = ADMIN_PAGES.find((p) => p.href === "/admin/courses");
    assert.equal(drawsOwnHead(courses, "/admin/courses"), true, "the Courses list draws its own head");
    assert.equal(drawsOwnHead(courses, "/admin/courses/sample"), true, "a course's page draws its own head");
    assert.equal(drawsOwnHead(courses, "/admin/courses/sample/page"), false, "the public page editor is under the shared head");
    assert.equal(drawsOwnHead(courses, "/admin/courses/sample/runs/sample"), false, "an older run page is under the shared head");
    assert.equal(drawsOwnHead(null, "/admin/courses"), false);
    assert.equal(pages.get("/admin/courses")?.marked, true);
    assert.equal(pages.get("/admin/courses/[courseId]")?.marked, true);
    assert.equal(pages.get("/admin/courses/[courseId]/facilitator-guide")?.marked, false);
    // A head two files down from its page (the page mounts a component that
    // draws it) is found, and so is one a nested layout draws for its pages.
    assert.ok(pages.get("/admin/membership")?.heads.includes("features/admin/MembershipConsole.tsx"));
    assert.ok(
      pages
        .get("/admin/admissions/forms/[roundId]/programmes/[programmeId]/setup")
        ?.heads.some((file) => file.endsWith("(tabs)/layout.tsx")),
      "a head drawn by a layout beneath the admin area's own was not found for a page inside it",
    );
    // And a head that is only written about, in a comment, is not one.
    assert.ok(!DRAWS_A_HEAD.test(codeOf(join(SRC, "layout", "appNav.ts"))), "appNav.ts names <h1> in a comment only");
  });

  test("a page marked ownHead draws a head, or it would have no heading at all", () => {
    const headless = [...pages]
      .filter(([route, page]) => page.marked && page.heads.length === 0 && !(route in FORWARDS_ONLY))
      .map(([route, page]) => `${route} (under "${page.entry.label}")`);
    assert.deepEqual(
      headless,
      [],
      "these admin pages sit under an entry marked `ownHead` in src/layout/appNav.ts, so the shared " +
        "head draws no heading for them, and nothing they put on the screen draws one either " +
        "(no <PageHead and no <h1 in the page, its layouts or what they import). Give the page a " +
        "head with PageHead (its own name as the title, the section as the crumb), or take the " +
        "mark off its entry:\n  " + headless.join("\n  "),
    );
  });

  test("every page listed as forwarding only draws nothing and forwards, and says why", () => {
    for (const [route, why] of Object.entries(FORWARDS_ONLY)) {
      const file = adminPageFiles.find((candidate) => routeOf(candidate) === route);
      assert.ok(file, `${route}: listed in FORWARDS_ONLY, but there is no such page. Delete the line.`);
      const code = codeOf(file);
      assert.match(code, /\bredirect\(/, `${route}: listed in FORWARDS_ONLY, but it does not forward`);
      // An element, never a type's angle brackets (`Promise<Query>`), which follow a name.
      assert.doesNotMatch(code, /(?<![\w$.\]])<[A-Za-z]/, `${route}: listed in FORWARDS_ONLY, but it draws something, so it owes a heading. Delete the line.`);
      assert.equal(pages.get(route)?.heads.length, 0, `${route}: listed in FORWARDS_ONLY, but something it imports draws a head`);
      assert.ok(typeof why === "string" && why.length > 40, `${route}: needs a written reason`);
    }
  });

  test("a page not marked draws no head, or it would have two", () => {
    const doubled = [...pages]
      .filter(([route, page]) => !page.marked && page.heads.length > 0 && !(route in SECOND_HEADING_STILL_DRAWN))
      .map(([route, page]) => `${route} (under "${page.entry?.label ?? "no entry"}") draws one in ${page.heads.join(", ")}`);
    assert.deepEqual(
      doubled,
      [],
      "these admin pages draw a head of their own (a <PageHead or an <h1 in the page, its layouts " +
        "or what they import), and their entry in src/layout/appNav.ts is not marked `ownHead`, so " +
        "the shared head draws a second <h1> above it. Mark the entry `ownHead: true` if every " +
        "page under its address draws its own head, or step this page's heading down a level:\n  " +
        doubled.join("\n  "),
    );
  });

  test("every page still listed with a second heading is one, and says why", () => {
    const stale = Object.keys(SECOND_HEADING_STILL_DRAWN).filter((route) => {
      const page = pages.get(route);
      return !page || page.marked || page.heads.length === 0;
    });
    assert.deepEqual(
      stale,
      [],
      "these SECOND_HEADING_STILL_DRAWN entries are no longer true (the page is gone, its entry is " +
        "marked, or it stopped drawing a head). Delete them:\n  " + stale.join("\n  "),
    );
    for (const [route, why] of Object.entries(SECOND_HEADING_STILL_DRAWN)) {
      assert.ok(typeof why === "string" && why.length > 40, `${route}: needs a written reason`);
    }
  });

  test("the shared head stands down only for a marked page, and draws the page's own name", () => {
    const tabs = codeOf(join(ADMIN_DIR, "AdminTabs.tsx"));
    assert.match(
      tabs,
      /const pageDrawsHead = !closed && drawsOwnHead\(activePage, pathname\);/,
      "the shared head decides whether to draw from the active page's mark (`ownHead`, or `ownHeadAt` for its address), and never stands down while the page beneath is not drawn",
    );
    const nav = codeOf(join(SRC, "layout", "appNav.ts"));
    assert.match(
      nav,
      /export function drawsOwnHead\(page: AdminPage \| null, pathname: string\): boolean \{\s*return page\?\.ownHead === true \|\| page\?\.ownHeadAt\?\.\(pathname\) === true;\s*\}/,
      "a page draws its own head when its entry is marked for every page or for this address, and for no other reason",
    );
    assert.match(
      tabs,
      /\{!pageDrawsHead && \(\s*<PageHead\s+className=\{styles\.sharedHead\}\s+crumb=\{section\.label\}\s+title=\{activePage\?\.label \?\? single\?\.label \?\? section\.label\}\s*\/>\s*\)\}/,
      "the shared head is the section as the crumb and the page's own name as the heading",
    );
    assert.equal((tabs.match(/<h1\b/g) ?? []).length, 0, "the shared head draws its heading with PageHead, and no <h1> of its own beside it");
    assert.equal((tabs.match(/<PageHead\b/g) ?? []).length, 1, "the shared head draws one head");
    // The one screen where the page beneath is not drawn says so to the head.
    const layout = codeOf(join(ADMIN_DIR, "layout.tsx"));
    assert.match(layout, /if \(viewingAs\) \{[\s\S]*?<AdminTabs access=\{access\} closed \/>/, "the closed admin area still has a heading");
    assert.equal((layout.match(/<AdminTabs access=\{access\} \/>/g) ?? []).length, 1, "the open admin area leaves the head to the page that is marked");
  });
});
