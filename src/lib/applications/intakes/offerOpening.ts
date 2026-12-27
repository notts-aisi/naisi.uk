import { draftExitBlocker } from "@/lib/courses/draftExit";
import type { CourseRunDoc, CourseRunStatus } from "@/lib/firestore/courses";

/**
 * AN OFFER NEVER STARTS A RUN. When an offer reaches an intake's run that is
 * still a draft (a decider's sent acceptance or invitation, or a person taking
 * up an invitation), the same transaction moves the run on to Applications
 * open: the status people already land in while an intake keeps taking
 * applications, and the first one a run's own members can read. Never
 * further: the run's own status route and the job that completes a run move
 * it to Running.
 *
 * Leaving draft freezes the week plan, so the move meets the check every exit
 * from draft meets (`draftExitBlocker`, in the words for a run a programme
 * names). Pure, so a decider's writer and the applicant's own reply ask the
 * same thing of the run their transaction read, and neither reaches the
 * other's modules.
 */

/** Where an offer moves a run that is still a draft: never further. */
export const OFFER_MOVES_DRAFT_TO = "applications-open" satisfies CourseRunStatus;

/** What an offer reaching this run does to its status: nothing, or move it out of draft, unless the week id check stops it. */
export type OfferOpening = { opens: false } | { opens: true; blocked: string | null };

/**
 * Whether an offer reaching this run moves it out of draft, and what stops
 * that. Asked of the run the caller's transaction read. A run that is not a
 * draft is left as it is.
 */
export function offerOpening(run: Pick<CourseRunDoc, "status" | "weekPlan">): OfferOpening {
  if (run.status !== "draft") return { opens: false };
  return { opens: true, blocked: draftExitBlocker("draft", OFFER_MOVES_DRAFT_TO, run.weekPlan, true) };
}
