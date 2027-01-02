import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { readWeekReports } from "./facilitators";
import { feedbackViewPath } from "./paths";
import { readFeedbackSource, sessionsMeetingIn, sessionsReportedIn } from "./source";
import { answeredWords, homeCheckInWords, homeCommentLine, homeHandWords, homeReportsWords } from "./words";

/**
 * HOME'S FEEDBACK CARD ON AN INTAKE, for its lead and admins: the newest
 * week whose check-ins are fixed, with how many answered, how many of its
 * sessions' reports are in, how many facilitators asked for a hand, and one
 * comment, the first of the week's in the order of their words, drawn only
 * where the week's comments show on the tab (`leadWeekOf`'s floor, as the tab
 * reads it); then "Open feedback". No card until a week is fixed.
 *
 * Called by the intake's home loader after its own gate (an admin, or the
 * intake's lead or a co-lead who stands, `loadEverybodyOnIntake`); nothing here asks who is reading.
 * Never a name beside the comment, never a group's own count.
 */

export type HomeFeedbackCard = {
  href: string;
  checkIn: { label: string; value: string };
  reports: string;
  /** How many facilitators asked for a hand that week, in words; null when none did. */
  hand: string | null;
  /** One comment and the line under it; null below the comments floor. */
  comment: { text: string; line: string } | null;
};

export async function loadHomeFeedback(
  db: Firestore,
  user: SessionUser,
  input: { termId: string; intakeId: string; runId: string; now: Date },
): Promise<HomeFeedbackCard | null> {
  const source = await readFeedbackSource(db, { roundId: input.termId, programmeId: input.intakeId, runId: input.runId, now: input.now });
  if (!source) return null;
  const fixed = source.weeks.filter((week) => week.fixed && (week.lead.state === "shown" || week.lead.state === "too-few"));
  const week = fixed[fixed.length - 1];
  if (!week || (week.lead.state !== "shown" && week.lead.state !== "too-few")) return null;
  const reports = (await readWeekReports(db, source.run.id, user)).get(week.weekNumber) ?? [];
  const hand = reports.filter((report) => report.twoPart?.wantsHand === true).length;
  let comment: HomeFeedbackCard["comment"] = null;
  if (week.lead.state === "shown" && week.lead.comments) {
    const all = week.lead.comments.flatMap((question) => question.comments).sort((a, b) => a.localeCompare(b, "en-GB"));
    if (all.length > 0) comment = { text: all[0], line: homeCommentLine(all.length) };
  }
  return {
    href: feedbackViewPath(input.termId, input.intakeId, "participants", week.weekNumber),
    checkIn: { label: homeCheckInWords(week.weekNumber), value: answeredWords(week.lead.answered, week.lead.of) },
    reports: homeReportsWords(sessionsReportedIn(week), sessionsMeetingIn(week)),
    hand: hand > 0 ? homeHandWords(hand) : null,
    comment,
  };
}
