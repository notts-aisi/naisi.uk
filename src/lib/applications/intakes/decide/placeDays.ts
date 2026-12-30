import { londonDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { groupsDayGone, offerPromise, weekOneFirst, type OfferDays } from "../apply/offerDays";
import { ownReplyByGone } from "./chaseWords";
import { replyByGone, replyByGoneResend } from "./model";

/**
 * THE DAYS A PLACE'S EMAIL NAMES, asked in one order wherever one is drawn to
 * go: when week 1 starts, the day the person's group is promised by and the
 * day to answer by. Pure.
 *
 * `placeDaysNow` is what a FIRST send uses: the intake's day to reply by as
 * it is set now (never one already gone), then the day its groups go out as
 * its run stores it (`offerPromise`), then the intake's week 1, which a first
 * send waits for (`weekOneFirst`). Ready to send, the decide panel, the
 * preview, the send itself and an email sent again that never reached the
 * person all ask it.
 *
 * `placeDaysSent` is what an email that may already have reached the person is
 * sent again with: the days stored on that send, never the intake's settings
 * as they are now. Its day to reply by gone, or its promised day gone, it is
 * refused, so nobody is emailed a day that has passed or a day they were not
 * told.
 */

/** The days a place's email carries, or the one sentence its send is refused with. */
export type PlaceDays = { ok: true; days: OfferDays } | { ok: false; error: string };

/** A civil date as the site says it ("Fri 22 Jan"), the date itself when it cannot be said. */
const said = (key: string) => formatRunStartShort(key) ?? key;

/** The days a place sent NOW would carry, or the sentence its send would be refused with. */
export function placeDaysNow(input: { replyBy: string | null; week1: string | null; groupsGoOutOn: string | null }, now: Date): PlaceDays {
  const today = londonDateKey(now);
  if (input.replyBy && input.replyBy < today) return { ok: false, error: replyByGone(said(input.replyBy)) };
  const promise = offerPromise({ week1: input.week1, groupsGoOutOn: input.groupsGoOutOn, replyBy: input.replyBy }, today);
  if (!promise.ok) return promise;
  const noWeekOne = weekOneFirst(input.week1);
  return noWeekOne ? { ok: false, error: noWeekOne } : promise;
}

/**
 * A place's email sent again with the person's OWN day to reply by, one a more time gave them: the sentence it is
 * refused with once that day has passed, which points to Give more time and never to the intake's day (it is not
 * theirs), or null while it is still to come.
 */
export function ownDayGone(replyBy: string | null, now: Date): string | null {
  return replyBy && replyBy < londonDateKey(now) ? ownReplyByGone(said(replyBy)) : null;
}

/**
 * The days a place's email that may already have reached the person is sent again with: those stored on its send
 * (`groupsBy` is never null here), or the sentence it is refused with when one of them has passed.
 */
export function placeDaysSent(stored: { replyBy: string | null; groupsBy: string; week1: string | null }, now: Date): PlaceDays {
  const today = londonDateKey(now);
  if (stored.replyBy && stored.replyBy < today) return { ok: false, error: replyByGoneResend(said(stored.replyBy)) };
  if (stored.groupsBy < today) return { ok: false, error: groupsDayGone(said(stored.groupsBy)) };
  return offerPromise({ week1: stored.week1, groupsGoOutOn: stored.groupsBy, replyBy: stored.replyBy }, today);
}

/**
 * A place that NAMES A GROUP, sent now: the sentence it is refused with, or null. The intake's day to reply by gone,
 * then week 1 not set (its email says the day week 1 starts). It promises no day, so the day groups go out is never
 * asked of it: from that day on it is the only place that can be sent.
 */
export function groupPlaceRefusalNow(input: { replyBy: string | null; week1: string | null }, now: Date): string | null {
  if (input.replyBy && input.replyBy < londonDateKey(now)) return replyByGone(said(input.replyBy));
  return weekOneFirst(input.week1);
}
