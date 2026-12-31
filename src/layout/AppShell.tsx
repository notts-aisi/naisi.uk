"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import BrandMark from "@/components/BrandMark";
import Button from "@/components/ui/Button";
import Drawer from "@/components/ui/Drawer";
import InitialsChip from "@/components/ui/InitialsChip";
import { useAuth } from "@/auth/AuthProvider";
import { exitImpersonation } from "@/auth/impersonation";
import { signOut } from "@/auth/signInWithGoogle";
import { usePendingCount } from "@/features/admin/usePendingCount";
import { useProgrammesMenu } from "@/features/applications/programmes/useProgrammesMenu";
import { useLearningMenu } from "@/features/courses/useLearningMenu";
import { useMenuAnswer } from "@/features/messages/useWritesMessages";
import PeopleSearch, { SearchButton, useSlashToSearch } from "@/features/search/PeopleSearch";
import { useSearches } from "@/features/search/useSearches";
import type { UserPermissions } from "@/lib/firestore/users";
import { mark, warn } from "@/lib/devMonitor";
import { hardNavigate } from "@/lib/navigation/hardNavigate";
import { clearSelfHealAttempt } from "@/lib/navigation/selfHealGuard";
import { InstallLink } from "@/features/pwa/InstallLink";
import { FOOTER_LINK } from "@/lib/societyFeedback/words";
import { ASK_THE_TEAM, ASK_THE_TEAM_PATH } from "@/lib/courses/teamAsk/words";
import { PROGRAMMES_PATH } from "@/lib/applications/programmes/path";
import { isEditorPagePath } from "@/lib/courses/weekEditor/pagePaths";
import { isWeekEditorPath } from "@/lib/courses/weekEditor/paths";
import {
  BOTTOM_BAR_MENU_LABEL,
  FACILITATING_SECTION,
  barTitleFor,
  bottomBarFor,
  bringCurrentIntoView,
  currentEntry,
  currentIntoView,
  menuFor,
  menuRowsKey,
  menuUsedOn,
  openingOnPage,
  reviewWords,
  roleInWords,
  sectionReview,
  sectionWaiting,
  shownMenu,
  type NavEntry,
  type NavGroup,
  type InViewMemory,
  type NavRule,
  type Opening,
} from "./appNav";
import styles from "./AppShell.module.css";

/** Banner state supplied by (app)/layout.tsx when a view-as session is live.
 *  `actorName` is who the real admin is; the target's identity is whatever
 *  `useAuth()` reports, so we only carry the actor side here. */
type Impersonation = {
  actorName: string;
  targetName: string;
  targetRole: string;
};

type Viewer = {
  role: "member" | "committee" | "admin";
  permissions: UserPermissions;
  suRecognised: boolean;
  /** Server-owned: this member reviews or decides at least one admission
   *  round. See `users.admissionsReviewer`. */
  admissionsReviewer: boolean;
  /** This person leads a programme or facilitates a group Messages can write
   *  to, as the records say (`useMenuAnswer`). Draws the entry only. */
  writesMessages: boolean;
  /** How many live groups the records name this person to facilitate
   *  (`useMenuAnswer`). Draws the Facilitating part only. */
  facilitatesGroups: number;
  /** How many courses the records say this person facilitates with no group
   *  yet (a standing, `useMenuAnswer`). Draws the Facilitating part's guide only. */
  facilitatesWithNoGroup: number;
  /** How many courses this person is on now as a participant, as their own
   *  rows say (`useLearningMenu`). Draws a section for each, only. */
  learnsCourses: number;
};

/*
  WHO IS SHOWN WHICH ENTRY. The entries themselves (their words, addresses and
  groups) are data in `appNav.ts`; each names one of the rules below.

  The rules stay in this file on purpose. They read the raw `permissions` keys
  off the live sign-in, and `tests/authority-at-use.test.mjs` registers this
  file as the one place in the frame that does: every entry they show lands on
  a layout or a route that applies the floored helper, so the worst a stale
  key does here is show a link that redirects. Moving a rule out of this file
  moves a raw read with it, and that test fails.
*/
const MEMBER_AND_UP = (v: Viewer) =>
  v.role === "member" || v.role === "committee" || v.role === "admin";
const COMMITTEE_AND_UP = (v: Viewer) => v.role === "committee" || v.role === "admin";
// The committee task board is for SU-recognised committee and admins only: it
// shows every committee task and the full member roster. Non-SU committee work
// from My Work and would only be redirected if they followed this link.
const SU_COMMITTEE_AND_UP = (v: Viewer) =>
  v.role === "admin" || (v.role === "committee" && v.suRecognised);
const ADMIN_ONLY = (v: Viewer) => v.role === "admin";
const NEWSLETTER_ACCESS = (v: Viewer) =>
  v.role === "admin" ||
  Boolean(v.permissions.draftNewsletter) ||
  Boolean(v.permissions.approveNewsletter);
// The events area is open to the whole committee, plus any member granted the
// draft or approve permission directly.
const EVENTS_ACCESS = (v: Viewer) =>
  v.role === "admin" ||
  v.role === "committee" ||
  Boolean(v.permissions.draftEvent) ||
  Boolean(v.permissions.approveEvent);
