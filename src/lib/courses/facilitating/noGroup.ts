import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import { runCountsForMenu } from "@/lib/courses/facilitatingMenu";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import { standingHolds, type FacilitatorStanding } from "./standing";
import { readStandingsOf } from "./standingStore";

/**
 * A FACILITATOR WITH NO GROUP YET: what somebody's own standing as a
 * facilitator of a course run (`./standing.ts`) opens to them before any
 * group names them. The owner's rule (26 Dec 2026): a facilitator with no
 * group reads the facilitators' side only, and nothing about any participant
 * until they are in a group.
 *
 * What it opens, each asking `heldStandingsOf` and nothing else:
 *
 *  - the course's facilitator guide, through the gate's fourth door
 *    (`../facilitatorGuide/access.ts`, `as: "standing"`, handed no groups);
 *  - the menu's "Facilitator guide" and the short list of guides
 *    (`coursesWithNoGroupYet`, `../facilitatingMenuRead.ts`);
 *  - a card on their Home (`./noGroupCards.ts`).
 *
 * Nothing more. A group's own list of facilitators
 * (`courseGroups.facilitatorUids`) stays the only thing that gives a
 * register, a group's page or anybody's name, and none of those readers asks
 * a standing.
 *
 * WHICH STANDINGS COUNT: the "facilitator" role (the co-facilitator role is
 * not a door here), not ended, the account still standing behind it
 * (`isNamedWithStanding`, "courseFacilitating.uid"), on a run that counts for
 * the menu by the menu's own rule (`runCountsForMenu`: there, not being
 * destroyed, not archived, neither a draft nor completed nor cancelled, its
 * course id one). That rule is asked here and nowhere else for a standing, so
 * the guide's door, the menu, the list of guides and Home open and shut
 * together: a run the menu does not show yet, or no longer shows, opens
 * nothing to a standing on it, by any of the four. The run is read by its id
 * and its course is taken from the run, never from the standing. However the
 * standing was made (by hand, an invitation, an application), it is read the
 * same way.
 *
 * Reads: the person's own standings by one equality on `uid`, then their runs
 * by id, in one read. Nothing is written.
 */

export type HeldStanding = { standing: FacilitatorStanding; run: CourseRunDoc };

export async function heldStandingsOf(db: Firestore, user: SessionUser): Promise<HeldStanding[]> {
  if (!user.uid) return [];
  const standings = (await readStandingsOf(db, user.uid)).filter(
    (standing) =>
      standing.role === "facilitator" &&
      standingHolds(standing) &&
      isAddressableId(standing.runId) &&
      isNamedWithStanding(user, "courseFacilitating.uid", standing.uid),
  );
  if (standings.length === 0) return [];
  const runIds = [...new Set(standings.map((standing) => standing.runId))];
  const snaps = await db.getAll(...runIds.map((runId) => db.collection("courseRuns").doc(runId)));
  const runs = new Map<string, CourseRunDoc>();
  for (const snap of snaps) {
    const raw = snap.exists ? (snap.data() ?? {}) : null;
    if (!raw) continue;
    const run = normalizeCourseRun(snap.id, raw);
    if (runCountsForMenu({ status: run.status, archived: run.archived, destroying: raw.destroying === true, courseId: run.courseId })) {
      runs.set(snap.id, run);
    }
  }
  return standings.flatMap((standing) => {
    const run = runs.get(standing.runId);
    return run ? [{ standing, run }] : [];
  });
}

/**
 * Whether this caller holds a standing, as `heldStandingsOf` counts one, on a
 * run of this course. A read that fails lets nobody in.
 */
export async function standsOnCourse(db: Firestore, user: SessionUser, courseId: string): Promise<boolean> {
  try {
    return (await heldStandingsOf(db, user)).some((held) => held.run.courseId === courseId);
  } catch {
    return false;
  }
}
