/**
 * The tabs across one programme's pages, as a list: which are drawn for
 * whom. Pure, so a test can hold it, and the one place a tab is added.
 *
 * For an admin and the programme's lead (`groupsOpen`) every tab the
 * programme has; for a reviewer, Applications alone. AN INTAKE OF A
 * PER-COURSE TERM (`intakeReview`) draws "Review" in the place of
 * Applications, which has nothing to show for an intake, and its reviewer is
 * shown Review alone. A combined form's list is the same as ever.
 *
 * AN INTAKE'S OWN BAR (`intakeTabs`) is drawn in its place for an intake of
 * a per-course term: Home first, then a tab only once its page opens for an
 * intake (`INTAKE_HUB_PAGES`) and it has something in it. Its Review, Ready
 * to send, Offers and Application form pages are one tab there,
 * Applications (`APPLICATIONS_PAGES`).
 */
import { INTAKE_HUB_PAGES } from "@/lib/applications/intakes/hubPages";

export type Tab = {
  /** The route segment under the programme. */
  segment:
    | "home"
    | "overview"
    | "applications"
    | "review"
    | "ready"
    | "offers"
    | "form"
    | "people"
    | "groups"
    | "teams"
    | "weeks"
    | "attendance"
    | "sessions"
    | "coursework"
    | "messages"
    | "surveys"
    | "feedback"
    | "setup"
    | "settings";
  label: string;
  count?: number | null;
};

export type TabInput = {
  applications: number;
  people?: number | null;
  groups: number | null;
  canEdit: boolean;
  groupsOpen: boolean;
  teams?: { count: number | null } | null;
  weeks?: number | null;
  intakeForm?: boolean;
  intakeReview?: boolean;
};

export function programmeTabs(input: TabInput): Tab[] {
  const { applications, people = null, groups, canEdit, groupsOpen, teams = null, weeks = null, intakeForm = false, intakeReview = false } = input;
  const applicationsTab: Tab = { segment: "applications", label: "Applications", count: applications };
  const reviewTab: Tab = { segment: "review", label: "Review" };
  const readyTab: Tab = { segment: "ready", label: "Ready to send" };
  const tabs: Tab[] = groupsOpen
    ? [
        { segment: "overview", label: "Overview" },
        // The combined form's Applications tab has nothing to show for an intake: Review takes its place.
        intakeReview ? reviewTab : applicationsTab,
        ...(intakeReview ? [readyTab] : []),
        { segment: "people", label: "People", count: people },
        { segment: "groups", label: "Groups", count: groups },
        ...(teams ? [{ segment: "teams" as const, label: "Teams", count: teams.count }] : []),
        { segment: "weeks", label: "Weeks", count: weeks },
        ...(intakeForm ? [{ segment: "form" as const, label: "Application form" }] : []),
        { segment: "attendance", label: "Attendance" },
        { segment: "coursework", label: "Coursework" },
        { segment: "messages", label: "Messages" },
        { segment: "surveys", label: "Surveys" },
      ]
    : intakeReview
      ? [reviewTab]
      : [applicationsTab];
  if (canEdit) tabs.push({ segment: "setup", label: "Settings" });
  return tabs;
}

/** What an intake's bar is drawn from: who is reading, and what the intake's records say it has. */
export type IntakeTabInput = {
  /** An admin or the intake's lead. False for a reviewer, who is shown Applications alone (nothing on a course joined by invitation). */
  groupsOpen: boolean;
  /** A place or an invitation has been sent on the intake. */
  offerSent: boolean;
  /** The run's groups have gone out. */
  groupsOut: boolean;
  /** How many of the run's groups still meet, or null while it names no run. */
  groups: number | null;
  /** How many taught weeks the run's plan has, or null while it names no run. */
  weeks: number | null;
  /** The page on screen, whose tab is drawn whenever its page opens, so the bar always says where the reader is. */
  current?: string | null;
  /** People join it by invitation: it takes no applications, so it has no Review or Application form. It keeps Ready to send. */
  invitation?: boolean;
  /** The number beside Applications: the menu's "Review N" for this reader, or null to draw none. */
  applications?: number | null;
};

/**
 * WHERE AN INTAKE'S BAR STARTS SCROLLED, when its tabs are wider than its
 * row (each place measured from the bar's own start): at its start whenever
 * the current tab ends within the row, so Home and the current tab are both
 * in view; otherwise at the tab before the current one, so the current tab is
 * in view with the way back beside it.
 */
