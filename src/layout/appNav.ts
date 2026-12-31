/**
 * The signed-in menu, as data.
 *
 * Three things read this file, and they have to agree:
 *
 *   - the shell (`AppShell.tsx`): the sidebar, the phone's Menu drawer, the
 *     phone's bottom bar and the title in its top bar;
 *   - the admin area's strip (`AdminTabs.tsx`), which shows the pages of the
 *     section somebody is in;
 *   - `tests/app-frame.test.mjs`, which holds every address here to a page
 *     file and every admin page file to a place in a section.
 *
 * Nothing in here decides who may see a page. A page's own layout and its
 * routes do that. This file only decides which links are drawn, and each
 * link's rule mirrors the gate of the page it leads to.
 *
 * THE MENU IS IN SECTIONS. Home, My courses, My work and Profile have no
 * heading and are always drawn. Every other entry sits in a section whose
 * heading opens and closes it: on a phone one section is open at a time, on
 * a laptop several may be. Which section starts open is worked out from the
 * page somebody is on, each time (`sectionStartingOpen`), and never stored.
 * A section none of whose entries a person is shown is not drawn for them.
 *
 * To add an entry: one line in a section of `APP_NAV` naming an address and
 * a rule. To put it in the phone's bottom bar as well: one more line in
 * `BOTTOM_BAR`.
 *
 * Three parts of the menu are not a fixed list, each made per person from
 * an answer the shell asks for once (`menuFor` puts them in):
 *
 *  - a section for each course somebody is on now as a participant, named
 *    after the course, from what `GET /api/courses/me` answers
 *    (`learningSectionsOf`);
 *  - Facilitating, whose entries are the groups the person facilitates and
 *    the guide to their courses, from what `GET /api/messages` answers;
 *  - the courses listed under Courses, term by term, from what `GET
 *    /api/admissions/programmes/menu` answers.
 *
 * Their addresses are written here as shapes (`LEARNING_ADDRESSES`,
 * `FACILITATING_ADDRESSES`, `PROGRAMME_ADDRESSES`), which the same test holds
 * to page files.
 */

import { programmeAddressOf, type MenuTerm } from "@/lib/applications/programmes/menu";
import { PROGRAMMES_PATH } from "@/lib/applications/programmes/path";
import { FACILITATOR_GUIDE } from "@/lib/courses/facilitatorGuide/words";
import { UNNAMED_GROUP_WORDS, facilitatingCourses, type FacilitatingCourse, type FacilitatingGroup } from "@/lib/courses/facilitatingMenu";
import type { LearningCourse } from "@/lib/courses/learningMenu";

// ---------------------------------------------------------------------------
// The menu
// ---------------------------------------------------------------------------

/**
 * Who is shown an entry. Each name is a predicate in `AppShell.tsx`.
 *
 * The predicates live there and not here because they read the raw
 * `permissions` keys off the live sign-in, and `tests/authority-at-use.test.mjs`
 * registers `AppShell.tsx` as the one place in the frame that may. A name used
 * here with no predicate there does not compile.
 */
export type NavRule =
  | "memberAndUp"
  | "committeeAndUp"
  | "suCommitteeAndUp"
  | "adminOnly"
  | "newsletter"
  | "events"
  | "admissions"
  | "courseAdmin"
  | "membership"
  | "messages"
  | "facilitating"
  | "learning";

export type AdminSectionId = "people" | "programmes" | "courses" | "publicity" | "surveys" | "reports" | "site";

export type NavEntry = {
  label: string;
  href: string;
  rule: NavRule;
  /**
   * The admin section this entry is the way into. The entry is then the
   * current one on every page of that section the person can open, not only
   * on its own address.
   */
  section?: AdminSectionId;
  /**
   * Lit on its own address only, never on one beneath it: Join requests,
   * whose address (`/admin`) every other admin address sits beneath.
   */
  exact?: boolean;
  /** The count drawn on the entry. Today there is one: people waiting to join. */
  count?: "joinRequests";
  /**
   * A line under the entry's name in the phone's Menu ("Wednesdays 3pm ·
   * Portland A21"). Only the Facilitating part's entries carry one.
   */
  detail?: string;
  /**
   * Draw `detail` in the sidebar too, not only in the phone's Menu: set on
   * two of a person's groups that share a name, so they can be told apart.
   */
  detailInSidebar?: boolean;
  /**
   * Other addresses this entry is the current one on, beside its own and
   * those beneath it: a group's draw and pairs pages, which are not under
   * the group's address.
   */
  also?: string[];
  /**
   * A term's heading ("Spring 2027"), drawn above this entry: set on the
   * first course of each term under Courses.
   */
  heading?: string;
  /** One of the courses listed under Courses, term by term. */
  nested?: boolean;
  /** "Review 3" beside the name: applications waiting for this reader's reading on the course. */
  review?: number;
  /**
   * Said after the name to a screen reader only, as ", Spring 2027 ·
   * applying": a programme's term, set when a programme of the same name is
   * listed under another term too, so the two links are told apart.
   */
  spoken?: string;
};

export type NavGroup = {
  /** The section's own name in code: "top", "courses", "facilitating", "course:<runId>", and so on. */
  id: string;
  /** Null for the first group, which has no heading and never closes. */
  label: string | null;
  entries: NavEntry[];
};

