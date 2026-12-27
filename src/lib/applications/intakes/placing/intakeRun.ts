import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { listTermsForHub } from "@/lib/applications/handover/run";
import { namingProgrammeIn } from "@/lib/courses/programmeLead";
import { isPerCourseReading } from "../normalise";

/**
 * IS THIS COURSE RUN THE ONE AN INTAKE OF A PER-COURSE TERM NAMES? Asked by
 * the allocate route before it refuses a placement because a group is full:
 * on an intake's run a group's places are never a wall (the placing board
 * warns at a group's size and never blocks, `./size.ts`), and on every other
 * run they stay one, exactly as before.
 *
 * The run's naming programme is found the way its lead is
 * (`namingProgrammeIn`: one programme on any term of either kind, or nobody),
 * from every term (`listTermsForHub`, one equality on one field for each
 * kind). A run no term names, and a run two programmes name, is no intake's.
 */
export async function runNamedByIntake(db: Firestore, runId: string): Promise<boolean> {
  if (!runId) return false;
  const terms = await listTermsForHub(db);
  const naming = namingProgrammeIn(terms, runId);
  if (!naming) return false;
  const term = terms.find((each) => each.round.id === naming.roundId);
  return term !== undefined && isPerCourseReading(term);
}
