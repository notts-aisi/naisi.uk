import "server-only";
import type { Firestore } from "firebase-admin/firestore";

export type EmailSendKind =
  | "newsletter"
  | "broadcast"
  | "rsvp"
  | "task"
  | "application"
  | "application-test"
  | "course-application"
  // Staff-authored course mail (P9). Split three ways on purpose: the
  // deliverability tab's whole job is to answer "what did we send and who
  // sent it", and these three have different blast radii. `course-facilitator`
  // is operational mail to one small group; `course-broadcast` is an
  // announcement to a whole run's cohort channel; `course-test` is a rehearsal
  // that reached only its own sender. Collapsing them would make a 200-person
  // broadcast indistinguishable from a test send in the log.
  | "course-facilitator"
  | "course-broadcast"
  // The weekly course nudge (P11). Its own kind rather than folded into
  // `course-broadcast` because the two answer different questions in the
  // deliverability tab: a broadcast is a human deciding to write to a cohort,
  // a nudge is the recurring template that fires once per cohort week and is
  // built to be cronned. "Did the week 5 nudge go out?" has to be answerable
  // without reading subject lines, and a cohort's steady drip of nudges must
  // not drown out the announcements in the same view.
  //
  // There is deliberately no `course-nudge-test`: a rehearsal reaches only its
  // own sender whichever lane it rehearses, so the nudge route logs test sends
  // as `course-test` like the rest of the staff course mail. This kind means
  // mail that actually reached a cohort.
  | "course-nudge"
  // The room notice (V2-3, decision 8) — "we've moved to B52", "we're on Zoom
  // tonight". Its own kind, and NOT folded into `course-facilitator`, because
  // it is the one course lane that BYPASSES the `courses` opt-out: decision 8's
  // audit trail is these rows, and "how much un-opt-out-able mail did this
  // group send" has to be answerable without reading subject lines. It is also
  // the only kind keyed by GROUP rather than by run — `referenceId` is the
  // group id, which is what its 10-a-day cap is counted against.
  | "course-notice"
  // The enrolment lifecycle's own mail: today the drop-out confirmation. Kept
  // apart from `course-application` because that kind means the ADMISSIONS
  // funnel (applied, decided, placed) and this one means somebody joining or
  // leaving a run with no application behind it at all. "Did the person who
  // left get their confirmation" is a question the deliverability tab has to
  // answer without reading subject lines.
  | "course-enrolment"
  // A request to be excused, to go to another session or to change group has
  // arrived: one email to each admin who decides them and has not switched it
  // off on the Requests page. Its own kind so
  // "were the admins told about Tuesday's request" is answerable without
  // reading subject lines. Its `referenceId` is the RUN id. Never the reason.
  // A message to the team has arrived goes the same way, to each admin who
  // switched that on, with an empty `referenceId` (it belongs to no run), and
  // never what they wrote.
  | "course-request"
  // The team's reply to one person's own message to the team, from "Ask the
  // team": one email to them, with the reply. Its own kind so "was Marcus
  // told the answer" is answerable without reading subject lines, apart from
  // the course mail. Its `referenceId` is the message's id. Never their own
  // message.
  | "team-reply"
  // Somebody in a group said they are joining a session online: one email to
  // each of the group's facilitators, once per person per session. Its own
  // kind so "was Rahul told Chloe is joining online" is answerable without
  // reading subject lines. Its `referenceId` is the RUN id. Never the meeting
  // link.
  | "course-joining-online"
  // Somebody was moved to another group for good, mid-term, by staff or by
  // an admin approving their own request: one
  // email to them, one to each of the new group's facilitators and one to
  // each of the old group's, once the move is saved. Its own kind so "was
  // Harriet told Leo joins her group" is answerable without reading subject
  // lines. Its `referenceId` is the RUN id. Never the reason for the move.
  | "course-move"
  // A one-week visit to another group's session, arranged or called off by
  // staff, or cancelled by the person: to the person (when staff pressed)
  // and to each facilitator of the two groups. Its own kind so "was Lucy told
  // Daniel is coming to her session" is answerable without reading subject
  // lines. Its `referenceId` is the RUN id. Never the reason for the visit.
  | "course-visit"
  // Somebody was taken off a run by staff: one email to them ("Your place on
  // AGI Strategy has ended") and, when Publish had told them their group,
  // one to each of that group's facilitators ("Rahul has left Group C"),
  // once the removal is saved. Its own kind so "was Rahul told their place
  // ended" is answerable without reading subject lines. Its `referenceId` is
  // the RUN id. Never a reason: the line typed for the person is in their
  // own email alone.
  | "course-taken-off"
  // The "you have feedback" email: an admin's batch tells each person that
  // feedback a facilitator, the programme's lead or an admin saved on their
  // week is on the site, one message a person however many pieces it
  // announces. Its own kind so "was Amara told the feedback was waiting" is
  // answerable without reading subject lines, apart from the enrolment and
  // admissions mail. Its `referenceId` is the RUN id; its test goes as
  // `course-test`.
  | "course-feedback"
  // A piece of somebody's work asked for again: one email to that person
  // alone, by the press (`src/lib/courses/askAgain/email.ts`). Its
  // `referenceId` is the RUN id.
  | "course-asked-again"
  // A programme's certificates: one email a person, with a
  // button to each certificate they are sent, from the lead's or an admin's
  // press. Its own kind so "did everybody who finished get their
  // certificate" is answerable without reading subject lines; its
  // `referenceId` is the RUN id. Its test goes as `course-test`.
  | "course-certificate"
  // Somebody given a place on an intake by hand, with "Add and email": one
  // email to them saying they have a place ("You have a place on …"). Its own
  // kind so "was {first name} told they were added" is answerable without reading
  // subject lines. Its `referenceId` is the term's and the intake's ids.
  | "course-added-by-hand"
  // A link to make an account first, sent to an address with no account so
  // they can be added to an intake once they have joined ("Join NAISI").
  // Its own kind because the one-a-day limit for one address and one course
  // is read from these rows (by kind, address and day); nothing else about a
  // person with no account is kept. Its `referenceId` is the term's and the
  // intake's ids.
  | "course-join-link"
  // Somebody added as a facilitator of an intake's course by hand, asked to
  // say when they are free and which campuses they can get to ("You’re a
  // facilitator for …"), from the add or from "Ask for their availability".
  // Its own kind so "was {first name} asked" is answerable without reading
  // subject lines. Its `referenceId` is the RUN id.
  | "course-facilitator-added"
  // Somebody invited to facilitate an intake's course by an admin or its lead
  // ("Would you facilitate … this term?"), and its reminders, each from a
  // press that names that one person. Its own kind so "was {first name}
  // invited" is answerable without reading subject lines. Its `referenceId`
  // is the RUN id.
  | "course-facilitator-invitation"
  // A decision on somebody's application to facilitate an intake's course,
  // sent to them once when it is made: "You're facilitating …" (made a
  // facilitator) or "Your application to facilitate …" (no, with the
  // decider's note when there is one). Their own kinds, so whether the
  // person was told is answerable without reading subject lines. Their
  // `referenceId` is the RUN id.
  | "course-facilitator-application-yes"
  | "course-facilitator-application-no"
  // The third decision on an application to facilitate: an offer of a place
  // as a co-facilitator ("An offer for …"), sent to the person once when it is
  // made. Its `referenceId` is the RUN id.
  | "course-facilitator-application-co-facilitator"
  // The confirmation of somebody's own answer to that offer ("You’re
  // co-facilitating …" or "Your place on …"), sent to them once by their own
  // press. Its `referenceId` is the RUN id.
  | "course-co-facilitator-answer"
  // A co-facilitator put back to a participant by an admin or the course's
  // lead ("Your part in …"), sent to that one person, always. Its
  // `referenceId` is the RUN id.
  | "course-co-facilitator-put-back"
  // The ADMISSIONS lifecycle (V3): everything NAISI sends somebody about their
  // application to a round. Kept apart from `course-application`, which means
  // the V2 per-run funnel this replaces, because the deliverability tab has to
  // answer "did the whole intake get its receipts" during the week an intake is
  // live, and mixing the two would make a round's mail unreadable next to the
  // legacy rows. Its `referenceId` is the ROUND id, not a run id: one round
  // feeds several runs and an appointment round feeds none.
  | "admissions"
  // An offer of a place on a course nobody has answered, chased by hand: the
  // offer sent again to one person with a line above it, a reminder
  // (`offer-reminder`) or more time with a new day (`offer-more-time`); and
  // the email that withdraws it (`offer-withdrawn`). Their own kinds, apart
  // from `application`, so "was Bea reminded, and how often" and "was Bea told
  // the offer was withdrawn" are answerable without reading subject lines. The
  // `referenceId` is the intake's (`{termId}__{intakeId}`), as every email
  // about an application to an intake has. Never the team's reason.
  | "offer-reminder"
  | "offer-more-time"
  | "offer-withdrawn"
  // The group email that asked somebody to accept their group, sent again by
  // hand to that one person with the reminder's line above it. Its own kind,
  // apart from the group email's `course-application` row, as an offer's
  // reminder is apart from the offer. Its `referenceId` is the run's.
  | "group-reminder"
  // The NOTICE LANE (the notification grid's third class). A person
  // responsible for an audience addressing that audience about something they
  // signed up for: an event's organiser, a group's facilitator, a run's staff.
  // It goes out whatever the recipient's notification grid says, so the
  // deliverability tab has to be able to answer "how much un-switch-off-able
  // mail did we send, and from which surface" without reading subject lines.
  // That second half is the `surface` field below, which only this kind
  // carries. `course-notice` is its ancestor and stays where it is: the room
  // notice's own audit trail (decision 8) is keyed by group and counted by a
  // per-group cap, and rewriting a year of rows to a new kind would break the
  // question it was built to answer.
  | "notice"
  // The "we have published a new event" announcement, sent once per event to
  // the `events` row of the grid. Its own kind rather than `newsletter`
  // because the two are different lists with different unsubscribe tokens,
  // and "did the announcement go out for this event" has to be answerable
  // next to a newsletter that went out the same afternoon. Its `referenceId`
  // is the EVENT id.
  | "event-announcement"
  // A message written in Messages (docs/messages.md) that goes by each
  // person's settings: the one row of the grid its writer chose, with the
  // link that unsubscribes them from it. Its own kind, apart from the
  // newsletter and the announcement, because the deliverability tab has to
  // answer "what did people write to a list this week" without reading
  // subject lines. A message that goes as a notice is a `notice` row on the
  // `messages` surface instead. Its `referenceId` is the send's record in
  // `messageSends`.
  | "message"
  // "Send a test to me" in Messages: the message, to its writer alone.
  | "message-test"
  // An event for chosen people's invitation, to somebody reached by their
  // events row (src/lib/events/invitations.ts). Its own kind rather than
  // `event-announcement`, because one goes to the people the organiser chose
  // and the other to the whole list, and "did Lloyd get the invitation" has
  // to be answerable without reading subject lines. The same message to the
  // people holding a place on the event's programme goes as a `notice` with
  // the `event-invitation` surface. Its `referenceId` is the EVENT id.
  | "event-invitation"
  | "course-test"
  | "admin-test"
  // A notice to the accounts that run something, about the site itself and
  // about nobody: today, that the AI at Nottingham survey has reached its
  // hourly ceiling on codes (`src/lib/aiSurvey/adminAlert.ts`).
  | "admin-alert"
  | "subscription-confirm"
  | "subscription-welcome"
  | "subscription-added"
  // Somebody on an intake's course said they will miss a session: one email
  // to each of the group's facilitators, when the line is written. Its own
  // kind so "was a facilitator told somebody would miss week 2" is answerable without reading
  // subject lines. Its `referenceId` is the RUN id. Never a reason: none is kept.
  | "course-missed-week"
  | "unknown";