export const HOME_HREF = "/dashboard";

/** The first group's id: Home, My courses, My work and Profile, with no heading. */
export const TOP_GROUP = "top";
/** The Courses section's id: the courses listed term by term, All courses and Edit courses. */
export const COURSES_SECTION = "courses";

export const APP_NAV: NavGroup[] = [
  {
    id: TOP_GROUP,
    label: null,
    entries: [
      { label: "Home", href: HOME_HREF, rule: "memberAndUp" },
      { label: "My courses", href: "/learn", rule: "memberAndUp" },
      // Not placed by the design: kept where it always was.
      { label: "My work", href: "/tasks", rule: "memberAndUp" },
      { label: "Profile", href: "/profile", rule: "memberAndUp" },
    ],
  },
  {
    id: COURSES_SECTION,
    label: "Courses",
    entries: [
      // Each course of the current terms is put in above these (`menuFor`).
      // Admins, and anybody named on a term's form or an older round: the
      // Programmes page, every programme of a term that is not over that the
      // person may open.
      { label: "All courses", href: PROGRAMMES_PATH, rule: "admissions", section: "programmes" },
      // The course pages, a section of their own since a course outlives its
      // terms: for admins, and for somebody who holds a course grant.
      { label: "Edit courses", href: "/admin/courses", rule: "courseAdmin", section: "courses" },
    ],
  },
  {
    id: "people",
    label: "People",
    entries: [
      { label: "Accounts", href: "/admin/members", rule: "adminOnly", section: "people" },
      { label: "Join requests", href: "/admin", rule: "adminOnly", section: "people", count: "joinRequests", exact: true },
      // Admins, and somebody who is not an admin and looks after SU
      // membership: the one page of People they can open.
      { label: "SU membership", href: "/admin/membership", rule: "membership", section: "people" },
      { label: "Mailing list", href: "/admin/subscriptions", rule: "adminOnly", section: "people" },
      // Every flag on every record, never a reason: admins only, as a flag is.
      { label: "Flags", href: "/admin/flags", rule: "adminOnly", section: "people" },
    ],
  },
  {
    id: "writing",
    label: "Writing to people",
    entries: [
      // Admins, a programme's lead and a group's facilitator, each to the
      // people the picker gives them.
      { label: "Messages", href: "/messages", rule: "messages" },
      { label: "Newsletter", href: "/newsletter", rule: "newsletter" },
    ],
  },
  {
    id: "events",
    label: "Events",
    entries: [{ label: "Manage events", href: "/events/manage", rule: "events" }],
  },
  {
    id: "committee",
    label: "Committee",
    entries: [
      { label: "Tasks", href: "/committee/tasks", rule: "suCommitteeAndUp" },
      // Every committee member drafts worksheets: SU recognition gates the
      // task board, not this.
      { label: "Worksheets", href: "/worksheets", rule: "committeeAndUp" },
    ],
  },
  {
    id: "numbers",
    label: "Numbers",
    entries: [
      // Only admins make, send and read surveys (docs/surveys.md).
      { label: "Surveys", href: "/admin/surveys", rule: "adminOnly", section: "surveys" },
      // This term in numbers, Public numbers and Kairos: admins' reading of
      // the term's records, which were buttons on the Surveys page's head.
      { label: "Reports", href: "/admin/reports", rule: "adminOnly", section: "reports" },
    ],
  },
  {
    id: "site",
    label: "Site",
    entries: [
      { label: "Settings", href: "/admin/site-status", rule: "adminOnly", section: "site" },
      { label: "Publicity", href: "/admin/links", rule: "adminOnly", section: "publicity" },
    ],
  },
];

// ---------------------------------------------------------------------------
// A course somebody is on: a section of its own, named after the course
// ---------------------------------------------------------------------------

/**
 * The addresses a participant's course section leads to, as shapes, held to
 * page files by `tests/app-frame.test.mjs`: the course's home, and the week
 * their group is on.
 */
export const LEARNING_ADDRESSES = {
  home: "/learn/[runId]",
  week: "/learn/[runId]/weeks/[n]",
  sessions: "/learn/[runId]/sessions",
} as const;

/** The words of a participant's course section, in the order drawn. */
export const COURSE_HOME_LABEL = "Course home";
export const THIS_WEEK_LABEL = "This week";
export const YOUR_SESSIONS_LABEL = "Your sessions";

/** The id of a participant's section for one run. */
export const learningSectionId = (runId: string) => `course:${runId}`;

/**
 * A section for each course somebody is on now as a participant, in the
 * answer's order, named after the course: its home, then This week while the
 * run is under way, then Your sessions on a course an intake names. Two
 * courses of one name are told apart by the order they come in, and each is
 * a section of its own.
 */
