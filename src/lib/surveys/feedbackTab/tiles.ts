import { londonDayLabel } from "@/lib/courses/londonLabels";
import { feedbackViewPath, type FeedbackView } from "./paths";
import { FEEDBACK_WORDS, answeredWords, newCountWords, opensWords, reportsInWords, weekWords } from "./words";

/**
 * THE LINE OF WEEKS ALONG THE TOP OF AN INTAKE'S FEEDBACK TAB, pure: one tile
 * a week of the run that has a session (a week of the plan with none has no
 * tile), each with how many answered its check-in, how many of its sessions'
 * reports are in, and one of "This week", "Opens Thu 8 Apr" or what is new
 * since the reader last looked at the view on screen; the chosen week open.
 *
 *  - HOW MANY ANSWERED is drawn only once the week's check-ins are fixed and
 *    the week has an answer count to show (`leadWeekOf`'s own answer: a week
 *    not fixed says nothing of its answers, for an admin as for the lead).
 *  - HOW MANY REPORTS from the day a session of the week has started.
 *  - OPENS, for a week none of whose sessions has started: the day of its
 *    first session.
 *  - NEW is the view's own, the same for every reader: on From
 *    participants, a week fixed after the reader's last look, as how many
 *    comments it draws, or the week alone ("New") where it draws none; on
 *    From facilitators how many reports are new.
 */

/** What one tile is drawn from. */
export type TileFacts = {
  weekNumber: number;
  begun: boolean;
  fixed: boolean;
  /** How many answered of how many were asked, once fixed with something to count; null otherwise. */
  answered: { answered: number; of: number } | null;
  /** How many of the week's sessions have a report in, of how many meet that week. */
  reports: { in: number; of: number };
  /** The start of the week's first session, or null when none is dated. */
  firstSessionAt: Date | null;
  /** What is new in it since the reader last looked at this view: a count, the week itself (0), or nothing (null). */
  news: number | null;
};

export type TileMark = { tone: "live" | "accent"; words: string };

export type WeekTile = {
  weekNumber: number;
  label: string;
  href: string;
  /** The week drawn below the line. */
  open: boolean;
  marks: TileMark[];
  opens: string | null;
  answered: string | null;
  reports: string | null;
};

/**
 * THE WEEK OPEN BELOW THE LINE: the week asked for (`?week=`) when it has a
 * tile; else the newest week whose check-ins are fixed; else the week under
 * way; else the first that has begun; else the first. Null when there is no
 * week at all.
 */
export function chosenWeekOf(facts: readonly Pick<TileFacts, "weekNumber" | "fixed" | "begun">[], asked: number | null, thisWeek: number | null): number | null {
  if (facts.length === 0) return null;
  if (asked !== null && facts.some((week) => week.weekNumber === asked)) return asked;
  const fixed = facts.filter((week) => week.fixed);
  if (fixed.length > 0) return fixed[fixed.length - 1].weekNumber;
  if (thisWeek !== null && facts.some((week) => week.weekNumber === thisWeek)) return thisWeek;
  return (facts.find((week) => week.begun) ?? facts[0]).weekNumber;
}

/** The tiles, each a link to its week on the view on screen. */
export function tilesOf(
  facts: readonly TileFacts[],
  input: { roundId: string; programmeId: string; view: Exclude<FeedbackView, "course">; chosen: number | null; thisWeek: number | null },
): WeekTile[] {
  return facts.map((week) => {
    const marks: TileMark[] = [];
    if (week.weekNumber === input.thisWeek) marks.push({ tone: "live", words: FEEDBACK_WORDS.thisWeek });
    if (week.news !== null) marks.push({ tone: "accent", words: week.news > 0 ? newCountWords(week.news) : FEEDBACK_WORDS.isNew });
    return {
      weekNumber: week.weekNumber,
      label: weekWords(week.weekNumber),
      href: feedbackViewPath(input.roundId, input.programmeId, input.view, week.weekNumber),
      open: week.weekNumber === input.chosen,
      marks,
      opens: !week.begun && week.firstSessionAt ? opensWords(londonDayLabel(week.firstSessionAt)) : null,
      answered: week.answered ? answeredWords(week.answered.answered, week.answered.of) : null,
      reports: week.begun ? reportsInWords(week.reports.in, week.reports.of) : null,
    };
  });
}
