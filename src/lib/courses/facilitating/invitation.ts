import { isAddressableId } from "@/lib/addressableId";
import { weekHasSession } from "@/lib/courses/dueAt/noSession";
import { isValidDateKey, londonDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { FACILITATING_COLLECTION, FACILITATING_LIMITS } from "../facilitatorAsks/model";

/**
 * AN INVITATION TO FACILITATE A COURSE: an admin or the intake's lead names one
 * person, who gets one email ("Would you facilitate {course} this term?") and
 * answers on their own page, by saying when they are free, which campuses they
 * can get to and why they would like to. Their yes settles it: the same press
 * makes them one of the course's facilitators (a standing, `./standing.ts`,
 * `how: "invitation"`), and nobody decides afterwards.
 *
 * It is NOT an offer of a place on the course, and NOT an ask for a seat in a
 * group (`../facilitatorAsks/`): nothing of either applies to it.
 *
 * ## Where it is kept
 *
 * In `courseFacilitating` (closed to every browser by `firestore.rules`,
 * written and read only by routes), at an id the database makes: it is the
 * address in the email, so it cannot be guessed.
 *
 *   `{ kind: "invitation", runId, termId, intakeId, uid, byUid, at,
 *      replyBy, line, answer, answeredAt, answers: { why },
 *      remindedAt, reminders, delivery, email, toName, firstName, senderName }`
 *
 *  - `replyBy`: a London civil date, read as the end of that day. NOTHING
 *    LAPSES ON IT: past it the staff list says it was due, and the person can
 *    still answer.
 *  - `line`: the sender's own line, or "".
 *  - `answers.why`: the person's own words, kept only with a yes.
 *  - `email`: the email as it went (no address); a reminder is the same email
 *    with one line above it.
 *  - `toName`, `firstName`, `senderName`: the names it was sent to, greeted
 *    by and sent by, so the person's page says what the email said.
 *  - `delivery`: "sending" while the email goes, "sent" once it went,
 *    "not-sent" when it did not: such an invitation was never had by anybody,
 *    so nothing reads it as one.
 *
 * At most one invitation a person a run is waiting for an answer; somebody who
 * said no may be invited again, in a new document. It goes with the person's
 * account (`uid`), and who sent it (`byUid`) is cleared when theirs goes, by the
 * step that clears the asks (`clearFacilitatorAsks`). It goes with the run.
 *
 * Pure: no reads, no writes, nothing server-only. The one store is
 * `./invitationStore.ts`.
 */

export { FACILITATING_COLLECTION };

export const INVITATION_KIND = "invitation";

export const INVITATION_LIMITS = {
  /** The sender's own line. */
  line: 600,
  /** The person's answer to why they would like to facilitate. */
  why: 1000,
  /** Reminders to one person for one invitation: the ask's own cap. */
  maxReminders: FACILITATING_LIMITS.maxReminders,
  /** The least time between two emails to one person about one invitation: the ask's own. */
  remindAfterMs: FACILITATING_LIMITS.remindAfterMs,
  /** The most invitations one run keeps. Far above any term's facilitators. */
  maxPerRun: 300,
} as const;

export type InvitationAnswer = "yes" | "no";
export type InvitationDelivery = "sending" | "sent" | "not-sent";

/** The email as it went: what the reminder repeats. No address. */
export type SentInvitationEmail = { subject: string; paragraphs: string[]; button: { label: string; href: string }; after: string[] };

export type FacilitatorInvitation = {
  id: string;
  kind: typeof INVITATION_KIND;
  runId: string;
  termId: string;
  intakeId: string;
  uid: string;
  /** Who invited them, or "" (an account since deleted). */
  byUid: string;
  at: Date | null;
  /** "2027-02-05": answer by the end of this London day. */
  replyBy: string;
  line: string;
  answer: InvitationAnswer | null;
  answeredAt: Date | null;
  answers: { why: string };
  remindedAt: Date | null;
  reminders: number;
  delivery: InvitationDelivery;
  email: SentInvitationEmail;
  toName: string;
  firstName: string;
  senderName: string;
};

function asDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const holder = value as { toDate?: () => Date } | null;
  if (holder && typeof holder.toDate === "function") {
    const date = holder.toDate();
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
  }
  return null;
}

const text = (value: unknown, max: number): string => (typeof value === "string" ? value.trim().slice(0, max) : "");
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((each): each is string => typeof each === "string") : []);

function emailIn(value: unknown): SentInvitationEmail | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const button = (raw.button ?? {}) as Record<string, unknown>;
  const paragraphs = strings(raw.paragraphs);
  if (typeof raw.subject !== "string" || paragraphs.length === 0) return null;
  return {
    subject: raw.subject,
    paragraphs,
    button: { label: typeof button.label === "string" ? button.label : "", href: typeof button.href === "string" ? button.href : "" },
    after: strings(raw.after),
  };
}

const ANSWERS: readonly InvitationAnswer[] = ["yes", "no"];
const DELIVERIES: readonly InvitationDelivery[] = ["sending", "sent", "not-sent"];

