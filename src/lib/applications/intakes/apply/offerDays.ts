import { groupsGoOutDay } from "@/lib/courses/groupsGoOut";
import { isValidDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";

/**
 * THE DAYS A PLACE OFFERED BEFORE THE GROUPS ARE MADE NAMES, as the site says
 * them in London ("Wed 10 Feb"), from the intake's own settings: when week 1
 * starts, the day the person's group's day, time and campus will be confirmed
 * by (the day the intake's groups go out, as its run stores it), and the day
 * to answer by (the one copied onto the person's result when it was sent).
 *
 * The day groups go out IS THE PROMISE. An offer is never sent without it,
 * and never with one already gone: `offerPromise` says so in one sentence,
 * and every writer that sends a place asks it.
 *
 * WEEK 1'S FIRST DAY IS SET BEFORE A PLACE IS FIRST SENT, so the place's email
 * always says "Week 1 starts on {day}.": a first send asks `weekOneFirst`
 * after `offerPromise` (`../decide/placeDays.ts` and the send itself), and a
 * place given by hand asks it too (`../byHand/add.ts`, in its own words). A
 * reminder or more time for an offer already sent is never stopped by it,
 * and leaves the sentence out for a day not set, as it always did. The day a send promised is
 * kept on the person's own result (`result.groupsBy`) and on the send's entry;
 * the person's page asks `promisedGroupsDay` of the one on their result,
 * which reads a day that has gone as none, as every sentence naming that day
 * does (`groupsGoOutDay`).
 *
 * Pure, with no server import: the deciding package, the email and the
 * person's own page read the same days.
 */

export type OfferDays = {
  /** "Mon 15 Feb", or "" when the intake has no first day. */
  week1: string;
  /** "Wed 10 Feb": never empty. */
  groupsBy: string;
  /** "Fri 22 Jan", or "" when the place asks for no day. */
  replyBy: string;
  /**
   * A place that NAMES A GROUP: the group as its email says it (name, when, where, the first session's day said),
   * with `groupsBy` "" (it promises no day: it names the group). Absent for a place offered before the groups are made.
   */
  group?: { name: string; when: string; where: string | null; firstSession: string } | null;
};

/** What a send of a place is refused with when the intake has no day for its groups to go out. */
export const SET_GROUPS_DAY_FIRST =
  "Set when groups go out, in Settings under Dates, before you send an offer: the email promises people their group by that day.";

/**
 * What a first send of a place is refused with while the intake's week 1 is not set: the pair of the sentence above,
 * read where it is.
 */
export const SET_WEEK_ONE_FIRST =
  "Set when week 1 starts, in Settings under Dates, before you send an offer: the email tells people the day week 1 starts.";

/** The sentence a first send of a place is refused with while week 1 is not a whole date, or null once it is. */
export function weekOneFirst(week1: string | null | undefined): string | null {
  return week1 && isValidDateKey(week1) ? null : SET_WEEK_ONE_FIRST;
}

/**
 * What a send of a place is refused with when that day has gone, on every path that sends one (the first send, Send n
 * now, sending the email again) and every screen that says why one cannot go. It does not send staff to move the day:
 * the day is what everybody already offered was promised.
 */
export const groupsDayGone = (day: string) => `Groups were due to go out on ${day}, so a place can’t be offered without a group now.`;

/** A civil date as the site says it, or "" for none. */
const label = (key: string | null | undefined): string => (key && isValidDateKey(key) ? (formatRunStartShort(key) ?? "") : "");

/** The day the person's group is promised by: the day groups go out while it is today or later, else null. */
export function promisedGroupsDay(groupsGoOutOn: string | null | undefined, todayKey: string): string | null {
  return groupsGoOutDay(groupsGoOutOn ?? null, todayKey);
}

/**
 * THE DAY A PERSON WITH A PLACE IS TOLD THEY WILL BE PLACED IN A GROUP BY, and
 * the one function that says it: their own confirm page asks it, and so does
 * the email that links to that page, so the two can never name different
 * days. The day their own offer promised (`result.groupsBy`) while that is
 * today or later; otherwise (a place no offer sent, an offer that promised no
 * day, or one whose day has gone) the run's day its groups go out while that
 * is today or later; null when neither is to come. `result` is the person's
 * own result on the intake, or null.
 */
export function placeByDay(
  result: { outcome: string; groupsBy: string | null } | null,
  runGroupsGoOutOn: string | null,
  todayKey: string,
): string | null {
  const own = result?.outcome === "accept" ? promisedGroupsDay(result.groupsBy, todayKey) : null;
  return own ?? groupsGoOutDay(runGroupsGoOutOn, todayKey);
}

/**
 * The days a place can be sent with, or the one sentence that refuses it:
 * with no day for the groups to go out, or one already gone in London.
 */
export function offerPromise(
  input: { week1: string | null; groupsGoOutOn: string | null; replyBy: string | null },
  todayKey: string,
): { ok: true; days: OfferDays } | { ok: false; error: string } {
  const set = input.groupsGoOutOn && isValidDateKey(input.groupsGoOutOn) ? input.groupsGoOutOn : null;
  if (!set) return { ok: false, error: SET_GROUPS_DAY_FIRST };
  const groupsBy = promisedGroupsDay(set, todayKey);
  if (!groupsBy) return { ok: false, error: groupsDayGone(label(set) || set) };
  return { ok: true, days: { week1: label(input.week1), groupsBy, replyBy: label(input.replyBy) } };
}
