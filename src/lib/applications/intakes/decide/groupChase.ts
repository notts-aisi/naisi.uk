import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { formatRunStartShort } from "@/lib/courses/window";
import { publishTestId } from "@/lib/courses/allocationPublish";
import { GROUP_REMINDERS_MOST } from "@/lib/firestore/groupReminders";
import { OFFER_REMINDERS_COLLECTION, remindersHad } from "@/lib/firestore/offerReminders";
import { isId } from "../../keys";
import { remindEveryoneAt, type RemindCandidate } from "./chase";
import { chaseLines } from "./chaseHistory";
import { addressesOnFile } from "./chaseRead";
import { LAST_SENT, daysAgo, nthReminder } from "./chaseWords";
import {
  GROUP_EMAIL_TEST_FIRST,
  GROUP_MOVED_SINCE_TOLD,
  LAST_SENT_GROUP_EMAIL,
  groupChaseTitle,
  groupMostRemindedTitle,
  groupPastDueTitle,
  groupRemindCardLine,
  sentTheGroupEmail,
  toldLine,
} from "./groupChaseWords";
import type { SessionUser } from "@/lib/firebase/session";
import type { World } from "../review/world";
import { groupEmailTestIsCurrent, readGroupAsked, type GroupAskedOf } from "./groupRemind";
import { groupDaysPast, groupNeedsYouWhy } from "./groupWaiting";
import { lastEmailedWithin, type EmailLogRead } from "./lastEmailed";
import { firstNameOf } from "./sendOne";

/**
 * CHASING A GROUP ANSWER ON AN INTAKE'S OFFERS VIEW, for its deciders alone
 * (the Offers loader has asked who may and left the reader's own application
 * out): Needs you's lines about somebody who has not answered about their
 * group, the dialog behind their Remind, and Remind everyone's group half.
 *
 * THE LINES, each with an amber dot: each person waiting for their group
 * answer past their day to answer by ("{name} hasn’t answered about their
 * group, {n} days past the date", with Remind alone: no more time and no
 * withdrawal, since they keep the place); each one reminded three times,
 * whether or not their day has passed, with no button. Under each, "Told
 * {day}. The answer was due {day}.". Somebody with an ask for a different
 * group open is not waiting, and has the ask's own line.
 *
 * Somebody moved on the board since they were told keeps their line, with
 * "They were moved since they were told. Send groups tells them first." in
 * place of when they were told, and no Remind.
 *
 * REMIND EVERYONE: who each window reaches, by the same rule as the offers
 * (`remindEveryoneAt`: the hours from their last email of any kind in the
 * email log, read once over 72 hours for both halves only when somebody could
 * be reminded; three reminders; an ask open), less anybody moved since they
 * were told, and less everybody while the group email has no current test
 * (left out with a reason; the press goes for the rest), with what each was last sent from
 * the group email's own record (the group email, or a reminder) and which
 * reminder this will be. NOTHING MOVES OR LAPSES BY ITSELF. Names, days and
 * counts only: never an address, nothing of the log.
 */

/** One person's dialog, behind their line's Remind. */
export type GroupChaseDialogView = {
  uid: string;
  name: string;
  firstName: string;
  title: string;
  /** "{day}, the group email". */
  sent: string;
  /** "Fri 22 Jan": the day to answer by on their seat. */
  replyBy: string;
  /** "2 days ago", while the day has passed; null otherwise. */
  replyByAgo: string | null;
  /** Each reminder, as the box says it ("{day}, by {name}"); empty for none. */
  reminders: string[];
  /** Remind's card line, while they have had fewer than three; null otherwise. */
  remind: { line: string } | null;
};

/** One Needs you line about a group answer: Remind behind it, or (three reminders had) no button. */
export type GroupNeedsYouLine = { kind: "group"; uid: string; title: string; line: string; remind: boolean };

const dayOf = (at: Date | null) => (at ? londonDayLabel(at) : null);
const civil = (key: string) => formatRunStartShort(key) ?? key;

/** Needs you's lines about group answers, and the dialogs behind their Remind. Everybody with an ask open is left to the ask's line. */
export function groupChaseOf(input: { groups: readonly GroupAskedOf[]; names: ReadonlyMap<string, string>; today: string }): {
  lines: GroupNeedsYouLine[];
  dialogs: Record<string, GroupChaseDialogView>;
} {
  const lines: GroupNeedsYouLine[] = [];
  const dialogs: Record<string, GroupChaseDialogView> = {};
  const ordered = input.groups.filter((each) => !each.asking).sort((a, b) => a.replyBy.localeCompare(b.replyBy) || a.app.uid.localeCompare(b.app.uid));
  for (const each of ordered) {
    const had = remindersHad(each.record);
    const why = groupNeedsYouWhy(each.replyBy, had, input.today);
    if (!why) continue;
    const name = each.app.displayName.trim() || "No name";
    const replyBy = civil(each.replyBy);
    const past = groupDaysPast(each.replyBy, input.today);
    // Moved since they were told: no Remind until Send groups tells them, and the line says so.
    const remind = had < GROUP_REMINDERS_MOST && !each.moved;
    lines.push({
      kind: "group",
      uid: each.app.uid,
      title: why.kind === "past-due" ? groupPastDueTitle(name, why.daysPast) : groupMostRemindedTitle(name, GROUP_REMINDERS_MOST),
      line: each.moved ? GROUP_MOVED_SINCE_TOLD : toldLine(dayOf(each.toldAt), replyBy, past !== null),
      remind,
    });
    if (!remind) continue;
    dialogs[each.app.uid] = {
      uid: each.app.uid,
      name,
      firstName: firstNameOf(each.app.displayName),
      title: groupChaseTitle(name),
      sent: sentTheGroupEmail(dayOf(each.toldAt)),
      replyBy,
      replyByAgo: past !== null ? daysAgo(past) : null,
      reminders: chaseLines(each.record, input.names).reminders,
      remind: { line: groupRemindCardLine(replyBy) },
    };
  }
  return { lines, dialogs };
}

