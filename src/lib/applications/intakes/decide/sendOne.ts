import "server-only";
import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { isReviewable } from "../apply/model";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { outcomeCopy, sendIntakeOutcome } from "@/lib/email/intakeOutcome";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import type { SessionUser } from "@/lib/firebase/session";
import { own } from "../../keys";
import { formRef } from "../../repo";
import { approveWaiting, inviterStillMay, isWaiting, readAccountToApprove } from "../accountApproval";
import { canDecide, roleOnIntake } from "../access";
import { accessOfIntake } from "../review/world";
import { normaliseIntakeApplication } from "../apply/normalise";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "../collections";
import { INTAKE_DECISIONS_COLLECTION } from "../staffCollections";
import { termRefusesWrites } from "../writable";
import { OFFERS_WAIT_FOR_CERTIFICATE_RULE } from "../certificateRuleWords";
import { offersWaitForCertificateRule } from "../offerHold";
import { WAITS_FOR_AN_ADMIN, refuseForAnAdmin, waitsForAnAdmin } from "./adminFirst";
import { claimEmailResult, finishAfterSend, releaseEmail, releaseEmailMayHaveGone, type StillStands } from "./emailMarker";
import { finalWasSent, interviewIsOpen, pendingOutcome, readDecisionFacts } from "./facts";
import { applyHandOver, planHandOver } from "./handOver";
import { applyInvitation, planInvitation, type InvitationPlan } from "./invite";
import {
  ALREADY_SENT_NO_CHANGE,
  COULD_NOT_SEND_DECISION,
  DECIDED_OFFLINE,
  FINAL_AFTER_MET,
  EMAIL_KIND_OF,
  MAX_SENDS,
  NEEDS_THE_MESSAGE,
  NOTHING_DECIDED,
  NOTHING_TO_SEND,
  NOT_FOUND_ERROR,
  NOT_SENT_APPLICATION,
  ONLY_THE_INVITED_COURSES_DECIDERS,
  SECOND_PLACE_ADMIN_ONLY,
  SENT_TOO_OFTEN,
  overPlacesQuestion,
  replyByGone,
  testFirst,
  type DecideOutcome,
  type OverPlaces,
} from "./model";
import { outcomeTestIsCurrent } from "./outcomeTest";
import { countPlaces, overPlaces, readPlaceHolders } from "./places";
import { holdsAPlace } from "./state";
import { alongsideOf, isSecondPlaceBeside } from "../heldAlongside";
import { OUTCOME_KIND_LABEL, type OutcomeEmailKind } from "./words";
import type { ResultMeeting } from "../apply/outcome";
import { offerPromise, weekOneFirst, type OfferDays } from "../apply/offerDays";
import type { OfferGroup } from "../apply/outcome";
import { groupOfferDays, notMeeting, offerGroupNow, placesLeftWithThis, readLiveGroupIn } from "./offerGroup";
import { seatsOfOpenOffers } from "../placing/openOfferSeats";
import type { IntakeDecisionDoc } from "../review/decision";
import type { Done, Refusal } from "./store";