/**
 * `suppressed` is not a delivery outcome: it is the row for a message that was
 * never handed to the provider because the address is on `suppressedEmails`.
 * It exists so the deliverability tab can show what was WITHHELD next to what
 * was sent. Before the suppression check moved into `sendEmail` (see that
 * file's header) a withheld message left no trace at all, which made "why did
 * this member not get it" unanswerable from the log.
 *
 * `markSendStatus` only ever patches rows at `sent`, so a late bounce webhook
 * cannot land on one of these.
 *
 * `held` is the same kind of row for a different reason: the address is fine,
 * and THIS COPY OF THE SITE is not allowed to write to it (see
 * `src/lib/email/audience.ts`). The live site never writes one. Staging and a
 * laptop write one per recipient outside their own list, which is what lets a
 * rehearsal there be counted: what was held is what would have gone.
 */
export type EmailSendStatus = "sent" | "bounced" | "complained" | "suppressed" | "held";

/**
 * WHICH NOTICE-LANE SURFACE A `notice` ROW CAME FROM.
 *
 * The notice lane deliberately ignores the notification grid, so the audit
 * question is not "was this wanted" (it was sent regardless) but "who sent it,
 * to which audience, from where". `kind` answers the first two through
 * `actorUid` and `referenceId`; this answers the third, and it is what lets the
 * deliverability tab separate an organiser mailing forty attendees from a
 * facilitator mailing eight people in a room.
 *
 * Set by `sendNotice` alone (`src/lib/email/notice.ts`), never by a caller
 * choosing a string, and absent on every other kind.
 */
