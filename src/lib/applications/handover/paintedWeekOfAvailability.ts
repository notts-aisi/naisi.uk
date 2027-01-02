import type { AvailabilityMask } from "@/lib/admissions/availability";
import { AVAILABILITY_GRID, readWeek, type AvailabilityRecord } from "../availability/model";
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
 * NO LOADER CALLS THIS ONE YET: a week with its differences is for a screen
 * about one named week. Placing people in groups reads the usual week
 * instead (`placingWeekOf`, below), because a group meets every week.
 */
export function paintedWeekOfAvailability(record: AvailabilityRecord | null, monday: string): PaintedWeek {
  if (!record) return { kind: "not-on-file" };
  const week = { availability: readWeek(record, monday).mask } as unknown as Pick<ApplicationDoc, "sent">["sent"];
  return paintedWeekOf(record.grid, { sent: week });
}

/**
 * THE WEEK PLACING READS FOR ONE PERSON ON AN INTAKE: their USUAL week, with
 * every week-by-week change left out (a group meets every week, so one week's
 * change says nothing about when it can meet); with no record of their own,
 * the week they sent with their application on the intake (`sent`, the sent
 * copy's `availability`); with neither, `not-on-file`.
 *
 * The same reading as every other screen (`paintedWeekOf`): a predicate and
 * each day's first mark, never the week. Its two callers are the placing
 * reader (`src/lib/applications/intakes/whenFree/read.ts`), behind its own
 * gate (an admin, or the intake's lead), and the staff reader of an
 * application to facilitate (`src/lib/courses/facilitating/applicationRead.ts`),
 * which asks it of the applicant's own record alone, behind its gate (an
 * admin, the intake's lead or its reviewer), to say which groups they can
 * make.
 */
export function placingWeekOf(record: AvailabilityRecord | null, sent: AvailabilityMask | null): PaintedWeek {
  if (record) {
    const week = { availability: record.usualWeek } as unknown as Pick<ApplicationDoc, "sent">["sent"];
    return paintedWeekOf(record.grid, { sent: week });
  }
  if (!sent) return { kind: "not-on-file" };
  const week = { availability: sent } as unknown as Pick<ApplicationDoc, "sent">["sent"];
  return paintedWeekOf(AVAILABILITY_GRID, { sent: week });
}
