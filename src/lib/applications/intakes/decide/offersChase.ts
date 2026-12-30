import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { addDaysToKey, isValidDateKey, londonDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { GROUP_REMINDERS_MOST } from "@/lib/firestore/groupReminders";
import { OFFER_REMINDERS_MOST, remindersHad } from "@/lib/firestore/offerReminders";
import type { IntakeSettingsDoc } from "../model";
import { REMIND_WINDOWS, REMIND_WINDOW_FIRST, daysBetween, lastFromOffer, needsYouWhy, remindEveryoneAt, type RemindWindow } from "./chase";
import { chaseLines } from "./chaseHistory";
import { remindCandidates, type Waiting } from "./chaseRead";
import type { GroupAskView } from "./groupAsks";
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
import { groupChaseOf, groupEveryoneAt, groupRemindCandidates, groupWindowRow, type GroupChaseDialogView, type GroupNeedsYouLine } from "./groupChase";
import { acceptedEarlyNoAnswer } from "./groupChaseWords";
import type { GroupAskedOf } from "./groupRemind";
import { emailLogOnce } from "./lastEmailed";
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
 * The email log is read once, over 72 hours, for the offers and the group
 * answers together (`emailLogOnce`), only when somebody could be reminded at
 * all (`./chaseRead.ts`), and only who each window reaches leaves.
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
  /** An ask for a different group: its decision opens in place, behind "Decide" (`OffersChaseView.asks`). */
  | {
      kind: "ask";
      uid: string;
      title: string;
      /** The closed line, drawn alone while the decision is closed. */
      line: string;
      /** "Asked today, {day}", drawn alone in its place while the decision is open. */
      asked: string;
    }
  | { kind: "person"; uid: string; title: string; line: string; choices: ChaseChoice[] }
  /** Somebody who has not answered about their group (`./groupChase.ts`): Remind alone, or no button after three. */
  | GroupNeedsYouLine
  | { kind: "everyone"; title: string; line: string; count: number };

export type RemindWindowView = {
  hours: RemindWindow;
  count: number;
  /** `group`: somebody reminded about their group, sent the group email again; absent for an offer. */
  rows: { uid: string; name: string; lastSent: string; when: string | null; nth: string; group?: true }[];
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
  /** Each person not answering about their group with Remind behind their line, by uid (`./groupChase.ts`). */
  groupDialogs: Record<string, GroupChaseDialogView>;
  /** Each open ask for a different group, by uid: the decision behind its line's "Decide" (`./groupAsks.ts`). */
  asks: Record<string, GroupAskView>;
  /**
   * Remind everyone, while anybody is waiting to answer; null otherwise. `groupTest`, while the group email has no
   * current test: the one person whose reminder "Send me a test" in its own dialog sends to the presser (the first
   * asked about their group whom a reminder could reach once tested), so the left-out reason has somewhere to go.
   */
  everyone: { first: RemindWindow; windows: RemindWindowView[]; groupTest: { uid: string } | null } | null;
  /** The sentence a press would be refused with for want of each email's test, or null while it is current. */
  untested: { accept: string | null; withdrawn: string | null; group: string | null };
};

const dayOf = (at: Date | null) => (at ? londonDayLabel(at) : null);
const civil = (key: string | null) => (key ? (formatRunStartShort(key) ?? key) : null);

export async function offersChaseOf(
  db: Firestore,
  input: {
    waiting: readonly Waiting[];
    /** The open asks for a different group, oldest first: each a line of its own, first under Needs you. */
    asks?: readonly GroupAskView[];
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
    /** Everybody asked about their group who has not answered, an ask open or not (`readGroupRecords`). */
    groups?: readonly GroupAskedOf[];
    /** The sentence a group Remind is refused with for want of a current test of the group email, or null. */
    groupUntested?: string | null;
  },
): Promise<OffersChaseView> {
  const { waiting, names, settings, now } = input;
  const today = londonDateKey(now);
  const lines: NeedsYouLineView[] = [];
  const dialogs: Record<string, ChaseDialogView> = {};
  const asks: Record<string, GroupAskView> = {};
  // An ask for a different group, each the oldest first: "{name} asked for a different group", with the closed line
  // while the decision is closed and when it was asked while it is open.
  for (const ask of input.asks ?? []) {
    lines.push({ kind: "ask", uid: ask.uid, title: ask.title, line: ask.closed, asked: ask.asked });
    asks[ask.uid] = ask;
  }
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

  // Somebody who has not answered about their group: past their day, or reminded three times.
  const groups = input.groups ?? [];
  const groupChase = groupChaseOf({ groups, names, today });
  lines.push(...groupChase.lines);

  // Remind everyone: who each window reaches, from the email log read once, and the line for the first window.
  let everyone: OffersChaseView["everyone"] = null;
  if (waiting.length > 0 || groups.length > 0) {
    // The email log, read at most once for both halves, and only when either has somebody who could be reminded.
    const log = emailLogOnce(db, now);
    // Anybody with an ask for a different group open is left out of Remind everyone, under a reason of its own.
    const candidates = waiting.length > 0 ? await remindCandidates(db, waiting, now, new Set((input.asks ?? []).map((ask) => ask.uid)), log) : [];
    // Group answers by the same rule, each with their own reminders' cap and reason (`./groupChase.ts`); while the group
    // email has no current test, every one of them is left out under its own reason, and the press goes for the rest.
    const groupTested = !input.groupUntested;
    const groupCandidates = groups.length > 0 ? await groupRemindCandidates(db, groups, now, groupTested, log) : [];
    const windows: RemindWindowView[] = REMIND_WINDOWS.map((hours) => {
      const { reached, leftOut } = remindEveryoneAt(candidates, hours, now);
      const byGroup = groupEveryoneAt(groupCandidates, hours, now, groupTested);
      const offerRows: RemindWindowView["rows"] = reached.map((person) => {
        const last = lastFromOffer(person.waiting.offer, person.waiting.record);
        return {
          uid: person.uid,
          name: person.waiting.app.displayName.trim() || "No name",
          lastSent: last.what === "offer" ? LAST_SENT.offer : last.what === "reminder" ? LAST_SENT.reminder : LAST_SENT.moreTime,
          when: dayOf(last.at),
          nth: nthReminder(person.reminders + 1),
        };
      });
      return {
        hours,
        count: reached.length + byGroup.reached.length,
        // Each person waiting about their place, then each waiting about their group.
        rows: [...offerRows, ...byGroup.reached.map(groupWindowRow)],
        leftOut: leftOutLine(
          {
            emailed: leftOut.emailed + byGroup.leftOut.emailed,
            most: leftOut.most,
            mostGroup: byGroup.leftOut.most,
            gone: leftOut.gone,
            closed: leftOut.closed,
            asking: leftOut.asking + byGroup.leftOut.asking,
            movedGroup: byGroup.leftOut.moved,
            untestedGroup: byGroup.leftOut.untested,
          },
          hours,
        ),
      };
    });
    // While the group email has no current test, the person its "Send me a test" is drawn for: no ask open, not moved
    // since told, and short of the most reminders (`testGroupReminder` asks all three again).
    const testable = groupTested ? null : (groupCandidates.find((each) => each.asking !== true && !each.asked.moved && each.reminders < GROUP_REMINDERS_MOST) ?? null);
    everyone = { first: REMIND_WINDOW_FIRST, windows, groupTest: testable ? { uid: testable.uid } : null };
    const first = windows.find((each) => each.hours === REMIND_WINDOW_FIRST);
    if (first && first.count > 0) {
      // "{a} about their place." and, when any, "{g} accepted early and haven’t answered about their group: they keep the place."
      const aboutGroup = first.rows.filter((row) => row.group === true).length;
      const aboutPlace = first.count - aboutGroup;
      const line = [aboutPlace > 0 ? aboutTheirPlace(aboutPlace) : null, aboutGroup > 0 ? acceptedEarlyNoAnswer(aboutGroup) : null].filter(Boolean).join(" ");
      lines.push({ kind: "everyone", title: remindEveryoneTitle(first.count, REMIND_WINDOW_FIRST), line, count: first.count });
    }
  }

  return {
    admin: input.admin,
    head: lines.length > 0 ? needsYouCount(lines.length) : null,
    lines,
    dialogs,
    groupDialogs: groupChase.dialogs,
    asks,
    everyone,
    untested: {
      accept: settings && outcomeTestIsCurrent("accept", settings) ? null : testFirst(OUTCOME_KIND_LABEL.accept),
      withdrawn: settings && outcomeTestIsCurrent("withdrawn", settings) ? null : testFirst(OUTCOME_KIND_LABEL.withdrawn),
      group: input.groupUntested ?? null,
    },
  };
}

/** The first day "Give more time" may choose: the day after the one they have, or today when that is later or there is none. */
function moreTimeFrom(replyBy: string | null, today: string): string {
  const after = replyBy && isValidDateKey(replyBy) ? addDaysToKey(replyBy, 1) : today;
  return after > today ? after : today;
}