export type EmailSendSurface =
  | "event-broadcast"
  | "event-cancel"
  | "course-group"
  | "course-room"
  | "course-run"
  // A programme survey and its reminder (docs/surveys.md), to everybody
  // holding a place on the programme it is about.
  | "course-survey"
  // A programme's follow-up survey at 6 or 12 months and its reminder, to the
  // people who said yes to follow-ups on its before survey.
  | "course-follow-up"
  // The survey after an event and its reminder (docs/surveys.md), to the
  // people who came to it or signed up for it.
  | "event-survey"
  // The questions somebody left blank on a survey they sent (docs/surveys.md),
  // to that one person, by an admin's press.
  | "survey-blanks"
  // The check-in at the end of a session (docs/surveys.md, "Check-ins"), to
  // the people the register marks at it, when the group's facilitator opens it.
  | "course-check-in"
  // Its one reminder, at 9am the day after the session, to each person it
  // reached who has not sent it (`surveys-check-in-reminders`).
  | "course-check-in-reminder"
  // "Week N is open", 6 days before a group's session, to everybody holding a
  // place in the group (`src/lib/courses/nextWeekEmail.ts`).
  | "course-week"
  // The reminders 3 days and 1 day before a group's session, to everybody
  // due at it: its day, time and place, and what is left of their week if
  // anything is (`courses-week-reminders`).
  | "course-week-reminder"
  // Remind, by hand: somebody who reads a group's work reminding the people
  // whose week is not done, about any week, before its session or after it
  // (`src/lib/courses/groupWeekWork/remind.ts`).
  | "course-week-remind-by-hand"
  // An event for chosen people that is part of a programme: its invitation, to
  // the people holding a place on that programme (src/lib/events/invitations.ts).
  | "event-invitation"
  // An email a decider of a per-course intake writes to the people at one
  // stage of their application, whichever stage (src/lib/email/intakeStageEmail.ts).
  // The name says nothing about the stage, on purpose: the people on hold are
  // not told they are.
  | "intake-applicants"
  // The one reminder of a piece of somebody's work asked for again, the day
  // before the day wanted, to that person alone (`courses-asked-again-reminders`).
  | "course-asked-again-reminder"
  // A message written in Messages (docs/messages.md) that goes as a programme
  // notice: an admin, a programme's lead or a group's facilitator writing to
  // people they run a programme for, about running it.
  | "messages";

