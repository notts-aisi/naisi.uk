import { ReviewerRefusal } from "@/features/applications/editor/Refusals";
import { WEEKS_NOT_YOURS, WEEKS_NOT_YOURS_TITLE } from "@/lib/courses/weeksTab/words";

/**
 * What somebody with a role on a programme who is neither an admin nor its
 * lead (a reviewer) is shown on its Weeks tab, before the run is read, with
 * the way back to the applications they are here for: on an intake of a
 * per-course term (`perCourse`), its Review tab, as every page that turns an
 * intake's reviewer away says it (`ReviewerRefusal`).
 */
export default function WeeksNotYours({ roundId, programmeId, perCourse = false }: { roundId: string; programmeId: string; perCourse?: boolean }) {
  return (
    <ReviewerRefusal roundId={roundId} programmeId={programmeId} perCourse={perCourse} title={WEEKS_NOT_YOURS_TITLE}>
      {WEEKS_NOT_YOURS}
    </ReviewerRefusal>
  );
}