/**
 * SENDING ONE DECISION: the only moment anything here changes an applicant's
 * own document.
 *
 * ONE TRANSACTION. It reads the term, the intake and its settings, the
 * decision and the application, and the person's other applications to this
 * term (for a second place), and REFUSES when:
 *
 *  - the caller is not a decider of this intake, or it is their own
 *    application (`canDecide`): "Not found", whatever the reason;
 *  - the term takes no writes;
 *  - the application is not there, or not sent;
 *  - then, and only then, the decision waits for an admin and the caller is
 *    not one (`./adminFirst.ts`): 403 with the marker's words and the marker,
 *    the showing recorded;
 *  - nothing is waiting to be sent, because nothing was decided, it is on
 *    hold, or what is decided was sent already;
 *  - the decision has had twelve things sent already (an interview and the
 *    waiting list are not final, so the same person can be sent more than
 *    one; the record keeps twelve);
 *  - the email that goes with this outcome has not been tested to somebody's
 *    own address for THIS intake as it is worded now (`outcomeTestIsCurrent`);
 *  - it is a SECOND PLACE (an accept for somebody who already holds a place
 *    on another intake of the term) and the caller is not an admin, or the
 *    admin has not written their message;
 *  - it is an accept and the person cannot be handed onto the intake's run;
 *  - it is an accept and the intake has no day for its groups to go out, or
 *    that day has gone in London: the offer promises it, so with none it
 *    says to set it and where (`../apply/offerDays.ts`). A place that NAMES A
 *    GROUP (the decision's `groupId`, or "Offer and send now"'s) is never
 *    asked this: it promises no day. It is refused instead when that group no
 *    longer meets or has no first session its email can name, and it is
 *    asked about its group's places as about the intake's (`./offerGroup.ts`);
 *  - it is an accept and the intake's week 1 is not set: the place's email
 *    says the day it starts, so it says to set it and where (`weekOneFirst`),
 *    a second place included, as the day groups go out is asked of one;
 *  - it is an accept and the day to reply by set for offers has gone;
 *  - it is an accept, the intake has a number of places, the places held
 *    with this one would go past it, and the caller has not said yes to
 *    that (`confirmOverPlaces`). The refusal carries the two numbers, and the
 *    same send made again with the yes goes. The count is read INSIDE this
 *    transaction (`./places.ts`), so two sends racing for the last place
 *    meet: whichever commits second has read the first one's result and is
 *    asked.
 *
 * OFFER AND SEND NOW (`offerNow`) is a place decided and sent in this same
 * transaction, from one application's page: it may be chosen where the
 * decide panel could choose a place (`offerNowRefusal`), it replaces whatever
 * was decided and waiting or on hold, and every refusal above is asked of it
 * exactly as of any send. Refused, nothing is decided either.
 *
 * ANY DECIDER'S ACCEPTANCE IS SENT, the first or not, an admin's or the
 * lead's (a second place stays an admin's). Sending one never starts the
 * course's run and never closes applications: a run still a draft moves on to
 * Applications open in the same transaction (`./handOver.ts`).
 *
 * It then writes TOGETHER: the decision (`sentAt`, `sentByUid`, one entry in
 * `sent`) and the person's `result`, and for an accept the hand-over onto the
 * run (`./handOver.ts`). An accept carries the intake's day to reply by as it
 * is set now (`offerReplyBy`), on that entry and on the result, and is refused
 * when that day has already gone in London; with none set it asks for none.
 * It keeps the day it promised the group by on both too, and the day week 1
 * starts on the entry. A second place keeps none of the three: its email is
 * the admin's own message and names no day. Every place keeps its email's
 * subject and plain-text part on its entry (`outcomeCopy`), drawn from what the
 * email itself is drawn from, for "Read the email".
 *
 * THE EMAIL goes AFTER the commit, once, behind a claimed marker
 * (`./emailMarker.ts`). A person whose application is declined is sent
 * nothing, and "on hold" is never sent at all: neither has an email kind.
 * The waiting list is sent like any outcome, and is not final: the person
 * holds no place and is counted against none.
 * What an email cannot do is undo a send: a failure is logged and told, the
 * application stays sent, and the claim is let go so the email can be sent
 * again from the row (`./resend.ts`).
 */

