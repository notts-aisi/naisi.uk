import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { formatRunStartShort } from "@/lib/courses/window";
import {
  OFFER_REMINDERS_COLLECTION,
  normalizeOfferReminder,
  offerReminderId,
  offerSendKey,
  type OfferReminderDoc,
} from "@/lib/firestore/offerReminders";
import { namesFor } from "../../editor/people";
import { isId } from "../../keys";
import { NO_NAME } from "../review/project";
import type { IntakeDecisionDoc } from "../review/decision";
import { HISTORY, moreTimeOn, remindedOn } from "./chaseWords";

/**
 * WHAT HAPPENED TO AN OFFER SINCE IT WAS SENT, for the intake's deciders
 * alone: each reminder, each more time, and a withdrawal with the team's
 * reason, each with who and when, by the name staff see for each other
 * (`namesFor`). The decide panel's sent block draws it, and the Offers view's
 * dialog the first two. Never an address. The reason is the team's, read by
 * the intake's lead and admins, and never sent.
 */

const dayOf = (at: Date | null) => (at ? londonDayLabel(at) : null);
const civil = (key: string | null) => (key ? (formatRunStartShort(key) ?? key) : null);

/** Each reminder and each more time of one offer, as the dialog's box says them, by the names given. */
export function chaseLines(record: OfferReminderDoc | null, names: ReadonlyMap<string, string>): { reminders: string[]; moreTime: string[] } {
  const by = (uid: string | null) => (uid ? (names.get(uid) ?? NO_NAME) : NO_NAME);
  return {
    reminders: (record?.reminders ?? []).map((each) => remindedOn(dayOf(each.at), by(each.byUid))),
    moreTime: (record?.moreTime ?? []).map((each) => moreTimeOn(civil(each.replyBy), dayOf(each.at), by(each.byUid))),
  };
}

/** The staff ids a record names, for one read of their names. */
export function namedBy(record: OfferReminderDoc | null): string[] {
  return [...(record?.reminders ?? []), ...(record?.moreTime ?? [])].map((each) => each.byUid ?? "").filter(Boolean);
}

/**
 * The latest offer's history, for the decide panel: while it waits for an answer, or once it is withdrawn and nothing
 * has followed. Reads its chase record by id and the names of who acted, and nothing else. Empty otherwise.
 */
export async function offerHistory(db: Firestore, runId: string | null, uid: string, decision: Pick<IntakeDecisionDoc, "sent" | "reversals" | "unreadable">): Promise<string[]> {
  if (decision.unreadable || decision.sent.length === 0) return [];
  const lastAt = decision.sent.length - 1;
  const last = decision.sent[lastAt];
  const withdrawal = last.outcome === "withdrawn" ? last : null;
  const offerAt = withdrawal ? lastAt - 1 : lastAt;
  const offer = offerAt >= 0 ? decision.sent[offerAt] : null;
  if (!offer || offer.outcome !== "accept" || offer.second) return [];
  let record: OfferReminderDoc | null = null;
  if (runId && isId(runId)) {
    const snap = await db.collection(OFFER_REMINDERS_COLLECTION).doc(offerReminderId(runId, uid, offerSendKey(decision.reversals.length, offerAt))).get();
    record = snap.exists ? normalizeOfferReminder((snap.data() ?? {}) as Record<string, unknown>) : null;
  }
  const names = await namesFor(db, [...namedBy(record), ...(withdrawal ? [withdrawal.byUid] : [])]);
  const by = (who: string | null) => (who ? (names.get(who) ?? NO_NAME) : NO_NAME);
  const events: { at: number; line: string }[] = [
    ...(record?.reminders ?? []).map((each) => ({ at: each.at?.getTime() ?? 0, line: HISTORY.reminded(dayOf(each.at), by(each.byUid)) })),
    ...(record?.moreTime ?? []).map((each) => ({ at: each.at?.getTime() ?? 0, line: HISTORY.moreTime(civil(each.replyBy), dayOf(each.at), by(each.byUid)) })),
  ].sort((a, b) => a.at - b.at);
  const lines = events.map((each) => each.line);
  if (withdrawal) {
    lines.push(HISTORY.withdrawn(dayOf(withdrawal.at), by(withdrawal.byUid)));
    if (withdrawal.withdrawal?.reason) lines.push(HISTORY.reason(withdrawal.withdrawal.reason));
  }
  return lines;
}