// The course tree, a section of its own: admins, and a non-admin holding
// draftCourse or approveCourse, whose grant reaches /admin/courses. Admins
// reached it through Programmes until the course pages left that section's
// strip (a course outlives its terms), so they are shown it too.
const COURSE_ADMIN_ACCESS = (v: Viewer) =>
  v.role === "admin" || Boolean(v.permissions.draftCourse) || Boolean(v.permissions.approveCourse);

// The Programmes entry. Admins always; anyone the roles route has marked as a
// reviewer or final decider on a round. The flag is a denormalisation carried
// on the user document precisely so this predicate is a field read rather than
// an `admissionRounds` query on every authed navigation, which is the shape
// that would either cost every visitor a query or, worse, silently never show
// the entry to exactly the non-admin SU reviewers it exists for.
const ADMISSIONS_ACCESS = (v: Viewer) =>
  v.role === "admin" || v.admissionsReviewer;

// SU membership, in People: /admin/membership, whose page an admin opens and so
// does a non-admin holding `manageMembership`, for whom it is the one page of
// the admin area. The page's own gate, as the admin strip draws it.
const MEMBERSHIP_ACCESS = (v: Viewer) =>
  v.role === "admin" || Boolean(v.permissions.manageMembership);

// Messages: admins, and whoever leads one of the term's programmes or
// facilitates a group the picker gives them, which the records say and the
// session does not, so the shell asks once (`useWritesMessages`). The page
// and its routes ask the records again.
const MESSAGES_ACCESS = (v: Viewer) => v.role === "admin" || v.writesMessages;

// Facilitating: anybody named as a facilitator of a live group of a live run,
// as the records say and the session does not, so the shell asks once
// (`useMenuAnswer`, the same request as Messages). From the day somebody is
// made a facilitator, before groups are published: the group page and the
// guide are theirs from then. Somebody who facilitates a course with no group
// yet is drawn the part too, which then holds the guide alone. Each page and
// route asks the records again.
const FACILITATING_ACCESS = (v: Viewer) => v.facilitatesGroups > 0 || v.facilitatesWithNoGroup > 0;

// A course somebody is on now, as a participant: their own rows say so, read
// once (`useLearningMenu`, the answer `/learn` draws from). Each course's
// pages ask the records again.
const LEARNING_ACCESS = (v: Viewer) => v.learnsCourses > 0;

/** The rule behind each name `appNav.ts` uses. Typed by `NavRule`, so an entry
 *  there cannot name a rule that is missing here. */
const RULES: Record<NavRule, (v: Viewer) => boolean> = {
  memberAndUp: MEMBER_AND_UP,
  committeeAndUp: COMMITTEE_AND_UP,
  suCommitteeAndUp: SU_COMMITTEE_AND_UP,
  adminOnly: ADMIN_ONLY,
  newsletter: NEWSLETTER_ACCESS,
  events: EVENTS_ACCESS,
  admissions: ADMISSIONS_ACCESS,
  courseAdmin: COURSE_ADMIN_ACCESS,
  membership: MEMBERSHIP_ACCESS,
  messages: MESSAGES_ACCESS,
  facilitating: FACILITATING_ACCESS,
  learning: LEARNING_ACCESS,
};

/** How one copy of the menu (the sidebar's, or the phone's) is drawn. */
type NavOpts = {
  /** Names the landmark. */
  label?: string;
  /** Tells the sidebar's section ids from the drawer's, which are on the page at once. */
  idPrefix: string;
  onLinkClick?: () => void;
  /** Draw an entry's line under its name: the phone's Menu does. */
  details?: boolean;
  isOpen: (section: string) => boolean;
  onToggle: (section: string) => void;
  /** The list, for bringing its current page into view. */
  navRef?: Ref<HTMLElement>;
  /** The person used the list (scrolled it, pressed or typed in it): it is no longer brought round to the current page. */
  onUse?: () => void;
};

const NAV_DRAWER_ID = "app-nav-drawer";

/** The phone's Menu's Close button, to a screen reader. */
const CLOSE_MENU = "Close the menu";

/** Routes whose <main> opts into the wider 100rem cap (`.mainWide`).
 *  The shell cap stays narrow by default and a
 *  page only joins this list once it owns its own horizontal overflow
 *  (`overflow-x: auto` + a `min-width: 0` chain down to the wide element).
 *  Predicates rather than a plain string set because the allocation board is
 *  per-run: the ids are opaque Firestore doc ids, so those two segments are
 *  matched as `[^/]+` (ids are URL-encoded, so they never contain a slash) and
 *  the pattern is anchored at both ends — a deeper sub-route under
 *  .../allocation would NOT get the wide cap. */
const WIDE_ROUTES: ((pathname: string) => boolean)[] = [
  (pathname) => pathname === "/committee/tasks",
  (pathname) =>
    /^\/admin\/courses\/[^/]+\/runs\/[^/]+\/allocation$/.test(pathname),
  // The application form's own pages: the list of forms, a term's
  // programmes, the form editor and each programme's pages. They are drawn
  // for a wider page than the default cap gives, and each stays inside
  // whatever width it is handed, so nothing under here scrolls sideways.
  (pathname) => pathname.startsWith("/admin/admissions/forms"),
  // The Programmes page: its cards sit two to a row, each inside its width.
  (pathname) => pathname === PROGRAMMES_PATH,
  // A member's week: in sections, its sections down the left, one in the
  // middle and the session card on the right, each column inside its width
  // and every table scrolling inside its own box. A week drawn otherwise
  // keeps its own narrower measure.
  (pathname) => /^\/learn\/[^/]+\/weeks\/[^/]+$/.test(pathname),
];

