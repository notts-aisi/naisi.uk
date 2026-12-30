import { daysBetween } from "@/lib/courses/weekPlan";
import { OFFER_REMINDERS_MOST, offerSendKey } from "@/lib/firestore/offerReminders";
import type { IntakeApplicationDoc } from "../apply/model";
import type { OfferGroup } from "../apply/outcome";
import { holdsAPlace } from "../apply/replyRules";
import type { IntakeDecisionDoc } from "../review/decision";

/**
 * CHASING AN OFFER NOBODY HAS ANSWERED, as pure questions: which offer is
 * waiting for one person's answer, and who goes under Needs you on the Offers
 * view and why. No server import and no read, so the three writers
 * (`./remind.ts`, `./moreTime.ts`, `./withdraw.ts`), the Offers view and a
 * test ask the same ones.
 *
 * AN OFFER WAITING FOR AN ANSWER is an ordinary place: the person's own result
 * is a place (`accept`) with no answer given, readable or not; the decision's
 * last send is that place and not a second place (a second place, and an
 * invitation, keep their own ways: an admin's reversal, and Ready to send's
 * resend). The three chases act on nothing else. A PLACE GIVEN BY HAND
 * (`via: "hand"`) is never one, whatever else its record says: nobody offered
 * it and nobody is asked to answer it, so it is asked first and answered
 * "no" before anything else is read. A place that ended by any
 * other road (given back, withdrawn, or ended by staff: taken off the course,
 * or recorded as having left it) is never one. Whether a place ended by staff
 * is asked through the one function that says whether a place is held
 * (`holdsAPlace`), never read here apart, so Remind, Give more time and
 * Withdraw refuse it as they refuse an offer already answered, and Needs you,
 * Remind everyone and the Offers view's count never name it.
 *
 * NOTHING LAPSES OR MOVES BY ITSELF. Past the day to reply by, or after the
 * third reminder, the person goes under Needs you, and only a press changes
 * anything.
 */

/** The offer waiting for one person's answer, as the chases read it. */
export type AwaitedOffer = {
  /** Which send of the decision it was: `s{reversals}_{index}`, the key of its email's marker and of its chase record. */
  send: string;
  /** Its index in `sent`. */
  index: number;
  /** When it was sent. */
  sentAt: Date | null;
  /** Who sent it. */
  byUid: string;
  /** The day it asks to be answered by now (the person's own result: the one sent, or a later one given since), or null. */
  replyBy: string | null;
  /** The day it promised their group by (the person's own result, then the send's), or null for an offer that named none. */
  groupsBy: string | null;
  /** When week 1 starts, as the send kept it, or null. */
  week1: string | null;
  /** A place that names a group: the group as it was sent (their own result, then the send's), or null. */
  group: OfferGroup | null;
};

/**
 * The offer waiting for this person's answer, or null: never a place given by hand (`via: "hand"`), asked first; else
 * their own result a place with no answer given (an answer that cannot be read is an answer), a place they still hold
 * (`holdsAPlace`: one staff ended is held by nobody), and the decision's last send that place, readable, and not a
 * second place.
 */
export function offerAwaitingAnswer(
  app:
    | (Pick<IntakeApplicationDoc, "result" | "reply" | "replyWasGiven" | "via"> & { placeEnded?: IntakeApplicationDoc["placeEnded"] })
    | null,
  decision: Pick<IntakeDecisionDoc, "sent" | "reversals" | "unreadable"> | null,
): AwaitedOffer | null {
  // A place given by hand asks nobody for an answer: never an offer waiting for one, whatever else is stored.
  if (!app || app.via === "hand") return null;
  if (!app.result || app.result.outcome !== "accept") return null;
  if (app.reply !== null || app.replyWasGiven) return null;
  // A place staff ended awaits no answer: the one function that says whether a place is held says so.
  if (!holdsAPlace(app)) return null;
  if (!decision || decision.unreadable || decision.sent.length === 0) return null;
  const index = decision.sent.length - 1;
  const last = decision.sent[index];
  if (last.outcome !== "accept" || last.second) return null;
  return {
    send: offerSendKey(decision.reversals.length, index),
    index,
    sentAt: last.at,
    byUid: last.byUid,
    replyBy: app.result.replyBy,
    groupsBy: app.result.groupsBy ?? last.groupsBy,
    week1: last.week1,
    group: app.result.group ?? last.group ?? null,
  };
}

/**
 * Whether nothing of this application is an ordinary offer that could wait for an answer here at all: a place given by
 * hand (asked first), nothing offered, an invitation, or a second place. Anything else no longer waits (answered,
 * withdrawn, ended, or changed).
 */
