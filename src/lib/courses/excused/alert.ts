import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { standingUserOf } from "@/lib/courses/programmeLead";
import { addDaysToKey, londonDateKey } from "@/lib/courses/weekPlan";
import { excusedRequestUrl, sendExcusedEmail, type ExcusedEmailOutcome } from "@/lib/email/excusedEmail";
import { holdsStanding } from "@/lib/firebase/eligibility";
import { COURSE_REQUESTS_COLLECTION } from "@/lib/firestore/courseRequests";
import { canAuthorAdmissionRound } from "@/lib/firestore/users";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { newRequestEmailWords, soonWords, type ExcusedEmailWords, type NewRequestWeek } from "./words";

/**
 * THE ADMINS ARE TOLD A REQUEST TO BE EXCUSED HAS ARRIVED, so one made at
 * short notice is seen before its session. One email per request, to every
 * admin except the person asking and except an admin who has switched it
 * off on the Requests page ("Email me about new requests",
 * `users/{uid}.requestEmails.excused`, on unless a stored false). No
 * facilitator and never the person; no lead, except for a message to the
 * team sent from an "asked again" card that carries its course, whose every
 * standing lead is sent the same email under the same switch (`leadUids`,
 * below).
 *
 * TRANSACTIONAL in the notification classification: it is owed to the
 * admins who decide these, as the reminder to a group's facilitators is
 * owed to them, so no row of the profile grid gates it; its own switch does,
 * and the do-not-email list still holds it back.
 *
 * WHAT IT SAYS: who asked, the group, each week with its session's day and
 * time, when they asked, "for today" or "for tomorrow" when the first session
 * starts within 24 hours, and the way to the request's page. NEVER the reason,
 * never a meeting link (`newRequestEmailWords`).
 *
 * WHEN: after the request is written, outside its transaction. It never
 * throws: a failed send never fails the ask. It returns counts.
 *
 * HOW OFTEN: the first `ADMIN_EMAILS_A_DAY` asks by one person on one run in
 * one London day email the admins; later ones that day email nobody, and
 * still wait on the Requests page as usual. The ask decides it in its own
 * transaction, from the requests that already carry `adminsToldOn` for that
 * day (`adminsToldTodayIn`), and marks its own request when it tells them, so
 * the count is durable, server-only, and goes with the requests when the
 * account or the run does. Withdrawing frees a week to be asked again, so
 * without it a member asking and withdrawing in a loop would send every
 * admin an email each time, out of the allowance the whole site shares.
 */

/** Asks by one person on one run in one London day that email the admins. */
export const ADMIN_EMAILS_A_DAY = 3;

/**
 * How many of this person's asks on this run on `dateKey` emailed the admins,
 * up to the cap, read in the ask's transaction: three equalities
 * (`subjectUid`, `runId`, `adminsToldOn`), served by merging the automatic
 * single-field indexes, so no declared index.
 */
export async function adminsToldTodayIn(tx: Transaction, db: Firestore, uid: string, runId: string, dateKey: string): Promise<number> {
  const snap = await tx.get(
    db
      .collection(COURSE_REQUESTS_COLLECTION)
      .where("subjectUid", "==", uid)
      .where("runId", "==", runId)
      .where("adminsToldOn", "==", dateKey)
      .limit(ADMIN_EMAILS_A_DAY),
  );
  return snap.size;
}

/** Who reads this email: admins alone. */
const ADMIN_READER = { role: "admin" } as const;

/** Most admins read: an admin's document is the most PII-dense one this platform holds. */
const MAX_ADMINS = 50;

/**
 * THE SWITCHES "Email me about new requests" can read, each a key of
 * `users/{uid}.requestEmails` with its own default. Requests to be excused,
 * to go to another session and to change group are all on `excused`, on
 * unless an admin stored false, so the one switch an admin already has covers
 * them all. A
 * later kind adds its own key here, with its own default.
 *
 * Messages to the team (`src/lib/courses/teamAsk/ask.ts`) are on `team`:
 * "Email me about messages to the team", the second switch on the Requests
 * page, an admin's and, for a message from an "asked again" card, a standing
 * lead's of that course. For an admin it is OFF unless they stored true. For
 * a standing lead of a course a card can carry (an intake names it) it is ON
 * unless they stored false (`onForALead`, the owner, 2 Jan 2027), so a lead
 * who never touched it is emailed and drawn it on. Nothing is written to
 * anybody's record for that: a switch never touched simply reads as its
 * default, here, for the page and the send alike.
 */
export const REQUEST_EMAIL_SWITCHES = { excused: { on: true }, team: { on: false, onForALead: true } } as const;

export type RequestEmailSwitch = keyof typeof REQUEST_EMAIL_SWITCHES;

/** Whether a body's `which` names a switch: absent is the existing one. */
export function requestEmailSwitchOf(raw: unknown): RequestEmailSwitch | null {
  if (raw === undefined) return "excused";
  return typeof raw === "string" && Object.hasOwn(REQUEST_EMAIL_SWITCHES, raw) ? (raw as RequestEmailSwitch) : null;
}

