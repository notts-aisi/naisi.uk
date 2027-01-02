import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { loadHubProgrammeRun, type ProgrammeRunView } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import type { SessionUser } from "@/lib/firebase/session";
import { FEEDBACK_VIEWS, feedbackViewPath, type FeedbackView } from "./paths";
import { readFeedbackSource, sessionsMeetingIn, sessionsReportedIn, type FeedbackReader, type FeedbackSource, type WeekSource } from "./source";
import { chosenWeekOf, tilesOf, type TileFacts, type WeekTile } from "./tiles";
import { FEEDBACK_WORDS, weekHeadingWords } from "./words";

/**
 * AN INTAKE'S FEEDBACK TAB, OPENED ON THE SERVER: who may open it, and the
 * frame every view of it is drawn in (the switch between its three views and
 * the line of weeks).
 *
 * THE GATE IS THE SURVEYS TAB'S (`loadHubProgrammeRun`), decided from the
 * term before anything of the run is read: an admin and THAT intake's lead
 * and co-leads, each while they stand (`leadsWithStanding`), open it; the
 * intake's reviewer is told it is the lead's and admins'
 * (`not-yours`); anybody with no role on it, a term or intake that is not
 * there, is answered `none`, and so is a programme of a combined form, whose
 * Surveys tab is unchanged (`combined`). Facilitators and the people taking
 * part hold no role on the term, so the admissions pages' gate has sent them
 * away before this is asked. The admin area is closed during a view-as
 * session (`(app)/admin/layout.tsx`). Nothing here writes: a view is marked
 * seen by its page's beacon, when the reader leaves it
 * (`POST /api/courses/runs/[runId]/looked-at`).
 */

export type FeedbackOpening =
  | { status: "none" }
  | { status: "not-yours" }
  | { status: "combined" }
  /** The intake names no run yet, or its run is gone: the page draws the run's blank. */
  | { status: "blank"; view: ProgrammeRunView }
  | { status: "ok"; reader: FeedbackReader; roundId: string; programmeId: string; runId: string; source: FeedbackSource; now: Date };

export async function openFeedbackTab(db: Firestore, user: SessionUser, roundId: string, programmeId: string, now: Date): Promise<FeedbackOpening> {
  const outcome = await loadHubProgrammeRun(db, user, roundId, programmeId);
  if (outcome.status === "none") return { status: "none" };
  if (outcome.status === "not-yours") return outcome.perCourse ? { status: "not-yours" } : { status: "none" };
  if (!isPerCourseReading(outcome.form)) return { status: "combined" };
  const { view } = outcome;
  if (!view.run) return { status: "blank", view };
  const source = await readFeedbackSource(db, { roundId: view.roundId, programmeId: view.programmeId, runId: view.run.id, now });
  if (!source) return { status: "blank", view: { ...view, run: null, blank: "run-gone" } };
  return { status: "ok", reader: view.viewer, roundId: view.roundId, programmeId: view.programmeId, runId: view.run.id, source, now };
}

/** One view of the switch. */
export type SwitchView = { key: FeedbackView; label: string; short: string; href: string };

/** The frame a view is drawn in. */
export type FeedbackFrameView = {
  runId: string;
  reader: FeedbackReader;
  view: Exclude<FeedbackView, "course">;
  views: SwitchView[];
  tiles: WeekTile[];
  /** The week open below the line, or null when the run has no week with a session. */
  chosen: number | null;
  /** "Week 4 · Reading a case", for the chosen week. */
  heading: string | null;
};

/** The switch's three views; the chosen week travels to the other view of a week. */
export function switchViewsOf(roundId: string, programmeId: string, chosen: number | null): SwitchView[] {
  return FEEDBACK_VIEWS.map((key) => ({
    key,
    label: FEEDBACK_WORDS.views[key].full,
    short: FEEDBACK_WORDS.views[key].short,
    href: feedbackViewPath(roundId, programmeId, key, key === "course" ? null : chosen),
  }));
}

/** A tile's facts from the week's source, with what is new in it for this view (`news`). */
export function tileFactsOf(week: WeekSource, news: number | null): TileFacts {
  const lead = week.lead;
  return {
    weekNumber: week.weekNumber,
    begun: week.begun,
    fixed: week.fixed,
    answered: lead.state === "shown" || lead.state === "too-few" ? { answered: lead.answered, of: lead.of } : null,
    reports: { in: sessionsReportedIn(week), of: sessionsMeetingIn(week) },
    firstSessionAt: week.sessions.find((session) => session.startsAt !== null)?.startsAt ?? null,
    news,
  };
}

/** The frame for one view, with what is new in each week (by week number; absent is nothing new). */
export function frameOf(
  opening: Extract<FeedbackOpening, { status: "ok" }>,
  view: Exclude<FeedbackView, "course">,
  asked: number | null,
  news: ReadonlyMap<number, number> = new Map(),
): FeedbackFrameView {
  const { source, roundId, programmeId } = opening;
  const facts = source.weeks.map((week) => tileFactsOf(week, news.has(week.weekNumber) ? (news.get(week.weekNumber) ?? 0) : null));
  const chosen = chosenWeekOf(facts, asked, source.thisWeek);
  const week = source.weeks.find((each) => each.weekNumber === chosen) ?? null;
  return {
    runId: opening.runId,
    reader: opening.reader,
    view,
    views: switchViewsOf(roundId, programmeId, chosen),
    tiles: tilesOf(facts, { roundId, programmeId, view, chosen, thisWeek: source.thisWeek }),
    chosen,
    heading: week ? weekHeadingWords(week.weekNumber, week.title) : null,
  };
}
