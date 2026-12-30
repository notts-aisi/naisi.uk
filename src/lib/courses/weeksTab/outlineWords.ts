import { UNTIMED_PHRASES, type TimedKind } from "../weekEditor/words/ready";

/**
 * THE WORDS OF AN INTAKE'S WEEKS TAB DRAWN AS ITS OUTLINE: each week's row
 * (what is in it, what it lacks, whether participants can open it, who has
 * it open, Edit or Read it), the facilitators' column, and the head's one
 * button of its own. Staff only (admins and the intake's lead): nothing here
 * is read by a member.
 *
 * The short words for what a week lacks are here too (`MISSING_SHORT`), but
 * only `missingOf` (`src/lib/courses/weekEditor/missing.ts`) builds them, in
 * the same loop as its long ones, so the outline and the editor name the
 * same things in the same order.
 *
 * Pure: words and nothing else, no server import.
 */

export const OUTLINE_WORDS = {
  /** The first two columns' names, above the rows. */
  columnWeek: "Week",
  columnTitle: "Title",
  /** The column of what participants are given, and its state chip. */
  forParticipants: "For participants",
  /** The column of the facilitators' side, drawn for an admin. */
  forFacilitators: "For facilitators",
  /** A week with no title of its own yet. */
  noTitleYet: "No title yet",
  /** A week with no page, or a page with no blocks. */
  nothingInIt: "Nothing in it",
  /** "1 section", "{n} sections". */
  sections: (count: number) => (count === 1 ? "1 section" : `${count} sections`),
  /** Where the count would be, for a week whose blocks all sit outside any section. */
  noSectionsYet: "No sections yet",
  /** "{n} sections · {time}": the count, then the week's minutes in the rail's own words. */
  contents: (sections: string, time: string) => `${sections} · ${time}`,
  /** "{n} things missing: {list}", each thing in its short words ("minutes in section {n}"); "1 thing missing: …" for one. */
  missing: (things: readonly string[]) => `${things.length === 1 ? "1 thing" : `${things.length} things`} missing: ${things.join(", ")}`,
  /** Under a week the one function (`weekOpensTo`) opens to participants. */
  openToParticipants: "Open to participants",
  /** The facilitators' column, for an admin: whether the course's guide holds that week's session plan. */
  planLoaded: "Plan loaded",
  noPlanYet: "No plan yet",
  /** In the facilitators' column's place, for the intake's lead. */
  facilitatorsForLead: "The facilitators’ side belongs to the course for now, and an admin loads it.",
  /** Somebody else has the week open in the editor. */
  editing: (name: string) => `${name} is editing`,
  /** The way into the editor while somebody else has the week open: it opens read only then. */
  readIt: "Read it",
  /**
   * A link's name on a week's row: the words drawn on it first, then which
   * week, and the week's title when it has one ("Edit: week {n}, {title}";
   * "Edit: week {n}" while it has none), so no two links on the tab share a
   * name.
   */
  linkName: (drawn: string, weekNumber: number, title: string) => (title ? `${drawn}: week ${weekNumber}, ${title}` : `${drawn}: week ${weekNumber}`),
  /** The week's title link: its title, or "No title yet", then which week ("{title}: week {n}"). */
  titleLinkName: (drawn: string, weekNumber: number) => `${drawn}: week ${weekNumber}`,
  /** The head's own button, which opens Start from another term over the tab (its words: `startFromWords.ts`). */
  startFromAnotherTerm: "Start from another term",
} as const;

/**
 * WHAT A WEEK LACKS, SHORT, as the outline lists it after "N things missing:".
 * One phrase for each of `missingOf`'s long sentences (`READY_WORDS` in
 * `src/lib/courses/weekEditor/words/ready.ts`), built beside it in its loop.
 */
export const MISSING_SHORT = {
  /** Beside "Section N has no question". */
  sectionNoQuestion: (n: number) => `a question in section ${n}`,
  /** Beside "A written answer has no question". */
  noQuestion: "a question in a written answer",
  /** Beside "Section N has no minutes". */
  sectionNoMinutes: (n: number) => `minutes in section ${n}`,
  /** Beside "Section N has a reading with no minutes". */
  sectionBlockNoMinutes: (n: number, kind: TimedKind) => `minutes for ${UNTIMED_PHRASES[kind]} in section ${n}`,
} as const;
