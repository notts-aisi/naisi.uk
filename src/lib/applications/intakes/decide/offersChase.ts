import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { addDaysToKey, isValidDateKey, londonDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { OFFER_REMINDERS_MOST, remindersHad } from "@/lib/firestore/offerReminders";
import type { IntakeSettingsDoc } from "../model";
import { REMIND_WINDOWS, REMIND_WINDOW_FIRST, daysBetween, lastFromOffer, needsYouWhy, remindEveryoneAt, type RemindWindow } from "./chase";
import { chaseLines } from "./chaseHistory";
import { remindCandidates, type Waiting } from "./chaseRead";
import {
  CHASE_WORDS,
  LAST_SENT,
  NO_REPLY_BY_TO_WITHDRAW,
  aboutTheirPlace,
  chaseTitle,
  daysAgo,
  leftOutLine,
  mostRemindedTitle,
  needsYouCount,
  nthReminder,
  offeredLine,
  pastDueTitle,
  remindCardLine,
  remindEveryoneTitle,
  sentAnOffer,
  withdrawCardLine,
  type ChaseChoice,
} from "./chaseWords";
import { testFirst } from "./model";
import { outcomeTestIsCurrent } from "./outcomeTest";
import { firstNameOf } from "./sendOne";
import { OUTCOME_KIND_LABEL, withdrawnMessageTemplate, withdrawnSubject } from "./words";

/**
 * NEEDS YOU ON AN INTAKE'S OFFERS VIEW, and what its buttons open, for the
 * intake's deciders alone (the Offers loader has asked who may and leaves the
 * reader's own application out of `waiting`).
 *
 * THE LINES, each with an amber dot: each person past their day to reply by
 * with no answer ("Remind", "Give more time", "Withdraw the offer"); each
 * person who has had three reminders and still not answered, whether or not
 * their day has passed (the same, without "Remind"); and everybody "Remind
 * everyone who hasn't answered" reaches at 48 hours, with that number beside
 * its button. NOTHING MOVES OR LAPSES BY ITSELF.
 *
 * EACH PERSON'S DIALOG: when the offer was sent, the day to reply by and how
 * long ago, each reminder and each more time with who and when, the three
 * choices and their lines, the first day Give more time may choose, and what
 * a withdrawal would say (the approved words, filled in, for the sender to
 * edit). Names, days and counts only:
 * never an address, never anything of the email log.
 *
 * REMIND EVERYONE: who each of 24, 48 and 72 hours reaches, with what each
 * was last sent and when FROM THE OFFER'S OWN RECORDS (the offer, a reminder,
 * more time), which reminder this will be, and how many are left out and why.
 * The email log is read once, over 72 hours, only when somebody could be
 * reminded at all (`./chaseRead.ts`), and only who each window reaches leaves.
 */

/** One person's dialog, behind their line's buttons. */
export type ChaseDialogView = {
  uid: string;
  name: string;
  firstName: string;
  title: string;
  /** "Sun 17 Jan, an offer with the group to follow". */
  sent: string;
  /** "Fri 22 Jan", or the words for no day. */
  replyBy: string;
  /** "2 days ago", while the day has passed; null otherwise. */
  replyByAgo: string | null;
  /** Each reminder and each more time, as the box says them; empty for none. */
  reminders: string[];
  moreTime: string[];
  /** Remind is offered, with its card's line, while the offer has had fewer than three. */
  remind: { line: string } | null;
  /** Withdraw is offered, with its card's line and its email, while the offer asked for a day to reply by. */
  withdraw: { line: string; subject: string; message: string } | null;
  /** Why it is not, when it is not. */
  withdrawRefusal: string | null;
  /**
   * The first day "Give more time" may choose, as a civil date: the day after the one they have now, or London's
   * today when that is later or they have none (Give more time takes only a later day, and never one gone).
   */
  moreTimeFrom: string;
};

export type NeedsYouLineView =
  | { kind: "person"; uid: string; title: string; line: string; choices: ChaseChoice[] }
  | { kind: "everyone"; title: string; line: string; count: number };

export type RemindWindowView = {
  hours: RemindWindow;
  count: number;
  rows: { uid: string; name: string; lastSent: string; when: string | null; nth: string }[];
  leftOut: { lead: string; reasons: string } | null;
};

export type OffersChaseView = {
  /**
   * Whether the reader is an admin, whom no withdrawal waits for. For the intake's lead, each person's dialog asks
   * "Talk to an admin first" through the recorded POST its application's page asks, before it offers a withdrawal.
   * The reader's own role: the same for every person on the page.
   */
  admin: boolean;
  /** "{n} things. Nothing moves or lapses by itself.", or null with nothing to say. */
  head: string | null;
  lines: NeedsYouLineView[];
  dialogs: Record<string, ChaseDialogView>;
  /** Remind everyone, while anybody is waiting to answer; null otherwise. */
  everyone: { first: RemindWindow; windows: RemindWindowView[] } | null;
  /** The sentence a press would be refused with for want of each email's test, or null while it is current. */
  untested: { accept: string | null; withdrawn: string | null };
};

const dayOf = (at: Date | null) => (at ? londonDayLabel(at) : null);
const civil = (key: string | null) => (key ? (formatRunStartShort(key) ?? key) : null);

export async function offersChaseOf(
  db: Firestore,
  input: {
    waiting: readonly Waiting[];
    names: ReadonlyMap<string, string>;
    /** The reader is an admin (not the intake's lead). */
    admin: boolean;
    course: string;
    settings: Pick<IntakeSettingsDoc, "emailTests" | "outcomeWording"> | null;
    /** The places left now, counting those waiting in Ready to send, or null with no number of places set. */
    placesLeft: number | null;
    /** The name of whoever is first on the waiting list, or null. */
    waitingFirst: string | null;
    now: Date;
  },
): Promise<OffersChaseView> {
  const { waiting, names, settings, now } = input;
  const today = londonDateKey(now);
  const lines: NeedsYouLineView[] = [];
  const dialogs: Record<string, ChaseDialogView> = {};
  const wording = settings?.outcomeWording.withdrawn ?? null;

  // The people past their day, then those reminded the most, each the earliest due first, as the table's order.
  const ordered = [...waiting].sort((a, b) => (a.offer.replyBy ?? "9999-99-99").localeCompare(b.offer.replyBy ?? "9999-99-99") || a.app.uid.localeCompare(b.app.uid));
  for (const each of ordered) {
    const had = remindersHad(each.record);
    const why = needsYouWhy(each.offer, had, today);
    if (!why) continue;
    const name = each.app.displayName.trim() || "No name";
    const firstName = firstNameOf(each.app.displayName);
    const replyBy = civil(each.offer.replyBy);
    const past = each.offer.replyBy !== null && each.offer.replyBy < today;
    // Withdraw is offered only for an offer that named a day to reply by: its email says that day.
    const choices: ChaseChoice[] = [
      ...(why.kind === "past-due" ? (["remind"] as const) : []),
      "more-time",
      ...(replyBy !== null ? (["withdraw"] as const) : []),
    ];
    lines.push({
      kind: "person",
      uid: each.app.uid,
      title: why.kind === "past-due" ? pastDueTitle(name, why.daysPast) : mostRemindedTitle(name, OFFER_REMINDERS_MOST),
      line: offeredLine(dayOf(each.offer.sentAt), replyBy, past),
      choices,
    });
    const chased = chaseLines(each.record, names);
    dialogs[each.app.uid] = {
      uid: each.app.uid,
      name,
      firstName,
      title: chaseTitle(name),
      sent: sentAnOffer(dayOf(each.offer.sentAt)),
      replyBy: replyBy ?? CHASE_WORDS.noReplyBy,
      replyByAgo: past && each.offer.replyBy ? daysAgo(daysBetween(each.offer.replyBy, today)) : null,
      reminders: chased.reminders,
      moreTime: chased.moreTime,
      remind: had < OFFER_REMINDERS_MOST ? { line: remindCardLine(replyBy) } : null,
      withdraw:
        replyBy !== null
          ? {
              line: withdrawCardLine({ firstName, places: input.placesLeft === null ? null : { now: input.placesLeft }, waitingFirst: input.waitingFirst }),
              subject: wording?.subject.trim() || withdrawnSubject(input.course),
              message: withdrawnMessageTemplate({ firstName, course: input.course, offeredOn: dayOf(each.offer.sentAt) ?? "", replyBy }),
            }
          : null,
      withdrawRefusal: replyBy !== null ? null : NO_REPLY_BY_TO_WITHDRAW,
      moreTimeFrom: moreTimeFrom(each.offer.replyBy, today),
    };
  }

  // Remind everyone: who each window reaches, from the email log read once, and the line for the first window.
  let everyone: OffersChaseView["everyone"] = null;
  if (waiting.length > 0) {
    const candidates = await remindCandidates(db, waiting, now);
    const windows: RemindWindowView[] = REMIND_WINDOWS.map((hours) => {
      const { reached, leftOut } = remindEveryoneAt(candidates, hours, now);
      return {
        hours,
        count: reached.length,
        rows: reached.map((person) => {
          const last = lastFromOffer(person.waiting.offer, person.waiting.record);
          return {
            uid: person.uid,
            name: person.waiting.app.displayName.trim() || "No name",
            lastSent: last.what === "offer" ? LAST_SENT.offer : last.what === "reminder" ? LAST_SENT.reminder : LAST_SENT.moreTime,
            when: dayOf(last.at),
            nth: nthReminder(person.reminders + 1),
          };
        }),
        leftOut: leftOutLine(leftOut, hours),
      };
    });
    everyone = { first: REMIND_WINDOW_FIRST, windows };
    const first = windows.find((each) => each.hours === REMIND_WINDOW_FIRST);
    if (first && first.count > 0) {
      lines.push({ kind: "everyone", title: remindEveryoneTitle(first.count, REMIND_WINDOW_FIRST), line: aboutTheirPlace(first.count), count: first.count });
    }
  }

  return {
    admin: input.admin,
    head: lines.length > 0 ? needsYouCount(lines.length) : null,
    lines,
    dialogs,
    everyone,
    untested: {
      accept: settings && outcomeTestIsCurrent("accept", settings) ? null : testFirst(OUTCOME_KIND_LABEL.accept),
      withdrawn: settings && outcomeTestIsCurrent("withdrawn", settings) ? null : testFirst(OUTCOME_KIND_LABEL.withdrawn),
    },
  };
}

/** The first day "Give more time" may choose: the day after the one they have, or today when that is later or there is none. */
function moreTimeFrom(replyBy: string | null, today: string): string {
  const after = replyBy && isValidDateKey(replyBy) ? addDaysToKey(replyBy, 1) : today;
  return after > today ? after : today;
}