export type EmailSend = {
  messageId: string;
  // Provider message ids — only one is populated per row, depending on which
  // SMTP server the send went through. `sesMessageId` is the historical path
  // (AWS SES); `resendEmailId` is the current path (Resend). Keep both
  // optional so either handler can match rows without schema branching.
  sesMessageId?: string;
  resendEmailId?: string;
  to: string;
  subject: string;
  fromEmail: string;
  fromName: string;
  kind: EmailSendKind;
  /** Only ever set on `notice` rows. See {@link EmailSendSurface}. */
  surface?: EmailSendSurface;
  actorUid?: string;
  referenceId?: string;
  status: EmailSendStatus;
  sentAt: Date;
  statusUpdatedAt?: Date;
  statusReason?: string;
};

export type LogSendInput = Omit<EmailSend, "status" | "sentAt"> & {
  sentAt?: Date;
};

/**
 * Log a successful send. Called from `sendEmail()` after every successful
 * nodemailer response. Uses Firestore auto-ids — the webhook later finds
 * rows by (provider id, recipient) or a recency fallback when a bounce /
 * complaint arrives, so the doc id itself doesn't need to be meaningful.
 */
export async function logEmailSend(db: Firestore, entry: LogSendInput): Promise<void> {
  const doc: Record<string, unknown> = {
    messageId: entry.messageId,
    // Trim the recipient on write — dirty inputs (e.g. trailing space in a
    // user's stored email) break (recipient, id) lookups in markSendStatus
    // even though the mail itself delivers fine. Trimming at write + at
    // comparison gives us belt-and-braces.
    to: entry.to.trim(),
    subject: entry.subject,
    fromEmail: entry.fromEmail,
    fromName: entry.fromName,
    kind: entry.kind,
    status: "sent",
    sentAt: entry.sentAt ?? new Date(),
  };
  if (entry.surface) doc.surface = entry.surface;
  if (entry.sesMessageId) doc.sesMessageId = entry.sesMessageId;
  if (entry.resendEmailId) doc.resendEmailId = entry.resendEmailId;
  if (entry.actorUid) doc.actorUid = entry.actorUid;
  if (entry.referenceId) doc.referenceId = entry.referenceId;
  await db.collection("emailSends").add(doc);
}