/**
 * A stored invitation, read safely, or null when the document is not one: a
 * `kind` other than "invitation" (an ask, a standing, an application to
 * facilitate and every other kind of the collection), an id part that cannot
 * name a document, no day to answer by, or no email. Read by id, so `id` is
 * the document's own.
 */
export function normaliseInvitation(id: string, raw: unknown): FacilitatorInvitation | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  if (data.kind !== INVITATION_KIND) return null;
  for (const key of ["runId", "termId", "intakeId", "uid"] as const) {
    const value = data[key];
    if (typeof value !== "string" || !isAddressableId(value)) return null;
  }
  const replyBy = typeof data.replyBy === "string" && isValidDateKey(data.replyBy) ? data.replyBy : null;
  const email = emailIn(data.email);
  if (!replyBy || !email) return null;
  const reminders = data.reminders;
  const answers = (data.answers ?? {}) as Record<string, unknown>;
  return {
    id,
    kind: INVITATION_KIND,
    runId: data.runId as string,
    termId: data.termId as string,
    intakeId: data.intakeId as string,
    uid: data.uid as string,
    byUid: typeof data.byUid === "string" ? data.byUid : "",
    at: asDate(data.at),
    replyBy,
    line: text(data.line, INVITATION_LIMITS.line),
    answer: ANSWERS.find((each) => each === data.answer) ?? null,
    answeredAt: asDate(data.answeredAt),
    answers: { why: text(answers.why, INVITATION_LIMITS.why) },
    remindedAt: asDate(data.remindedAt),
    reminders: typeof reminders === "number" && Number.isInteger(reminders) && reminders > 0 ? reminders : 0,
    delivery: DELIVERIES.find((each) => each === data.delivery) ?? "sending",
    email,
    toName: text(data.toName, 200),
    firstName: text(data.firstName, 120),
    senderName: text(data.senderName, 200),
  };
}

/** Whether anybody had it: an invitation whose email did not go was never had. */
export function invitationLive(invitation: Pick<FacilitatorInvitation, "delivery">): boolean {
  return invitation.delivery !== "not-sent";
}

/** Waiting for an answer: had, and not answered. */
export function invitationOpen(invitation: Pick<FacilitatorInvitation, "delivery" | "answer">): boolean {
  return invitationLive(invitation) && invitation.answer === null;
}

/** A course whose run has ended or was called off: an invitation to it has closed, on the person's page and for a yes alike. */
export function courseIsOver(status: string): boolean {
  return status === "completed" || status === "cancelled";
}

/** Past the day to answer by, in London. Nothing changes because of it but what the staff list says. */
export function invitationWasDue(invitation: Pick<FacilitatorInvitation, "replyBy">, now: Date): boolean {
  return londonDateKey(now) > invitation.replyBy;
}

/**
 * A day to answer by, as a request carries it: a civil date that exists, and
 * no earlier than tomorrow in London. Null for anything else.
 */
export function replyByIn(value: unknown, now: Date): string | null {
  if (typeof value !== "string" || !isValidDateKey(value)) return null;
  return value > londonDateKey(now) ? value : null;
}

/** The sender's line as a request carries it: trimmed, its spaces made single, or null when it is too long or not text. */
export function lineIn(value: unknown): string | null {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const line = value.replace(/\s+/g, " ").trim();
  return line.length <= INVITATION_LIMITS.line ? line : null;
}

/** The person's answer to why, as a request carries it, or null when it is too long or not text. */
export function whyIn(value: unknown): string | null {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const why = value.trim();
  return why.length <= INVITATION_LIMITS.why ? why : null;
}

/**
 * Why a reminder may not go now, or null when it may: answered (or never
 * had), as many as allowed, or less than twelve hours since the last email
 * about it (the invitation itself or a reminder), with when the next may go.
 */
export function reminderBlock(
  invitation: Pick<FacilitatorInvitation, "delivery" | "answer" | "reminders" | "remindedAt" | "at">,
  now: Date,
): { kind: "answered" } | { kind: "enough" } | { kind: "recent"; sentAt: Date; nextAt: Date } | null {
  if (!invitationOpen(invitation)) return { kind: "answered" };
  if (invitation.reminders >= INVITATION_LIMITS.maxReminders) return { kind: "enough" };
  const last = invitation.remindedAt ?? invitation.at;
  if (last && now.getTime() - last.getTime() < INVITATION_LIMITS.remindAfterMs) {
    return { kind: "recent", sentAt: last, nextAt: new Date(last.getTime() + INVITATION_LIMITS.remindAfterMs) };
  }
  return null;
}

/** A London civil date as the site says a day ("Mon 15 Feb"), or "" for none. */
export const dayLabel = (key: string | null): string => (key && isValidDateKey(key) ? (formatRunStartShort(key) ?? key) : "");

/** The person's own page for an invitation: built from its id alone. */
export function invitationPath(inviteId: string): string {
  return `/learn/facilitate/invited/${encodeURIComponent(inviteId)}`;
}

/** The weeks of a run's plan that have a session: the "{n} weeks" the email and the page say. */
export function sessionWeeksOf(weekPlan: readonly { kind: string; sessions?: unknown }[]): number {
  return weekPlan.filter((entry) => entry.kind === "week" && weekHasSession(entry)).length;
}
