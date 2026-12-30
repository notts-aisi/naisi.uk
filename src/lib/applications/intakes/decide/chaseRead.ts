import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isId } from "../../keys";
import { londonDateKey } from "@/lib/courses/weekPlan";
import {
  OFFER_REMINDERS_COLLECTION,
  OFFER_REMINDERS_MOST,
  normalizeOfferReminder,
  offerReminderId,
  remindersHad,
  type OfferReminderDoc,
} from "@/lib/firestore/offerReminders";
import type { SessionUser } from "@/lib/firebase/session";
import { canDecide } from "../access";
import { isIdPart } from "../collections";
import { isReviewable, type IntakeApplicationDoc } from "../apply/model";
import type { World } from "../review/world";
import { offerAwaitingAnswer, remindEveryoneAt, type AwaitedOffer, type RemindCandidate } from "./chase";
import { lastEmailedWithin, type EmailLogRead } from "./lastEmailed";

/**
 * WHAT CHASING AN INTAKE'S OFFERS READS, for its deciders alone (the caller
 * has asked who may): each offer waiting for an answer, its chase record, and,
 * for "Remind everyone who hasn't answered", when each of those people was
 * last emailed of any kind.
 *
 * READS: the chase records of the people waiting to answer, by id, in one read
 * (`courseNudges/offerremind__…`); and, only when somebody could be reminded,
 * their accounts by id in one read (the addresses each has on file) and ONE
 * range read of the email log over the last 72 hours (`./lastEmailed.ts`),
 * matched here against the address each offer went to and those addresses.
 * Nothing of the log, and no address, leaves but who each window reaches.
 */

/** One person whose offer waits for their answer, with its chase record (null for none yet). */
export type Waiting = { app: IntakeApplicationDoc; offer: AwaitedOffer; record: OfferReminderDoc | null };

/** Each person on this intake whose ordinary offer waits for their answer, the caller's own left out. */
export function waitingOf(user: SessionUser, world: Pick<World, "termId" | "intakeId" | "access" | "applications" | "decisions">): { app: IntakeApplicationDoc; offer: AwaitedOffer }[] {
  const out: { app: IntakeApplicationDoc; offer: AwaitedOffer }[] = [];
  for (const app of world.applications) {
    if (!isReviewable(app) || !canDecide(user, world.access, { termId: world.termId, intakeId: world.intakeId, uid: app.uid })) continue;
    const offer = offerAwaitingAnswer(app, world.decisions.get(app.uid) ?? null);
    if (offer) out.push({ app, offer });
  }
  return out;
}

/** The chase records of these offers on the run, read by id in one read. A run that is not one reads none. */
export async function readChaseRecords(
  db: Firestore,
  runId: string | null,
  offers: readonly { app: Pick<IntakeApplicationDoc, "uid">; offer: Pick<AwaitedOffer, "send"> }[],
): Promise<Map<string, OfferReminderDoc>> {
  const out = new Map<string, OfferReminderDoc>();
  if (!runId || !isId(runId) || offers.length === 0) return out;
  const snaps = await db.getAll(...offers.map(({ app, offer }) => db.collection(OFFER_REMINDERS_COLLECTION).doc(offerReminderId(runId, app.uid, offer.send))));
  snaps.forEach((snap, at) => {
    if (snap.exists) out.set(offers[at].app.uid, normalizeOfferReminder((snap.data() ?? {}) as Record<string, unknown>));
  });
  return out;
}

/** Everybody waiting to answer, with their record. */
export async function readWaiting(db: Firestore, user: SessionUser, world: World): Promise<Waiting[]> {
  const waiting = waitingOf(user, world);
  const records = await readChaseRecords(db, world.context.entry.runId, waiting);
  return waiting.map((each) => ({ ...each, record: records.get(each.app.uid) ?? null }));
}

/** One person "Remind everyone" could reach, with what the screen needs of them. */
export type RemindCandidateOf = RemindCandidate & { waiting: Waiting };

/**
 * Everybody "Remind everyone" could reach, with their last email of any kind in the last 72 hours: everybody waiting
 * to answer. The email log is read only when at least one of them could be reminded at all (fewer than three
 * reminders, and the day their group was promised by still to come).
 */
export async function remindCandidates(
  db: Firestore,
  waiting: readonly Waiting[],
  now: Date,
  /** Who has an ask for a different group open (`openGroupAsksOn`): left out, with a reason of its own. */
  asking: ReadonlySet<string> = new Set(),
  /** The log as the caller reads it once for both halves of Remind everyone (`emailLogOnce`); read here when absent. */
  log?: EmailLogRead,
): Promise<RemindCandidateOf[]> {
  const today = londonDateKey(now);
  const meets = await namedGroupsMeeting(db, waiting);
  const base = waiting.map((each) => ({
    uid: each.app.uid,
    asking: asking.has(each.app.uid),
    reminders: remindersHad(each.record),
    gone: each.offer.group ? false : !each.offer.groupsBy || each.offer.groupsBy < today,
    closed: each.offer.group ? !meets.has(each.offer.group.id) : false,
    lastEmailedAt: null as Date | null,
    waiting: each,
  }));
  const askable = base.filter((each) => !each.gone && !each.closed && !each.asking && each.reminders < OFFER_REMINDERS_MOST);
  if (askable.length === 0) return base;
  // The address each offer went to, and every address the person's account has on file: matched here, never handed on.
  const onFile = await addressesOnFile(db, askable.map((each) => each.uid));
  const last = await lastEmailedWithin(db, new Map(askable.map((each) => [each.uid, [each.waiting.app.email, ...(onFile.get(each.uid) ?? [])]])), now, undefined, log);
  return base.map((each) => ({ ...each, lastEmailedAt: last.get(each.uid) ?? null }));
}

/** The groups the waiting offers name that still meet (there, not closed), read by id in one read. */
async function namedGroupsMeeting(db: Firestore, waiting: readonly Waiting[]): Promise<Set<string>> {
  const ids = [...new Set(waiting.flatMap((each) => (each.offer.group && isId(each.offer.group.id) ? [each.offer.group.id] : [])))];
  if (ids.length === 0) return new Set();
  const snaps = await db.getAll(...ids.map((id) => db.collection("courseGroups").doc(id)));
  return new Set(snaps.filter((snap) => snap.exists && snap.data()?.archived !== true).map((snap) => snap.id));
}

/** Who one window reaches, as `remindEveryoneAt` works it out. */
export { remindEveryoneAt };

/**
 * Every address each of these accounts has on file (its own, and its university address), read by id in one read, for
 * matching against the email log on the server alone. An account that is not there has none. A group answer's
 * reminders read them so too (`./groupChase.ts`).
 */
export async function addressesOnFile(db: Firestore, uids: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const wanted = [...new Set(uids.filter((uid) => isIdPart(uid)))];
  if (wanted.length === 0) return out;
  const snaps = await db.getAll(...wanted.map((uid) => db.collection("users").doc(uid)));
  snaps.forEach((snap, at) => {
    if (!snap.exists) return;
    const data = (snap.data() ?? {}) as Record<string, unknown>;
    const profile = data.profile && typeof data.profile === "object" ? (data.profile as Record<string, unknown>) : {};
    const addresses = [data.email, profile.universityEmail].filter((each): each is string => typeof each === "string" && each.trim() !== "");
    if (addresses.length > 0) out.set(wanted[at], addresses);
  });
  return out;
}