export type SentDecision = {
  /** What was sent; null for a reversal, which is a message and no outcome. */
  outcome: DecideOutcome | null;
  kind: OutcomeEmailKind | null;
  secondPlace: boolean;
  /** Where the emailed copy goes, or "" when the application carries no address. */
  to: string;
  course: string;
  term: string;
  message: string;
  bookingLink: string;
  otherCourse: string;
  wording: { subject: string; body: string } | null;
  /** The marker's path, on the decision document (or on the application, for an invitation). */
  marker: string;
  markerOn?: "application";
  handedOver: boolean;
  /** An accept went out and the account is still waiting, because its university email is not confirmed: approve it from Approvals. */
  accountStillWaiting?: true;
  /** The intake whose application page the email links to, when it is not this one (an invitation made by a suggestion). */
  linkIntakeId?: string;
  /** The person's first name, for the greeting of the waiting list and the interview. */
  firstName?: string;
  /** An interview's day, time and place or link (`./interview.ts`). */
  meeting?: ResultMeeting | null;
  /** The first name of whoever sent an interview, as staff are named to applicants. */
  senderName?: string;
  /** The interview changes the day, time or place of one still open. */
  moved?: true;
  /** A place's days, as its email says them: when week 1 starts, the day the group is promised by, the day to answer by. */
  offer?: OfferDays;
  /** A reversal only: whether a place on the run was given back (false: there was none to give). */
  placeGivenBack?: boolean;
  /**
   * A reversal of a suggestion that made an invitation only: what became of that invitation. "withdrawn" when the
   * person had not answered it (their page no longer shows it), "accepted" when they had, which the reversal leaves
   * alone, with the invitation's course and the person's name for the admin to be told.
   */
  invitation?: { state: "withdrawn" | "accepted"; course: string; person: string };
};

/** Said when a claim is refused because the decision it was planned for has changed since. */
export const DECISION_CHANGED_SINCE = "the decision has changed since";

/**
 * Whether the decision an email was planned for still stands, asked inside the claim's own transaction of the
 * decision as that transaction reads it. For a send's marker (`emails.s{r}_{i}`): the reversal count is `r`, that
 * entry of `sent` is still there, and the person's `result` is still set. For a reversal's marker (`emails.r{n}`):
 * that reversal is the latest. For an invitation (a marker on the application): its `result` is still set. A marker
 * this cannot read does not stand.
 */
export function decisionStillStands(sent: Pick<SentDecision, "marker" | "markerOn">, applicationRef: DocumentReference): StillStands {
  const send = /^emails\.s(\d{1,3})_(\d{1,3})$/.exec(sent.marker);
  const reversal = /^emails\.r(\d{1,3})$/.exec(sent.marker);
  return async (tx, data) => {
    const has = (v: unknown): boolean => v !== undefined && v !== null;
    if (sent.markerOn === "application") return has(data.result);
    const reversals = Array.isArray(data.reversals) ? data.reversals.length : 0;
    if (reversal) return reversals === Number(reversal[1]) && (!Array.isArray(data.sent) || data.sent.length === 0);
    if (!send) return false;
    const list = Array.isArray(data.sent) ? data.sent : [];
    if (reversals !== Number(send[1]) || !has(list[Number(send[2])])) return false;
    const application = await tx.get(applicationRef);
    return application.exists && has((application.data() ?? {}).result);
  };
}

/** What became of an email: whether it went, and if not, in a few words why. */
export type Delivery = { emailed: boolean; why: string | null };

/** A refusal of a send, which carries the two numbers when it is the question about going past the places. */
export type SendRefusal = Refusal & { overPlaces?: OverPlaces };

