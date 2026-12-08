/**
 * The tabs across one programme's pages, as a list: which are drawn for
 * whom. Pure, so a test can hold it, and the one place a tab is added.
 *
 * For an admin and the programme's lead (`groupsOpen`) every tab the
 * programme has; for a reviewer, Applications alone. AN INTAKE OF A
 * PER-COURSE TERM (`intakeReview`) draws "Review" in the place of
 * Applications, which has nothing to show for an intake, and its reviewer is
 * shown Review alone. A combined form's list is the same as ever.
 */

export type Tab = {
  /** The route segment under the programme. */
  segment:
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
    | "setup";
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
