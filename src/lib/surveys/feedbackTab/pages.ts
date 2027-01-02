import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { readCourseLookedAt } from "@/lib/firestore/courseLookedAt";
import type { SessionUser } from "@/lib/firebase/session";
import { facilitatorsNews, facilitatorsWeekOf, readWeekReports } from "./facilitators";
import { frameOf, type FeedbackFrameView, type FeedbackOpening } from "./frame";
import { participantsNews, participantsWeekOf } from "./participants";
import type { FacilitatorsWeekView, ParticipantsWeekView } from "./types";

/**
 * WHAT EACH OF THE FEEDBACK TAB'S TWO WEEKLY VIEWS HANDS ITS PAGE, once the
 * tab has opened for the reader (`openFeedbackTab`): the frame and the chosen
 * week's view, and nothing else of the tab's source. What is new is worked
 * out against the reader's OWN record of when they last looked at the view
 * (`courseLookedAt/{runId}__{uid}`, read by its id for the signed-in uid
 * alone); the page's beacon records this look when the reader leaves the
 * view, so drawing it, and drawing it again at another `?week=`, moves
 * nothing and what is new stays new for the whole visit.
 */

type Opened = Extract<FeedbackOpening, { status: "ok" }>;

export type ParticipantsPage = {
  frame: FeedbackFrameView;
  week: ParticipantsWeekView | null;
  /** The same week's reports, for the rows a phone draws under the participants' view. */
  reports: FacilitatorsWeekView | null;
};

export type FacilitatorsPage = { frame: FeedbackFrameView; week: FacilitatorsWeekView | null };

export async function participantsPage(db: Firestore, opened: Opened, user: SessionUser, asked: number | null): Promise<ParticipantsPage> {
  const [looked, reports] = await Promise.all([readCourseLookedAt(db, opened.runId, user.uid), readWeekReports(db, opened.runId, user)]);
  const lastLook = looked?.feedback.participants ?? null;
  const input = { roundId: opened.roundId, programmeId: opened.programmeId, reader: opened.reader, lastLook };
  const frame = frameOf(opened, "participants", asked, participantsNews(opened.source, input));
  const chosen = opened.source.weeks.find((week) => week.weekNumber === frame.chosen) ?? null;
  return {
    frame,
    week: chosen ? participantsWeekOf(chosen, input) : null,
    reports: chosen
      ? await facilitatorsWeekOf(db, opened.source, chosen, { roundId: opened.roundId, programmeId: opened.programmeId, reports, viewer: user, lastLook: looked?.feedback.facilitators ?? null, now: opened.now })
      : null,
  };
}

export async function facilitatorsPage(db: Firestore, opened: Opened, user: SessionUser, asked: number | null): Promise<FacilitatorsPage> {
  const [looked, reports] = await Promise.all([readCourseLookedAt(db, opened.runId, user.uid), readWeekReports(db, opened.runId, user)]);
  const lastLook = looked?.feedback.facilitators ?? null;
  const frame = frameOf(opened, "facilitators", asked, facilitatorsNews(reports, lastLook));
  const chosen = opened.source.weeks.find((week) => week.weekNumber === frame.chosen) ?? null;
  return { frame, week: chosen ? await facilitatorsWeekOf(db, opened.source, chosen, { roundId: opened.roundId, programmeId: opened.programmeId, reports, viewer: user, lastLook, now: opened.now }) : null };
}
