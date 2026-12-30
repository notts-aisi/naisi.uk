"use client";

import { weekDocId } from "@/lib/firestore/courses";
import { useWeek } from "../useWeek";
import ThisWeekCardView, { listsReadingsOf, type ThisWeekCardProps } from "./ThisWeekCardView";

/**
 * "This week" and "Before your first session":
 * the week the reader is in, its dates, what is done of it, and the way into
 * it. Before the first session the card lists week 1's readings to tick, as
 * the board draws it; once the programme has started it says how much is done
 * and leads to the week.
 *
 * The dates are the week's seven days in the reader's group's own calendar
 * (`slotStartKey`). A week that is not published yet says so instead of
 * leading to it.
 *
 * A WEEK WRITTEN AS BLOCKS (`thisWeek`) counts by This week's tasks, worked
 * out in `src/lib/courses/weekBlocks/progress.ts`: "0 of 1 done" for week 1.
 * Once the programme has started the card draws the tasks
 * ("Parts 1 to 3 · Done") where a week written before blocks
 * draws its bar, and before the first session it lists the sources on the
 * path to tick. No bar: the boards draw no percentages for these weeks. A
 * talk's task says the case given ("Shutdown resistance, 2025", or "Not
 * given yet") and "Not ready yet" until the person marks themselves ready.
 *
 * A WEEK IN SECTIONS (`thisWeek.shape`, a week with no This week of its
 * author's own) lists its sections as the week page's This week does: each
 * one's number until it is done, its title and its line ("40 min · tick
 * both pieces"), and counts them in the page's words, "2 of 4 sections
 * done".
 *
 * The drawing is `ThisWeekCardView`; this reads the week's document for it,
 * as the reader on their own page.
 */
export default function ThisWeekCard(props: ThisWeekCardProps) {
  const listsReadings = listsReadingsOf(props.variant, props.open);
  // Only the readings drawn before the start are read here; a learner may not
  // read a week that is not open, and the hook reads nothing for "".
  const week = useWeek(props.runId, listsReadings ? weekDocId(props.weekNumber) : "", false, props.weekSource);
  return <ThisWeekCardView {...props} week={week} />;
}