/** What a person's own switch reads (`requestEmailReading`). */
export type RequestEmailReading = {
  /** Whether it lets this email through. */
  on: boolean;
  /**
   * Whether what it lets through is what a lead is sent and no more, the
   * messages from an "asked again" card about a course they lead, so the line
   * true beside the second switch is the lead's
   * (`EMAIL_ME_ABOUT_MESSAGES_LEAD_LINE`) rather than the admins'.
   */
  leadsLine: boolean;
  /** `leadsLine` once the person's own press has stored a value, as the Requests page draws it after a press. */
  leadsLineOnceSwitched: boolean;
};

/**
 * WHAT A PERSON'S OWN SWITCH READS, the one place both the Requests page (what
 * the switch draws, and which line is drawn under it) and the send (who is
 * emailed, `wantsRequestEmails`) ask: its stored value whatever they are,
 * else the switch's default for them. `asLead` is true when they stand as a
 * lead the switch has a default of its own for: on the page, the lead of a
 * course a card can carry (`leadsACourseACardCarries`); in the send, one of
 * the course's standing leads the caller read (`leadUids`). So a person who
 * is both an admin and such a lead, with nothing stored, reads the lead's
 * default; an admin who leads no such course reads the admin's.
 *
 * And which line is true of it (`leadsLine`). Somebody who is not an admin is
 * only ever sent it as a lead, so theirs is always the lead's. An admin who
 * reads a lead's default, nothing being stored, is sent it only where the
 * send reads them as a lead, a card's message about a course they lead, so
 * theirs is the lead's too, until their own press stores a value: a stored
 * value is read for every message that reaches the admins, so from then on
 * theirs is the admins' line, as it is for an admin who leads no such course.
 * An admin is a person whose own account says so (`data.role`), the account
 * both the page and the send read here.
 */
export function requestEmailReading(data: Record<string, unknown>, which: RequestEmailSwitch = "excused", reader: { asLead?: boolean } = {}): RequestEmailReading {
  const stored = data.requestEmails;
  const value = stored && typeof stored === "object" ? (stored as Record<string, unknown>)[which] : undefined;
  const leadsLineOnceSwitched = data.role !== "admin";
  if (typeof value === "boolean") return { on: value, leadsLine: leadsLineOnceSwitched, leadsLineOnceSwitched };
  const spec: { on: boolean; onForALead?: boolean } = REQUEST_EMAIL_SWITCHES[which];
  const leadsDefault = reader.asLead === true ? spec.onForALead : undefined;
  if (leadsDefault !== undefined) return { on: leadsDefault, leadsLine: true, leadsLineOnceSwitched };
  return { on: spec.on, leadsLine: leadsLineOnceSwitched, leadsLineOnceSwitched };
}

/** Whether a person's own switch lets this email through: `requestEmailReading`'s `on`, what the send asks. */
export function wantsRequestEmails(data: Record<string, unknown>, which: RequestEmailSwitch = "excused", reader: { asLead?: boolean } = {}): boolean {
  return requestEmailReading(data, which, reader).on;
}

/**
 * WHETHER AN ACCOUNT OPENS THE REQUESTS PAGE, where its switches are: the
 * predicate the admissions tree's gate applies (`requireAdmissionsPage` in
 * `src/lib/firebase/pageGates.ts`, restated as Home's Requests line and
 * search restate it before they offer a link there), asked of the stored
 * account read as a session (`standingUserOf`, with the console flag the
 * roles writer keeps, `admissionsReviewer`). The leads' loop below asks it of
 * every lead it is handed: a standing lead whose flag was never written (a
 * write after the naming that failed and was not retried) cannot open the
 * page, so is not sent an email whose last line sends them there to switch
 * it off. An admin always opens it.
 */
function opensTheRequestsPage(uid: string, data: Record<string, unknown>): boolean {
  const user = { ...standingUserOf(uid, data), admissionsReviewer: data.admissionsReviewer === true };
  return canAuthorAdmissionRound(user) || (user.admissionsReviewer === true && holdsStanding(user, "admissionRounds.reviewerUids"));
}

export type RequestAlertOutcome = { sent: number; failed: number; skipped: number };

/**
 * THE ONE SEND OF EVERY ALERT ABOUT A NEW REQUEST: finished words and the
 * link, to every admin except the person asking and except an admin whose
 * own switch (`which`) is off. Never throws; returns counts. Through the
 * door of requests to be excused (`sendExcusedEmail`, audience admin).
 *
 * `namesNobody` is for an alert that must not say who asked (a message about
 * access needs): the person asking is still left out of the recipients, and
 * the send's row in the email log, which outlives the account, carries no
 * actor, so nothing kept after the email ties the alert to a person.
 *
 * `leadUids` is for a message to the team sent from an "asked again" card
 * that carries its course (`src/lib/courses/teamAsk/ask.ts`, the one caller
 * that passes it): every standing lead of that course, as the caller read
 * them (`readRunLeads`). Each is sent THE SAME EMAIL, under the same switch
 * (`which`) read off their own account with a lead's default (on for `team`
 * unless they stored false), after the admins and by the same door, so its
 * row in the log is the same kind; never the person asking, never an account
 * with no address, never somebody the admins' loop already considered, so a
 * lead who is also an admin is sent one, in the admins' loop, under the
 * lead's default, and never a lead the Requests page would turn away
 * (`opensTheRequestsPage`), so whoever is sent it can reach the switch that
 * stops it. Nobody else: the list only ever names leads the caller read.
 */
