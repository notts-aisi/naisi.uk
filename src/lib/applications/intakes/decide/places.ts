import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { isId, own } from "../../keys";
import { isApplicationForm, isPerCourseTerm } from "../../normalise";
import { formRef } from "../../repo";
import type { IntakeApplicationDoc } from "../apply/model";
import { normaliseIntakeApplication } from "../apply/normalise";
import { INTAKE_APPLICATIONS_COLLECTION, isIdPart } from "../collections";
import { normalisePerCourseTerm } from "../normalise";
import type { OverPlaces } from "./model";
import { holdsAPlace } from "./state";

/**
 * PLACES, COUNTED, for one intake: the number of places set on it, how many
 * places are held, and how many of those have said they are coming.
 *
 *  - HELD is the one rule `holdsAPlace` asked of each of the intake's own
 *    applications: a sent acceptance that was not given back ("I can’t make
 *    it"), or an invitation that was accepted. A second place is a place
 *    held on this intake like any other. A reversal clears the result, so a
 *    reversed acceptance holds nothing, and a place staff ended (taken off
 *    the course, or recorded as having left it: `placeEnded`) holds nothing
 *    until they are put back.
 *  - COMING is those of them that said so: "I’m coming" to an acceptance, or
 *    an accepted invitation (taking it up is the saying). A place given by
 *    hand (`via: "hand"`) asks nobody anything, so it is coming from the
 *    moment it was given: never counted as an offer waiting for an answer.
 *  - No number set (`places` null) means nothing is ever checked against it.
 *
 * THE READ IS NARROW: only the intake's applications whose `result` is an
 * acceptance or an invitation, the only ones that can hold a place
 * (`termId` and `intakeId` equal, `result.outcome` in the two: equalities
 * alone, which need no declared index). A send reads it INSIDE its own
 * transaction (`./sendOne.ts`), so two sends racing for the last place meet:
 * the second reads the first one's result and is asked. Narrow because that
 * read holds what it reads until the send commits, and an application still
 * being written (an applicant's autosave) has no result, so it never waits on
 * a send. A transaction's reads are serializable, so an application that comes
 * to hold a place while the send is open still makes the send read again.
 *
 * STAFF ONLY. An applicant never reads a number of places or anything about
 * being over it: no applicant route and no public page reaches this file
 * (`tests/applications-boundary.test.mjs`).
 */

export type PlacesCount = {
  /** The number set on the intake, or null when none is. */
  places: number | null;
  /** Places held: sent acceptances not given back and accepted invitations, a second place included. */
  held: number;
  /** Of those held, how many are coming: said so, or given by hand. */
  coming: number;
};

type Counted = Pick<IntakeApplicationDoc, "termId" | "intakeId" | "uid" | "result" | "reply"> & {
  placeEnded?: IntakeApplicationDoc["placeEnded"];
  via?: IntakeApplicationDoc["via"];
};

/** Whether a place held is coming: "I’m coming", an invitation taken up, or a place given by hand, which asks nothing. */
function saysComing(app: Counted): boolean {
  if (app.via === "hand") return true;
  return app.reply?.answer === "coming" || app.reply?.answer === "accepted";
}

/**
 * The count over one intake's applications, pure. An application of another
 * term or intake is not counted, and neither is `exceptUid`'s, so a send can
 * count everybody else and add its own one.
 */
export function countPlaces(
  places: number | null,
  apps: Iterable<Counted>,
  where: { termId: string; intakeId: string; exceptUid?: string },
): PlacesCount {
  let held = 0;
  let coming = 0;
  for (const app of apps) {
    if (app.termId !== where.termId || app.intakeId !== where.intakeId || app.uid === where.exceptUid) continue;
    if (!holdsAPlace(app)) continue;
    held += 1;
    if (saysComing(app)) coming += 1;
  }
  return { places, held, coming };
}

/**
 * Whether `adding` more places held would go past the number set, and the two
 * numbers a sender is asked about when it would. Null when there is no number
 * set, nothing is added, or it fits.
 */
export function overPlaces(count: Pick<PlacesCount, "places" | "held">, adding: number): OverPlaces | null {
  if (count.places === null || adding <= 0) return null;
  const offers = count.held + adding;
  return offers > count.places ? { offers, places: count.places } : null;
}

/** The results that can hold a place: an acceptance, and an invitation once it is taken up. */
const PLACE_OUTCOMES = ["accept", "invitation"];

/**
 * The intake's applications that can hold a place (their result is one of
 * `PLACE_OUTCOMES`), read in the caller's transaction when it hands one, else
 * alone. `holdsAPlace` still decides which of them do.
 */
export async function readPlaceHolders(db: Firestore, termId: string, intakeId: string, tx?: Transaction): Promise<IntakeApplicationDoc[]> {
  const query = db
    .collection(INTAKE_APPLICATIONS_COLLECTION)
    .where("termId", "==", termId)
    .where("intakeId", "==", intakeId)
    .where("result.outcome", "in", PLACE_OUTCOMES);
  const snap = tx ? await tx.get(query) : await query.get();
  const out: IntakeApplicationDoc[] = [];
  for (const doc of snap.docs) {
    const read = normaliseIntakeApplication(doc.id, doc.data());
    if (read) out.push(read);
  }
  return out;
}

/**
 * THE ONE SERVER FUNCTION: for an intake of a per-course term, the number of
 * places set, how many are held and how many of those are coming. Null when
 * the term or the intake is not there. Asks nobody who is calling: the caller
 * is a staff reader or writer that has already asked who may.
 */
export async function readIntakePlaces(db: Firestore, termId: string, intakeId: string): Promise<PlacesCount | null> {
  if (!isId(termId) || !isIdPart(intakeId)) return null;
  const termSnap = await formRef(db, termId).get();
  const stored = termSnap.exists ? termSnap.data() : undefined;
  if (!stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) return null;
  const entry = own(normalisePerCourseTerm(termSnap.id, stored).programmes, intakeId);
  if (!entry) return null;
  return countPlaces(entry.places, await readPlaceHolders(db, termId, intakeId), { termId, intakeId });
}
