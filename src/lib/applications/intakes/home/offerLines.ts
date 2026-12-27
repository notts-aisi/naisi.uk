import { addDaysToKey } from "@/lib/courses/weekPlan";
import { daysBetween } from "../decide/chase";
import {
  haveUntil,
  offeredEarlyNoAnswer,
  offeredLine,
  offersWaiting,
  pastDueTitle,
  replyDueTomorrow,
  seeOffers,
} from "../decide/chaseWords";
import type { PersonOnCourse } from "../everybody/model";

/**
 * WHAT AN INTAKE'S HOME SAYS UNDER NEEDS YOU ABOUT OFFERS NOBODY HAS ANSWERED,
 * from the list of everybody on the course the home already reads (each
 * place's state, the day it was offered and the day it asks to be answered
 * by), so it reads nothing more. Pure.
 *
 * Each person past their day to reply by, as the Offers view says it; each
 * person whose reply is due tomorrow; and everybody else waiting, in one line.
 * Each goes to the Offers view, where Needs you's buttons are. The reader's own
 * offer is never one of them. Amber: nothing lapses, and the Offers view keeps
 * a day that has passed amber too.
 */

export type OfferLine = { key: string; tone: "warning"; title: string; detail: string; action: { href: string; label: string } };

export function offerLinesOf(people: readonly PersonOnCourse[], readerUid: string, todayKey: string, offersHref: string): OfferLine[] {
  const tomorrow = addDaysToKey(todayKey, 1);
  const out: OfferLine[] = [];
  const waiting: { name: string; replyBy: { key: string; words: string } | null }[] = [];
  for (const person of people) {
    if (person.uid === readerUid) continue;
    const role = person.roles.find((each) => each.kind === "participant");
    if (!role || role.kind !== "participant" || role.place.status !== "offered") continue;
    const { place } = role;
    const due = place.replyBy;
    if (due && due.key < todayKey) {
      out.push({
        key: `offer-past:${person.uid}`,
        tone: "warning",
        title: pastDueTitle(person.name, daysBetween(due.key, todayKey)),
        detail: offeredLine(place.offeredOn?.words ?? null, due.words, true),
        action: { href: offersHref, label: seeOffers(1) },
      });
    } else if (due && due.key === tomorrow) {
      out.push({
        key: `offer-tomorrow:${person.uid}`,
        tone: "warning",
        title: replyDueTomorrow(person.name),
        detail: offeredEarlyNoAnswer(place.offeredOn?.words ?? null),
        action: { href: offersHref, label: seeOffers(1) },
      });
    } else {
      waiting.push({ name: person.name, replyBy: due });
    }
  }
  if (waiting.length > 0) {
    // The earliest due first, so "the first reply" is the first day.
    waiting.sort((a, b) => (a.replyBy?.key ?? "9999-99-99").localeCompare(b.replyBy?.key ?? "9999-99-99"));
    out.push({
      key: "offers-waiting",
      tone: "warning",
      title: offersWaiting(waiting.length),
      detail: haveUntil(
        waiting.map((each) => each.name),
        waiting.map((each) => each.replyBy?.words ?? null),
      ),
      action: { href: offersHref, label: seeOffers(waiting.length) },
    });
  }
  return out;
}
