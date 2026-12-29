import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { ROUNDS_COLLECTION } from "@/lib/firestore/admissionRounds";
import { isValidDateKey } from "@/lib/courses/weekPlan";
import { own } from "../keys";
import { PER_COURSE_FORM_VERSION } from "../model";
import { isPerCourseTerm } from "../normalise";
import type { PerCourseTerm } from "./model";
import { normalisePerCourseTerm } from "./normalise";

/**
 * THE RUNS THAT WAIT FOR THEIR INTAKE'S WEEK 1: every course run an intake of
 * a per-course term names while that intake's own week 1 is not set.
 *
 * Such a run's first day is no day anybody set. A run made with its intake
 * has none at all (`addCourseToTerm` in `./write.ts`), but one made before
 * that was given its term's first day, and the course hub's delivery side
 * reads a run's `startDate` with no knowledge of intakes: Publish dates the
 * first session from it, the register jobs chase registers of the sessions it
 * dates. So the two that act for people outside staff ask this first, and
 * act on none of these runs until the week 1 is set on the intake's Dates:
 *
 *  - Publish reads the run as having no first day, and refuses
 *    (`loadPublishPlan` in `src/lib/courses/allocationPublish.ts`);
 *  - the register reminder and the unmarked-registers card skip the run
 *    (`src/lib/scheduler/jobs/registerReminders.ts`,
 *    `src/lib/scheduler/jobs/unmarkedRegisters.ts`).
 *
 * ONE READ, whoever asks: every per-course term (one equality on one field,
 * so no declared index), a handful of documents that each hold all of their
 * intakes. A job asks once a tick, before its first run; Publish once a
 * press. A run no intake names (a combined form's, or one made in the course
 * editor) is never in the set, so it acts as it always has. A day stored that
 * is not a whole date is no week 1.
 */

/** The runs the intakes of these terms name while their week 1 is not set. Pure. */
export function runsAwaitingWeekOneIn(terms: readonly PerCourseTerm[]): Set<string> {
  const out = new Set<string>();
  for (const term of terms) {
    for (const intakeId of term.programmeIds) {
      const entry = own(term.programmes, intakeId);
      if (!entry || !entry.runId) continue;
      if (entry.week1 === null || !isValidDateKey(entry.week1)) out.add(entry.runId);
    }
  }
  return out;
}

/** Every run waiting for its intake's week 1, read now. */
export async function readRunsAwaitingWeekOne(db: Firestore): Promise<Set<string>> {
  const snap = await db.collection(ROUNDS_COLLECTION).where("formVersion", "==", PER_COURSE_FORM_VERSION).get();
  const terms: PerCourseTerm[] = [];
  for (const doc of snap.docs) {
    const data = doc.data();
    // The query asks the database for per-course terms; each stored document is read by its own reader, which asks again.
    if (isPerCourseTerm(data)) terms.push(normalisePerCourseTerm(doc.id, data));
  }
  return runsAwaitingWeekOneIn(terms);
}
