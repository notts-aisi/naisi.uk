import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { SessionUser } from "@/lib/firebase/session";
import {
  COURSE_PREDICTIONS_COLLECTION,
  normalizeCoursePredictions,
  predictionsRecordId,
  type CoursePredictionsDoc,
} from "@/lib/firestore/coursePredictions";
import { normalizeCourse, type CourseRunDoc } from "@/lib/firestore/courses";
import type { PredictionCard } from "./model";
import { predictionsTakerOf } from "./taker";
import { stageOf, viewFor } from "./view";
import type { PredictionsView } from "./wire";

export { stageOf, viewFor } from "./view";

/**
 * A PERSON'S OWN PREDICTIONS CARD, AS THEIR WEEK PAGE SHOWS IT: their own
 * record read by their own id, and the one place that decides what of their
 * card they may read and change at a moment (`viewFor`, in `./view.ts`, which
 * reads no record of its own and is handed theirs), for the page
 * (`ownPredictionsView`) and for every answer the predictions route gives.
 *
 * THE RULES IT HOLDS, for the person themselves and nobody else:
 *  - In the week the course's card is sealed in, the first card is theirs to
 *    fill in once that week is published for them, saving as they type,
 *    until they seal it. Sealed, its answers are never handed back, until
 *    their group's session before the week it opens in has ended
 *    (`cardOpenTo`, the card's own clock, which reading that week early
 *    never moves) and they have opened it there.
 *  - From then, a first card that was never sealed can no longer change or
 *    be sealed; its answers are still theirs to read, on the week it was
 *    filled in on.
 *  - In the week it opens in, the same questions are asked again, saving as
 *    they type until they open the sealed card. Opening it hands back the
 *    sealed answers beside the new ones, and from then neither changes.
 *
 * NOTHING IN A VIEW-AS SESSION. An admin viewing the site as somebody is
 * shown no card at all: a card is opened by an admin only through the route
 * that records the opening first.
 */

/** The run's course's card, or null for a run with no course or a course with none. */
export async function courseCardOf(db: Firestore, run: CourseRunDoc): Promise<PredictionCard | null> {
  if (!run.courseId) return null;
  const snap = await db.collection("courses").doc(run.courseId).get();
  if (!snap.exists) return null;
  return normalizeCourse(snap.id, snap.data() ?? {}).predictionCard;
}

/** The person's own record on the run, or null before their first answer. */
export async function ownRecordOf(db: Firestore, runId: string, uid: string): Promise<CoursePredictionsDoc | null> {
  const snap = await db.collection(COURSE_PREDICTIONS_COLLECTION).doc(predictionsRecordId(runId, uid)).get();
  return snap.exists ? normalizeCoursePredictions(snap.id, snap.data() ?? {}) : null;
}

/**
 * The caller's own card on week `weekNumber` of the run, or null when that
 * week holds no card for them: no card on the course, a week that is neither
 * of its two, somebody with no card on the run, or a view-as session.
 */
export async function ownPredictionsView(
  db: Firestore,
  actor: SessionUser,
  runId: string,
  weekNumber: number,
  now: Date,
): Promise<PredictionsView | null> {
  if (!actor.uid || markerIsLive(await getImpersonator(), actor.uid)) return null;
  const answer = await predictionsTakerOf(db, actor, runId);
  if (!answer.ok) return null;
  const card = await courseCardOf(db, answer.taker.run);
  if (!card) return null;
  const record = await ownRecordOf(db, runId, actor.uid);
  const stage = stageOf(card, record, weekNumber);
  if (!stage) return null;
  return viewFor(db, answer.taker, card, record, stage, now);
}