export async function emailAdminsWords(
  db: Firestore,
  input: {
    runId: string;
    askerUid: string;
    words: ExcusedEmailWords;
    link: string;
    which?: RequestEmailSwitch;
    namesNobody?: boolean;
    leadUids?: readonly string[];
  },
): Promise<RequestAlertOutcome> {
  const done: RequestAlertOutcome = { sent: 0, failed: 0, skipped: 0 };
  const which = input.which ?? "excused";
  // Everybody the admins' loop read, sent or not: a lead among them is never sent a second.
  const considered = new Set<string>();
  // The course's standing leads the caller read: each reads the lead's default of the switch, an admin among them too.
  const leadSet = new Set(input.leadUids ?? []);
  /** One email of these words to one account, if its own switch lets it through. */
  const alertOneAccount = async (uid: string, data: Record<string, unknown>): Promise<void> => {
    const email = typeof data.email === "string" ? data.email.trim() : "";
    // Never the person asking, never somebody who switched it off, never an account with no address.
    if (uid === input.askerUid || !email || !wantsRequestEmails(data, which, { asLead: leadSet.has(uid) })) {
      done.skipped += 1;
      return;
    }
    const own = accountNamesOf(data);
    const outcome: ExcusedEmailOutcome = await sendExcusedEmail({
      to: email,
      name: (own.goBy ?? "").split(/\s+/)[0] ?? "",
      actorUid: input.namesNobody ? undefined : input.askerUid,
      runId: input.runId,
      audience: "admin",
      link: input.link,
      words: input.words,
    });
    if (outcome === "failed") done.failed += 1;
    else done.sent += 1;
  };
  try {
    const admins = await db.collection("users").where("role", "==", "admin").limit(MAX_ADMINS).get();
    for (const doc of admins.docs) {
      const data = doc.data() ?? {};
      considered.add(doc.id);
      if (data.role !== "admin") {
        done.skipped += 1;
        continue;
      }
      await alertOneAccount(doc.id, data);
    }
  } catch (err) {
    console.error("[request email] could not tell the admins", input.runId, err instanceof Error ? err.message : "unknown");
    done.failed += 1;
  }
  const leads = [...leadSet].filter((uid) => isAddressableId(uid) && !considered.has(uid));
  if (leads.length === 0) return done;
  try {
    const snaps = await db.getAll(...leads.map((uid) => db.collection("users").doc(uid)));
    for (const snap of snaps) {
      const data = snap.exists ? (snap.data() ?? {}) : null;
      // Never an account that is not there, and never a lead the Requests page, where their switch is, would turn away.
      if (data === null || !opensTheRequestsPage(snap.id, data)) {
        done.skipped += 1;
        continue;
      }
      await alertOneAccount(snap.id, data);
    }
  } catch (err) {
    console.error("[request email] could not tell the course's leads", input.runId, err instanceof Error ? err.message : "unknown");
    done.failed += 1;
  }
  return done;
}

/** The admins' name for the person asking, as the rule names them for an admin. */
export async function askerNameForAdmins(db: Firestore, askerUid: string): Promise<string> {
  const asker = await db.collection("users").doc(askerUid).get();
  return nameForViewer(ADMIN_READER, accountNamesOf(asker.exists ? (asker.data() ?? {}) : {}), "");
}

export async function emailAdminsAboutRequest(
  db: Firestore,
  input: {
    requestId: string;
    runId: string;
    askerUid: string;
    groupName: string;
    weeks: readonly NewRequestWeek[];
    askedAt: Date;
    now: Date;
  },
): Promise<RequestAlertOutcome> {
  try {
    const todayKey = londonDateKey(input.now);
    // Every reader is an admin (the send skips anybody else), so the person is
    // named as the rule names them for an admin.
    const personName = await askerNameForAdmins(db, input.askerUid);
    const words = newRequestEmailWords({
      personName,
      groupName: input.groupName,
      weeks: input.weeks,
      askedAt: input.askedAt,
      now: input.now,
      soon: soonWords(input.weeks, input.now, todayKey, addDaysToKey(todayKey, 1), londonDateKey),
    });
    const link = excusedRequestUrl(process.env.NEXT_PUBLIC_APP_URL ?? "", input.requestId);
    return await emailAdminsWords(db, { runId: input.runId, askerUid: input.askerUid, words, link, which: "excused" });
  } catch (err) {
    console.error("[excused request email] could not tell the admins", input.runId, err instanceof Error ? err.message : "unknown");
    return { sent: 0, failed: 1, skipped: 0 };
  }
}
