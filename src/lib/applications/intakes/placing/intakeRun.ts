import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { listTermsForHub } from "@/lib/applications/handover/run";
import { namingProgrammeIn } from "@/lib/courses/programmeLead";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId } from "../collections";
import { isPerCourseReading, normaliseIntakeSettings } from "../normalise";

/**
 * IS THIS COURSE RUN THE ONE AN INTAKE OF A PER-COURSE TERM NAMES? Asked by
 * the allocate route before it refuses a placement or a move because a group
 * is full: on an intake's run a group's places are never a wall (the placing
 * board warns at a group's size and never blocks, `./size.ts`), and on every
 * other run they stay one, exactly as before. The same answer says which
 * intake, so the route can ask the placing board's warnings again of it
 * (`./warningsAgain.ts`).
 *
 * The run's naming programme is found the way its lead is
 * (`namingProgrammeIn`: one programme on any term of either kind, or nobody),
 * from every term (`listTermsForHub`, one equality on one field for each
 * kind). A run no term names, and a run two programmes name, is no intake's.
 */
export async function intakeNamingRun(db: Firestore, runId: string): Promise<{ termId: string; intakeId: string } | null> {
  if (!runId) return null;
  const terms = await listTermsForHub(db);
  const naming = namingProgrammeIn(terms, runId);
  if (!naming) return null;
  const term = terms.find((each) => each.round.id === naming.roundId);
  return term !== undefined && isPerCourseReading(term) ? { termId: naming.roundId, intakeId: naming.programmeId } : null;
}

/** Whether an intake of a per-course term names this run (`intakeNamingRun`). */
export async function runNamedByIntake(db: Firestore, runId: string): Promise<boolean> {
  return (await intakeNamingRun(db, runId)) !== null;
}

/**
 * WHAT A GROUP'S SIZE IS READ FROM ON A RUN AN INTAKE NAMES: that intake's
 * people in a group (`peoplePerGroup`, which `groupSizeOf` reads for a group
 * with no number of its own), for a page beside the placing board to set a
 * group's count against the board's size (`groupPlacesOf` in `./size.ts`).
 * Null on a run no intake names, where a group's own places are its size
 * exactly as before. One read of the intake's settings, by id, for the page.
 */
export async function intakeGroupSizing(db: Firestore, runId: string): Promise<{ peoplePerGroup: number | null } | null> {
  const intake = await intakeNamingRun(db, runId);
  if (!intake) return null;
  const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(intake.termId, intake.intakeId)).get();
  return { peoplePerGroup: normaliseIntakeSettings(snap.id, snap.exists ? snap.data() : {}).peoplePerGroup };
}
