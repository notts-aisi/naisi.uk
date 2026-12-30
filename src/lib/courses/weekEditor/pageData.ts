import type { ShownCrest } from "@/lib/crests/resolve";
import type { WeekLockState } from "../weekEdit/lock";
import type { StoredWeek } from "./store";

/**
 * WHAT THE EDITOR'S PAGE IS HANDED BY ITS SERVER HALF: the week as stored
 * with the mark a Save sends back, the words of its top bar, the lock as it
 * stands, and which blocks the course's public page shows too. Nothing about
 * any person but the lock holder's first name (the lock's own words).
 */
export type WeekEditorData = {
  runId: string;
  weekId: string;
  weekNumber: number;
  /** The taught weeks in the run's plan: "Week 4 of 8". */
  totalWeeks: number;
  /** The course's name and the term's, for the top bar. */
  courseName: string;
  termLabel: string;
  /** The resolver's answer for the course (`crestForCourse`), never a stored crest. */
  shownCrest: ShownCrest;
  /** Where the week stands on the Weeks tab: Ready, Draft or Empty. */
  state: "ready" | "draft" | "empty";
  /** The intake's Weeks tab: the way back. */
  weeksHref: string;
  stored: StoredWeek;
  lock: WeekLockState;
  /** The blocks the course's public page shows too, on the run it draws its weeks from; none on any other run. */
  publicIds: string[];
  /** The most a title may hold: the week's, and a section's. */
  limits: { weekTitle: number; sectionTitle: number };
};
