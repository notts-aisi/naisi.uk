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
 *    `src/lib/scheduler/jobs/unmarkedRegisters.ts`), and a lead's own
 *    "Remind" press is refused (the register Remind route);
 *  - the run is never moved to Running (the run status route), so the
 *    intake's Dates never take its week 1 as fixed before anybody set it.
 *
 * The older run editor asks which intake names a run (`readIntakeNaming`),
 * to show the run's first day as the intake's and to say, before a write the
 * database would refuse, that week 1 is set first.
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

/** The intake that names a run, as the older run editor needs it: whether its week 1 is set. */
export type IntakeNaming = { termId: string; intakeId: string; weekOneSet: boolean };

/** The one intake of these terms that names this run, or null when none does (or more than one does). Pure. */
export function intakeNamingIn(terms: readonly PerCourseTerm[], runId: string): IntakeNaming | null {
  if (!runId) return null;
  const found: IntakeNaming[] = [];
  for (const term of terms) {
    for (const intakeId of term.programmeIds) {
      const entry = own(term.programmes, intakeId);
      if (!entry || entry.runId !== runId) continue;
      found.push({ termId: term.round.id, intakeId, weekOneSet: entry.week1 !== null && isValidDateKey(entry.week1) });
    }
  }
  return found.length === 1 ? found[0] : null;
}

/** Every per-course term, read now: one equality on one field. */
async function readPerCourseTerms(db: Firestore): Promise<PerCourseTerm[]> {
  const snap = await db.collection(ROUNDS_COLLECTION).where("formVersion", "==", PER_COURSE_FORM_VERSION).get();
  const terms: PerCourseTerm[] = [];
  for (const doc of snap.docs) {
    const data = doc.data();
    // The query asks the database for per-course terms; each stored document is read by its own reader, which asks again.
    if (isPerCourseTerm(data)) terms.push(normalisePerCourseTerm(doc.id, data));
  }
  return terms;
}

/** Every run waiting for its intake's week 1, read now. */
export async function readRunsAwaitingWeekOne(db: Firestore): Promise<Set<string>> {
  return runsAwaitingWeekOneIn(await readPerCourseTerms(db));
}

/** The intake that names this run, read now, or null when none does. */
export async function readIntakeNaming(db: Firestore, runId: string): Promise<IntakeNaming | null> {
  return intakeNamingIn(await readPerCourseTerms(db), runId);
}
