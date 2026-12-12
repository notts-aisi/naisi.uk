import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { ADMISSION_PRIVATE_FIELD_LIMITS } from "@/lib/firestore/admissionApplicationPrivate";
import { accessRequirementsIn, accessRequirementsRef } from "../../applicant/accessRequirementsDoc";
import { isId } from "../../keys";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "../collections";
import { readerOf } from "./context";
import { NOT_STARTED, NO_SUCH_FORM } from "./model";
import { normaliseIntakeApplication } from "./normalise";
import { ApplyRefusal, isDeadInvitation, openContext, type Applicant } from "./store";
import { intakeTaking } from "./window";

/**
 * THE ACCESS-REQUIREMENTS ANSWER OF A PER-COURSE TERM, through a door of its
 * own.
 *
 * It is kept where the combined form keeps its own and as narrow
 * (`admissionApplicationPrivate/{termId}__{uid}`, `../../applicant/accessRequirementsDoc.ts`),
 * ONE PER PERSON PER TERM whatever number of applications they make. It is
 * never in an application, a snapshot or a saved answer, and nothing here
 * reads another person's: the id is built from the session's uid.
 *
 * ## Only beside an application
 *
 * A row is found again only through an application (it carries no uid of its
 * own), so it is written only inside a transaction that has read the caller's
 * application to THIS intake, started or sent. A save for an application that
 * does not exist writes nothing and says so.
 *
 * ## After sending
 *
 * The box stays editable after an application is sent, because what a person
 * needs in order to take part can change. A save through a SENT application
 * writes the term's private row and nothing else: the application document is
 * never written, so it is byte for byte what it was. Such a save does not need
 * the intake to be taking applications (a closed intake's applicant can still
 * tell us), only a term that takes writes, an intake that is shown to this
 * person and an application of their own on it. Beside an application not yet
 * sent, the same window as the application's own saves applies: the intake is
 * taking applications now. Every other change to a sent application is refused.
 *
 * Reading it back to its author needs no application, only a term and an
 * intake that exist.
 */

/** The caller's own answer for this term, or "" when they have written none. */
export async function loadOwnTermAccessRequirements(db: Firestore, termId: string, uid: string): Promise<string> {
  if (!isId(termId) || !isIdPart(uid)) return "";
  return accessRequirementsIn(await accessRequirementsRef(db, termId, uid).get());
}

export type AccessInput = { ok: true; value: string } | { ok: false; error: string };

/**
 * What a save was handed, held to the box's own limit. The answer is trimmed,
 * so a box of spaces is an empty box.
 */
export function readAccessInput(raw: unknown): AccessInput {
  if (typeof raw !== "string") {
    return { ok: false, error: "Your access-requirements answer arrived in a shape this site cannot read." };
  }
  const value = raw.trim();
  const max = ADMISSION_PRIVATE_FIELD_LIMITS.accessRequirements;
  if (value.length > max) {
    const over = value.length - max;
    return { ok: false, error: `The access-requirements box is ${over} character${over === 1 ? "" : "s"} over its limit of ${max}.` };
  }
  return { ok: true, value };
}

export async function saveOwnTermAccessRequirements(
  db: Firestore,
  user: Applicant,
  termId: string,
  intakeId: string,
  value: string,
  now: Date,
): Promise<string> {
  return db.runTransaction(async (tx: Transaction) => {
    const reader = readerOf(db, tx);
    const ctx = await openContext(db, reader, termId, intakeId, now, { needsTaking: false, uid: user.uid });
    const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(ctx.termId, ctx.intakeId, user.uid));
    const ownRef = accessRequirementsRef(db, termId, user.uid);
    const [snap, row] = await Promise.all([reader.doc(appRef), reader.doc(ownRef)]);
    if (!snap.exists) throw new ApplyRefusal(409, NOT_STARTED, { retry: true });
    const application = normaliseIntakeApplication(snap.id, snap.data());
    if (!application) throw new ApplyRefusal(409, NO_SUCH_FORM);
    // A declined or withdrawn invitation is no application any more: it answers as no application does.
    if (isDeadInvitation(application)) throw new ApplyRefusal(409, NOT_STARTED, { retry: true });
    if (!application.wasSent) {
      const taking = intakeTaking(ctx.view, now);
      if (!taking.ok) throw new ApplyRefusal(403, taking.sentence);
    }
    // When the answer CHANGED is kept on the row beside it, so an admin can be told it was changed after the
    // person sent (`../review/accessRequirements.ts`). A save that changes nothing keeps the time it had.
    const changed = accessRequirementsIn(row) !== value;
    tx.set(ownRef, changed ? { accessRequirements: value, accessRequirementsUpdatedAt: now } : { accessRequirements: value }, { merge: true });
    return value;
  });
}
