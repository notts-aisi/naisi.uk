import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { guideDoor, opensWeekThrough, type GuideDoor } from "@/features/courses/guide/door";
import { canLearnWith, type RunAccess } from "@/features/courses/runAccess";
import { placeNoGroupDoorForAPlace, type PlaceNoGroup } from "@/lib/courses/placeNoGroup/door";
import { weekOneDoorForAPlace, type PlaceBeforeGroups } from "@/lib/courses/weekOne/door";
import type { SessionUser } from "@/lib/firebase/session";
import type { SeeAsRole } from "./roles";
import type { SeeAsRun } from "./run";

/**
 * THE READER "SEE IT AS" DRAWS, shaped as the learning space's gate shapes
 * a real one (`RunAccess`), so that what it may open is decided by the real
 * pages' own functions and never by a rule of this module's: `canLearnWith`
 * (the gate's own `canLearn`), week 1's door and the door for a place with
 * no group yet, each asked for a place that is nobody's
 * (`weekOneDoorForAPlace`, `placeNoGroupDoorForAPlace`), and `guideDoor`, which Start here, the
 * Glossary and (through the same two facts) the week page ask. When those
 * change, "See it as" follows with no change here.
 *
 * The reader is nobody: no uid, no account, no seat. Nothing is read for it.
 */

/** Nobody: no uid, a member's standing, no permission. Matches no document. */
export const NOBODY: SessionUser = {
  uid: "",
  email: null,
  role: "member",
  suRecognised: false,
  permissions: {
    draftNewsletter: false,
    approveNewsletter: false,
    draftEvent: false,
    approveEvent: false,
    draftCourse: false,
    approveCourse: false,
    manageMembership: false,
    circulateWorksheet: false,
  },
};

/**
 * The place a reader with a place and no group yet holds, when one of the two
 * doors is open to a place that is nobody's: week 1's door on a combined form
 * (`weekOneDoorForAPlace`), or on a course of a per-course term the door for
 * a place with no group yet (`placeNoGroupDoorForAPlace`). They never both
 * open: each answers on its own kind of term alone.
 */
export type SeeAsPlace = { kind: "week-one"; place: PlaceBeforeGroups } | { kind: "no-group"; place: PlaceNoGroup };

/** The place that is nobody's, when a door is open to it; null when both are shut. */
export async function placeOfNobody(db: Firestore, seeAs: SeeAsRun): Promise<SeeAsPlace | null> {
  const [weekOne, noGroup] = await Promise.all([weekOneDoorForAPlace(db, seeAs.run.id), placeNoGroupDoorForAPlace(db, seeAs.run.id)]);
  if (weekOne.open) return { kind: "week-one", place: weekOne.place };
  if (noGroup.open) return { kind: "no-group", place: noGroup.place };
  return null;
}

/** `role` as the learning space's gate would answer for them. */
export function seeAsAccess(seeAs: SeeAsRun, role: SeeAsRole, place: SeeAsPlace | null): RunAccess {
  const isEnrolled = role === "participant" || role === "co-facilitator";
  const isFacilitator = role === "facilitator";
  return {
    user: NOBODY,
    run: seeAs.run,
    enrolment: null,
    isAdmin: false,
    isEnrolled,
    isFacilitator,
    isReviewer: false,
    isTrackLead: false,
    canLearn: canLearnWith({ isEnrolled, isFacilitator, isAdmin: false }),
    hasLeft: false,
    groups: seeAs.groups,
    beforeGroups: role === "no-group" && place?.kind === "week-one" ? place.place : null,
    placeNoGroup: role === "no-group" && place?.kind === "no-group" ? place.place : null,
    intakeLead: null,
  };
}

/**
 * What the reader may open, as `guideDoor` answers: "run" every page of the
 * run, "week-one" week 1, Start here and the Glossary, nothing otherwise.
 * ("lead" is the course's lead's own, never a reader "See it as" draws.)
 */
export function seeAsDoor(access: RunAccess): GuideDoor {
  return guideDoor(access);
}

/**
 * Whether the reader opens week `weekNumber`: the week page's own answer
 * (`opensWeekThrough`, which `src/app/(app)/learn/[runId]/weeks/[n]/page.tsx`
 * asks): anybody the run is open to, somebody with a place and no group yet,
 * and the course's lead on a per-course term, opens any week; somebody
 * through week 1's door opens week 1 and is sent there from every other.
 */
export function opensWeek(door: GuideDoor, weekNumber: number): boolean {
  return opensWeekThrough(door, weekNumber);
}