/** One person asked about their group whom Remind everyone could reach, with what the screen needs of them. */
export type GroupCandidate = RemindCandidate & { asked: GroupAskedOf };

/**
 * Everybody asked about their group, as Remind everyone weighs them: their reminders, an ask open, and their last
 * email of any kind in the last 72 hours. The email log is read only when at least one of them could be reminded at
 * all (no ask open, fewer than three reminders), matched against the address their application has and every address
 * their account has on file.
 */
export async function groupRemindCandidates(
  db: Firestore,
  groups: readonly GroupAskedOf[],
  now: Date,
  /** The group email's test is current; while it is not, nobody of these is reminded, and the log is not read for them. */
  tested: boolean = true,
  /** The log as the caller reads it once for both halves of Remind everyone (`emailLogOnce`). */
  log?: EmailLogRead,
): Promise<GroupCandidate[]> {
  const base: GroupCandidate[] = groups.map((asked) => ({
    uid: asked.app.uid,
    asking: asked.asking,
    reminders: remindersHad(asked.record),
    // A group email names no promised day: nothing of it goes stale.
    gone: false,
    lastEmailedAt: null,
    asked,
  }));
  const askable = tested ? base.filter((each) => !each.asking && !each.asked.moved && each.reminders < GROUP_REMINDERS_MOST) : [];
  if (askable.length === 0) return base;
  const onFile = await addressesOnFile(db, askable.map((each) => each.uid));
  const last = await lastEmailedWithin(db, new Map(askable.map((each) => [each.uid, [each.asked.app.email, ...(onFile.get(each.uid) ?? [])]])), now, undefined, log);
  return base.map((each) => ({ ...each, lastEmailedAt: last.get(each.uid) ?? null }));
}

/**
 * WHO ONE WINDOW OF REMIND EVERYONE REACHES OF THE GROUP ANSWERS, and why each other one is left out, each under the
 * first reason that fits: an ask for a different group open; moved since they were told (Send groups tells them
 * first); three reminders had; while the group email's test is not current, everybody else (`untested`: never a
 * refusal of the whole press, so the people waiting about their place are reminded as before); then emailed within
 * the hours. The hours, the cap and the ask are the offers' own rule (`remindEveryoneAt`).
 */
export function groupEveryoneAt(
  candidates: readonly GroupCandidate[],
  hours: number,
  now: Date,
  tested: boolean,
): { reached: GroupCandidate[]; leftOut: { emailed: number; most: number; asking: number; moved: number; untested: number } } {
  const moved = candidates.filter((each) => each.asking !== true && each.asked.moved).length;
  const at = remindEveryoneAt(
    candidates.filter((each) => each.asking === true || !each.asked.moved),
    hours,
    now,
  );
  if (tested) return { reached: at.reached, leftOut: { emailed: at.leftOut.emailed, most: at.leftOut.most, asking: at.leftOut.asking, moved, untested: 0 } };
  return { reached: [], leftOut: { emailed: 0, most: at.leftOut.most, asking: at.leftOut.asking, moved, untested: at.reached.length + at.leftOut.emailed } };
}

/** One row of Remind everyone's list for somebody reminded about their group: what they were last sent, and when. */
export function groupWindowRow(each: GroupCandidate): { uid: string; name: string; lastSent: string; when: string | null; nth: string; group: true } {
  const reminders = each.asked.record?.reminders ?? [];
  const latest = reminders.reduce<Date | null>((at, one) => (one.at && (!at || one.at.getTime() > at.getTime()) ? one.at : at), null);
  return {
    uid: each.uid,
    name: each.asked.app.displayName.trim() || "No name",
    lastSent: latest ? LAST_SENT.reminder : LAST_SENT_GROUP_EMAIL,
    when: dayOf(latest ?? each.asked.toldAt),
    nth: nthReminder(each.reminders + 1),
    group: true,
  };
}

/**
 * Who one press of Remind everyone reaches of the group answers at `hours`, everything read again: everybody asked
 * about their group (`readGroupAsked`), whether the group email's test is current (one read, by id, only while
 * somebody is asked), and the log as the press reads it once for both halves (`log`).
 */
export async function groupAnswersReached(
  db: Firestore,
  actor: SessionUser,
  world: Pick<World, "termId" | "intakeId" | "access" | "applications" | "context">,
  hours: number,
  now: Date,
  log: EmailLogRead,
): Promise<GroupCandidate[]> {
  const asked = await readGroupAsked(db, actor, world);
  if (asked.length === 0) return [];
  const tested = (await groupEmailUntested(db, world.context.entry.runId ?? null)) === null;
  return groupEveryoneAt(await groupRemindCandidates(db, asked, now, tested, log), hours, now, tested).reached;
}

/**
 * The sentence a group Remind would be refused with for want of a current test of the group email, or null while the
 * run's last test of Send groups was of its words as they are now. One read, by id.
 */
export async function groupEmailUntested(db: Firestore, runId: string | null): Promise<string | null> {
  if (!runId || !isId(runId)) return GROUP_EMAIL_TEST_FIRST;
  const snap = await db.collection(OFFER_REMINDERS_COLLECTION).doc(publishTestId(runId)).get();
  return groupEmailTestIsCurrent(snap.data()) ? null : GROUP_EMAIL_TEST_FIRST;
}