export function tabRowStart(rowWidth: number, current: { left: number; right: number }, before: { left: number } | null): number {
  if (current.right <= rowWidth) return 0;
  return (before ?? current).left;
}

/**
 * THE PAGES OF AN INTAKE'S ONE APPLICATIONS TAB: To review, All applications
 * and Email by stage (the views of `review`), Ready to send, Offers and
 * Questions (`form`). The tab opens `review` and is the current tab on each.
 */
export const APPLICATIONS_PAGES: ReadonlySet<string> = new Set(["review", "ready", "offers", "form"]);

/**
 * The key an intake's bar draws its current tab by, for the page on screen:
 * Applications on each of its pages. A course people join by invitation has
 * no Applications tab, so its Ready to send is its own. The Surveys pages
 * that still open for an intake (Before, End, Follow-ups, one survey's
 * results) are Feedback's, the tab in Surveys' place.
 */
export function intakeTabKey(segment: string | null, invitation = false): string | null {
  if (segment === "surveys") return "feedback";
  if (invitation) return segment;
  return segment !== null && APPLICATIONS_PAGES.has(segment) ? "review" : segment;
}

/**
 * The tabs about running the weeks, drawn from the day the groups go out, with their names. An intake's
 * Sessions takes the place of a combined form's Attendance, whose address forwards an intake there.
 */
const DELIVERY: readonly { segment: Tab["segment"]; label: string }[] = [
  { segment: "sessions", label: "Sessions" },
  { segment: "coursework", label: "Coursework" },
  { segment: "messages", label: "Messages" },
  { segment: "feedback", label: "Feedback" },
];

/**
 * THE BAR OF AN INTAKE OF A PER-COURSE TERM. Home is first. Every other tab
 * keeps the name it has on a combined form, Sessions in Attendance's place
 * and Feedback in Surveys' aside, and is drawn only when (a) its
 * page opens for an intake and (b) it has something in it:
 *
 *  - Applications, People and Weeks: always, as their pages hold the
 *    intake's setting up (its reviewers and batches, its email tests, its
 *    questions, its staff, its week plan). Applications is ONE tab over four
 *    pages (`APPLICATIONS_PAGES`): it opens Review, carries the number the
 *    menu's "Review N" gives this reader, and its pages draw their own row of
 *    views. A course people join by invitation takes no applications, so it
 *    has no Applications tab; in its place it keeps Ready to send as a tab
 *    of its own, where its invitation email is tested;
 *  - Groups: from the first place or invitation sent, or once the run has a
 *    group;
 *  - Sessions, Coursework, Messages and Feedback: from the day the groups go
 *    out, once their pages open for an intake. Sessions is the intake's own
 *    redesign of Attendance, in its place: every session by group and by
 *    person, counted by the one rule of who is due where, and Attendance's
 *    address forwards an intake there. Feedback is in the place a
 *    combined form's Surveys has: an intake's Surveys address forwards to it,
 *    and the Surveys pages that still open for an intake draw Feedback as
 *    the current tab (`intakeTabKey`);
 *  - Settings, last: from the day the intake exists. An intake's Settings is
 *    its own page (`settings`); a combined form's (`setup`) is unchanged.
 *
 * No Overview (Home is the intake's first page). A reviewer is shown
 * Applications alone, over their own queue, and nothing on a course people
 * join by invitation.
 */
export function intakeTabs(input: IntakeTabInput): Tab[] {
  const { groupsOpen, offerSent, groupsOut, groups, weeks, current = null, invitation = false, applications = null } = input;
  // A course people join by invitation: Ready to send alone, where its invitation email is tested.
  const applicationsTab: Tab = invitation
    ? { segment: "ready", label: "Ready to send" }
    : { segment: "review", label: "Applications", ...(typeof applications === "number" ? { count: applications } : {}) };
  if (!groupsOpen) return invitation ? [] : [applicationsTab];
  const tabs: Tab[] = [{ segment: "home", label: "Home" }, applicationsTab, { segment: "people", label: "People" }];
  if (offerSent || (groups ?? 0) > 0 || current === "groups") tabs.push({ segment: "groups", label: "Groups", count: groups });
  tabs.push({ segment: "weeks", label: "Weeks", count: weeks });
  const here = intakeTabKey(current, invitation);
  for (const tab of DELIVERY) {
    if (groupsOut || here === tab.segment) tabs.push({ ...tab });
  }
  tabs.push({ segment: "settings", label: "Settings" });
  return tabs.filter((tab) => INTAKE_HUB_PAGES.has(tab.segment));
}
