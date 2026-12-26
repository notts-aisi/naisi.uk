import { ReviewerRefusal } from "@/features/applications/editor/Refusals";

/**
 * What a programme's reviewer is shown on its Messages tab. Drawn before the
 * run is read, in place of the page, with the way back to the applications
 * they are here for: on an intake of a per-course term (`perCourse`), its
 * Review tab (`ReviewerRefusal`). A reviewer reads and scores applications;
 * the updates are written to the people holding a place, which is the lead's
 * and an admin's work.
 */
export default function MessagesNotYours({ roundId, programmeId, perCourse = false }: { roundId: string; programmeId: string; perCourse?: boolean }) {
  return (
    <ReviewerRefusal roundId={roundId} programmeId={programmeId} perCourse={perCourse} title="Only the programme’s lead and admins can open Messages">
      Messages is where the programme’s lead and admins write updates to the people taking part, so only they can
      open it.
    </ReviewerRefusal>
  );
}