function isWideRoute(pathname: string): boolean {
  return WIDE_ROUTES.some((matches) => matches(pathname));
}

/** Routes whose page draws its own frame: no sidebar, no top strip, no bottom
 *  bar and no phone menu are drawn round it, only the page (and the view-as
 *  banner, which a page of its own never removes). Each entry says why its
 *  page needs the whole window. Anchored at both ends, as above: a deeper
 *  sub-route does NOT lose the frame. */
const OWN_FRAME_ROUTES: ((pathname: string) => boolean)[] = [
  // The week editor: a page of its own with its own top bar (the way back to
  // the Weeks tab, the week, Save), its own rail of what is in the week and a
  // panel beside the week, which together take the whole window. Its gate is
  // its own tree's (`src/app/(app)/edit/[runId]/weeks/[weekId]/layout.tsx`).
  (pathname) => isWeekEditorPath(pathname),
  // The editor's pages that are not a week (a course's Start here and Glossary, its details): the same kind of page
  // of its own, its top bar the way back to the Weeks tab, the page's name and Save, the page under it. Each tree
  // asks its own gate (`src/app/(app)/edit/[runId]/pages/[page]/layout.tsx` and its siblings).
  (pathname) => isEditorPagePath(pathname),
];

function drawsOwnFrame(pathname: string): boolean {
  return OWN_FRAME_ROUTES.some((matches) => matches(pathname));
}

