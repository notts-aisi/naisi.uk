import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { COURSE_AUDIT_COLLECTION, type CourseAuditKind } from "@/lib/firestore/courseAudit";
import { formatSiteDate } from "@/lib/datetime/siteTime";
import { canRunTerm } from "../../access";
import { accessRequirementsIn, accessRequirementsRef } from "../../applicant/accessRequirementsDoc";
import { isId, own } from "../../keys";
import { isApplicationForm, isPerCourseTerm } from "../../normalise";
import { formRef } from "../../repo";
import { UNNAMED_STAFF, firstWord } from "../../review/people";
import { normaliseIntakeApplication } from "../apply/normalise";
import { isReviewable, type IntakeApplicationDoc } from "../apply/model";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "../collections";
import { normalisePerCourseTerm } from "../normalise";
import { NOT_FOUND_ERROR } from "./model";

/**
 * AN ADMIN OPENING ONE APPLICANT'S ACCESS-REQUIREMENTS ANSWER ON A PER-COURSE
 * TERM, and the marker that says where there is something to open. This is
 * the per-course term's own door, beside Autumn's
 * (`../../../review/accessRequirements.ts`), which it does not change. It is
 * held to the same promises applicants are told:
 *
 *  - ONLY AN ADMIN. Not the intake's lead and not a reviewer. The refusal
 *    comes before anything is read, in the same words whatever was asked
 *    about, so it says nothing about what exists.
 *  - IT HAS TO BE ASKED FOR. Nothing that builds a review screen reaches this
 *    module (`tests/applications-d2-zeta-access-requirements-boundary.test.mjs`
 *    walks the import graph): the answer is never part of a page an admin
 *    merely opened. The two routes that import it are the only way in.
 *  - EVERY OPENING IS RECORDED, in the same log with the same fields as
 *    Autumn's (`courseAudit`, kind `access-requirements-read`): the answer
 *    and the line come out of ONE transaction, a read that found an empty box
 *    is recorded like any other, and the line carries the applicant's
 *    account id and never the answer or their name.
 *  - ONLY AN APPLICATION THE COMMITTEE READS: sent, and not kept back for a
 *    check. Nobody opens their own through the committee's screens.
 *
 * ## The marker
 *
 * {@link accessMarkersFor} tells an admin WHERE there is something to open: it
 * says that a person has written something in the box (never blank, never
 * only spaces), and, when the answer was last changed after the person's
 * earliest sent application of the term, the day it was. It says nothing of
 * the content, is not itself an opening, and is answered to an admin alone:
 * for anybody else the route says no and there is no key to be found in any
 * payload.
 *
 * The row is one per person per term (`admissionApplicationPrivate/{termId}__{uid}`),
 * so the marker shows on each of that person's applications in the term.
 */

/** The kind every opening of an access-requirements answer is recorded under, as Autumn's reader records it. */
export const INTAKE_ACCESS_REQUIREMENTS_READ_KIND = "access-requirements-read" satisfies CourseAuditKind;

export type Refusal = { ok: false; status: 403 | 404; error: string };
export type OpenedIntakeAccessRequirements = { ok: true; accessRequirements: string } | Refusal;

const NOT_FOUND: Refusal = { ok: false, status: 404, error: NOT_FOUND_ERROR };
export const ONLY_ADMINS_OPEN = "Only an admin can open an applicant’s access requirements.";

/** The time a stored row says its answer was last changed, or null (a row from before it was kept, or one that cannot be read). */
export function accessRequirementsChangedAt(data: unknown): Date | null {
  const raw = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  const at = raw.accessRequirementsUpdatedAt as { toDate?: () => Date } | Date | null | undefined;
  if (at instanceof Date) return Number.isNaN(at.getTime()) ? null : at;
  if (at && typeof at.toDate === "function") {
    const read = at.toDate();
    return read instanceof Date && !Number.isNaN(read.getTime()) ? read : null;
  }
  return null;
}

/**
 * Read one applicant's answer and record that it was read. `recordAs` is the
 * kind the read is logged under, and its type allows one value: it is an
 * argument so that a route cannot call this without naming, in its own
 * source, the record it is making.
 */
