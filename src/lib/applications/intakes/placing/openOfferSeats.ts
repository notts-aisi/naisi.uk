import "server-only";
import type { DocumentReference, DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { courseEnrolmentId, normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { openOfferGroupOf } from "./size";

/** As many seats as one read asks for at a time. */
const AT_A_TIME = 300;

/**
 * WHERE THE PEOPLE HOLDING AN OPEN OFFER THAT NAMES A GROUP ARE SEATED, by uid: their seats on the run, read at their
 * ids (in the caller's transaction where it has one, through `getAll`), for the seat-wins rule of `openOffersByGroup`.
 * An offer whose person staff have since seated in another group holds no place in the group it named, as the placing
 * board, the archive and the board's Remove already count it, so the decider's group choice, the send's own count, the
 * page for asking for a different group and the lead's view of an ask all count it as the board does. Only an active
 * learner's seat in a group is kept. Counts only: nothing read here is shown, and nothing is written.
 */
export async function seatsOfOpenOffers(
  db: Firestore,
  runId: string | null,
  apps: Iterable<Parameters<typeof openOfferGroupOf>[0] & { uid?: string }>,
  getAll: (refs: DocumentReference[]) => Promise<DocumentSnapshot[]> = (refs) => db.getAll(...refs),
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!runId || runId.includes("/")) return out;
  const uids = [...new Set([...apps].flatMap((app) => (app.uid && !app.uid.includes("/") && openOfferGroupOf(app) !== null ? [app.uid] : [])))];
  for (let at = 0; at < uids.length; at += AT_A_TIME) {
    const refs = uids.slice(at, at + AT_A_TIME).map((uid) => db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)));
    for (const snap of await getAll(refs)) {
      if (!snap.exists) continue;
      const seat = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
      // Held to the id it lives at.
      if (seat.runId !== runId || !seat.uid || snap.id !== courseEnrolmentId(runId, seat.uid)) continue;
      if (seat.role === "learner" && seat.status === "active" && seat.groupId) out.set(seat.uid, seat.groupId);
    }
  }
  return out;
}