/** What a withheld message can say about itself: everything but a provider id. */
export type LogSuppressedInput = Pick<
  EmailSend,
  "to" | "subject" | "fromEmail" | "fromName" | "kind" | "surface"
> & {
  actorUid?: string;
  referenceId?: string;
  /** Why it was withheld, shown on the row. Defaults to the suppression list. */
  reason?: string;
  sentAt?: Date;
};

/**
 * Log a message that was NOT sent because its recipient is suppressed. Called
 * from `sendEmail()` once per dropped address, with the same kind, subject,
 * reference and actor the send would have carried, so a withheld message is as
 * legible in the deliverability tab as a delivered one.
 *
 * No `messageId`: nothing was handed to a provider, and writing a fake one
 * would give the webhook matcher something to find.
 */
export async function logSuppressedSend(db: Firestore, entry: LogSuppressedInput): Promise<void> {
  const at = entry.sentAt ?? new Date();
  const doc: Record<string, unknown> = {
    to: entry.to.trim(),
    subject: entry.subject,
    fromEmail: entry.fromEmail,
    fromName: entry.fromName,
    kind: entry.kind,
    status: "suppressed",
    statusReason: entry.reason ?? "on the suppression list",
    sentAt: at,
    statusUpdatedAt: at,
  };
  // A withheld notice is still a notice: the tab has to show the surface on
  // the row it held back, or "what bypassed the grid" answers only for the
  // half that was deliverable.
  if (entry.surface) doc.surface = entry.surface;
  if (entry.actorUid) doc.actorUid = entry.actorUid;
  if (entry.referenceId) doc.referenceId = entry.referenceId;
  await db.collection("emailSends").add(doc);
}

/**
 * Log a message that was NOT sent because this copy of the site may not write
 * to its recipient. Called from `sendEmail()` once per held address, with the
 * same kind, subject, reference and actor the send would have carried.
 *
 * The row is the suppressed row's twin on purpose (no `messageId`, a reason,
 * both timestamps), and differs only in `status`, so the deliverability tab
 * can tell "the provider told us to stop" from "this is not the live site".
 */
