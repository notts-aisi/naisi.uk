import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { firstNameOfUser } from "@/lib/courses/programmeLead";
import { isId, own } from "../../keys";
import { formRef } from "../../repo";
import { canDecide } from "../access";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "../collections";
import { normaliseIntakeApplication } from "../apply/normalise";
import { termRefusesWrites } from "../writable";
import { offerPromise, type OfferDays } from "../apply/offerDays";
import { readRunIn } from "../../handover/run";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { readDecisionFacts } from "./facts";
import {
  EMAIL_KIND_OF,
  INTERVIEW_TIME_GONE_RESEND,
  NOTHING_TO_SEND_AGAIN,
  NOT_FOUND_ERROR,
  type DecideOutcome,
} from "./model";
import { deliverSentDecision, firstNameOf, type Delivery, type SentDecision } from "./sendOne";
import type { Done, Refusal } from "./store";
import type { OutcomeEmailKind } from "./words";

/**
 * SENDING A SENT DECISION'S EMAIL AGAIN, for an email that did not go.
 *
 * A send commits first and emails after, and an email can fail to go (the mail
 * service refused it, the address is suppressed, mail is held on a copy of the
 * site). The send stays sent and its claim is let go, so the row says the
 * email did not go and a decider can press "Send the email again". It goes
 * through the same claim as the first try (`./emailMarker.ts`), so two presses
 * send once, and it is refused when the email went already.
 *
 * It asks again who may (a decider of this intake, never the applicant),
 * whether the term takes writes, and rebuilds the email from what the send
 * stored on the person's own application: nothing is read from the request but
 * who. An interview sent with a day and a time is the Interview email again,
 * signed with its sender's first name as their account reads now, and refused
 * once its time has passed; one sent the older way is the Let’s talk email. It
 * writes only the email's own marker.
 */

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

