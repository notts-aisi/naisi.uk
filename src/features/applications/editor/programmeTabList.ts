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
 * intake (`INTAKE_HUB_PAGES`) and it has something in it.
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
    | "form"
    | "people"
    | "groups"
    | "teams"
    | "weeks"
    | "attendance"
    | "coursework"
    | "messages"
    | "surveys"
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
  /** An admin or the intake's lead. False for a reviewer, who is shown Review alone (nothing on a course joined by invitation). */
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
 * The tabs of the applications a course people join by invitation does not
 * have. Ready to send is not one of them: the email that invites somebody to
 * such a course is tested on its own Ready to send, and an invitation to it
 * waits there to be sent.
 */
const APPLICATIONS_TABS: ReadonlySet<string> = new Set(["review", "form"]);

/** The tabs about running the weeks, drawn from the day the groups go out, with their names. */
const DELIVERY: readonly { segment: Tab["segment"]; label: string }[] = [
  { segment: "attendance", label: "Attendance" },
  { segment: "coursework", label: "Coursework" },
  { segment: "messages", label: "Messages" },
  { segment: "surveys", label: "Surveys" },
];

/**
 * THE BAR OF AN INTAKE OF A PER-COURSE TERM. Home is first. Every other tab
 * keeps the name it has on a combined form, and is drawn only when (a) its
 * page opens for an intake and (b) it has something in it:
 *
 *  - Review, Ready to send, People, Weeks and Application form: always, as
 *    their pages hold the intake's setting up (its reviewers and batches, its
 *    email tests, its staff, its week plan, its questions); but a course
 *    people join by invitation takes no applications, so it has no Review
 *    or Application form. It keeps Ready to send, where its invitation
 *    email is tested;
 *  - Groups: from the first place or invitation sent, or once the run has a
 *    group;
 *  - Attendance, Coursework, Messages and Surveys: from the day the groups go
 *    out, once their pages open for an intake. Surveys' own address sends an
 *    intake on to Before, the first of its views that opens for one;
 *  - Settings, last: from the day the intake exists. An intake's Settings is
 *    its own page (`settings`); a combined form's (`setup`) is unchanged.
 *
 * No Overview (Home is the intake's first page). A reviewer is shown Review
 * alone, as today, and nothing on a course people join by invitation, which
 * has no Review.
 */
export function intakeTabs(input: IntakeTabInput): Tab[] {
  const { groupsOpen, offerSent, groupsOut, groups, weeks, current = null, invitation = false } = input;
  if (!groupsOpen) return invitation ? [] : [{ segment: "review", label: "Review" }];
  const tabs: Tab[] = [
    { segment: "home", label: "Home" },
    { segment: "review", label: "Review" },
    { segment: "ready", label: "Ready to send" },
    { segment: "people", label: "People" },
  ];
  if (offerSent || (groups ?? 0) > 0 || current === "groups") tabs.push({ segment: "groups", label: "Groups", count: groups });
  tabs.push({ segment: "weeks", label: "Weeks", count: weeks }, { segment: "form", label: "Application form" });
  for (const tab of DELIVERY) {
    if (groupsOut || current === tab.segment) tabs.push({ ...tab });
  }
  tabs.push({ segment: "settings", label: "Settings" });
  return tabs.filter((tab) => INTAKE_HUB_PAGES.has(tab.segment) && !(invitation && APPLICATIONS_TABS.has(tab.segment)));
}