export async function logHeldSend(db: Firestore, entry: LogSuppressedInput): Promise<void> {
  const at = entry.sentAt ?? new Date();
  const doc: Record<string, unknown> = {
    to: entry.to.trim(),
    subject: entry.subject,
    fromEmail: entry.fromEmail,
    fromName: entry.fromName,
    kind: entry.kind,
    status: "held",
    statusReason: entry.reason ?? "held",
    sentAt: at,
    statusUpdatedAt: at,
  };
  if (entry.surface) doc.surface = entry.surface;
  if (entry.actorUid) doc.actorUid = entry.actorUid;
  if (entry.referenceId) doc.referenceId = entry.referenceId;
  await db.collection("emailSends").add(doc);
}

export type MarkSendStatusMatch = {
  recipient: string;
  sesMessageId?: string;
  resendEmailId?: string;
};

const FALLBACK_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
const FALLBACK_SCAN_LIMIT = 200;

function sentAtMs(v: unknown): number {
  if (v instanceof Date) return v.getTime();
  if (v && typeof v === "object" && typeof (v as { toDate?: () => Date }).toDate === "function") {
    try {
      return (v as { toDate: () => Date }).toDate().getTime();
    } catch {
      return 0;
    }
  }
  return 0;
}

/**
 * Find the `emailSends` row corresponding to an incoming webhook event and
 * patch its status + reason. Match strategy in order of preference:
 *   1. Provider id (sesMessageId or resendEmailId) + recipient — exact match.
 *      A single provider id can cover multiple recipients in a batch send, so
 *      the recipient filter is what uniquely identifies the row.
 *   2. Fallback: the most recent `sent` row for this recipient within the
 *      last 7 days. Used when the provider doesn't surface a parseable id at
 *      send time (e.g. Resend's SMTP 250 line may not include the UUID).
 *      Low-volume use case; the race where two rapid sends to the same
 *      recipient confuse the match is effectively zero here.
 * Returns true iff a row was found and updated.
 */
export async function markSendStatus(
  db: Firestore,
  match: MarkSendStatusMatch,
  status: EmailSendStatus,
  reason?: string,
): Promise<boolean> {
  const recipientLc = match.recipient.trim().toLowerCase();
  if (!recipientLc) return false;

  let hit: FirebaseFirestore.QueryDocumentSnapshot | undefined;

  if (match.sesMessageId || match.resendEmailId) {
    const field = match.sesMessageId ? "sesMessageId" : "resendEmailId";
    const value = match.sesMessageId ?? match.resendEmailId;
    const snap = await db
      .collection("emailSends")
      .where(field, "==", value)
      .get();
    hit = snap.docs.find(
      (d) => ((d.data().to as string | undefined) ?? "").trim().toLowerCase() === recipientLc,
    );
  }

  if (!hit) {
    const cutoffMs = Date.now() - FALLBACK_LOOKBACK_MS;
    const snap = await db
      .collection("emailSends")
      .orderBy("sentAt", "desc")
      .limit(FALLBACK_SCAN_LIMIT)
      .get();
    hit = snap.docs.find((d) => {
      const data = d.data();
      if (data.status !== "sent") return false;
      if (((data.to as string | undefined) ?? "").trim().toLowerCase() !== recipientLc) return false;
      return sentAtMs(data.sentAt) >= cutoffMs;
    });
  }

  if (!hit) {
    console.warn("[markSendStatus] no match", {
      recipient: recipientLc,
      sesMessageId: match.sesMessageId ?? null,
      resendEmailId: match.resendEmailId ?? null,
      targetStatus: status,
    });
    return false;
  }

  console.log("[markSendStatus] matched row", hit.id, "for", recipientLc, "→", status);

  const patch: Record<string, unknown> = {
    status,
    statusUpdatedAt: new Date(),
  };
  if (reason) patch.statusReason = reason;
  await hit.ref.update(patch);
  return true;
}
