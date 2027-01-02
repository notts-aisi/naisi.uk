import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { listForms, listTermsForHub, programmeNaming } from "@/lib/applications/handover/run";
import { namingProgrammeIn, type NamingProgramme } from "@/lib/courses/programmeLead";
import { own } from "../../keys";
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
 * With the two ids comes the intake's own name, as its offer email says it
 * ("You’re in: {course}, {term}"), from the same read.
 */
export async function intakeNamingRun(db: Firestore, runId: string): Promise<{ termId: string; intakeId: string; name: string } | null> {
  if (!runId) return null;
  return intakeNamingIn(await listTermsForHub(db), runId);
}

/** The intake of a per-course term that names the run, among terms read already; null for any other run. */
function intakeNamingIn(terms: Awaited<ReturnType<typeof listTermsForHub>>, runId: string): { termId: string; intakeId: string; name: string } | null {
  const naming = namingProgrammeIn(terms, runId);
  if (!naming) return null;
  const term = terms.find((each) => each.round.id === naming.roundId);
  if (term === undefined || !isPerCourseReading(term)) return null;
  return { termId: naming.roundId, intakeId: naming.programmeId, name: own(term.programmes, naming.programmeId)?.name.trim() ?? "" };
}

/** Whether an intake of a per-course term names this run (`intakeNamingRun`). */
export async function runNamedByIntake(db: Firestore, runId: string): Promise<boolean> {
  return (await intakeNamingRun(db, runId)) !== null;
}

/**
 * WHICH RULE OPENS A WEEK ON THIS RUN to somebody taking part (`weekOpensTo`'s
 * `perCourse`): true when an intake of a per-course term names it, so a week
 * opens to them once it is marked ready; false on a combined form's run and
 * a run nobody names, where a published week opens as it always has.
 *
 * When the terms cannot be read, the combined forms are read again on their
 * own. A run one of them names keeps the rule it always had (false): a failed
 * read never shuts a combined form's week. A run none of them names is
 * answered as an intake's (true, failing closed: only a week marked ready
 * opens). When that second read fails too, this throws, as a page or route
 * that asks failed before it asked anything (an error, and Try again).
 */
export async function runOpensWeeksWhenReady(db: Firestore, runId: string): Promise<boolean> {
  try {
    return await runNamedByIntake(db, runId);
  } catch {
    return programmeNaming(await listForms(db), runId) === null;
  }
}

/**
 * WHETHER AN INTAKE NAMES THIS RUN, OR NULL WHEN THAT CANNOT BE KNOWN, for a
 * caller that must store nothing on a guess. When the terms cannot be read,
 * the combined forms are read again on their own, as
 * `runOpensWeeksWhenReady` reads them: a run one of them names keeps what it
 * always was (false). A run none of them names, and a second read that fails
 * too, is null: not known, so the caller writes nothing.
 */
export async function runNamedByIntakeIfKnown(db: Firestore, runId: string): Promise<boolean | null> {
  return (await runNamingIfKnown(db, runId)).byIntake;
}

/**
 * `runNamedByIntakeIfKnown`'s answer (`byIntake`), with what it was read
 * from, for a caller that stores what a combined form's course has always
 * stored: `naming`, the programme that names the run (`namingProgrammeIn`)
 * as the same read found it, every term when they could be read and the
 * combined forms alone when not; and `unread`, true when the answer is not
 * known because the combined forms could not be read either.
 */
export async function runNamingIfKnown(db: Firestore, runId: string): Promise<{ byIntake: boolean | null; naming: NamingProgramme | null; unread: boolean }> {
  try {
    if (!runId) return { byIntake: false, naming: null, unread: false };
    const terms = await listTermsForHub(db);
    return { byIntake: intakeNamingIn(terms, runId) !== null, naming: namingProgrammeIn(terms, runId), unread: false };
  } catch {
    try {
      const forms = await listForms(db);
      return programmeNaming(forms, runId) === null ? { byIntake: null, naming: null, unread: false } : { byIntake: false, naming: namingProgrammeIn(forms, runId), unread: false };
    } catch {
      return { byIntake: null, naming: null, unread: true };
    }
  }
}

/**
 * WHICH OF THESE RUNS AN INTAKE OF A PER-COURSE TERM NAMES (`runNamedByIntake`
 * for each), with one read of the terms however many are asked about: for a
 * list of somebody's own courses, where one read each would be a read per
 * course on every page. Throws when the read fails, with no second read: it
 * is not the rule that opens a week (`runOpensWeeksWhenReady`, which fails
 * closed), and a caller decides what a failed read means for it.
 */
export async function runsNamedByIntake(db: Firestore, runIds: Iterable<string>): Promise<Set<string>> {
  const asked = [...new Set(runIds)].filter(Boolean);
  if (asked.length === 0) return new Set();
  const terms = await listTermsForHub(db);
  return new Set(asked.filter((runId) => intakeNamingIn(terms, runId) !== null));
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
