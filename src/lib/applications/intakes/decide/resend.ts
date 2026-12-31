import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { firstNameOfUser } from "@/lib/courses/programmeLead";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { isId, own } from "../../keys";
import { formRef } from "../../repo";
import { canDecide, roleOnIntake } from "../access";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "../collections";
import { normaliseIntakeApplication } from "../apply/normalise";
import { storedReplySaysAnswered } from "../apply/outcome";
import { termRefusesWrites } from "../writable";
import { SENT_OFFERS_WAIT_FOR_CERTIFICATE_RULE } from "../certificateRuleWords";
import { offersWaitForCertificateRule } from "../offerHold";
import type { OfferDays } from "../apply/offerDays";
import type { OfferGroup } from "../apply/outcome";
import { readRunIn } from "../../handover/run";
import { outcomeCopy } from "@/lib/email/intakeOutcome";
import { accessOfIntake } from "../review/world";
import { readDecisionFacts } from "./facts";
import { chaseRefOf, offerReach } from "./chaseFacts";
import { normalizeOfferReminder } from "@/lib/firestore/offerReminders";
import {
  ANSWERED_NO_RESEND,
  ENDED_NO_RESEND,
  EMAIL_KIND_OF,
  INTERVIEW_TIME_GONE_RESEND,
  NOTHING_TO_SEND_AGAIN,
  NOT_FOUND_ERROR,
  ONLY_THE_INVITED_COURSES_DECIDERS,
  SECOND_PLACE_ADMIN_ONLY,
  offerGroupGoneNoChase,
  replyByGoneResend,
  type DecideOutcome,
} from "./model";
import { chaseGroupNow, groupOfferDays } from "./offerGroup";
import { groupPlaceRefusalNow, ownDayGone, placeDaysNow, placeDaysSent } from "./placeDays";
import { mayHaveGone } from "./emailMarker";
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
 * It asks again who may (a decider of this intake, never the applicant, and
 * for an invitation a suggestion made, a decider of the course it invites to,
 * as its send asks), whether the term takes writes, and rebuilds the email
 * from what the send stored: nothing is read from the request but who. An
 * interview sent with a day and a time is the Interview email again, signed
 * with its sender's first name as their account reads now, and refused once
 * its time has passed; one sent the older way is the Let’s talk email.
 *
 * A withdrawal's email goes again with the message it was sent with, kept on
 * its entry (`./withdraw.ts`), to whoever may send one: a decider of this
 * intake.
 *
 * Two of a send's own checks are asked again: a second place's email goes
 * again only from an admin, as it went at first (the intake's lead is told
 * `SECOND_PLACE_ADMIN_ONLY`); and a place's email is not sent again once the
 * person has answered it on their page, readable or not (`ANSWERED_NO_RESEND`),
 * nor once staff have ended the place (`placeEnded`, `ENDED_NO_RESEND`): they
 * were already told it ended.
 *
 * A PLACE NEVER TELLS SOMEBODY A DAY THAT HAS PASSED OR A DAY THEY WERE NOT
 * TOLD. Whether its email may already have reached them is read off its
 * marker (`mayHaveGone`): a claim that was never let go may have gone before
 * the press was cut off, and a mail call that threw (`threwAt`) may have
 * handed it over before its answer was lost (an email that went is never sent
 * again). Such an email is sent
 * with the days stored on its send (less a day a more time gave the person
 * since: below), never today's settings, and refused once
 * its day to reply by or its promised day has passed (`placeDaysSent`). One
 * whose claim was let go, or never made, told the person nothing, so it is
 * sent with the days a first send would use today (`placeDaysNow`), refused as
 * a first send is, and those days become the days stored on it and on the
 * person's result. A place keeps its email as it goes again (`outcomeCopy`).
 *
 * A PLACE THAT NAMES A GROUP goes again with the group its send kept, by the
 * same two roads (the days it may have told them, or a first send's days now,
 * week 1 asked), never asked a promised day; once its group has closed it is
 * refused, and its group is kept on its entry as it was.
 *
 * A PLACE A CHASE HAS REACHED is never sent again: when its own email did not
 * go but a reminder or a more time for it did (`offerReach`, the one answer
 * Ready to send's row asks too), the person has had the offer, and it is
 * refused as an email that went is. And when the offer's chase record holds a
 * more time (whose own email did not go), the person's own day to reply by is
 * the day it goes with, whether the offer's email told them nothing or may
 * have gone: it is the day the send's entry keeps, so "Read the email" is the
 * email that went, and it is never written over with the intake's or the one
 * the send first stored. Once that day has passed the email is not sent again,
 * and the refusal points to Give more time (`ownDayGone`), never to the
 * intake's day, which is not theirs.
 * Apart from those, it writes only the email's own marker.
 */

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

/** What a place's send entry keeps of its email, put new when the email is sent again with other days or words. */
const PLACE_ENTRY_FIELDS = new Set(["replyBy", "groupsBy", "week1", "subject", "text"]);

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
    // A place whose email did not go but which a reminder or a more time has since reached: the person has had the offer
    // (and a day they were told since), so it is not sent again, as an email that went is not. Its chase record, by id.
    const chaseSnap =
      last.outcome === "accept" && entry.runId && isId(entry.runId) ? await tx.get(chaseRefOf(db, entry.runId, uid, `s${decision.reversals.length}_${at}`)) : null;
    const chaseStored = chaseSnap && chaseSnap.exists ? ((chaseSnap.data() ?? {}) as Record<string, unknown>) : null;
    if (offerReach(markRecord, chaseStored) === "chased") return refuse(409, NOTHING_TO_SEND_AGAIN);
    // A more time given since (its email did not go, or it would have reached them): their own day stands.
    const movedOn = chaseStored !== null && normalizeOfferReminder(chaseStored).moreTime.length > 0;
    const rawSent = Array.isArray(facts.decisionRaw.sent) ? (facts.decisionRaw.sent[at] as Record<string, unknown> | undefined) : undefined;
    const outcome = last.outcome as DecideOutcome;
    const suggested = app.result.suggestedIntake;
    const other = suggested && suggested.termId === termId ? own(facts.term.programmes, suggested.intakeId) : undefined;
    const invites = outcome === "suggest" && other?.joinMode === "invitation";
    // An invitation a suggestion made is the invited course's to send, again as at first: an admin or that course's lead.
    if (invites && suggested && other && !canDecide(actor, accessOfIntake(termId, suggested.intakeId, other), { termId, intakeId: suggested.intakeId, uid })) {
      return refuse(403, ONLY_THE_INVITED_COURSES_DECIDERS);
    }
    // An interview sent with a day and a time is the Interview email; one sent with a booking link, the Let’s talk.
    const meeting = outcome === "interview" ? app.result.meeting : null;
    // A withdrawal goes again as it went: its own kind, with the message it was sent with.
    const withdrawn = last.outcome === "withdrawn";
    const kind: OutcomeEmailKind | null = withdrawn
      ? "withdrawn"
      : rawSent?.second === true
        ? "second-place"
        : invites
          ? "invitation"
          : meeting
            ? "interview"
            : (EMAIL_KIND_OF[outcome] ?? null);
    if (!kind) return refuse(409, NOTHING_TO_SEND_AGAIN);
    // A second place is an admin's alone to send, again as at first.
    if (kind === "second-place" && roleOnIntake(actor, facts.access) !== "admin") return refuse(403, SECOND_PLACE_ADMIN_ONLY);
    // A place staff ended (taken off the course, or recorded as having left it) is not emailed again: they were told it ended.
    if (app.placeEnded) return refuse(409, ENDED_NO_RESEND);
    // A place the person has answered on their page is not emailed again; an answer that cannot be read is an answer.
    if (outcome === "accept" && (app.reply !== null || storedReplySaysAnswered((await tx.get(facts.appRef)).data()?.reply))) {
      return refuse(409, ANSWERED_NO_RESEND);
    }
    // AN OFFER OF A PLACE IS HELD while the hosting config says so (`../offerHold.ts`), sent again as at first: a place,
    // and an invitation a suggestion made, which is accepted on the person's own page.
    // Said without "Nothing was sent.": this decision was sent, only its email did not go.
    if ((outcome === "accept" || invites) && offersWaitForCertificateRule()) return refuse(409, SENT_OFFERS_WAIT_FOR_CERTIFICATE_RULE);
    // An interview whose time has gone is not sent again: nobody is invited to a time that has passed.
    if (meeting && meeting.at.getTime() <= now.getTime()) return refuse(409, INTERVIEW_TIME_GONE_RESEND);
    // A place: the days of the email the person may have had, or, when it told them nothing, the days of a first send.
    let offer: OfferDays | null = null;
    let restore: { replyBy: string | null; groupsBy: string | null; week1: string | null; ownDay: boolean } | null = null;
    // The days the send's entry keeps when an email that may have gone goes again with their own day, not the stored one.
    let ownDays: { replyBy: string | null; groupsBy: string | null; week1: string | null } | null = null;
    // A place that names a group: the group as this email says it, kept on the send's entry when it changed.
    let saidGroup: OfferGroup | null = null;
    if (kind === "accept") {
      // Their own day, which a more time gave them, has passed: Give more time is the way on, never the intake's day.
      const ownGone = movedOn ? ownDayGone(app.result.replyBy, now) : null;
      if (ownGone) return refuse(409, ownGone);
      // A claim never let go, or a mail call that threw, may have reached the person: their days, never today's; and
      // a day a more time gave them since is theirs, so it is the day this one names (never written on their result).
      if (last.group) {
        // A PLACE THAT NAMES A GROUP goes again with its group as it is now (kept on the send's entry), and is never
        // asked a promised day. Its group closed since: refused, as its email would ask them to accept it.
        const drawn = entry.runId && isId(entry.runId) ? await chaseGroupNow(tx, db, entry.runId, last.group, now) : null;
        if (!drawn) return refuse(409, offerGroupGoneNoChase(last.group.name));
        if (!drawn.ok) return refuse(409, drawn.error);
        saidGroup = drawn.group;
        if (mayHaveGone(markRecord)) {
          const replyBy = movedOn ? app.result.replyBy : last.replyBy;
          if (replyBy && replyBy < londonDateKey(now)) return refuse(409, replyByGoneResend(formatRunStartShort(replyBy) ?? replyBy));
          offer = groupOfferDays(saidGroup, last.week1, replyBy);
          if (movedOn) ownDays = { replyBy, groupsBy: null, week1: last.week1 };
        } else {
          // It told them nothing: the days a first send of it would use now, the intake's day to reply by and week 1.
          const replyBy = movedOn ? app.result.replyBy : (settings?.offerReplyBy ?? null);
          const refused = groupPlaceRefusalNow({ replyBy, week1: entry.week1 }, now);
          if (refused) return refuse(409, refused);
          offer = groupOfferDays(saidGroup, entry.week1, replyBy);
          restore = { replyBy, groupsBy: null, week1: entry.week1, ownDay: movedOn };
        }
      } else if (mayHaveGone(markRecord) && last.groupsBy) {
        const replyBy = movedOn ? app.result.replyBy : last.replyBy;
        const days = placeDaysSent({ replyBy, groupsBy: last.groupsBy, week1: last.week1 }, now);
        if (!days.ok) return refuse(409, days.error);
        offer = days.days;
        if (movedOn) ownDays = { replyBy, groupsBy: last.groupsBy, week1: last.week1 };
      } else {
        const run = entry.runId ? await readRunIn(tx, db, entry.runId) : null;
        const groupsGoOutOn = run?.run.groupsGoOutOn ?? null;
        // Their day to reply by is the intake's, unless a more time gave them their own: then it is theirs, never written over.
        const replyBy = movedOn ? app.result.replyBy : (settings?.offerReplyBy ?? null);
        const days = placeDaysNow({ replyBy, week1: entry.week1, groupsGoOutOn }, now);
        if (!days.ok) return refuse(409, days.error);
        offer = days.days;
        restore = { replyBy, groupsBy: groupsGoOutOn as string, week1: entry.week1, ownDay: movedOn };
      }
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
    let message = withdrawn ? (last.withdrawal?.message ?? "") : invites ? "" : app.result.message;
    if (withdrawn && !message) return refuse(409, NOTHING_TO_SEND_AGAIN);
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
    const courseName = invites && other ? other.name : entry.name;
    const value: SentDecision = {
      outcome,
      kind,
      secondPlace: kind === "second-place",
      to: app.email,
      course: courseName,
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
    };
    // A place keeps its email as it goes again, with the days it goes with: written only when either changed.
    if (outcome === "accept") {
      const copy = await outcomeCopy({
        kind,
        to: "",
        termId,
        intakeId,
        course: courseName,
        term: facts.term.round.label,
        message,
        bookingLink: value.bookingLink,
        otherCourse: value.otherCourse,
        wording: value.wording,
        firstName: value.firstName,
        offer,
      });
      const days = restore ?? ownDays ?? { replyBy: last.replyBy, groupsBy: last.groupsBy, week1: last.week1 };
      const changed =
        days.replyBy !== last.replyBy ||
        days.groupsBy !== last.groupsBy ||
        days.week1 !== last.week1 ||
        (saidGroup !== null && JSON.stringify(saidGroup) !== JSON.stringify(last.group)) ||
        (copy?.subject ?? null) !== (last.copy?.subject ?? null) ||
        (copy?.text ?? null) !== (last.copy?.text ?? null);
      if (changed) {
        // The send's own entry, as stored, with only its days and its copy put new: whatever else it holds stays.
        const list = Array.isArray(facts.decisionRaw.sent) ? [...(facts.decisionRaw.sent as unknown[])] : [];
        const rest = Object.fromEntries(Object.entries(rawSent ?? {}).filter(([key]) => !PLACE_ENTRY_FIELDS.has(key)));
        list[at] = {
          ...rest,
          ...(days.replyBy ? { replyBy: days.replyBy } : {}),
          ...(days.groupsBy ? { groupsBy: days.groupsBy } : {}),
          ...(days.week1 ? { week1: days.week1 } : {}),
          ...(saidGroup ? { group: saidGroup } : {}),
          ...(copy ? { subject: copy.subject, text: copy.text } : {}),
        };
        tx.update(facts.decisionRef, { sent: list, updatedAt: FieldValue.serverTimestamp() });
        if (restore) {
          tx.update(facts.appRef, {
            // A day a more time gave them is never written over.
            ...(restore.ownDay ? {} : { "result.replyBy": restore.replyBy ?? FieldValue.delete() }),
            // A place that names a group promises no day: none is written.
            ...(restore.groupsBy ? { "result.groupsBy": restore.groupsBy } : {}),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    }
    return { ok: true, value };
  });
  if (!planned.ok) return planned;
  return { ok: true, value: await deliverSentDecision(db, actor, termId, intakeId, uid, planned.value) };
}