export async function openIntakeAccessRequirements(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  applicantUid: string,
  recordAs: typeof INTAKE_ACCESS_REQUIREMENTS_READ_KIND,
): Promise<OpenedIntakeAccessRequirements> {
  // Only an admin, asked before anything is read.
  if (!canRunTerm(user)) return { ok: false, status: 403, error: ONLY_ADMINS_OPEN };
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(applicantUid)) return NOT_FOUND;
  if (applicantUid === user.uid) return NOT_FOUND;
  const termRef = formRef(db, termId);
  const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, applicantUid));
  const ownRef = accessRequirementsRef(db, termId, applicantUid);
  const actorName = (user.displayName ?? "").trim() || UNNAMED_STAFF;
  return db.runTransaction(async (tx): Promise<OpenedIntakeAccessRequirements> => {
    const [termSnap, appSnap, ownSnap] = await Promise.all([tx.get(termRef), tx.get(appRef), tx.get(ownRef)]);
    if (!termSnap.exists) return NOT_FOUND;
    const stored = termSnap.data();
    if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return NOT_FOUND;
    const term = normalisePerCourseTerm(termSnap.id, stored);
    if (!own(term.programmes, intakeId)) return NOT_FOUND;
    const application = appSnap.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null;
    if (!application || !isReviewable(application)) return NOT_FOUND;
    if (application.termId !== termId || application.intakeId !== intakeId || application.uid !== applicantUid) return NOT_FOUND;

    tx.create(db.collection(COURSE_AUDIT_COLLECTION).doc(), {
      kind: recordAs,
      // A term is not a run: the run axis is empty and the term's id is kept.
      runId: "",
      roundId: termId,
      groupId: null,
      subjectUid: applicantUid,
      actorUid: user.uid,
      actorName,
      targetLabel: term.round.label,
      detail: `${firstWord(actorName)} opened an applicant’s access requirements.`,
      at: FieldValue.serverTimestamp(),
    });
    return { ok: true, accessRequirements: accessRequirementsIn(ownSnap) };
  });
}

/** What an admin is told about one person's box: that it has words in it, and whether they changed after sending. */
export type AccessMarker = {
  /** "Access requirements", or "Access requirements · updated after sending, 5 Feb 2027". Says nothing of the content. */
  label: string;
};

export type AccessMarkers = { ok: true; markers: Record<string, AccessMarker> } | Refusal;

export const ACCESS_MARKER = "Access requirements";
export const accessMarkerUpdated = (day: string) => `${ACCESS_MARKER} · updated after sending, ${day}`;

/** The earliest time any of these applications was sent, or null. A sent application counts whether or not it was kept back. */
function earliestSent(applications: readonly IntakeApplicationDoc[]): Date | null {
  let earliest: Date | null = null;
  for (const application of applications) {
    if (!application.wasSent || !application.sentAt) continue;
    if (earliest === null || application.sentAt.getTime() < earliest.getTime()) earliest = application.sentAt;
  }
  return earliest;
}

/**
 * The markers for every person who has applied to this intake and written
 * something in the box, for an ADMIN. Worked out here, on the server, from
 * the private rows and the applications; nothing of what was written leaves.
 * Anybody who is not an admin is refused before anything is read, so no
 * payload of theirs carries the key.
 */
export async function accessMarkersFor(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<AccessMarkers> {
  if (!canRunTerm(user)) return { ok: false, status: 403, error: ONLY_ADMINS_OPEN };
  if (!isId(termId) || !isIdPart(intakeId)) return NOT_FOUND;
  const termSnap = await formRef(db, termId).get();
  if (!termSnap.exists) return NOT_FOUND;
  const stored = termSnap.data();
  if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return NOT_FOUND;
  if (!own(normalisePerCourseTerm(termSnap.id, stored).programmes, intakeId)) return NOT_FOUND;

  // Everybody's applications to the term, for each person's earliest send; one equality, so no index.
  const snap = await db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).get();
  const byPerson = new Map<string, IntakeApplicationDoc[]>();
  const here = new Set<string>();
  for (const doc of snap.docs) {
    const read = normaliseIntakeApplication(doc.id, doc.data());
    if (!read || read.termId !== termId) continue;
    byPerson.set(read.uid, [...(byPerson.get(read.uid) ?? []), read]);
    // Only people whose application to THIS intake the committee reads.
    if (read.intakeId === intakeId && isReviewable(read) && read.uid !== user.uid) here.add(read.uid);
  }
  const uids = [...here];
  const markers: Record<string, AccessMarker> = {};
  if (uids.length === 0) return { ok: true, markers };
  const rows = await db.getAll(...uids.map((uid) => accessRequirementsRef(db, termId, uid)));
  rows.forEach((row, at) => {
    // Blank, or only spaces, is no marker.
    if (accessRequirementsIn(row).trim() === "") return;
    const changed = accessRequirementsChangedAt(row.data());
    const sent = earliestSent(byPerson.get(uids[at]) ?? []);
    markers[uids[at]] = {
      label:
        changed !== null && sent !== null && changed.getTime() > sent.getTime()
          ? accessMarkerUpdated(formatSiteDate(changed, { day: "numeric", month: "short", year: "numeric" }))
          : ACCESS_MARKER,
    };
  });
  return { ok: true, markers };
}
