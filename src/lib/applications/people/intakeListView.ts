/**
 * WHAT AN INTAKE'S PEOPLE LIST IS SENT, field by field, and its words.
 *
 * One row for everybody on the course, as the list of everybody on it
 * (`src/lib/applications/intakes/everybody/`) gives them: who leads it, who
 * reviews it, who facilitates or covers one of its sessions, everybody offered
 * a place and what became of it, and every site admin. Built on the server
 * (`./intakeList.ts`) for an admin and the intake's leads; never an address,
 * never anything anybody wrote, never a reason: the types below have no field
 * that could carry one.
 *
 * Type-only and pure, so the list in the browser imports it.
 */

/** The filters by role, in the board's order, each counted by the list of everybody. */
export const ROLE_FILTER_KEYS = ["everybody", "participants", "facilitators", "reviewers", "leads", "admins"] as const;
/**
 * The filters by where a place stands. At the limit and Past the rule come with
 * the certificate rule. "Gave their place back" is today's list of the people
 * who gave a place back or said no to an invitation, kept as the last filter.
 */
export const STATUS_FILTER_KEYS = ["offered", "coming", "left", "gave-back"] as const;

export type ListFilter = (typeof ROLE_FILTER_KEYS)[number] | (typeof STATUS_FILTER_KEYS)[number];

/** A pill's tone: Lead and Admin accent, Facilitator and Cover live, the rest plain; Offered amber; a mark is outlined. */
export type PillTone = "accent" | "live" | "neutral" | "warning" | "outline";

export type ListPill = { label: string; tone: PillTone };

export type ListRow = {
  uid: string;
  name: string;
  /** What a menu or a dialog calls them by: the first word of their name. */
  firstName: string;
  /** "On this course as": roles, then where the place stands, then the marks. */
  pills: ListPill[];
  /** The line under the pills: "Reply by {day}", the day they left, or null. */
  under: string | null;
  /** "None", a group's name, "Not placed", "Was in {group}", or "Emailed, no answer" for a group asked and not accepted. */
  group: string;
  /** The line under the group: "Reply by {day}" for a group asked and not accepted; null otherwise. */
  groupUnder: string | null;
  /**
   * The row's second line on a phone, under the name and its pills: the group in the phone's words ("No group",
   * "{group}", "Not placed · reply by {day}", "Left {day} · was in {group}"), with what the laptop draws under the
   * pills folded in.
   */
  phoneGroup: string;
  /** Every filter this row is under. */
  filters: ListFilter[];
  /**
   * Whether the row is one of the people holding a place, or who gave it back
   * (a row of the course's own People list, with a person's page): only those
   * can be ticked for next time, and only their page opens.
   */
  place: boolean;
  /** Named on the term as a lead or a reviewer of this intake, whether or not they still meet the bar: what can be taken off. */
  named: { lead: boolean; reviewer: boolean };
};

export type IntakeListView = {
  /** Each filter's count: the list of everybody's own counts, so every screen agrees. */
  counts: Record<ListFilter, number>;
  rows: ListRow[];
};

export const LIST_WORDS = {
  title: "People",
  find: "Find a person",
  filters: "Show",
  caption: "Everybody on this course",
  columns: { name: "Name", as: "On this course as", group: "Group", more: "More" },
  none: "None",
  notPlaced: "Not placed",
  nobody: "Nobody here.",
  close: "Close",
} as const;

export const FILTER_WORDS: Readonly<Record<ListFilter, string>> = {
  everybody: "Everybody",
  participants: "Participants",
  facilitators: "Facilitators",
  reviewers: "Reviewers",
  leads: "Leads",
  admins: "Admins",
  offered: "Offered",
  coming: "Coming",
  left: "Left",
  "gave-back": "Gave their place back",
};

export const PILL_WORDS = {
  lead: "Lead",
  admin: "Admin",
  reviewer: "Reviewer",
  facilitator: "Facilitator",
  cover: "Cover",
  participant: "Participant",
  offered: "Offered",
  invited: "Invited",
  left: "Left",
  takenOff: "Taken off",
  addedByHand: "Added by hand",
  secondCourse: "Second course",
} as const;

/** The pills that say what somebody is on the course, never where a place stands or a mark, in the row's order. */
const ROLE_PILLS: readonly string[] = [PILL_WORDS.lead, PILL_WORDS.admin, PILL_WORDS.reviewer, PILL_WORDS.facilitator, PILL_WORDS.cover, PILL_WORDS.participant];

/** What a row's pills say somebody is now: what making them a lead says they stay. */
export function rolePillsOf(pills: readonly ListPill[]): string[] {
  return pills.map((pill) => pill.label).filter((label) => ROLE_PILLS.includes(label));
}

/** The line under Offered: "Reply by {day}". */
export const replyByWords = (day: string) => `Reply by ${day}`;

/** "Was in {group}": somebody who left, and the group they were in. */
export const wasInWords = (group: string) => `Was in ${group}`;

/** The phone's line for the group, its parts joined: "Not placed · reply by Fri 26 Feb", "Left Fri 12 Feb · was in {group}". */
export const PHONE_WORDS = {
  noGroup: "No group",
  replyBy: (day: string) => `reply by ${day}`,
  wasIn: (group: string) => `was in ${group}`,
  line: (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join(" · "),
} as const;

/** Does the row match every word typed, in its name, ignoring case and accents. */
export function listRowMatches(row: Pick<ListRow, "name">, search: string): boolean {
  const fold = (text: string) =>
    text
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase();
  const words = fold(search).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const name = fold(row.name);
  return words.every((word) => name.includes(word));
}

/**
 * THE LIST OPENED ON ONE ROW, on the first load of an address that carries
 * `?person=` (a reload, a link from search, Back to an open panel): the first
 * filter, in the list's order, that holds the row, and enough pages to reach
 * it. The search box stays empty, so the list is the whole filter and the row
 * is drawn in its place among the rest. Null for a uid that is no row. Read
 * once, when the list is first drawn: a name pressed after that opens the
 * panel and leaves the list as it was.
 */
export function listOpenedOn(rows: readonly ListRow[], uid: string | null, pageSize: number): { filter: ListFilter; shown: number } | null {
  if (!uid) return null;
  const row = rows.find((each) => each.uid === uid);
  if (!row) return null;
  const filter = [...ROLE_FILTER_KEYS, ...STATUS_FILTER_KEYS].find((each) => row.filters.includes(each)) ?? "everybody";
  const matching = rows.filter((each) => each.filters.includes(filter));
  const at = Math.max(0, matching.findIndex((each) => each.uid === uid));
  return { filter, shown: Math.max(pageSize, Math.ceil((at + 1) / pageSize) * pageSize) };
}
