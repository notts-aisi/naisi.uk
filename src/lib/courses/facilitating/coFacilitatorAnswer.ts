import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { IntakeApplicationDoc } from "@/lib/applications/intakes/apply/model";
import { normaliseIntakeApplication } from "@/lib/applications/intakes/apply/normalise";
import { promisedGroupsDay } from "@/lib/applications/intakes/apply/offerDays";
import { alreadyHoldsAPlace, holdsAPlace } from "@/lib/applications/intakes/apply/replyRules";
import { writeHandPlaceIn } from "@/lib/applications/intakes/byHand/place";
import {
  INTAKE_APPLICATIONS_COLLECTION,
  INTAKE_SETTINGS_COLLECTION,
  intakeApplicationId,
  intakeSettingsId,
  isIdPart,
} from "@/lib/applications/intakes/collections";
import { planHandOver } from "@/lib/applications/intakes/decide/handOver";
import { alongsideOf, isSecondPlaceBeside } from "@/lib/applications/intakes/heldAlongside";
import { normaliseIntakeSettings, normalisePerCourseTerm } from "@/lib/applications/intakes/normalise";
import { termRefusesWrites } from "@/lib/applications/intakes/writable";
import { isId, own } from "@/lib/applications/keys";
import { isApplicationForm, isPerCourseTerm } from "@/lib/applications/normalise";
import { formRef } from "@/lib/applications/repo";
import { runRef } from "@/lib/applications/handover/run";
import { isApprovedRole } from "@/lib/courses/facilitatorAsks/rules";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { courseEnrolmentId, normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { normalizeUser } from "@/lib/firestore/users";
import { goByNameOf } from "@/lib/names/staffName";
import { facilitatorApplicationFor, type FacilitatorApplication } from "./application";
import { facilitatorApplicationRef } from "./applicationStore";
import { sendCoFacilitatorAnswerEmail } from "./coFacilitatorEmails";
import { placeOnIntake } from "./coFacilitatorPlace";
import * as C from "./coFacilitatorWords";
import { courseIsOver } from "./invitation";
import * as I from "./invitationWords";
import { standingFor, standingHolds } from "./standing";
import { standingRef, writeStandingIn } from "./standingStore";

/**
 * THE ANSWER TO AN OFFER TO CO-FACILITATE, from the person offered and
 * nobody else: "Yes, I’ll co-facilitate" or "I’d rather take part as a
 * participant", on their own page of the application
 * (`/applications/<term>/<course>/facilitate`). The offer's email opens that
 * page; an answer counts only once pressed there.
 *
 * ## In ONE transaction
 *
 * Their application and the term are read; where they stand on the intake
 * (`placeOnIntake`, the one answer the offer's writer asked too: their own
 * record there and their seat on the run), and their standing on the run.
 * Then written together, or not at all:
 *
 *  - the answer and its time on the application (`answer`, `answeredAt`),
 *    once: a second answer is told it is answered;
 *  - for somebody with NO place on the intake, either answer, an ordinary
 *    place, written exactly as a place given by hand is, by its one writer
 *    (`src/lib/applications/intakes/byHand/place.ts`): `via: "hand"`,
 *    `addedByUid` the admin or lead who made the offer, no group, the day
 *    their group was promised by as the add writes it, a second place in the
 *    term marked as one by the offer's maker (only ever an admin: below),
 *    their row on the run, its count and the log's line. No email of the
 *    add's;
 *  - for yes, their standing as a co-facilitator of the run
 *    (`writeStandingIn`, `role: "co-facilitator"`, `how: "application"`,
 *    `byUid` the offer's maker), unless a standing of theirs already holds,
 *    which they keep.
 *
 * Somebody who holds a place already is given nothing more than the standing
 * (yes) or the answer alone (participant).
 *
 * Then ONE email to them, the owner's sentence for their answer
 * (`./coFacilitatorEmails.ts`), which their page says too, from the record.
 *
 * ## Refused, writing nothing
 *
 * Not theirs, not sent, not an offer to co-facilitate, or on no course of a
 * per-course term: "There is no offer here." (the same for every reason, so a
 * guessed address learns nothing). An account no longer approved: the
 * invitation's sentence. Answered already. A course no longer on the site
 * (the run gone, being destroyed, completed or cancelled, no longer the one
 * its intake names, taken off its term) or a term that takes no writes: the
 * invitation's sentence, or the term's. What they held when offered has
 * changed since (a new application, an offer of a place waiting, a place that
 * ended): "Your place on this course has changed since this offer was made,
 * so it can’t be answered here." An answer after the day to answer by is
 * taken: nothing lapses.
 *
 * A SECOND PLACE IN A TERM IS AN ADMIN'S ALONE, here as at the offer and as
 * at an invitation's yes (`replyStore.ts`): an answer that would write a
 * place on this intake while they hold a place on another course of the
 * term (not one held alongside) is refused with the invitation's sentence
 * (`alreadyHoldsAPlace`, naming that other course), writing nothing and
 * emailing nobody, unless the offer was an admin's made as a second place
 * (`offeredAsSecondPlace`, set by the offer's own transaction, which refuses
 * anybody else such an offer). An offer made while they held nothing, by an
 * admin or a lead, is not an admin's say on a second place. An answer that
 * writes no place is not asked.
 */

export type AnswerOutcome =
  | { ok: true; answer: C.CoFacilitatorAnswer; line: string; emailed: boolean }
  | { ok: false; status: 403 | 404 | 409; error: string };

const refuse = (status: 403 | 404 | 409, error: string): { ok: false; status: 403 | 404 | 409; error: string } => ({ ok: false, status, error });

/** Their answer as a request carries it, or null. */
export const answerIn = (value: unknown): C.CoFacilitatorAnswer | null => C.CO_FACILITATOR_ANSWERS.find((each) => each === value) ?? null;

/**
 * A SECOND PLACE IN THE TERM THAT NO ADMIN GAVE, for an offer to somebody who holds nothing on the intake (so that
 * their answer, either way, would write a place there). The answer asks it below, before it writes a place; the two
 * readers of an open offer ask the same (the person's own card, `./applyPage.ts`, and the places open offers hold,
 * `openOffersTakingAPlace`), so an offer it refuses is drawn closed and holds no place, and the three cannot differ.
 *
 *  - `placeHeldElsewhere`: of their own applications of the term (each as `normaliseIntakeApplication` reads it), the
 *    first that holds a place on another course this intake's settings do not hold alongside it, or null.
 *  - `secondPlaceNoAdminGave`: that place when the offer is not an admin's made as a second place
 *    (`offeredAsSecondPlace`, read strictly), else null: the answer is refused beside it.
 *  - `secondPlaceRefusal`: what the person is told then, the invitation's sentence, naming that course.
 */
export function placeHeldElsewhere(
  termId: string,
  intakeId: string,
  uid: string,
  theirs: readonly (IntakeApplicationDoc | null)[],
  settings: { heldAlongside: readonly string[] } | null,
): IntakeApplicationDoc | null {
  return (
    theirs.find(
      (other): other is IntakeApplicationDoc =>
        other !== null && other.uid === uid && holdsAPlace(other) && isSecondPlaceBeside({ termId, intakeId }, other, alongsideOf(settings)),
    ) ?? null
  );
}

export const secondPlaceNoAdminGave = (
  offer: Pick<FacilitatorApplication, "offeredAsSecondPlace">,
  heldElsewhere: IntakeApplicationDoc | null,
): IntakeApplicationDoc | null => (heldElsewhere !== null && offer.offeredAsSecondPlace !== true ? heldElsewhere : null);

export const secondPlaceRefusal = (programmes: Readonly<Record<string, { name: string }>>, held: Pick<IntakeApplicationDoc, "intakeId">): string =>
  alreadyHoldsAPlace(own(programmes, held.intakeId)?.name ?? "");

export async function answerCoFacilitatorOffer(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  answer: C.CoFacilitatorAnswer,
  now: Date = new Date(),
): Promise<AnswerOutcome> {
  const uid = actor.uid;
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(uid)) return refuse(404, C.NO_OFFER);
  const first = await formRef(db, termId).get();
  const firstStored = first.exists ? first.data() : undefined;
  if (!firstStored || isApplicationForm(firstStored) || !isPerCourseTerm(firstStored)) return refuse(404, C.NO_OFFER);
  const named = own(normalisePerCourseTerm(first.id, firstStored).programmes, intakeId);
  const runId = named?.runId && isId(named.runId) ? named.runId : null;
  if (!runId) return refuse(404, C.NO_OFFER);
  const ref = facilitatorApplicationRef(db, runId, uid);

  type Planned = { ok: true; to: string; firstName: string; courseName: string };
  const planned = await db.runTransaction(async (tx): Promise<Planned | ReturnType<typeof refuse>> => {
    const [termSnap, recordSnap] = await Promise.all([tx.get(formRef(db, termId)), tx.get(ref)]);
    const record = recordSnap.exists ? facilitatorApplicationFor(recordSnap.data(), runId, uid) : null;
    // Not theirs, not sent or not an offer reads as not there.
    if (!record || !record.sentAt || record.termId !== termId || record.intakeId !== intakeId || record.decision !== "co-facilitator") {
      return refuse(404, C.NO_OFFER);
    }
    if (!isApprovedRole(actor.role) || !isNamedWithStanding(actor, "courseFacilitating.uid", record.uid)) return refuse(403, I.ONLY_APPROVED);
    if (record.answer !== null) return refuse(409, C.ANSWERED_ALREADY);

    // Closed first, before anything of their place: the course still on the site and its intake still naming this run.
    const stored = termSnap.exists ? termSnap.data() : undefined;
    if (!stored || !isPerCourseTerm(stored)) return refuse(409, I.CLOSED);
    const term = normalisePerCourseTerm(termSnap.id, stored);
    const entry = own(term.programmes, intakeId);
    const runSnap = await tx.get(runRef(db, runId));
    if (!entry || entry.runId !== runId || entry.closed || !runSnap.exists || (runSnap.data() ?? {}).destroying === true) return refuse(409, I.CLOSED);
    if (courseIsOver(normalizeCourseRun(runSnap.id, runSnap.data() ?? {}).status)) return refuse(409, I.CLOSED);
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);

    const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid));
    const [appSnap, seatSnap, standingSnap, accountSnap, makerSnap] = await Promise.all([
      tx.get(appRef),
      tx.get(db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid))),
      tx.get(standingRef(db, runId, uid)),
      tx.get(db.collection("users").doc(uid)),
      record.byUid && isIdPart(record.byUid) ? tx.get(db.collection("users").doc(record.byUid)) : Promise.resolve(null),
    ]);
    const seat = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
    const place = placeOnIntake(appSnap.exists ? { id: appSnap.id, raw: (appSnap.data() ?? {}) as Record<string, unknown> } : null, seat);
    if (place.kind === "refused") return refuse(409, C.PLACE_CHANGED);
    const account = normalizeUser(uid, accountSnap.exists ? (accountSnap.data() ?? {}) : {});

    // No place yet: the one the offer said they would take, given as a place by hand is, by whoever made the offer.
    let givesAPlace = false;
    if (place.kind === "none") {
      const plan = await planHandOver(db, tx, termId, intakeId, entry, uid, now);
      // The hand-over refused (a row on the run that is not a place, a draft run that cannot open): the course may well
      // be running, so the person is told only to try again, the house's sentence; the reason is for the log alone.
      if (!plan.ok) {
        console.error("[co-facilitator answer] the hand-over refused the place", runId, plan.error);
        return refuse(409, C.COULD_NOT_ANSWER);
      }
      // An accepted row already on the run is a place held there by another door: nothing more is written.
      if (!plan.rowExists || plan.reopen) {
        const [settingsSnap, mine] = await Promise.all([
          tx.get(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId))),
          tx.get(db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).where("uid", "==", uid)),
        ]);
        const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
        const heldElsewhere = placeHeldElsewhere(termId, intakeId, uid, mine.docs.map((doc) => normaliseIntakeApplication(doc.id, doc.data())), settings);
        // A SECOND PLACE IN A TERM IS AN ADMIN'S ALONE, wherever the place is taken: the place this answer would write is
        // one beside a place they hold on another course of the term, and only an admin's offer made as a second place
        // (marked so at the offer, when they already held that other place) lets it through. Whoever made the offer,
        // anything else is refused with the invitation's sentence, writing nothing.
        const refusedBeside = secondPlaceNoAdminGave(record, heldElsewhere);
        if (refusedBeside !== null) return refuse(409, secondPlaceRefusal(term.programmes, refusedBeside));
        const secondPlace = heldElsewhere !== null;
        const groupsOut = (runSnap.data() ?? {}).allocationPublishedAt != null;
        const promised = groupsOut ? null : promisedGroupsDay(plan.read.run.groupsGoOutOn, londonDateKey(now));
        const maker = makerSnap?.exists ? normalizeUser(record.byUid, makerSnap.data() ?? {}) : null;
        tx.update(ref, { answer, answeredAt: now });
        writeHandPlaceIn(tx, db, {
          appRef,
          overwrite: appSnap.exists,
          termId,
          intakeId,
          courseId: entry.courseId,
          uid,
          email: account.email ?? "",
          displayName: account.displayName ?? "",
          addedByUid: record.byUid,
          actorName: maker?.displayName ?? "",
          now,
          groupsBy: promised ? plan.read.run.groupsGoOutOn : undefined,
          secondPlaceByUid: secondPlace ? record.byUid || null : null,
          plan,
          termLabel: term.round.label,
          shortName: entry.shortName || entry.name,
        });
        givesAPlace = true;
      }
    }
    if (!givesAPlace) tx.update(ref, { answer, answeredAt: now });

    const standing = standingSnap.exists ? standingFor(standingSnap.data(), runId, uid) : null;
    if (answer === "yes" && !standingHolds(standing)) {
      writeStandingIn(
        tx,
        db,
        { runId, termId, intakeId, uid, role: "co-facilitator", how: "application", byUid: record.byUid },
        now,
        standingSnap.exists,
      );
    }
    return { ok: true, to: account.email ?? "", firstName: firstWord(goByNameOf(accountSnap.data() ?? {}) ?? ""), courseName: entry.name };
  });
  if (!planned.ok) return planned;

  const emailed = planned.to
    ? await sendCoFacilitatorAnswerEmail({ answer, to: planned.to, firstName: planned.firstName, courseName: planned.courseName, byUid: uid, runId })
    : false;
  return { ok: true, answer, line: C.ANSWER_LINE[answer](planned.courseName), emailed };
}
