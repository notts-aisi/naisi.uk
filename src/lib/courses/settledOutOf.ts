import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { normalizeGroupAsk } from "@/lib/firestore/courseMemberRequests";
import { COURSE_REQUESTS_COLLECTION } from "@/lib/firestore/courseRequests";

/** As many of one person's requests on one run as their own page reads. */
const MOST = 200;

/**
 * THE GROUP A MOVE TO THE GROUP THEY ASKED FOR TOOK EACH PERSON OUT OF, by
 * uid, for the seats given whose acceptance IS that move's decision: the ask
 * of theirs approved with a move to the group the seat accepted, decided at
 * the very instant of the acceptance (the move writes the two in one
 * transaction, `decide/groupAsks.ts`), the group it was asked from. It is
 * the one group they were never named in for having accepted
 * (`placementWasNamedIn`). Only a seat asked to accept its group, and
 * accepted, is read for, one query each; an acceptance of their own is
 * nobody's move, and anybody else is not in the map. A read: it answers
 * groups, never a name, and writes nothing.
 */
export async function settledOutOfByAsk(db: Firestore, seats: readonly CourseEnrolmentDoc[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const asked = seats.filter(
    (seat) => Boolean(seat.uid && seat.runId) && seat.groupReplyBy !== undefined && seat.groupAcceptedAt instanceof Date && Boolean(seat.groupAcceptedGroupId),
  );
  await Promise.all(
    asked.map(async (seat) => {
      const acceptedAt = (seat.groupAcceptedAt as Date).getTime();
      const snap = await db.collection(COURSE_REQUESTS_COLLECTION).where("subjectUid", "==", seat.uid).where("runId", "==", seat.runId).limit(MOST).get();
      for (const doc of snap.docs) {
        const ask = normalizeGroupAsk(doc.id, doc.data() ?? {});
        if (!ask || ask.subjectUid !== seat.uid || ask.runId !== seat.runId || ask.status !== "approved") continue;
        if (ask.change.toGroupId !== seat.groupAcceptedGroupId || ask.decidedAt?.getTime() !== acceptedAt) continue;
        if (ask.groupId && ask.groupId !== seat.groupAcceptedGroupId) out.set(seat.uid, ask.groupId);
      }
    }),
  );
  return out;
}
