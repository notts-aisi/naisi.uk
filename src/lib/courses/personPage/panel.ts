import type { PersonOnCourse, Place } from "@/lib/applications/intakes/everybody/model";
import type { ListPill, ListRow } from "@/lib/applications/people/intakeListView";
import type { TeamPersonView } from "./model";

/**
 * ONE PERSON'S PANEL ON AN INTAKE, beside its People list on a laptop and as
 * their page on a phone, worked out from what is already read: the list's own
 * row for them (their pills, the line under them) and their place on the list
 * of everybody (how they joined), and, for somebody with a page on the course,
 * their page's own view (`loadTeamPersonPage`), which decided who reads each
 * part. A part the view does not hold is not drawn, and nothing stands in its
 * place. Pure.
 *
 * Somebody with no place on the course (a lead, a reviewer, an admin) has no
 * page there: their panel is their name, their pills and the roles that can be
 * given or taken, nothing else.
 */

export type PanelLine = { label: string; value: string };

export type PersonPanelView = {
  uid: string;
  name: string;
  firstName: string;
  pills: ListPill[];
  under: string | null;
  /** Their group and its weekly time, or "Not in a group yet", as their page's head says it; null where it says none. */
  group: string | null;
  /** Their page on the course, for everything the panel does not draw; null for somebody with none. */
  page: string | null;
  sessions?: { count: string; lines: Array<{ key: number; when: string; said: string; chips: string[] }> };
  work?: { lines: PanelLine[]; read: string | null };
  joined?: { lines: PanelLine[]; application: { href: string | null; label: string } | null };
  notes?: NonNullable<TeamPersonView["notes"]>;
  /** "From facilitators", for an admin and the course's leads, as their page's view holds it. */
  fromFacilitators?: NonNullable<TeamPersonView["fromFacilitators"]>;
  visit?: string;
  move?: string;
  takeOff?: NonNullable<TeamPersonView["takeOff"]>;
};

/** The id of the panel's heading: focus goes to it when a name opens the panel. */
export const panelHeadingId = (uid: string) => `panel-name-${uid}`;

export const PANEL_WORDS = {
  close: "Close",
  sessions: "Sessions",
  work: "Work",
  week: "Week",
  joinedTitle: (first: string) => `How ${first} joined`,
  readWork: (first: string) => `Read ${first}’s work`,
  openPage: (first: string) => `Open ${first}’s page`,
  openApplication: "Open the application",
  /** A part's link on the phone page, as every card there says it. */
  open: "Open",
  swapAWeek: "Swap a week",
  move: "Move",
  more: "More",
  offered: "Offered",
  invited: "Invited",
  saidYes: "Said yes",
  addedByHand: "Added by hand",
  byWho: (day: string, who: string) => `${day}, by ${who}`,
} as const;

/** How they joined, from their place on the list: given by hand (who and the day), offered or invited, and said yes. */
export function joinedLinesOf(place: Place): PanelLine[] {
  const lines: PanelLine[] = [];
  const hand = place.marks.byHand;
  if (hand) {
    if (hand.on) lines.push({ label: PANEL_WORDS.addedByHand, value: hand.by ? PANEL_WORDS.byWho(hand.on.words, hand.by) : hand.on.words });
    return lines;
  }
  if (place.offeredOn) lines.push({ label: place.marks.byInvitation || place.status === "invited" ? PANEL_WORDS.invited : PANEL_WORDS.offered, value: place.offeredOn.words });
  if (place.saidYesOn) lines.push({ label: PANEL_WORDS.saidYes, value: place.saidYesOn.words });
  return lines;
}

const placeOf = (person: Pick<PersonOnCourse, "roles"> | null): Place | null => {
  const role = person?.roles.find((each) => each.kind === "participant");
  return role && role.kind === "participant" ? role.place : null;
};

export function personPanelOf(input: {
  row: ListRow;
  person: Pick<PersonOnCourse, "roles"> | null;
  /** Their page's view, for somebody with a page on the course; null for anybody else. */
  view: TeamPersonView | null;
  /** Their page's address, for somebody with one. */
  page: string | null;
}): PersonPanelView {
  const { row, view } = input;
  const out: PersonPanelView = {
    uid: row.uid,
    name: view?.header.name ?? row.name,
    firstName: row.firstName,
    pills: row.pills,
    under: row.under,
    // Asked to accept their group and not answered: the list's words and the day to answer by, never the group as theirs.
    group: row.groupUnder ? `${row.group} · ${row.groupUnder}` : (view?.header.group ?? null),
    page: view ? input.page : null,
  };
  if (!view) return out;
  const { attendance } = view;
  out.sessions = {
    count: attendance.counts.filter((count) => count.key !== "visits" || count.value > 0).map((count) => `${count.label} ${count.value}`).join(" · "),
    lines: attendance.lines.map((line) => ({ key: line.weekNumber, when: line.when, said: line.said, chips: line.chips })),
  };
  // Work, once a week has opened: before that there is nothing to draw under it.
  const open = view.weeks?.filter((week) => week.open) ?? [];
  if (open.length > 0) {
    const reached = [...open].reverse().find((week) => week.readHref)?.readHref ?? null;
    out.work = { lines: open.map((week) => ({ label: `${PANEL_WORDS.week} ${week.weekNumber}`, value: week.state })), read: reached };
  }
  const place = placeOf(input.person);
  const lines = place ? joinedLinesOf(place) : [];
  const application = view.application
    ? { href: view.application.href, label: view.application.href ? PANEL_WORDS.openApplication : view.application.label }
    : null;
  if (lines.length > 0 || application) out.joined = { lines, application };
  if (view.notes) out.notes = view.notes;
  if (view.fromFacilitators) out.fromFacilitators = view.fromFacilitators;
  if (view.visit) out.visit = view.visit.href;
  if (view.move) out.move = view.move.href;
  if (view.takeOff) out.takeOff = view.takeOff;
  return out;
}