export default function AppShell({
  children,
  impersonation,
}: {
  children: React.ReactNode;
  impersonation?: Impersonation | null;
}) {
  const pathname = usePathname();
  const { user, role, permissions, suRecognised, admissionsReviewer, loading } = useAuth();
  const pendingCount = usePendingCount();
  const { writes: writesMessages, facilitating, noGroupYet } = useMenuAnswer();
  // The programmes under Programmes, term by term: asked once, and only for
  // somebody the Programmes entry is drawn for (see ADMISSIONS_ACCESS), so
  // nobody else costs the database anything. Until it answers, none.
  const programmeTerms = useProgrammesMenu(role === "admin" || admissionsReviewer);
  // The courses this person is on now as a participant, each a section of
  // its own: asked once, from the answer `/learn` draws from. Until it
  // answers, none.
  const learningCourses = useLearningMenu();
  // Search for a person or a group: drawn only for somebody its route answers,
  // and asked about only for somebody who could run something. Its label
  // promises programmes only to somebody a query can find one for.
  const { searches, programmes: findsProgrammes } = useSearches(writesMessages || admissionsReviewer);
  const [searchOpen, setSearchOpen] = useState(false);
  // Never on a page that draws its own frame: the search is drawn only inside the site's frame, so a "/" there
  // would open it unseen, and it would pop up on the next framed page.
  useSlashToSearch(searches && !searchOpen && !loading && !drawsOwnFrame(pathname), () => setSearchOpen(true));
  const [exiting, setExiting] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Fade the main content in once when we arrive from the sign-in flow.
  // Flag is set by login/register before router.push and consumed here.
  //
  // We start the content opacity-0 *immediately* on mount, but DELAY
  // the actual fade-in animation by ~280ms. That gives Firestore
  // onSnapshot listeners + initial role/permissions loads time to land
  // their first emit, so the content the user sees fade in is stable
  // rather than jittering as data populates mid-animation.
  const [enteringFromSignin, setEnteringFromSignin] = useState(false);
  useEffect(() => {
    try {
      // Reaching the app shell is proof any self-heal worked, so release the
      // one-shot reload guard — otherwise the next legitimate self-heal within
      // the window would be suppressed.
      clearSelfHealAttempt();
      if (sessionStorage.getItem("naisi:from-signin") === "1") {
        sessionStorage.removeItem("naisi:from-signin");
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setEnteringFromSignin(true);
        // CSS handles the 280ms delay + 620ms animation; remove the
        // class once it's done so subsequent navigations don't pay
        // the cost.
        const t = setTimeout(() => setEnteringFromSignin(false), 280 + 620 + 80);
        return () => clearTimeout(t);
      }
    } catch {
      // sessionStorage unavailable (e.g. private mode iframe) — skip the fade
    }
  }, []);

  // Desktop sidebar collapse. Persisted to localStorage (kept out of cookies
  // to sidestep PECR's preference-cookie gray area). Default open; reloads
  // with a saved-collapsed state will briefly show the sidebar before sliding
  // it out — acceptable since the authed area isn't reload-heavy.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  useEffect(() => {
    try {
      const stored = localStorage.getItem("naisi.sidebar.collapsed");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (stored === "true") setSidebarCollapsed(true);
    } catch {
      // localStorage unavailable (private mode etc.) — keep default
    }
  }, []);
  function toggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("naisi.sidebar.collapsed", String(next));
      } catch {
        // Persistence best-effort; UI state still toggles
      }
      return next;
    });
  }

  // [monitor] Track AppShell lifecycle. The "stays-on-/login" symptom can
  // show up here as either (a) AppShell mounts on the destination but
  // loading never flips to false, or (b) AppShell never mounts at all
  // because the server-side layout redirected back to /login. Both are
  // distinguishable from these logs combined with the login page's own.
  const prevPathname = useRef(pathname);
  const prevLoading = useRef(loading);
  useEffect(() => {
    mark("[shell] mount/render", { pathname, loading, role });
  }, [pathname, loading, role]);

  useEffect(() => {
    if (prevPathname.current !== pathname) {
      mark(`[shell] pathname ${prevPathname.current} → ${pathname}`);
      prevPathname.current = pathname;
    }
  }, [pathname]);

  useEffect(() => {
    if (prevLoading.current !== loading) {
      mark(`[shell] loading ${prevLoading.current} → ${loading}`);
      prevLoading.current = loading;
    }
  }, [loading]);

  // Watchdog: if the skeleton sits up for >5s on this pathname, something
  // upstream (AuthProvider failsafe, Firestore snapshot) is wedged.
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => {
      warn("[shell] still loading after 5s", { pathname, hasUser: !!user, role });
    }, 5000);
    return () => clearTimeout(t);
  }, [loading, pathname, user, role]);

  // Close the mobile drawer whenever the route changes. Catches back-button
  // navigations and any other path change not initiated by a drawer link tap
  // (links also call setDrawerOpen(false) on click, this is the safety net).
  // The set-state-in-effect rule doesn't apply cleanly here — we're reacting
  // to an external router state change but pathname doesn't expose a
  // subscribe API the way useSyncExternalStore expects.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDrawerOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  async function handleExitImpersonation() {
    setExiting(true);
    try {
      await exitImpersonation();
      // No setExiting(false) on success — full-page nav to /login.
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : "Exit failed");
      setExiting(false);
    }
  }

  const viewer: Viewer | null =
    role === "admin" || role === "committee" || role === "member"
      ? {
          role,
          permissions,
          suRecognised,
          admissionsReviewer,
          writesMessages,
          facilitatesGroups: facilitating.length,
          facilitatesWithNoGroup: noGroupYet.length,
          learnsCourses: learningCourses.length,
        }
      : null;
  // The menu: `APP_NAV`, with a section for each course this person is on
  // now, the Facilitating part when the records name them on a live group,
  // and the courses under Courses when the server lists some for them, each
  // entry filtered by its rule and each section left with none dropped.
  const visibleGroups = viewer ? shownMenu(menuFor(facilitating, programmeTerms, learningCourses, noGroupYet), (rule) => RULES[rule](viewer)) : [];
  const visibleEntries = visibleGroups.flatMap((g) => g.entries);
  // The one entry marked as the current page, in the sidebar, the drawer and
  // the bottom bar alike. See `currentEntry` for how an admin page finds the
  // entry that is the way into its section.
  const current = currentEntry(visibleEntries, pathname);
  // The phone's bottom bar: its words, for the entries this person has, and a
  // facilitator's own shape, drawn only from the answer (`bottomBarFor`).
  const facilitatingPart = visibleGroups.find((g) => g.id === FACILITATING_SECTION) ?? null;
  const learningEntries = visibleGroups.filter((g) => g.id.startsWith("course:")).flatMap((g) => g.entries);
  const barWords = bottomBarFor(visibleEntries, facilitatingPart, learningEntries);

  // WHICH SECTIONS ARE OPEN. Worked out from the page each time and never
  // stored: the section holding the current page starts open, and on a page
  // no section holds a person's own work does (`sectionStartingOpen`). Once
  // the menu is drawn on a page, an answer that comes late does not close the
  // section that started open (`openingOnPage`), unless the current page's own
  // section changes. What somebody opens or closes holds for this page only,
  // so each choice is kept with the address it was made on and reads as
  // nothing elsewhere. On a laptop several may be open; on a phone one, so
  // opening a section closes the other.
  const [opening, setOpening] = useState<Opening | null>(null);
  const nextOpening = openingOnPage(opening, pathname, visibleGroups, current, role === "admin");
  // Kept from one render to the next as React keeps what a render learned:
  // set while rendering, only when it changed, so it settles at once.
  if (nextOpening !== opening) setOpening(nextOpening);
  const startsOpen = nextOpening.open;
  const [sidebarChoices, setSidebarChoices] = useState<{ path: string; open: Record<string, boolean> }>({ path: "", open: {} });
  const sidebarOwn = sidebarChoices.path === pathname ? sidebarChoices.open : {};
  const sidebarSectionOpen = (id: string) => sidebarOwn[id] ?? id === startsOpen;
  const toggleSidebarSection = (id: string) =>
    setSidebarChoices({ path: pathname, open: { ...sidebarOwn, [id]: !sidebarSectionOpen(id) } });
  const [drawerChoice, setDrawerChoice] = useState<{ path: string; open: string | null } | null>(null);
  const drawerSection = drawerChoice !== null && drawerChoice.path === pathname ? drawerChoice.open : startsOpen;
  const toggleDrawerSection = (id: string) => setDrawerChoice({ path: pathname, open: drawerSection === id ? null : id });

  // The current page is always in view: if a list is taller than its window,
  // it scrolls to that page by itself on arriving at a page and when the
  // phone's Menu opens, and again while nobody has touched the list when an
  // answer that came after the menu was drawn completes it (the courses under
  // Courses arrive after All courses is drawn, and push it down). Once the
  // person has scrolled the list, pressed or typed in it, or opened or closed
  // a section, it is theirs until the page changes (`currentIntoView`). Each
  // copy of the menu keeps its own memory.
  const sidebarNav = useRef<HTMLElement | null>(null);
  const drawerNav = useRef<HTMLElement | null>(null);
  const sidebarInView = useRef<InViewMemory | null>(null);
  const drawerInView = useRef<InViewMemory | null>(null);
  const inViewRows = `${menuRowsKey(visibleGroups)}#${startsOpen ?? ""}`;
  useEffect(() => {
    const step = currentIntoView(sidebarInView.current, pathname, inViewRows);
    sidebarInView.current = step.memory;
    if (step.bring) bringCurrentIntoView(sidebarNav.current);
  }, [pathname, inViewRows]);
  useEffect(() => {
    // Each opening of the phone's Menu is an arrival: what was done in it last time is forgotten when it closes.
    if (!drawerOpen) {
      drawerInView.current = null;
      return;
    }
    const step = currentIntoView(drawerInView.current, pathname, inViewRows);
    drawerInView.current = step.memory;
    if (step.bring) bringCurrentIntoView(drawerNav.current);
  }, [drawerOpen, pathname, inViewRows]);
  const sidebarUsed = () => {
    sidebarInView.current = menuUsedOn(sidebarInView.current, pathname);
  };
  const drawerUsed = () => {
    drawerInView.current = menuUsedOn(drawerInView.current, pathname);
  };
  // Menu carries the line when the page somebody is on is one the bar has no
  // word for, so the bar always says where they are.
  const menuHoldsPage = current !== null && !barWords.some((word) => word.lights.includes(current.href));
  const barTitle = barTitleFor(current);

  const displayName = user?.displayName ?? user?.email ?? "Signed in";
  const roleWords = roleInWords(role, suRecognised);
  const initials = <InitialsChip name={displayName} uid={user?.uid ?? displayName} size="lg" />;

  // Slide the entire app shell off to the right when signing out, in
  // mirror of the sign-in slide-left. The public homepage then fades in
  // from the left thanks to the sessionStorage flag set just before
  // signOut. Sequence: flag → close drawer (if open) → slide → signOut → push.
  //
  // The mobile drawer portals to <body>, so it isn't a descendant of
  // our slide wrapper — if it's still open when the slide starts, the
  // shell slides off but the drawer stays put, "depopulating" the rest
  // of the UI. Close the drawer first and let its own close animation
  // play before the wrapper slides.
  const [signoutExiting, setSignoutExiting] = useState(false);
  const SIGNOUT_SLIDE_MS = 530;
  /** Drawer panel transition is 900ms (Drawer.module.css). Wait that
   *  long on signout from the mobile drawer so the close fully lands
   *  before the shell starts sliding right. */
  const DRAWER_CLOSE_MS = 900;
  async function handleSignOut() {
    try {
      sessionStorage.setItem("naisi:from-signout", "1");
    } catch {
      /* sessionStorage may be unavailable — public layout falls back to no fade */
    }
    if (drawerOpen) {
      setDrawerOpen(false);
      await new Promise((r) => setTimeout(r, DRAWER_CLOSE_MS));
    }
    setSignoutExiting(true);
    await new Promise((r) => setTimeout(r, SIGNOUT_SLIDE_MS));
    await signOut();
    // Hard nav: the session cookie is now cleared, but this document still
    // holds authed RSC payloads in the segment cache and an authed tree in the
    // bfcache. A soft push would leave both reachable. The slide-out has
    // already finished, and "naisi:from-signout" is sessionStorage, so the
    // public layout's fade still fires. See lib/navigation/hardNavigate.ts.
    hardNavigate("/");
  }

  // Shared nav body: rendered both inside the desktop sidebar and inside
  // the phone's Menu drawer so the role-conditional rules and the count
  // stay single-sourced.
  //
  // `label` names the landmark. The sidebar's is "Main". The drawer's has
  // none: it sits inside a dialog that is already named, beside the bottom
  // bar, which is the "Main" navigation on a narrow screen.
  // `details` draws an entry's line under its name (the Facilitating part's
  // "Wednesdays 3pm · Portland A21"): in the phone's Menu, and in the sidebar
  // only for two groups that share a name (`detailInSidebar`).
  const renderEntry = (entry: NavEntry, opts: NavOpts): ReactNode => {
    const active = entry === current;
    const count = entry.count === "joinRequests" ? pendingCount : 0;
    return (
      <Fragment key={entry.href}>
        {/* A term's heading, above the first of its courses under Courses. */}
        {entry.heading && (
          <div className={`meta ${styles.navTermLabel}`}>{entry.heading}</div>
        )}
        <Link
          href={entry.href}
          className={`${styles.navLink} ${entry.nested ? styles.navNested : ""} ${active ? styles.active : ""}`}
          aria-current={active ? "page" : undefined}
          onClick={opts.onLinkClick}
        >
          {/* The name first, then the count. Each name carries its width at the current page's weight
              (`.navNameWidth`), hidden from sight and from a screen reader, so it breaks the same way
              whether or not it is the current page. */}
          {(opts.details || entry.detailInSidebar) && entry.detail ? (
            <span className={styles.navText}>
              <span>
                {entry.label}
                <span className={styles.navNameWidth} aria-hidden="true">
                  {entry.label}
                </span>
              </span>
              <span className={styles.navDetail}>{entry.detail}</span>
            </span>
          ) : (
            <span>
              {entry.label}
              {entry.spoken && <span className={styles.srOnly}>, {entry.spoken}</span>}
              <span className={styles.navNameWidth} aria-hidden="true">
                {entry.label}
              </span>
            </span>
          )}
          {count > 0 && (
            <span
              className={styles.navBadge}
              aria-label={`${count} waiting to join`}
            >
              {count}
            </span>
          )}
          {entry.review !== undefined && entry.review > 0 && (
            <span className={styles.navReview}>{reviewWords(entry.review)}</span>
          )}
        </Link>
      </Fragment>
    );
  };

  // A section: its heading, a button that opens and closes it, and its
  // entries beneath. The heading keeps focus when it closes the section, so
  // focus is never lost. Closed, the heading still shows the section's count
  // (the people waiting to join, the applications waiting for this reader),
  // and its entries are hidden, out of the tab order and out of what a
  // screen reader reads.
  const renderSection = (group: NavGroup, index: number, opts: NavOpts): ReactNode => {
    const open = opts.isOpen(group.id);
    const panelId = `${opts.idPrefix}-section-${index}`;
    const waiting = open ? 0 : sectionWaiting(group, pendingCount);
    const review = open ? 0 : sectionReview(group);
    return (
      <div key={group.id} className={styles.navSection}>
        <button
          type="button"
          className={styles.sectionHead}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => opts.onToggle(group.id)}
        >
          <span className={`meta ${styles.sectionLabel}`}>{group.label}</span>
          <span className={styles.sectionEnd}>
            {waiting > 0 && (
              <>
                <span className={styles.navBadge} aria-hidden>
                  {waiting}
                </span>
                <span className={styles.srOnly}>, {waiting} waiting to join</span>
              </>
            )}
            {review > 0 && <span className={styles.navReview}>{reviewWords(review)}</span>}
            <svg className={styles.sectionChevron} viewBox="0 0 12 8" aria-hidden="true" focusable="false">
              <path
                d="M1 1.5L6 6.5L11 1.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </button>
        <div id={panelId} className={styles.sectionBody} hidden={!open}>
          {group.entries.map((entry) => renderEntry(entry, opts))}
        </div>
      </div>
    );
  };

  const renderNav = (opts: NavOpts): ReactNode => (
    <nav
      className={styles.nav}
      aria-label={opts.label}
      ref={opts.navRef}
      onWheel={opts.onUse}
      onTouchStart={opts.onUse}
      onPointerDown={opts.onUse}
      onKeyDown={opts.onUse}
    >
      {visibleGroups.map((group, gi) =>
        group.label === null ? (
          <div key={group.id} className={styles.navGroup}>
            {group.entries.map((entry) => renderEntry(entry, opts))}
          </div>
        ) : (
          renderSection(group, gi, opts)
        ),
      )}
    </nav>
  );

  // The foot of the menu: who is signed in, and the way out. The initials are
  // decoration (the chip hides itself from screen readers), so the name is
  // always written beside them.
  const renderFoot = (): ReactNode => (
    <div className={styles.foot}>
      <div className={styles.userBlock}>
        {initials}
        <div className={styles.userText}>
          <div className={styles.userName}>{displayName}</div>
          {roleWords && <div className={styles.userRole}>{roleWords}</div>}
        </div>
      </div>
      <button type="button" className={styles.signOut} onClick={handleSignOut}>
        Sign out
      </button>
    </div>
  );

  const impersonationBanner = impersonation && (
    <div
      className={styles.impersonationBanner}
      role="status"
      aria-live="polite"
    >
      <span className={styles.impersonationText}>
        <strong>Viewing as {impersonation.targetName}</strong>{" "}
        <span className={styles.impersonationRole}>
          ({impersonation.targetRole})
        </span>
        <span className={styles.impersonationWarn}>
          {": "}any actions you take will be recorded as this member.
        </span>
      </span>
      <button
        type="button"
        onClick={handleExitImpersonation}
        disabled={exiting}
        className={styles.impersonationExit}
      >
        {exiting ? "Exiting…" : "Exit view-as"}
      </button>
    </div>
  );

  // A page that draws its own frame (`OWN_FRAME_ROUTES`): the page alone,
  // under the view-as banner when a session is live, and while the sign-in
  // loads the same waiting line with no menu round it.
  if (drawsOwnFrame(pathname)) {
    return (
      <div className={styles.ownFrame}>
        {impersonationBanner}
        {loading ? (
          <div className={styles.loadingPane} role="status" aria-live="polite">
            <span className={styles.spinner} aria-hidden />
            <span className={styles.loadingText}>Loading your workspace…</span>
            <StuckLoadingEscape />
          </div>
        ) : (
          children
        )}
      </div>
    );
  }

  // Gate the entire authed UI on auth+role+permissions being ready.
  // (StuckLoadingEscape is defined below, outside this component.) Otherwise
  // on a fresh navigation the server-rendered HTML (which has full auth context
  // via getCurrentUser in the layout) hydrates against a client AuthProvider
  // that starts with {loading: true}, causing children to briefly render with
  // stale/empty permissions. Flash shows up as nav items popping in, or
  // permission-gated content appearing and disappearing.
  if (loading) {
    return (
      <div className={styles.frame}>
        <div className={styles.topStrip} aria-hidden>
          <div className={styles.topStripBrand}>
            <BrandMark size={26} className={styles.barMark} />
          </div>
        </div>
        <div className={styles.shell}>
          <aside className={styles.sidebar} aria-label="Primary">
            <div className={styles.brandRow}>
              <div className={styles.brandLink}>
                <BrandMark size={28} className={styles.sidebarMark} />
              </div>
            </div>
            <nav className={styles.nav} aria-hidden>
              {[...Array(4)].map((_, i) => (
                <div key={i} className={styles.navSkeleton} />
              ))}
            </nav>
          </aside>
          <main
            className={`${styles.main} ${isWideRoute(pathname) ? styles.mainWide : ""}`}
          >
            <div className={styles.loadingPane} role="status" aria-live="polite">
              <span className={styles.spinner} aria-hidden />
              <span className={styles.loadingText}>Loading your workspace…</span>
              <StuckLoadingEscape />
            </div>
          </main>
        </div>
        {/* The bar's ground with no words on it yet, so the page does not
            jump when they arrive. Who is shown which word is not known until
            the sign-in has loaded. */}
        <div className={styles.bottomBar} aria-hidden />
      </div>
    );
  }

  return (
    <div className={styles.frame}>
      {/*
        The part that slides away on sign-out. The bottom bar is deliberately
        NOT inside it: a transform on an ancestor turns `position: fixed` into
        "fixed to that ancestor", so the bar would jump to the foot of the page
        for the length of the slide. It sits beside this wrapper and leaves
        with a class of its own.
      */}
      <div className={signoutExiting ? styles.shellExitingRight : undefined}>
        <div className={styles.topStrip}>
          <Link href="/" className={styles.topStripBrand} aria-label="NAISI home">
            <BrandMark size={26} className={styles.barMark} />
          </Link>
          {/* The current menu entry's name. Home has none: the brand beside it
              already says where you are. */}
          {barTitle && <div className={styles.topStripTitle}>{barTitle}</div>}
          <div className={styles.topStripEnd}>
            {/*
              Reload, shown ONLY in an installed app. A standalone window has no
              URL bar and no reload button, so when a page half-renders or goes
              stale the user's only option is force-quitting. Android keeps
              pull-to-refresh (which is why no overscroll-behavior rule was
              added), but iOS standalone has no refresh gesture at all.

              Always in the DOM and hidden by CSS keyed on the attribute
              StandaloneFlag stamps before first paint, rather than rendered
              behind useIsStandalone: the hook is false on the first client
              render, so a JS-gated button would pop into the strip after
              hydration and shove the initials sideways.
            */}
            <button
              type="button"
              className={styles.standaloneReload}
              aria-label="Reload this page"
              onClick={() => window.location.reload()}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false">
                <path
                  d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            {initials}
          </div>
        </div>
        <div
          className={styles.shell}
          data-sidebar={sidebarCollapsed ? "collapsed" : "open"}
        >
          <aside
            id="app-sidebar"
            className={styles.sidebar}
            aria-label="Primary"
            aria-hidden={sidebarCollapsed || undefined}
            inert={sidebarCollapsed}
          >
            <div className={styles.brandRow}>
              <Link href="/" className={styles.brandLink} aria-label="NAISI home">
                <BrandMark size={28} className={styles.sidebarMark} />
              </Link>
              <button
                type="button"
                className={styles.sidebarHamburger}
                onClick={toggleSidebar}
                aria-label="Collapse sidebar"
                aria-expanded={!sidebarCollapsed}
                aria-controls="app-sidebar"
              >
                <span className={styles.menuIcon} aria-hidden>
                  <span />
                  <span />
                  <span />
                </span>
              </button>
            </div>
            {searches && <SearchButton programmes={findsProgrammes} onOpen={() => setSearchOpen(true)} />}
            {renderNav({
              label: "Main",
              idPrefix: "sidebar",
              isOpen: sidebarSectionOpen,
              onToggle: (id) => {
                sidebarUsed();
                toggleSidebarSection(id);
              },
              navRef: sidebarNav,
              onUse: sidebarUsed,
            })}
            {renderFoot()}
          </aside>
          <main
            className={`${styles.main} ${isWideRoute(pathname) ? styles.mainWide : ""} ${enteringFromSignin ? styles.entering : ""}`}
          >
            {impersonationBanner}
            {children}
            {/* The foot of every signed-in page: Ask the team, where a member
                sends the people running NAISI a message and reads the reply,
                then anonymous feedback, which any member can send
                (docs/surveys.md). Two plain links that share nothing: no
                read, no count, nothing about whether anybody has sent any. */}
            <footer className={styles.appFooter}>
              <Link href={ASK_THE_TEAM_PATH} className={styles.appFooterLink}>
                {ASK_THE_TEAM}
              </Link>
              <Link href="/anonymous-feedback" className={styles.appFooterLink}>
                {FOOTER_LINK}
              </Link>
            </footer>
          </main>
        </div>
        {/* Always rendered so the slide-in/out transition has an interpolation
            source. CSS hides the container (transform off-screen right) unless
            its sibling .shell is in the collapsed state. `inert` mirrors the
            visual hidden state so keyboard / screen readers can't reach the
            off-screen brand link or hamburger. */}
        <div
          className={styles.floatingControls}
          aria-hidden={!sidebarCollapsed || undefined}
          inert={!sidebarCollapsed}
        >
          <Link
            href="/"
            aria-label="NAISI home"
            className={styles.floatingBrandLink}
          >
            <BrandMark size={24} />
          </Link>
          <button
            type="button"
            className={styles.floatingHamburger}
            onClick={toggleSidebar}
            aria-label="Open sidebar"
            aria-expanded={!sidebarCollapsed}
            aria-controls="app-sidebar"
          >
            <span className={styles.menuIcon} aria-hidden>
              <span />
              <span />
              <span />
            </span>
          </button>
        </div>
        <Drawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          id={NAV_DRAWER_ID}
          ariaLabel="App navigation"
          closeAboveRem={60}
          flush
        >
          {(dismiss) => (
            <div className={styles.drawerBody}>
              {/* The brand, and Close. Close unwinds the history entry the
                  drawer pushed, as Escape, the scrim and Back do. */}
              <div className={styles.drawerHead}>
                <BrandMark size={28} className={styles.sidebarMark} />
                <button type="button" className={styles.drawerClose} onClick={dismiss} aria-label={CLOSE_MENU}>
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                    <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
              {searches && (
                <SearchButton
                  programmes={findsProgrammes}
                  onOpen={() => {
                    setDrawerOpen(false);
                    setSearchOpen(true);
                  }}
                />
              )}
              {/* Only the list scrolls, if it must: the brand and Close above
                  it and the name and Sign out below it stay on the screen. */}
              {renderNav({
                idPrefix: "drawer",
                onLinkClick: () => setDrawerOpen(false),
                details: true,
                isOpen: (id) => id === drawerSection,
                onToggle: (id) => {
                  drawerUsed();
                  toggleDrawerSection(id);
                },
                navRef: drawerNav,
                onUse: drawerUsed,
              })}
              {/* Quiet, permanent install route. Renders nothing when installed,
                  on desktop, or on Android before Chrome offers its prompt. */}
              <InstallLink />
              {renderFoot()}
            </div>
          )}
        </Drawer>
        {searches && <PeopleSearch open={searchOpen} programmes={findsProgrammes} onClose={() => setSearchOpen(false)} />}
      </div>
      {/*
        The phone's bottom bar, shown wherever the sidebar is hidden. A few of
        the person's own entries by a short name, then Menu, which opens the
        drawer above with every entry they have. Written from a list
        (`BOTTOM_BAR` in appNav.ts), so another word is one line there; a
        facilitator's own words come from `bottomBarFor` beside it.
      */}
      <nav
        className={`${styles.bottomBar} ${signoutExiting ? styles.bottomBarExiting : ""}`}
        aria-label="Main"
      >
        {barWords.map((word) => {
          const active = current !== null && word.lights.includes(current.href);
          return (
            <Link
              key={word.label}
              href={word.href}
              className={`${styles.barItem} ${active ? styles.barItemCurrent : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <span className={styles.barLine} aria-hidden />
              <span>{word.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={`${styles.barItem} ${menuHoldsPage ? styles.barItemCurrent : ""}`}
          aria-haspopup="dialog"
          aria-expanded={drawerOpen}
          aria-controls={NAV_DRAWER_ID}
          onClick={() => {
            // The menu opens on the section holding the page, whatever was
            // opened the last time it was up.
            setDrawerChoice(null);
            setDrawerOpen(true);
          }}
        >
          <span className={styles.barLine} aria-hidden />
          <span>{BOTTOM_BAR_MENU_LABEL}</span>
          {/* The count of people waiting to join rides on Menu while the
              drawer is closed, so an admin still sees there is something to
              attend to without opening it. */}
          {pendingCount > 0 && (
            <span
              className={styles.barBadge}
              aria-label={`${pendingCount} waiting to join`}
            >
              {pendingCount}
            </span>
          )}
        </button>
      </nav>
    </div>
  );
}

/** How long the shell may sit loading before we offer a way out. */
const STUCK_LOADING_MS = 10_000;

/**
 * Visible escape hatch for a wedged shell.
 *
 * There is already a `warn("[shell] still loading after 5s")` watchdog, but it
 * only reaches the console, which nobody stuck on a spinner is reading. The
 * paths that can wedge here are real and documented elsewhere in the codebase:
 * AuthProvider's onAuthStateChanged failing to fire against a jammed
 * IndexedDB, the user-doc snapshot never arriving, or a session cookie whose
 * Firebase Auth half is missing.
 *
 * This matters much more once the site is installed to a home screen. In a
 * browser tab a wedged page still has a URL bar and a reload button; in a
 * standalone window it has neither, so without something on screen the only
 * way out is force-quitting the app.
 *
 * Deliberately its own component rather than state on AppShell: it mounts only
 * while the loading pane is rendered, so the timer state is discarded when
 * loading resolves and there is no reset to forget. Sign out here skips
 * AppShell's exit choreography, because the shell it would animate is the
 * thing that is broken.
 */
function StuckLoadingEscape() {
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setStuck(true), STUCK_LOADING_MS);
    return () => clearTimeout(t);
  }, []);

  if (!stuck) return null;

  return (
    <div className={styles.stuckLoading}>
      <p className={styles.stuckLoadingText}>
        This is taking longer than it should. Reloading usually clears it.
      </p>
      <div className={styles.stuckLoadingActions}>
        <Button onClick={() => window.location.reload()}>Reload</Button>
        <Button
          variant="ghost"
          onClick={async () => {
            // Best effort: if signOut throws (the wedge may be auth itself),
            // still get the user off this screen.
            try {
              await signOut();
            } catch {
              // Intentionally ignored.
            }
            hardNavigate("/");
          }}
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}
