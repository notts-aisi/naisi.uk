import { readWeek, type AvailabilityRecord } from "../availability/model";
import type { ApplicationDoc } from "../model";
import { paintedWeekOf, type PaintedWeek } from "./paintedWeek";

/**
 * THE SECOND SOURCE of the painted week the course side reads
 * (`./paintedWeek.ts`): what a person's own `availability` record says about
 * one named week, in the same three answers, for an intake of a per-course
 * term, where the week lives on the person and not on an application.
 *
 * `monday` is the week asked about (a Monday, as `YYYY-MM-DD`). The week is
 * that week with its differences when it has any, else the usual week
 * (`readWeek`). A person with no record is `not-on-file`; one whose week is
 * empty, or whose record could not be read, is `none-given`.
 *
 * The reading itself is `paintedWeekOf`'s, asked of the week as a sent
 * application would carry it, so the two sources cannot disagree about
 * whether somebody is free, whether they marked little time, or where the
 * nearest group is measured from.
 *
 * NO LOADER CALLS THIS YET. Every loader that reads a painted week today
 * serves a combined form alone and reads `paintedWeekOf` from the sent
 * application. Whoever makes one serve a per-course term reads from here for
 * it, behind that loader's own gate, and for a person's own record only.
 */
export function paintedWeekOfAvailability(record: AvailabilityRecord | null, monday: string): PaintedWeek {
  if (!record) return { kind: "not-on-file" };
  const week = { availability: readWeek(record, monday).mask } as unknown as Pick<ApplicationDoc, "sent">["sent"];
  return paintedWeekOf(record.grid, { sent: week });
}