export async function resendDecisionEmail(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  now: Date = new Date(),
): Promise<Done<Delivery> | Refusal> {
  if (!isIdPart(uid) || !isIdPart(intakeId)) return refuse(404, NOT_FOUND_ERROR);
  const planned = await db.runTransaction(async (tx): Promise<Done<SentDecision> | Refusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);
    if (!facts) return refuse(404, NOT_FOUND_ERROR);
    if (!canDecide(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);
    const { stored } = facts;
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const { app, decision, entry, settings } = facts;
    if (app && decision && !decision.unreadable && decision.sent.length === 0 && decision.reversals.length > 0) {
      // Nothing else is waiting, so the thing that may not have gone is the latest reversal's email.
      const n = decision.reversals.length;
      const message = decision.reversals[n - 1].message;
      const marks = own(facts.decisionRaw, "emails");
      const mark = marks && typeof marks === "object" ? own(marks as Record<string, unknown>, `r${n}`) : undefined;
      const record = mark && typeof mark === "object" ? (mark as Record<string, unknown>) : null;
      if (!message || (record && (record.doneAt || record.outcome === "went"))) return refuse(409, NOTHING_TO_SEND_AGAIN);
      return {
        ok: true,
        value: {
          outcome: null,
          kind: "reversal",
          secondPlace: false,
          to: app.email,
          course: entry.name,
          term: facts.term.round.label,
          message,
          bookingLink: "",
          otherCourse: "",
          wording: settings ? (settings.outcomeWording.reversal ?? null) : null,
          marker: `emails.r${n}`,
          handedOver: false,
        },
      };
    }
    if (!app || !decision || decision.unreadable || decision.sent.length === 0 || !app.result) return refuse(409, NOTHING_TO_SEND_AGAIN);
    const at = decision.sent.length - 1;
    const last = decision.sent[at];
    const marker = `emails.s${decision.reversals.length}_${at}`;
    const emails = own(facts.decisionRaw, "emails");
    const mark = emails && typeof emails === "object" ? own(emails as Record<string, unknown>, `s${decision.reversals.length}_${at}`) : undefined;
    const markRecord = mark && typeof mark === "object" ? (mark as Record<string, unknown>) : null;
    const markerDone = Boolean(markRecord && (markRecord.doneAt || markRecord.outcome === "went"));
    if (markerDone || !last.outcome) return refuse(409, NOTHING_TO_SEND_AGAIN);
    const rawSent = Array.isArray(facts.decisionRaw.sent) ? (facts.decisionRaw.sent[at] as Record<string, unknown> | undefined) : undefined;
    const outcome = last.outcome as DecideOutcome;
    const suggested = app.result.suggestedIntake;
    const other = suggested && suggested.termId === termId ? own(facts.term.programmes, suggested.intakeId) : undefined;
    const invites = outcome === "suggest" && other?.joinMode === "invitation";
    // An interview sent with a day and a time is the Interview email; one sent with a booking link, the Let’s talk.
    const meeting = outcome === "interview" ? app.result.meeting : null;
    const kind: OutcomeEmailKind | null =
      rawSent?.second === true ? "second-place" : invites ? "invitation" : meeting ? "interview" : EMAIL_KIND_OF[outcome];
    if (!kind) return refuse(409, NOTHING_TO_SEND_AGAIN);
    // An interview whose time has gone is not sent again: nobody is invited to a time that has passed.
    if (meeting && meeting.at.getTime() <= now.getTime()) return refuse(409, INTERVIEW_TIME_GONE_RESEND);
    // A place is sent again with the day it asked to be answered by, as stored on the person's result, and the days the
    // intake gives now; it is refused, as a first send is, while the intake has no day for its groups to go out.
    let offer: OfferDays | null = null;
    if (kind === "accept") {
      const run = entry.runId ? await readRunIn(tx, db, entry.runId) : null;
      const promise = offerPromise({ week1: entry.week1, groupsGoOutOn: run?.run.groupsGoOutOn ?? null, replyBy: app.result.replyBy }, londonDateKey(now));
      if (!promise.ok) return refuse(409, promise.error);
      offer = promise.days;
    }
    // Whoever sent the interview signs it again, by the name their account gives now.
    let senderName = "";
    if (meeting) {
      const byUid = decision.meeting?.byUid || last.byUid;
      const sender = isId(byUid) ? await tx.get(db.collection("users").doc(byUid)) : null;
      senderName = sender && sender.exists ? firstNameOfUser((sender.data() ?? {}) as Record<string, unknown>) : "";
    }
    let wording = settings ? (settings.outcomeWording[kind] ?? null) : null;
    // An invitation a suggestion made, as a second place, carries the admin's own message on the invitation's record.
    let message = invites ? "" : app.result.message;
    if (invites && suggested) {
      const [there, invitationSnap] = await Promise.all([
        tx.get(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, suggested.intakeId))),
        tx.get(db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, suggested.intakeId, uid))),
      ]);
      const raw = there.exists ? (there.data() ?? {}) : {};
      const w = own(own(raw, "outcomeWording") as Record<string, unknown> | undefined, kind) as { subject?: unknown; body?: unknown } | undefined;
      wording = w && typeof w.subject === "string" && typeof w.body === "string" ? { subject: w.subject, body: w.body } : null;
      if (kind === "second-place") {
        const invitation = invitationSnap.exists ? normaliseIntakeApplication(invitationSnap.id, invitationSnap.data()) : null;
        message = invitation && invitation.secondPlaceByUid !== null && invitation.result ? invitation.result.message : "";
        if (!message) return refuse(409, NOTHING_TO_SEND_AGAIN);
      }
    }
    return {
      ok: true,
      value: {
        outcome,
        kind,
        secondPlace: kind === "second-place",
        to: app.email,
        course: invites && other ? other.name : entry.name,
        term: facts.term.round.label,
        message,
        bookingLink: app.result.bookingLink ?? "",
        otherCourse: other?.name ?? "",
        wording: wording ? { subject: wording.subject, body: wording.body } : null,
        marker,
        handedOver: false,
        ...(invites && suggested ? { linkIntakeId: suggested.intakeId } : {}),
        ...(kind === "waiting-list" || kind === "interview" || kind === "accept" ? { firstName: firstNameOf(app.displayName) } : {}),
        ...(offer ? { offer } : {}),
        ...(meeting ? { meeting, senderName } : {}),
        // A change to an interview still open says so again: it is the same email.
        ...(meeting && last.moved ? { moved: true as const } : {}),
      },
    };
  });
  if (!planned.ok) return planned;
  return { ok: true, value: await deliverSentDecision(db, actor, termId, intakeId, uid, planned.value) };
}