export function neverAnOfferHere(
  app: Pick<IntakeApplicationDoc, "result" | "via"> | null,
  decision: Pick<IntakeDecisionDoc, "sent"> | null,
): boolean {
  // A place given by hand was never offered: there is no offer here to wait for an answer.
  if (app?.via === "hand") return true;
  const outcome = app?.result?.outcome ?? null;
  if (outcome === "withdrawn") return false;
  if (outcome !== "accept") return true;
  const last = decision && decision.sent.length > 0 ? decision.sent[decision.sent.length - 1] : null;
  return Boolean(last && last.outcome === "accept" && last.second);
}

/** Whole days from one civil date to another ("2027-03-11" to "2027-03-14" is 3): the site's own. */
export { daysBetween };

/** Why one person is under Needs you: past their day with fewer than three reminders, or three reminders had. */
export type NeedsYouWhy = { kind: "past-due"; daysPast: number } | { kind: "most-reminded"; daysPast: number | null };

/**
 * Whether one person waiting to answer goes under Needs you, and why: anybody who has had the most reminders anybody
 * gets for one offer, whether or not their day has passed (offered "Give more time" and "Withdraw the offer"); else
 * anybody past their day to reply by (offered all three). Null for everybody else.
 */
export function needsYouWhy(offer: Pick<AwaitedOffer, "replyBy">, reminders: number, todayKey: string): NeedsYouWhy | null {
  const past = offer.replyBy !== null && offer.replyBy < todayKey;
  const daysPast = past && offer.replyBy ? daysBetween(offer.replyBy, todayKey) : null;
  if (reminders >= OFFER_REMINDERS_MOST) return { kind: "most-reminded", daysPast };
  if (daysPast !== null) return { kind: "past-due", daysPast };
  return null;
}

/** What one person's last email from the offer's own records was: the offer, a reminder or more time, and when. */
export type LastFromOffer = { what: "offer" | "reminder" | "more-time"; at: Date | null };

/** The latest of the offer's own sends to the person: the offer itself, each reminder that went, and each more time. */
export function lastFromOffer(
  offer: Pick<AwaitedOffer, "sentAt">,
  record: { reminders: readonly { at: Date | null }[]; moreTime: readonly { at: Date | null }[] } | null,
): LastFromOffer {
  let last: LastFromOffer = { what: "offer", at: offer.sentAt };
  const later = (at: Date | null) => at !== null && (last.at === null || at.getTime() > last.at.getTime());
  for (const each of record?.reminders ?? []) if (later(each.at)) last = { what: "reminder", at: each.at };
  for (const each of record?.moreTime ?? []) if (later(each.at)) last = { what: "more-time", at: each.at };
  return last;
}

/** The hours "Remind everyone who hasn't answered" can be asked for, and the one it opens on. */
export const REMIND_WINDOWS = [24, 48, 72] as const;
export type RemindWindow = (typeof REMIND_WINDOWS)[number];
export const REMIND_WINDOW_FIRST: RemindWindow = 48;

/** One person "Remind everyone" could reach, as it is worked out: their last email of any kind, read from the send log. */
export type RemindCandidate = {
  uid: string;
  /** How many reminders this offer has had. */
  reminders: number;
  /** The day the offer promised their group by has passed (or it named none): it is not sent again. */
  gone: boolean;
  /** Their last email of any kind within the hours the log was read over, or null for none in them. */
  lastEmailedAt: Date | null;
  /** They asked for a different group and the ask is open ("an ask is open"): never reminded while it is. Absent reads as no. */
  asking?: boolean;
  /** The group the offer named no longer meets: it is not sent again. Absent reads as no. */
  closed?: boolean;
};

/** Who "Remind everyone" reaches at one window, and why each other person is left out, each counted under the first reason. */
export function remindEveryoneAt<T extends RemindCandidate>(
  candidates: readonly T[],
  hours: number,
  now: Date,
): { reached: T[]; leftOut: { emailed: number; most: number; gone: number; asking: number; closed: number } } {
  const since = now.getTime() - hours * 3_600_000;
  const reached: T[] = [];
  const leftOut = { emailed: 0, most: 0, gone: 0, asking: 0, closed: 0 };
  for (const each of candidates) {
    if (each.asking === true) leftOut.asking += 1;
    else if (each.closed === true) leftOut.closed += 1;
    else if (each.gone) leftOut.gone += 1;
    else if (each.reminders >= OFFER_REMINDERS_MOST) leftOut.most += 1;
    else if (each.lastEmailedAt !== null && each.lastEmailedAt.getTime() > since) leftOut.emailed += 1;
    else reached.push(each);
  }
  return { reached, leftOut };
}
