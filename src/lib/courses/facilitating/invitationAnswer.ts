import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { AVAILABILITY_COLLECTION, availabilityId } from "@/lib/applications/intakes/collections";
import { usualConfirmedSince } from "@/lib/applications/availability/model";
import { termRefusesWrites } from "@/lib/applications/intakes/writable";
import { isPerCourseTerm } from "@/lib/applications/normalise";
import { formRef } from "@/lib/applications/repo";
import { normalisePerCourseTerm } from "@/lib/applications/intakes/normalise";
import { own } from "@/lib/applications/keys";
import { isApprovedRole } from "@/lib/courses/facilitatorAsks/rules";
import { MAIN_CAMPUS_NEEDED } from "@/lib/courses/campusWords";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { courseIsOver, invitationLive, normaliseInvitation, type InvitationAnswer } from "./invitation";
import { invitationRef, recordAnswerIn } from "./invitationStore";
import * as I from "./invitationWords";
import { availabilityRecordOf, standingFor, standingHolds } from "./standing";
import { standingRef, writeStandingIn } from "./standingStore";

/**
 * THE ANSWER TO AN INVITATION TO FACILITATE, from the person invited and
 * nobody else: "Send" (their yes) or "I can’t this term" on their own page.
 *
 * YES, in ONE transaction: the invitation, their week, the run, the term and
 * their standing on the run are read; then the answer and their `why` on the
 * invitation, and their STANDING as a facilitator of the course
 * (`writeStandingIn`, `how: "invitation"`, `byUid` the person who invited
 * them, `at` now). Their yes settles it: nobody decides afterwards, and
 * nobody is emailed. Somebody whose standing already holds (added by hand in
 * the meantime) has their answer recorded and keeps the standing they have.
 *
 * A yes is refused, writing nothing, on a course no longer on the site, asked
 * FIRST, before anything of the person: the run there and not being
 * destroyed, neither completed nor cancelled, and still the one its intake
 * names on a term that is still there (the page's own "closed" answer, which
 * the page draws in the same states), then a term that takes writes. Then
 * until their main campus is said and their usual week has been confirmed
 * SINCE THE INVITATION WAS SENT, asked of the invitation's own moment
 * (`usualConfirmedSince`, the availability module's own question): the free
 * page's own parts on their page give both. It also needs a few words of why.
 *
 * NO records the answer alone; nothing of why is kept with it.
 *
 * Refused for anybody else: an invitation that is not the caller's own, or
 * whose email never went, is "There is no invitation here", the same as one
 * that does not exist, so a guessed address learns nothing. A second answer
 * is told it is answered. An answer after the day to answer by is taken:
 * nothing lapses.
 */

export type AnswerOutcome = { ok: true; answer: InvitationAnswer } | { ok: false; status: 400 | 403 | 404 | 409; error: string };

const refuse = (status: 400 | 403 | 404 | 409, error: string): AnswerOutcome => ({ ok: false, status, error });

export async function answerInvitation(
  db: Firestore,
  actor: SessionUser,
  inviteId: string,
  input: { answer: InvitationAnswer; why: string },
  now: Date = new Date(),
): Promise<AnswerOutcome> {
  const ref = invitationRef(db, inviteId);
  return db.runTransaction(async (tx): Promise<AnswerOutcome> => {
    const snap = await tx.get(ref);
    const invitation = snap.exists ? normaliseInvitation(snap.id, snap.data()) : null;
    // Not theirs, or never had, reads as not there.
    if (!invitation || invitation.uid !== actor.uid || !invitationLive(invitation)) return refuse(404, I.NOT_AN_INVITATION);
    // Still standing (an approved account), asked of the session itself, before their standing is read or written.
    if (!isApprovedRole(actor.role) || !isNamedWithStanding(actor, "courseFacilitating.uid", invitation.uid)) return refuse(403, I.ONLY_APPROVED);
    if (invitation.answer !== null) return refuse(409, I.ANSWERED_ALREADY);

    if (input.answer === "no") {
      recordAnswerIn(tx, ref, "no", "", now);
      return { ok: true, answer: "no" };
    }

    const [weekSnap, runSnap, termSnap, standingSnap] = await Promise.all([
      tx.get(db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(actor.uid))),
      tx.get(db.collection("courseRuns").doc(invitation.runId)),
      tx.get(formRef(db, invitation.termId)),
      tx.get(standingRef(db, invitation.runId, actor.uid)),
    ]);
    // Closed first, before anything is asked of the person: the run there and not being destroyed, and everything the
    // page asks before it draws the form (the intake still on the term and still naming this run, the run neither
    // completed nor cancelled), then a term that takes writes. Nobody is asked for a week and then told it has closed.
    if (!runSnap.exists || (runSnap.data() ?? {}).destroying === true || !termSnap.exists || !isPerCourseTerm(termSnap.data())) return refuse(409, I.CLOSED);
    const named = own(normalisePerCourseTerm(termSnap.id, termSnap.data()).programmes, invitation.intakeId);
    if (!named || named.runId !== invitation.runId || courseIsOver(normalizeCourseRun(runSnap.id, runSnap.data() ?? {}).status)) return refuse(409, I.CLOSED);
    const closed = termRefusesWrites(termSnap.data());
    if (closed) return refuse(409, closed);
    const record = weekSnap.exists ? availabilityRecordOf(weekSnap.data()) : null;
    if (record === null || record.mainCampus === null) return refuse(409, MAIN_CAMPUS_NEEDED);
    if (invitation.at === null || usualConfirmedSince(record, invitation.at) === null) return refuse(409, I.CONFIRM_WEEK_FIRST);
    if (!input.why) return refuse(400, I.SAY_WHY);

    recordAnswerIn(tx, ref, "yes", input.why, now);
    const standing = standingSnap.exists ? standingFor(standingSnap.data(), invitation.runId, actor.uid) : null;
    if (!standingHolds(standing)) {
      writeStandingIn(
        tx,
        db,
        {
          runId: invitation.runId,
          termId: invitation.termId,
          intakeId: invitation.intakeId,
          uid: actor.uid,
          role: "facilitator",
          how: "invitation",
          byUid: invitation.byUid,
        },
        now,
        standingSnap.exists,
      );
    }
    return { ok: true, answer: "yes" };
  });
}
