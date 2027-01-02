import { NoProgrammeHere, ReviewerRefusal } from "@/features/applications/editor/Refusals";
import RunBlank from "@/features/applications/groups/RunBlank";
import type { FeedbackOpening } from "@/lib/surveys/feedbackTab/frame";
import { FEEDBACK_REFUSAL } from "@/lib/surveys/feedbackTab/words";

/**
 * WHAT A FEEDBACK PAGE DRAWS IN ITS OWN PLACE when the tab does not open for
 * the reader (`openFeedbackTab`): "there is no programme here" for anybody
 * with no role on the intake, and for a programme of a combined form (whose
 * Surveys tab is unchanged); the intake's reviewer told it is its lead's and
 * admins'; and the run's blank while the intake names no run. A server
 * component: the decision was the server's.
 */
export default function FeedbackRefusal({
  opening,
  roundId,
  programmeId,
}: {
  opening: Exclude<FeedbackOpening, { status: "ok" }> | null;
  roundId: string;
  programmeId: string;
}) {
  if (opening?.status === "not-yours") {
    return (
      <ReviewerRefusal roundId={roundId} programmeId={programmeId} perCourse title={FEEDBACK_REFUSAL.title}>
        {FEEDBACK_REFUSAL.body}
      </ReviewerRefusal>
    );
  }
  if (opening?.status === "blank") return <RunBlank view={opening.view} />;
  return <NoProgrammeHere roundId={roundId} />;
}