export async function sendDecision(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  input: { message: string; confirmOverPlaces?: boolean; offerNow?: boolean; groupId?: string | null },
  now: Date = new Date(),
): Promise<Done<SentDecision> | SendRefusal> {
  if (!isIdPart(uid) || !isIdPart(intakeId)) return { ok: false, status: 404, error: NOT_FOUND_ERROR };
  const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

  const result = await db.runTransaction(async (tx): Promise<Done<SentDecision> | SendRefusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);
    if (!facts) return refuse(404, NOT_FOUND_ERROR);
    // WHO MAY, from the entry this transaction read: a decider of this intake, never on their own application.
    if (!canDecide(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);
    const { stored } = facts;
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const { app, decision, entry, settings } = facts;
    if (!app || !isReviewable(app)) return refuse(409, NOT_SENT_APPLICATION);
    // AN OFFER OF A PLACE IS HELD while the hosting config says so (`../offerHold.ts`): a place decided and waiting, or
    // "Offer and send now", a second place included; and a suggestion of a course joined by invitation, which IS an
    // invitation and is accepted on the person's own page. Asked before anything is written, the admin's marker included.
    const waitingNow = decision !== null && !decision.unreadable ? pendingOutcome(decision) : null;
    const suggestedNow = waitingNow === "suggest" ? (decision?.suggestedIntake ?? null) : null;
    const invitesNow = suggestedNow !== null && suggestedNow.termId === termId && own(facts.term.programmes, suggestedNow.intakeId)?.joinMode === "invitation";
    const offers = input.offerNow === true || waitingNow === "accept" || invitesNow;
    if (offers && offersWaitForCertificateRule()) return refuse(409, OFFERS_WAIT_FOR_CERTIFICATE_RULE);
    // Only now, on a sent application of this intake the caller may decide: whether an admin decides this one
    // (`./adminFirst.ts`), for a send and "Offer and send now" alike. Nothing is written.
    if (await waitsForAnAdmin(db, tx, actor, facts.access, uid)) return WAITS_FOR_AN_ADMIN;
    // OFFER AND SEND NOW decides a place and sends it in this one transaction, where choosing a place could be made:
    // never after something final went, and after an interview only once they have met. Whatever was decided and
    // waiting, or on hold, is replaced by the place. Every check below is a send's, asked exactly as for any send.
    const offerNow = input.offerNow === true;
    if (offerNow) {
      const why = offerNowRefusal(decision);
      if (why) return refuse(409, why);
    } else {
      if (!decision) return refuse(409, NOTHING_DECIDED);
      if (decision.unreadable) return refuse(409, DECIDED_OFFLINE);
    }
    const pending = offerNow ? "accept" : pendingOutcome(decision);
    if (pending === null) return refuse(409, decision?.wasSent ? NOTHING_TO_SEND : NOTHING_DECIDED);
    const outcome = pending as DecideOutcome;
    const sentBefore = decision?.sent.length ?? 0;
    const reversalsBefore = decision?.reversals.length ?? 0;
    // The record keeps twelve sends, and its email markers are numbered by them, so a thirteenth is refused.
    if (sendsStored(facts.decisionRaw, sentBefore) >= MAX_SENDS) return refuse(409, SENT_TOO_OFTEN);
    // A result is only ever written by a send, so one with nothing sent behind it cannot be read as fresh.
    if (app.resultWasSent && sentBefore === 0) return refuse(409, NOTHING_TO_SEND);

    // Whether this accept is a second place: the person already holds one on another intake of this term.
    let secondPlace = false;
    if (outcome === "accept") {
      const others = await tx.get(db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).where("uid", "==", uid));
      for (const doc of others.docs) {
        const read = normaliseIntakeApplication(doc.id, doc.data());
        if (read && read.uid === uid && holdsAPlace(read) && isSecondPlaceBeside({ termId, intakeId }, read, alongsideOf(settings))) secondPlace = true;
      }
    }
    const message = input.message.trim();
    if (secondPlace) {
      if (roleOnIntake(actor, facts.access) !== "admin") return refuse(403, SECOND_PLACE_ADMIN_ONLY);
      if (!message) return refuse(400, NEEDS_THE_MESSAGE);
    }

    const suggested = outcome === "suggest" && decision ? decision.suggestedIntake : null;
    const otherEntry = suggested && suggested.termId === termId ? own(facts.term.programmes, suggested.intakeId) : undefined;
    if (outcome === "suggest" && !otherEntry) return refuse(409, NOTHING_TO_SEND);

    // A suggestion of an intake that is by invitation IS an invitation: one send makes both, and the person is
    // emailed the Invitation alone. Only somebody who may invite to THAT course can send it.
    let invitation: InvitationPlan | null = null;
    if (suggested && otherEntry && otherEntry.joinMode === "invitation") {
      const there = { termId, intakeId: suggested.intakeId, uid };
      if (!canDecide(actor, accessOfIntake(termId, suggested.intakeId, otherEntry), there)) return refuse(403, ONLY_THE_INVITED_COURSES_DECIDERS);
      // A suggestion of an invitation-only course is an invitation, so it is a second place when the person holds one.
      const planned = await planInvitation(db, tx, termId, suggested.intakeId, otherEntry, uid, { isAdmin: roleOnIntake(actor, facts.access) === "admin", message });
      if (!planned.ok) return planned;
      invitation = planned.plan;
    }

    const baseKind = EMAIL_KIND_OF[outcome];
    const kind: OutcomeEmailKind | null = secondPlace || invitation?.secondPlace ? "second-place" : invitation ? "invitation" : baseKind;
    // The Invitation's test was asked of the invited course's own settings, by the plan.
    if (kind && !invitation && (!settings || !outcomeTestIsCurrent(kind, settings))) return refuse(409, testFirst(OUTCOME_KIND_LABEL[kind]));

    // A place approves an account that is still waiting. Read here, before the first write; approved below, in this
    // transaction and in the name of the decider who sent it (an admin, or this intake's lead: `canDecide` said so).
    const account = outcome === "accept" ? await readAccountToApprove(tx, db.collection("users").doc(uid)) : null;
    // The decider's own record too, when there is an account to approve: approving is the one write here that changes
    // what somebody may do on the whole site, so who may is asked of the record this transaction read, as the
    // Approvals page's own writer asks it, and not of a session made before a change of role.
    const approver = account && isWaiting(account) ? await tx.get(db.collection("users").doc(actor.uid)) : null;

    const plan = outcome === "accept" ? await planHandOver(db, tx, termId, intakeId, entry, uid, now) : null;
    if (plan && !plan.ok) return refuse(409, plan.error);

    // A PLACE THAT NAMES A GROUP (`./offerGroup.ts`): the group chosen with the decision, or with "Offer and send now".
    // A second place names none: its email is the admin's own message. The group must still meet, and its first
    // session must be one the email can name; it is read here, before anything is written.
    const namedGroupId = outcome === "accept" && !secondPlace ? (offerNow ? (input.groupId ?? null) : (decision?.groupId ?? null)) : null;
    let offered: OfferGroup | null = null;
    let offeredDoc: Awaited<ReturnType<typeof readLiveGroupIn>> = null;
    if (namedGroupId && plan && plan.ok) {
      offeredDoc = await readLiveGroupIn(tx, db, plan.runId, namedGroupId);
      if (!offeredDoc) return refuse(409, notMeeting(null));
      const kept = offerGroupNow(plan.read.run, offeredDoc, now);
      if (!kept.ok) return refuse(409, kept.error);
      offered = kept.group;
    }

    // THE DAY TO REPLY BY: a place asks for the intake's day as it is set now, copied onto this send and onto the
    // person's own result, so a later change of the setting leaves this offer as it was sent. A day already gone in
    // London is never asked for. A second place asks for none (its email is the admin's own message and names no day),
    // and every other outcome carries none.
    const replyBy = outcome === "accept" && !secondPlace ? (settings?.offerReplyBy ?? null) : null;
    if (replyBy && replyBy < londonDateKey(now)) return refuse(409, replyByGone(formatRunStartShort(replyBy) ?? replyBy));
    // THE PROMISE: a place names the day its group's day, time and campus will be confirmed by, the day the intake's
    // groups go out, as its run stores it. With no such day, or one already gone in London, nothing is sent.
    // A place that names a group promises no day: it names the group, so it is never asked this.
    const promise = plan && plan.ok && !offered ? offerPromise({ week1: entry.week1, groupsGoOutOn: plan.read.run.groupsGoOutOn, replyBy }, londonDateKey(now)) : null;
    if (promise && !promise.ok) return refuse(409, promise.error);
    // WEEK 1 FIRST: a place is never sent while the intake's week 1 is not set, so its email always says the day.
    const noWeekOne = plan ? weekOneFirst(entry.week1) : null;
    if (noWeekOne) return refuse(409, noWeekOne);
    // The days a place's email names, kept on its send and the day it promised on the person's own result: a second
    // place's email names none of them, so it keeps none.
    const promised = promise && promise.ok && plan && plan.ok && !secondPlace ? { groupsBy: plan.read.run.groupsGoOutOn as string, week1: entry.week1 } : null;

    // PLACES, COUNTED, in this transaction: an acceptance that would take the places held past the number set is
    // asked about first, whoever sends it. Everybody else's applications are counted, and this one is added.
    if (outcome === "accept" && (entry.places !== null || offeredDoc) && input.confirmOverPlaces !== true) {
      const holders = await readPlaceHolders(db, termId, intakeId, tx);
      const intakeOver = entry.places !== null ? overPlaces(countPlaces(entry.places, holders, { termId, intakeId, exceptUid: uid }), 1) : null;
      // THE GROUP'S PLACES, counted in this same transaction: its people and the open offers naming it, with this one.
      // Past its size it is asked about in the same words, and the same yes sends it. It warns; it never refuses.
      let groupOver: OverPlaces | null = null;
      if (offeredDoc && offered) {
        // Where each person holding an open offer is seated, read in this transaction: seated elsewhere, it counts nowhere.
        const seatedIn = await seatsOfOpenOffers(db, plan && plan.ok ? plan.runId : null, holders, (refs) => tx.getAll(...refs));
        const { size, left } = placesLeftWithThis(offeredDoc, holders, settings?.peoplePerGroup ?? null, uid, seatedIn);
        if (left < 0) groupOver = { offers: size - left, places: size };
      }
      // Both over: both in the one question, the intake's first, so one yes sends past both.
      const over = intakeOver && groupOver && offered ? { ...intakeOver, group: { ...groupOver, name: offered.name } } : (intakeOver ?? groupOver);
      if (over) return { ok: false, status: 409, error: overPlacesQuestion(over), overPlaces: over };
    }

    const words = secondPlace ? message : offerNow || !decision ? "" : decision.message;
    const bookingLink = outcome === "interview" && decision ? decision.bookingLink : "";
    const wording = invitation ? (invitation.settings.outcomeWording[invitation.secondPlace ? "second-place" : "invitation"] ?? null) : kind && settings ? (settings.outcomeWording[kind] ?? null) : null;
    const firstName = kind === "waiting-list" || kind === "accept" ? firstNameOf(app.displayName) : undefined;
    const offer =
      kind === "accept" && offered
        ? groupOfferDays(offered, entry.week1, replyBy)
        : promise && promise.ok && kind === "accept"
          ? promise.days
          : undefined;
    // A PLACE KEEPS ITS EMAIL AS IT GOES: the subject and the plain-text part, drawn here from exactly what the email
    // below is drawn from, so "Read the email" shows what this person was sent.
    const copy =
      outcome === "accept" && kind
        ? await outcomeCopy({ kind, to: "", termId, intakeId, course: entry.name, term: facts.term.round.label, message: words, bookingLink, otherCourse: "", wording, firstName, offer })
        : null;

    // Everything is read; now write, together.
    const sentList = [
      ...sendHistory(decision),
      {
        at: now,
        byUid: actor.uid,
        outcome,
        ...(secondPlace || invitation?.secondPlace ? { second: true } : {}),
        ...(replyBy ? { replyBy } : {}),
        // The two days the place's email names, as they stand now, so it is sent again with the days the person was told.
        ...(promised ? { groupsBy: promised.groupsBy, ...(promised.week1 ? { week1: promised.week1 } : {}) } : {}),
        // A place that names a group: the group as it went, and the day week 1 starts that its email names.
        ...(offered ? { group: offered, ...(entry.week1 ? { week1: entry.week1 } : {}) } : {}),
        ...(copy ? { subject: copy.subject, text: copy.text } : {}),
      },
    ];
    if (offerNow) {
      // Decided and sent at once: the decision is the place, by this decider, now, with what a decision is made with.
      tx.set(
        facts.decisionRef,
        {
          ...(decision
            ? {}
            : { reversals: [], interview: { invitedAt: null, metAt: null, notes: "" }, createdAt: FieldValue.serverTimestamp() }),
          termId,
          intakeId,
          uid,
          outcome: "accept",
          hold: null,
          message: "",
          bookingLink: "",
          suggestedIntake: null,
          groupId: offered ? offered.id : null,
          decidedByUid: actor.uid,
          decidedAt: now,
          sentAt: now,
          sentByUid: actor.uid,
          sent: sentList,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    } else {
      tx.update(facts.decisionRef, {
        sentAt: now,
        sentByUid: actor.uid,
        sent: sentList,
        ...(outcome === "interview" ? { "interview.invitedAt": now } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    tx.update(facts.appRef, {
      result: {
        outcome,
        sentAt: now,
        message: outcome === "decline" || outcome === "not-this-time" ? "" : words,
        bookingLink: bookingLink || null,
        suggestedIntake: suggested,
        ...(replyBy ? { replyBy } : {}),
        // The day this place promised the person their group by: what their own page says, whatever the intake's day becomes.
        ...(promised ? { groupsBy: promised.groupsBy } : {}),
        // The group this place names, as it went: what their page and every email about this offer draw.
        ...(offered ? { group: offered } : {}),
      },
      updatedAt: FieldValue.serverTimestamp(),
    });
    const approval = account && approver && inviterStillMay(approver, entry) ? approveWaiting(tx, account, actor.uid) : "left";
    let handedOver = false;
    if (plan && plan.ok) {
      handedOver = applyHandOver(tx, db, plan, {
        termId,
        intakeId,
        term: facts.term.round.label,
        shortName: entry.shortName,
        uid,
        displayName: app.displayName,
        actorUid: actor.uid,
        actorName: (actor.displayName ?? "").trim() || "Someone",
      });
    }
    if (invitation && suggested) applyInvitation(tx, invitation, { termId, intakeId: suggested.intakeId, uid, actorUid: actor.uid, now });
    return {
      ok: true,
      value: {
        outcome,
        kind,
        secondPlace: secondPlace || Boolean(invitation?.secondPlace),
        to: app.email,
        course: invitation && otherEntry ? otherEntry.name : entry.name,
        term: facts.term.round.label,
        message: invitation ? invitation.message : words,
        bookingLink,
        otherCourse: otherEntry?.name ?? "",
        wording,
        marker: `emails.s${reversalsBefore}_${sentBefore}`,
        handedOver,
        ...(approval === "unconfirmed" ? { accountStillWaiting: true as const } : {}),
        ...(invitation && suggested ? { linkIntakeId: suggested.intakeId } : {}),
        ...(firstName !== undefined ? { firstName } : {}),
        ...(offer ? { offer } : {}),
      },
    };
  });
  // The showing is recorded before the refusal that carries the marker is answered.
  if (result === WAITS_FOR_AN_ADMIN) return refuseForAnAdmin(db, actor, uid);
  return result;
}

/**
 * The decision's earlier sends, as each is written back beside a new one: when, by whom and what, and for an interview
 * its own day, time and place and whether it changed one still open. So a later send keeps the whole history of times a
 * person was given.
 */
export function sendHistory(decision: Pick<IntakeDecisionDoc, "sent"> | null): Record<string, unknown>[] {
  return (decision?.sent ?? []).map((each) => ({
    at: each.at,
    byUid: each.byUid,
    outcome: each.outcome,
    ...(each.second ? { second: true } : {}),
    ...(each.meeting ? { meeting: { at: each.meeting.at, mode: each.meeting.mode, place: each.meeting.place, link: each.meeting.link } } : {}),
    ...(each.moved ? { moved: true } : {}),
    ...(each.replyBy ? { replyBy: each.replyBy } : {}),
    ...(each.groupsBy ? { groupsBy: each.groupsBy } : {}),
    ...(each.week1 ? { week1: each.week1 } : {}),
    ...(each.group ? { group: each.group } : {}),
    ...(each.copy ? { subject: each.copy.subject, text: each.copy.text } : {}),
    // A withdrawal keeps the team's reason and the message as it went.
    ...(each.withdrawal ? { reason: each.withdrawal.reason, message: each.withdrawal.message } : {}),
  }));
}

/**
 * Why a place cannot be decided and sent at once ("Offer and send now"), asked of the decision as the transaction read
 * it; null when it can. The rules of choosing a place on the decide panel (`./store.ts`): never once something final has
 * gone, and after an interview only once they have met. Nothing decided, something waiting, on hold, or the waiting
 * list are all places a place can be offered from.
 */
export function offerNowRefusal(decision: IntakeDecisionDoc | null): string | null {
  if (!decision) return null;
  if (decision.unreadable) return DECIDED_OFFLINE;
  if (finalWasSent(decision)) return ALREADY_SENT_NO_CHANGE;
  if (interviewIsOpen(decision) && !decision.interview.metAt) return FINAL_AFTER_MET;
  return null;
}

/** How many sends the stored record holds, readable or not: what refuses a thirteenth. */
export function sendsStored(raw: Record<string, unknown>, read: number): number {
  return Math.max(Array.isArray(raw.sent) ? raw.sent.length : 0, read);
}

/** The first word of the name on a person's application: what the waiting list and the interview greet them by. */
export function firstNameOf(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? "";
}

/**
 * The email of a send that committed, once. Never throws: the application is
 * already sent. Says whether an email WENT (delivered to the address, not
 * merely handed to the mail door) and, when it did not, why in a few words. A
 * claim is let go when it did not, so the same press can be made again, once,
 * through the same claim (`./resend.ts`).
 */
export async function deliverSentDecision(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  sent: SentDecision,
): Promise<Delivery> {
  if (!sent.kind) return { emailed: false, why: null };
  if (!sent.to) return { emailed: false, why: "their application has no address" };
  const id = intakeApplicationId(termId, intakeId, uid);
  const ref = db.collection(sent.markerOn === "application" ? INTAKE_APPLICATIONS_COLLECTION : INTAKE_DECISIONS_COLLECTION).doc(id);
  let went = false;
  let mailing = false;
  try {
    const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(id);
    const claim = await claimEmailResult(db, ref, sent.marker, new Date(), decisionStillStands(sent, appRef));
    if (claim === "changed") return { emailed: false, why: DECISION_CHANGED_SINCE };
    if (claim === "taken") return { emailed: false, why: "it is being sent already, or has gone" };
    mailing = true;
    const result = await sendIntakeOutcome({
      kind: sent.kind,
      to: sent.to,
      termId,
      intakeId: sent.linkIntakeId ?? intakeId,
      course: sent.course,
      term: sent.term,
      message: sent.message,
      bookingLink: sent.bookingLink,
      otherCourse: sent.otherCourse,
      wording: sent.wording,
      actorUid: actor.uid,
      firstName: sent.firstName,
      meeting: sent.meeting,
      senderName: sent.senderName,
      moved: sent.moved === true,
      offer: sent.offer ?? null,
    });
    if (result.delivered.length > 0) {
      // It went: from here the claim is never let go, whatever happens to the finish writes (an account id is logged, never an address).
      went = true;
      await finishAfterSend(ref, sent.marker, "went", (err, attempt) =>
        console.error("[intake-decide] the finish of a sent outcome email could not be written", termId, intakeId, uid, attempt, err),
      );
      return { emailed: true, why: null };
    }
    await releaseEmail(ref, sent.marker);
    return { emailed: false, why: result.suppressed.length > 0 ? "that address is suppressed" : result.held.length > 0 ? "mail is held on this copy of the site" : "no mail went" };
  } catch (err) {
    console.error("[intake-decide] the outcome email did not go", termId, intakeId, uid, mailFailureCodes(err));
    if (went) return { emailed: true, why: null };
    // A mail call that threw may still have handed the email over: its marker says so, for whatever sends it again.
    if (mailing) await releaseEmailMayHaveGone(ref, sent.marker);
    else await releaseEmail(ref, sent.marker);
    return { emailed: false, why: "the mail service refused it" };
  }
}

export { COULD_NOT_SEND_DECISION, finalWasSent, interviewIsOpen };
