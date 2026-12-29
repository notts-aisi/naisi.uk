import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { guideDoor } from "@/features/courses/guide/door";
import { canLearnWith, type RunAccess } from "@/features/courses/runAccess";
import { weekOneDoorForAPlace, type PlaceBeforeGroups } from "@/lib/courses/weekOne/door";
import type { SessionUser } from "@/lib/firebase/session";
import type { SeeAsRole } from "./roles";
import type { SeeAsRun } from "./run";

/**
 * THE READER "SEE IT AS" DRAWS, shaped as the learning space's gate shapes
 * a real one (`RunAccess`), so that what it may open is decided by the real
 * pages' own functions and never by a rule of this module's: `canLearnWith`
 * (the gate's own `canLearn`), week 1's door asked for a place that is
 * nobody's (`weekOneDoorForAPlace`), and `guideDoor`, which Start here, the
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

/** Week 1's door, for a place on the programme that names the run that is nobody's: the place when it is open. */
export async function placeBeforeGroups(db: Firestore, seeAs: SeeAsRun): Promise<PlaceBeforeGroups | null> {
  const door = await weekOneDoorForAPlace(db, seeAs.run.id);
  return door.open ? door.place : null;
}

/** `role` as the learning space's gate would answer for them. */
export function seeAsAccess(seeAs: SeeAsRun, role: SeeAsRole, place: PlaceBeforeGroups | null): RunAccess {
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
    beforeGroups: role === "no-group" ? place : null,
  };
}

/**
 * What the reader may open, as `guideDoor` answers: "run" every page of the
 * run, "week-one" week 1, Start here and the Glossary, nothing otherwise.
 */
export function seeAsDoor(access: RunAccess): "run" | "week-one" | null {
  return guideDoor(access);
}

/**
 * Whether the reader opens week `weekNumber`: the week page's own two lines
 * (`src/app/(app)/learn/[runId]/weeks/[n]/page.tsx`): anybody the run is open
 * to opens any week; somebody through week 1's door opens week 1 and is sent
 * there from every other.
 */
export function opensWeek(door: "run" | "week-one" | null, weekNumber: number): boolean {
  return door === "run" || (door === "week-one" && weekNumber === 1);
}
