import type { GroupAnswerApplication, GroupAnswerSeat } from "../apply/groupAnswer";
import { groupAnswerStateOf } from "../apply/groupAnswer";
import { daysBetween } from "@/lib/courses/weekPlan";
import { GROUP_REMINDERS_MOST } from "@/lib/firestore/groupReminders";

/**
 * WAITING FOR A GROUP ANSWER: the one fact every flag, line, Remind and
 * "Remind everyone" about a group answer asks. Pure.
 *
 * Somebody waits for their group answer while Send groups' email asked them
 * to accept their group and they have not (`groupAnswerStateOf` says
 * "asked": an offer they said yes to and still hold, not given back and not
 * ended; a learner's seat that is active, in a group, told, with a day to
 * answer by and no acceptance) AND no ask of theirs for a different group is
 * open. Whether an ask is open is asked ONLY through the asks' own helpers
 * (`openGroupAsksOn`, `openOwnAskIn`, which ask `groupAskIsOpen`), by the
 * caller, and handed here as `askOpen`: never a predicate of this file's own.
 *
 * Never waiting, whatever else is stored: a place given by hand, an
 * invitation, a facilitator's own seat, a seat nobody has told, a seat told
 * with no question, a declined or ended place, an accepted group. They were
 * never asked, or they answered. NOTHING LAPSES: a day to answer by that has
 * passed changes nothing stored; the person keeps their place.
 */
export function waitsForGroupAnswer(application: GroupAnswerApplication | null, seat: GroupAnswerSeat | null, askOpen: boolean): boolean {
  return !askOpen && groupAnswerStateOf(application, seat) === "asked";
}

/**
 * One person Send groups asked to accept their group who has not, as the chases read them: their application, the
 * group they are in now, the day to answer by on their seat (kept even once passed), when the group email went (the
 * told stamp), their reminders' record (null for none yet) and whether an ask for a different group is open. Only
 * those with `asking` false wait (`waitsForGroupAnswer`); the others are left out of Remind everyone with a reason.
 */
export type GroupAsked<App> = {
  app: App;
  groupId: string;
  /** The day to answer by, a London civil date. */
  replyBy: string;
  toldAt: Date;
  record: { count: number; reminders: readonly { at: Date | null; byUid: string | null }[] } | null;
  asking: boolean;
  /**
   * Moved on the board since Send groups told them (`movedSinceTold`): the group they are in now is not the one their
   * group email named, so nothing reminds them until Send groups tells them ("You’ve moved", a new told moment).
   */
  moved: boolean;
};

/** Why one person waiting for their group answer goes under Needs you: past their day, or three reminders had. */
export type GroupNeedsYouWhy = { kind: "past-due"; daysPast: number } | { kind: "most-reminded"; daysPast: number | null };

/**
 * Whether one person waiting for their group answer goes under Needs you, and why: three reminders had, whether or
 * not their day has passed (no button: they keep their place, and nothing more is sent); else past their day to
 * answer by (Remind). Null for everybody else.
 */
export function groupNeedsYouWhy(replyBy: string, reminders: number, todayKey: string): GroupNeedsYouWhy | null {
  const daysPast = groupDaysPast(replyBy, todayKey);
  if (reminders >= GROUP_REMINDERS_MOST) return { kind: "most-reminded", daysPast };
  if (daysPast !== null) return { kind: "past-due", daysPast };
  return null;
}

/**
 * Which answer one press of Remind chases, from its body (`{ uid, about?, test? }`): the offer with neither, exactly as
 * before; the group email with `about: "group"`; a test of that reminder to the presser with `about: "group"` and
 * `test: true` ("Send me a test" in its dialog); null for anything else, which the route refuses as a bad body.
 */
export function remindAbout(body: unknown): "offer" | "group" | "group-test" | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "offer";
  const { about, test } = body as Record<string, unknown>;
  if (test !== undefined) return about === "group" && test === true ? "group-test" : null;
  if (about === undefined) return "offer";
  return about === "group" ? "group" : null;
}

/** Whole days past the day to answer by, or null while it is today or still to come. */
export function groupDaysPast(replyBy: string, todayKey: string): number | null {
  return replyBy < todayKey ? daysBetween(replyBy, todayKey) : null;
}