export function learningSectionsOf(courses: readonly LearningCourse[]): NavGroup[] {
  return courses.map((course): NavGroup => {
    const entries: NavEntry[] = [
      { label: COURSE_HOME_LABEL, href: fillAddress(LEARNING_ADDRESSES.home, { runId: course.runId }), rule: "learning" },
    ];
    if (course.week !== null) {
      entries.push({
        label: THIS_WEEK_LABEL,
        href: fillAddress(LEARNING_ADDRESSES.week, { runId: course.runId, n: String(course.week) }),
        rule: "learning",
      });
    }
    // A course an intake names: their weeks, one by one.
    if (course.yourSessions) {
      entries.push({ label: YOUR_SESSIONS_LABEL, href: fillAddress(LEARNING_ADDRESSES.sessions, { runId: course.runId }), rule: "learning" });
    }
    return { id: learningSectionId(course.runId), label: course.title, entries };
  });
}

// ---------------------------------------------------------------------------
// Facilitating: the part of the menu made for one person
// ---------------------------------------------------------------------------

/** The part's heading, in the sidebar and in the phone's Menu. */
export const FACILITATING_LABEL = "Facilitating";
/** The part's id among the menu's sections. */
export const FACILITATING_SECTION = "facilitating";

/**
 * The addresses the Facilitating part leads to, as shapes, each segment in
 * brackets filled from the answer. `tests/app-frame.test.mjs` holds each to
 * a page file and to the rule written down for it.
 *
 *  - `group`: a group's page, which the group's facilitators open;
 *  - `guide`: one course's facilitator guide;
 *  - `guides`: the short list of guides, for somebody facilitating on two
 *    courses or more;
 *  - `draw`, `pairs`: a group's draw and pairs pages, which light the
 *    group's entry although they are not under its address.
 */
export const FACILITATING_ADDRESSES = {
  group: "/learn/[runId]/group/[groupId]",
  guide: "/learn/facilitator-guide/[courseId]",
  guides: "/learn/facilitator-guide",
  draw: "/learn/draw/[groupId]",
  pairs: "/learn/pairs/[groupId]",
} as const;

/** A shape with its bracketed segments filled, each encoded as one segment. */
export function fillAddress(shape: string, values: Record<string, string>): string {
  return shape.replace(/\[(\w+)\]/g, (_, key: string) => encodeURIComponent(values[key] ?? ""));
}

/** "Wednesdays 3pm · Portland A21": when a group meets and where, each that is known. */
export function facilitatingDetailWords(slot: string, room: string): string {
  return [slot.trim(), room.trim()].filter(Boolean).join(" · ");
}

/** "AGI Strategy", "AGI Strategy and Technical AI Safety", "A, B and C". */
export function titlesWords(titles: readonly string[]): string {
  const named = titles.map((title) => title.trim()).filter(Boolean);
  if (named.length <= 1) return named[0] ?? "";
  return `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}`;
}

/**
 * The Facilitating part for these groups, or null with none: each group by
 * its name, in the order the answer lists them (the order they meet), then
 * the facilitator guide. With one course the guide's entry opens that
 * course's guide; with two or more, the short list of each one's.
 *
 * `noGroupYet`: the courses the person facilitates with no group yet (a
 * standing). Each is counted by the guide's entry, after the groups'
 * courses, and draws no entry of its own: somebody with only these is drawn
 * the guide alone.
 */
export function facilitatingPartOf(groups: readonly FacilitatingGroup[], noGroupYet: readonly FacilitatingCourse[] = []): NavGroup | null {
  if (groups.length === 0 && noGroupYet.length === 0) return null;
  const grouped = facilitatingCourses(groups);
  const courses = [...grouped, ...noGroupYet.filter((course) => !grouped.some((each) => each.courseId === course.courseId))];
  const labelOf = (group: FacilitatingGroup) => group.name.trim() || UNNAMED_GROUP_WORDS;
  const shared = (group: FacilitatingGroup) => groups.filter((other) => labelOf(other) === labelOf(group));
  // Two groups by one name are told apart by when and where they meet, and,
  // when that is the same too, by their course.
  const detailOf = (group: FacilitatingGroup) => {
    const own = facilitatingDetailWords(group.slot, group.room);
    const twins = shared(group);
    const sameDetail = twins.filter((other) => facilitatingDetailWords(other.slot, other.room) === own).length > 1;
    return sameDetail ? [own, group.courseTitle.trim()].filter(Boolean).join(" · ") : own;
  };
  return {
    id: FACILITATING_SECTION,
    label: FACILITATING_LABEL,
    entries: [
      ...groups.map(
        (group): NavEntry => ({
          label: labelOf(group),
          href: fillAddress(FACILITATING_ADDRESSES.group, { runId: group.runId, groupId: group.groupId }),
          rule: "facilitating",
          detail: detailOf(group),
          ...(shared(group).length > 1 ? { detailInSidebar: true } : {}),
          also: [
            fillAddress(FACILITATING_ADDRESSES.draw, { groupId: group.groupId }),
            fillAddress(FACILITATING_ADDRESSES.pairs, { groupId: group.groupId }),
          ],
        }),
      ),
      {
        label: FACILITATOR_GUIDE,
        href:
          courses.length === 1
            ? fillAddress(FACILITATING_ADDRESSES.guide, { courseId: courses[0].courseId })
            : FACILITATING_ADDRESSES.guides,
        rule: "facilitating",
        detail: titlesWords(courses.map((course) => course.courseTitle)),
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// The courses under Courses
// ---------------------------------------------------------------------------

/**
 * The addresses the courses under Courses lead to, as shapes, held to page
 * files by `tests/app-frame.test.mjs`:
 *
 *  - `overview`: a combined form's programme's Overview, which its entry
 *    opens;
 *  - `programme`: the programme's own address, under which every one of its
 *    pages sits, so the entry is lit on all of them; an intake of a
 *    per-course term opens here for an admin and its lead;
 *  - `review`: an intake's Review tab, which its entry opens for a reviewer.
 */
export const PROGRAMME_ADDRESSES = {
  overview: "/admin/admissions/forms/[roundId]/programmes/[programmeId]/overview",
  programme: "/admin/admissions/forms/[roundId]/programmes/[programmeId]",
  review: "/admin/admissions/forms/[roundId]/programmes/[programmeId]/review",
} as const;

/** "Review 3": the words beside a course with applications waiting for the reader. */
export function reviewWords(count: number): string {
  return `Review ${count}`;
}

/**
 * The entries under Courses for these terms, in the answer's order: each
 * course by its name, opening the address the answer gives, lit anywhere
 * under the programme's own address, the first of each term carrying the
 * term's heading. Each is a way into the Programmes section of the admin
 * area, and drawn by the All courses entry's own rule, so nobody that entry
 * is not drawn for is drawn these.
 */
export function programmeEntriesOf(terms: readonly MenuTerm[]): NavEntry[] {
  const termsNaming = (name: string) => terms.filter((term) => term.programmes.some((each) => each.name === name)).length;
  return terms.flatMap((term) =>
    term.programmes.map((programme, index): NavEntry => {
      const own = programmeAddressOf(programme.href);
      return {
        label: programme.name,
        href: programme.href,
        rule: "admissions",
        section: "programmes",
        nested: true,
        ...(own && own !== programme.href ? { also: [own] } : {}),
        ...(index === 0 ? { heading: term.heading } : {}),
        ...(programme.review > 0 ? { review: programme.review } : {}),
        ...(termsNaming(programme.name) > 1 ? { spoken: term.heading } : {}),
      };
    }),
  );
}

/**
 * The whole menu for one person: `APP_NAV`, with a section for each course
 * they are on now as a participant and then the Facilitating part after the
 * first group, and the courses of these terms first in Courses. With none of
 * the three, `APP_NAV` itself, so somebody who is on no course, facilitates
 * nothing and has no course listed (or whose answers have not come) is drawn
 * exactly the menu everybody starts with.
 */
export function menuFor(
  groups: readonly FacilitatingGroup[],
  terms: readonly MenuTerm[] = [],
  courses: readonly LearningCourse[] = [],
  noGroupYet: readonly FacilitatingCourse[] = [],
): NavGroup[] {
  const part = facilitatingPartOf(groups, noGroupYet);
  const learning = learningSectionsOf(courses);
  const listed = programmeEntriesOf(terms);
  const withCourses =
    listed.length === 0
      ? APP_NAV
      : APP_NAV.map((group) => (group.id === COURSES_SECTION ? { ...group, entries: [...listed, ...group.entries] } : group));
  if (!part && learning.length === 0) return withCourses;
  return [withCourses[0], ...learning, ...(part ? [part] : []), ...withCourses.slice(1)];
}

/**
 * The menu one person is shown: each entry their rule allows (`allows`, the
 * shell's predicates), and only the sections left holding one.
 */
export function shownMenu(menu: readonly NavGroup[], allows: (rule: NavRule) => boolean): NavGroup[] {
  return menu
    .map((group) => ({ ...group, entries: group.entries.filter((entry) => allows(entry.rule)) }))
    .filter((group) => group.entries.length > 0);
}

// ---------------------------------------------------------------------------
// Which section is open
// ---------------------------------------------------------------------------

/** The section an entry is drawn in, or null for the first group (or no entry). */
export function sectionHolding(groups: readonly NavGroup[], entry: NavEntry | null): string | null {
  if (!entry) return null;
  const group = groups.find((each) => each.entries.includes(entry));
  return group && group.label !== null ? group.id : null;
}

/**
 * The section that starts open: the one holding the current page. On a page
 * no section holds (Home, My courses, My work, Profile, or a page the menu
 * does not hold), a person's own work starts open: the first of a course they
 * are on as a participant, Facilitating, or Courses when it lists a course of
 * theirs. An admin's start closed there, all of them, so the longest menu is
 * at its shortest on Home. Null for none.
 */
export function sectionStartingOpen(groups: readonly NavGroup[], current: NavEntry | null, isAdmin: boolean): string | null {
  const holding = sectionHolding(groups, current);
  if (holding !== null) return holding;
  if (isAdmin) return null;
  const own = groups.find(
    (group) =>
      group.id.startsWith("course:") ||
      group.id === FACILITATING_SECTION ||
      (group.id === COURSES_SECTION && group.entries.some((entry) => entry.nested)),
  );
  return own?.id ?? null;
}

/** What started open on one page, and the section that held its current entry when it did. */
export type Opening = { path: string; holding: string | null; open: string | null };

/**
 * WHAT STARTS OPEN, KEPT FOR THE PAGE. The menu is drawn before every answer
 * it asks for has come (the groups somebody facilitates, the courses they are
 * on, the courses listed under Courses), and an answer that comes late can
 * change which section `sectionStartingOpen` would pick. Once a section is
 * open on a page it stays the one that started open while the page and the
 * section holding its current entry stay the same, so nothing closes under
 * somebody reading it. A later answer opens a section only when none was
 * open, or the one that was is no longer drawn. A new page, or a current
 * entry in another section (an answer that adds the page's own entry), is
 * worked out afresh. Hands back `previous` itself when nothing changed.
 */
export function openingOnPage(
  previous: Opening | null,
  path: string,
  groups: readonly NavGroup[],
  current: NavEntry | null,
  isAdmin: boolean,
): Opening {
  const holding = sectionHolding(groups, current);
  const fresh = sectionStartingOpen(groups, current, isAdmin);
  if (!previous || previous.path !== path || previous.holding !== holding) return { path, holding, open: fresh };
  if (previous.open === fresh) return previous;
  const stillDrawn = previous.open !== null && groups.some((group) => group.id === previous.open);
  return stillDrawn ? previous : { path, holding, open: fresh };
}

/** How many people wait to join, as a section's entries carry it: drawn on the section's heading while it is closed. */
export function sectionWaiting(group: NavGroup, joinRequests: number): number {
  return group.entries.some((entry) => entry.count === "joinRequests") ? joinRequests : 0;
}

/** The applications waiting for the reader across a section's courses: "Review N" on its heading while it is closed. */
export function sectionReview(group: NavGroup): number {
  return group.entries.reduce((sum, entry) => sum + (entry.review ?? 0), 0);
}

// ---------------------------------------------------------------------------
// The current page, in view
// ---------------------------------------------------------------------------

/** A box on the screen, as `getBoundingClientRect` gives it. */
type Box = { top: number; bottom: number };

/** What bringing the current page into view asks of a menu's list: the box it scrolls in, and its current row. */
export type ScrollingList = {
  scrollTop: number;
  getBoundingClientRect(): Box;
  querySelector(selector: string): { getBoundingClientRect(): Box; closest(selector: string): unknown } | null;
};

/**
 * THE CURRENT PAGE, IN VIEW: scroll a menu's list so its current row (the one
 * marked `aria-current="page"`) is inside the list's window, when the list is
 * taller than it. Only the list moves, never the page or the panel around it,
 * and it moves at once, never animated, so nothing slides for somebody who
 * asks for reduced motion. A row already in view moves nothing, and so does a
 * row inside a closed section (`hidden`), which has no place on the screen to
 * scroll to.
 */
export function bringCurrentIntoView(list: ScrollingList | null): void {
  const current = list?.querySelector('[aria-current="page"]');
  if (!list || !current || current.closest("[hidden]")) return;
  const row = current.getBoundingClientRect();
  if (row.bottom === row.top) return;
  const box = list.getBoundingClientRect();
  if (row.top < box.top) list.scrollTop -= box.top - row.top;
  else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
}

/**
 * The rows a menu draws, as one string: it changes whenever an answer that
 * comes after the menu is drawn adds a row or takes one away (the courses
 * under Courses, the groups somebody facilitates, the courses they are on).
 * Such an answer moves the rows under the current page.
 */
export function menuRowsKey(groups: readonly NavGroup[]): string {
  return groups.map((group) => `${group.id}:${group.entries.map((entry) => entry.href).join(",")}`).join("|");
}

/** What one copy of the menu remembers about bringing its current page into view, for the page it is on. */
export type InViewMemory = {
  path: string;
  /** The menu's rows (`menuRowsKey`) and the section that started open, when it last did. */
  rows: string;
  /** The person has used the list on this page: scrolled it, pressed or typed in it, opened or closed a section. */
  used: boolean;
};

/**
 * WHETHER TO BRING THE CURRENT PAGE INTO VIEW NOW, and what to remember.
 * It never fights the person:
 *
 *  - on arriving at a page (or opening the phone's Menu), yes;
 *  - on the same page, once the person has used the list, never again: what
 *    they scrolled to, opened or closed stands;
 *  - on the same page, untouched, only when its rows have changed since it
 *    last did (an answer that came late and completed the list); otherwise no.
 *
 * Pure: the shell keeps the memory, one for each copy of the menu, and calls
 * `bringCurrentIntoView` when this says yes.
 */
export function currentIntoView(memory: InViewMemory | null, path: string, rows: string): { bring: boolean; memory: InViewMemory } {
  if (!memory || memory.path !== path) return { bring: true, memory: { path, rows, used: false } };
  if (memory.used || memory.rows === rows) return { bring: false, memory };
  return { bring: true, memory: { ...memory, rows } };
}

/** The memory once the person has used the list on this page: it is never brought round again until the page changes. */
export function menuUsedOn(memory: InViewMemory | null, path: string): InViewMemory {
  return { path, rows: memory && memory.path === path ? memory.rows : "", used: true };
}

// ---------------------------------------------------------------------------
// The phone's bottom bar
// ---------------------------------------------------------------------------

/**
 * The words in the phone's bottom bar, left to right. Each is a short name for
 * a menu entry, found by its address, so the bar can never offer a page the
 * person's menu does not. The shell adds Menu after them, which opens the
 * whole menu, so nothing the bar leaves out is out of reach: Profile is in
 * the menu's first group.
 */
export const BOTTOM_BAR: { label: string; href: string }[] = [
  { label: "Home", href: HOME_HREF },
  { label: "Course", href: "/learn" },
];

export const BOTTOM_BAR_MENU_LABEL = "Menu";

/** A facilitator's bar: their group (or groups) and the guide, after Home and Course. */
export const BAR_GROUP_LABEL = "Group";
export const BAR_GROUPS_LABEL = "Groups";
export const BAR_GUIDE_LABEL = "Guide";

/** One word in the bar: where it goes, and the entries it is lit for. */
export type BarWord = { label: string; href: string; lights: string[] };

/**
 * The words in the phone's bottom bar for one person, left to right, before
 * Menu, which the shell always draws last.
 *
 * Everybody: `BOTTOM_BAR`'s words for the entries they have, each lit on its
 * own entry, and Course on the entries of their course sections too
 * (`learning`), which are pages of the course area it opens. A facilitator
 * (`facilitating`, the menu's Facilitating part) has two words more: Group,
 * to their group's page, lit there and on its draw and pairs pages (with two
 * groups or more, Groups, to My courses, which lists them, lit on any of
 * their groups), then Guide, to the guide's entry. A facilitator with no
 * group yet has Guide alone.
 */
export function bottomBarFor(
  entries: readonly NavEntry[],
  facilitating: NavGroup | null,
  learning: readonly NavEntry[] = [],
): BarWord[] {
  const has = (href: string) => entries.some((entry) => entry.href === href);
  const kept = BOTTOM_BAR.filter((word) => has(word.href)).map((word) => ({
    ...word,
    lights: word.href === "/learn" ? [word.href, ...learning.map((entry) => entry.href)] : [word.href],
  }));
  if (!facilitating) return kept;
  const guide = facilitating.entries[facilitating.entries.length - 1];
  const groups = facilitating.entries.slice(0, -1);
  const guideWord: BarWord = { label: BAR_GUIDE_LABEL, href: guide.href, lights: [guide.href] };
  // A facilitator with no group yet: the guide alone.
  if (groups.length === 0) return [...kept, guideWord];
  const group: BarWord =
    groups.length === 1
      ? { label: BAR_GROUP_LABEL, href: groups[0].href, lights: [groups[0].href] }
      : { label: BAR_GROUPS_LABEL, href: "/learn", lights: groups.map((entry) => entry.href) };
  return [...kept, group, guideWord];
}

// ---------------------------------------------------------------------------
// The admin area
// ---------------------------------------------------------------------------

/**
 * What the caller may reach in the admin area, resolved once by its server
 * layout.
 *
 * Five capabilities rather than one `isAdmin` boolean, because the admin area
 * has four audiences behind four gates: full admins, course permission
 * holders (`/admin/courses`), round authors or appointed reviewers
 * (`/admin/admissions`), and whoever looks after SU membership
 * (`/admin/membership`). A link a caller cannot open is a link that redirects
 * to the dashboard, so the strip has to know the same predicates the page
 * gates do.
 */
export type AdminTabAccess = {
  isAdmin: boolean;
  /** `draftCourse` or `approveCourse`: the course authoring tree. */
  canAuthorCourses: boolean;
  /** `approveCourse`: authoring an admission round. */
  canAuthorRounds: boolean;
  /** Appointed on some round. Reads its own round, writes nothing. */
  isAdmissionsReviewer: boolean;
  /** `manageMembership`: periods, tier grants and the membership console. */
  canManageMembership: boolean;
};

export type AdminPage = {
  label: string;
  href: string;
  /** Whether an address is this page or one beneath it. */
  match: (pathname: string) => boolean;
  /** Who may open it. Mirrors the page's own gate, never a looser rule. */
  visible: (access: AdminTabAccess) => boolean;
  /** The count drawn beside the label. The strip owns the numbers. */
  count?: "joinRequests" | "collaborators";
  /**
   * This page, and every page under its address, draws its own head: its own
   * name as the page's one <h1>, with the section's name as a small crumb
   * above it. The shared head (`AdminTabs`) then draws the strip and no
   * heading at all.
   *
   * Left off, the shared head draws that same shape itself, from this entry:
   * the section as the crumb and `label` as the <h1>. So every admin page
   * reads the same way whoever draws its head.
   *
   * It is a statement about EVERY page file under the address, and
   * `tests/app-frame.test.mjs` walks them both ways: a flagged page that
   * draws no head would have no <h1>, and an unflagged one that draws a head
   * would have two.
   */
  ownHead?: boolean;
  /**
   * The same statement for SOME of the pages under the address: true for an
   * address whose page draws its own head, so the shared head draws none
   * there and draws its own everywhere else. For an entry whose newer pages
   * draw a head while older pages under the same address do not (the
   * Courses list and a course's page, above the older run pages).
   * `tests/app-frame.test.mjs` walks it both ways too.
   */
  ownHeadAt?: (pathname: string) => boolean;
};

/** Whether the page at this address draws its own head: the entry's mark, for every page or for this one. */
export function drawsOwnHead(page: AdminPage | null, pathname: string): boolean {
  return page?.ownHead === true || page?.ownHeadAt?.(pathname) === true;
}

/** The Courses list and a course's own page, which draw their heads; not the older pages beneath a course. */
const isCourseListOrPage = (p: string) => /^\/admin\/courses(?:\/[^/]+)?$/.test(p);

export type AdminSection = {
  id: AdminSectionId;
  label: string;
  pages: AdminPage[];
};

const ADMIN_ONLY = (a: AdminTabAccess) => a.isAdmin;
const ADMISSIONS = (a: AdminTabAccess) => a.isAdmin || a.canAuthorRounds || a.isAdmissionsReviewer;

/** This address or one beneath it. Never a bare prefix: see Accounts below. */
const under = (href: string) => (p: string) => p === href || p.startsWith(`${href}/`);
/** The same, leaving out addresses beneath it that belong to another page. */
const underBut =
  (href: string, ...not: string[]) =>
  (p: string) =>
    under(href)(p) && !not.some((each) => under(each)(p));

const FORMS_PATH = "/admin/admissions/forms";

/** The list of application forms, and a form's editor and everything beneath it. */
const isApplicationFormsPage = (p: string) => p === FORMS_PATH || /^\/admin\/admissions\/forms\/[^/]+\/form(\/|$)/.test(p);

/** The Programmes page, and every other address under a term's form: its page, its programmes and the term's own work. */
const isProgrammesPage = (p: string) => under(PROGRAMMES_PATH)(p) || (under(FORMS_PATH)(p) && !isApplicationFormsPage(p));

/**
 * The three reports Run NAISI › Reports holds. Each kept the address it had
 * when it was a button on the Surveys page's head, so the Surveys page leaves
 * them out and Reports takes them in.
 */
const REPORT_ADDRESSES = ["/admin/surveys/term", "/admin/surveys/public-numbers", "/admin/surveys/kairos"];

/**
 * The admin area's pages, grouped as the sidebar reaches them.
 *
 * When the menu was regrouped (7 Oct 2026) no address was new and none moved:
 * the old flat strip was sorted into four sections, with two pages that used
 * to be reached from inside another page given a place of their own (the
 * application forms, and what the public /links page says). Surveys came
 * later, as a section of one page, and Reports after it, a section of one
 * page that also holds the three reports beneath Surveys' address.
 *
 * Every admin address belongs to exactly ONE page here. Where one page's
 * address sits beneath another's (the application forms beneath the older
 * rounds, the /links page beneath the short links), the outer page's matcher
 * leaves the inner one out, so the order of a section is only the order its
 * pages are drawn in.
 *
 * Every page file under `src/app/(app)/admin/` has to be matched by a page
 * here, and `tests/app-frame.test.mjs` fails one that is not: a page left out
 * of every section could only be reached by typing its address.
 */
export const ADMIN_SECTIONS: AdminSection[] = [
  {
    id: "people",
    label: "People",
    pages: [
      // This address or one beneath it, never a plain prefix:
      // "/admin/membership" starts with "/admin/members", so a prefix test
      // would light Accounts up on the membership console.
      { label: "Accounts", href: "/admin/members", match: under("/admin/members"), visible: ADMIN_ONLY, ownHead: true },
      { label: "Join requests", href: "/admin", match: (p) => p === "/admin", visible: ADMIN_ONLY, count: "joinRequests", ownHead: true },
      { label: "Collaborators", href: "/admin/collaborators", match: under("/admin/collaborators"), visible: ADMIN_ONLY, count: "collaborators", ownHead: true },
      { label: "SU membership", href: "/admin/membership", match: under("/admin/membership"), visible: (a) => a.isAdmin || a.canManageMembership, ownHead: true },
      { label: "Mailing list", href: "/admin/subscriptions", match: under("/admin/subscriptions"), visible: ADMIN_ONLY, ownHead: true },
      { label: "Flags", href: "/admin/flags", match: under("/admin/flags"), visible: ADMIN_ONLY, ownHead: true },
    ],
  },
  {
    id: "programmes",
    // "Courses", as the menu's group above All courses names it.
    label: "Courses",
    pages: [
      // Every programme a reader may open, and everything of a term's: its
      // page, its programmes' pages, and the term's own work beneath it.
      // Its tab reads "Courses": the page lists the courses and their terms.
      { label: "Courses", href: PROGRAMMES_PATH, match: isProgrammesPage, visible: ADMISSIONS, ownHead: true },
      // The list of forms and the form editor, as they were.
      { label: "Application forms", href: FORMS_PATH, match: isApplicationFormsPage, visible: ADMISSIONS, ownHead: true },
      // The requests the people running a programme decide: in the admissions
      // tree because its gate admits a programme's lead.
      { label: "Requests", href: "/admin/admissions/requests", match: under("/admin/admissions/requests"), visible: ADMISSIONS, ownHead: true },
      { label: "Older rounds", href: "/admin/admissions", match: underBut("/admin/admissions", FORMS_PATH, "/admin/admissions/requests", PROGRAMMES_PATH), visible: ADMISSIONS },
    ],
  },
  {
    id: "courses",
    label: "Courses",
    pages: [
      // "Edit courses", as the menu names it: where a course's own content is edited.
      { label: "Edit courses", href: "/admin/courses", match: under("/admin/courses"), visible: (a) => a.isAdmin || a.canAuthorCourses, ownHeadAt: isCourseListOrPage },
    ],
  },
  {
    id: "publicity",
    label: "Publicity",
    pages: [
      { label: "Short links", href: "/admin/links", match: underBut("/admin/links", "/admin/links/page-content"), visible: ADMIN_ONLY, ownHead: true },
      { label: "The /links page", href: "/admin/links/page-content", match: under("/admin/links/page-content"), visible: ADMIN_ONLY, ownHead: true },
      { label: "Source sheets", href: "/admin/sources", match: under("/admin/sources"), visible: ADMIN_ONLY, ownHead: true },
    ],
  },
  {
    id: "surveys",
    label: "Surveys",
    pages: [
      { label: "Surveys", href: "/admin/surveys", match: underBut("/admin/surveys", ...REPORT_ADDRESSES), visible: ADMIN_ONLY, ownHead: true },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    pages: [
      {
        label: "Reports",
        href: "/admin/reports",
        match: (p) => under("/admin/reports")(p) || REPORT_ADDRESSES.some((each) => under(each)(p)),
        visible: ADMIN_ONLY,
        ownHead: true,
      },
    ],
  },
  {
    id: "site",
    label: "Site settings",
    pages: [
      { label: "Site notice and scheduled jobs", href: "/admin/site-status", match: under("/admin/site-status"), visible: ADMIN_ONLY, ownHead: true },
      { label: "Email delivery", href: "/admin/deliverability", match: under("/admin/deliverability"), visible: ADMIN_ONLY, ownHead: true },
      { label: "Sign-up problems", href: "/admin/registrations", match: under("/admin/registrations"), visible: ADMIN_ONLY, ownHead: true },
      { label: "Sign-up emails", href: "/admin/email-designs", match: under("/admin/email-designs"), visible: ADMIN_ONLY, ownHead: true },
      { label: "Projects", href: "/admin/projects", match: under("/admin/projects"), visible: ADMIN_ONLY, ownHead: true },
      { label: "Task templates", href: "/admin/task-templates", match: under("/admin/task-templates"), visible: ADMIN_ONLY, ownHead: true },
      { label: "Newsletter recipients", href: "/admin/newsletter", match: under("/admin/newsletter"), visible: ADMIN_ONLY, ownHead: true },
    ],
  },
];

/** The section an address belongs to, or null outside the admin area. */
export function adminSectionFor(pathname: string): AdminSection | null {
  return ADMIN_SECTIONS.find((s) => s.pages.some((p) => p.match(pathname))) ?? null;
}

/** The page of a section an address belongs to. */
export function adminPageFor(section: AdminSection, pathname: string): AdminPage | null {
  return section.pages.find((p) => p.match(pathname)) ?? null;
}

// ---------------------------------------------------------------------------
// Where somebody is
// ---------------------------------------------------------------------------

/** This address or one beneath it. */
export function isAtOrUnder(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The entry to mark as the current page, out of the entries one person is
 * shown.
 *
 * An entry whose own address holds the page wins, the longest address first,
 * so "Edit courses" beats "All courses" on a course page for somebody shown
 * both. An entry that is the way into an admin section holds only that
 * section's addresses, so "Surveys" is not lit on the reports beneath its
 * address, which belong to Reports, and an entry marked `exact` holds its own
 * address alone, so "Join requests" (`/admin`) is not lit beneath it.
 * Failing that, the first entry that is a way into the page's admin section,
 * one of the courses under Courses only when nothing else is, so "Accounts"
 * is lit on Collaborators, "Settings" on Email delivery, "Reports" on This
 * term in numbers and "All courses" on Requests. Null when nothing the person
 * is shown leads here.
 */
export function currentEntry(entries: readonly NavEntry[], pathname: string): NavEntry | null {
  const section = adminSectionFor(pathname);
  let best: NavEntry | null = null;
  let bestLength = -1;
  for (const entry of entries) {
    // The longest of the entry's addresses that holds the page: its own, or
    // one of `also` (a group's draw and pairs pages, a course's own address).
    const held = [entry.href, ...(entry.also ?? [])].filter((href) =>
      entry.exact ? pathname === href : isAtOrUnder(pathname, href),
    );
    if (held.length === 0) continue;
    if (entry.section && section && entry.section !== section.id) continue;
    const length = Math.max(...held.map((href) => href.length));
    if (!best || length > bestLength) {
      best = entry;
      bestLength = length;
    }
  }
  if (best) return best;
  if (!section) return null;
  const ways = entries.filter((entry) => entry.section === section.id);
  return ways.find((entry) => !entry.nested) ?? ways[0] ?? null;
}

/**
 * The words in the middle of the phone's top bar: the current entry's name.
 * Home has none, because the brand beside it already says where you are.
 */
export function barTitleFor(entry: NavEntry | null): string | null {
  if (!entry || entry.href === HOME_HREF) return null;
  return entry.label;
}

/** The role under somebody's name at the foot of the menu, in words. */
export function roleInWords(role: string | null, suRecognised: boolean): string | null {
  if (role === "admin") return "Admin";
  if (role === "committee") return suRecognised ? "SU-recognised committee" : "Committee";
  if (role === "member") return "Member";
  return null;
}
