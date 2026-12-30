import type { ExerciseResponseWire } from "@/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route";
import { taskReadersWords } from "@/lib/courses/handIns/words";
import { PRIVATE_NOTE_HINT, readOutWords, reflectionsReadByWords, ticksSeenByWords } from "@/lib/courses/memberPageWords";
import type { WeekDue } from "@/lib/courses/weekWork/model";
import type { CourseProgressDoc } from "@/lib/firestore/courseProgress";

/**
 * A PARTICIPANT WITH NOTHING DONE, AS THE EDITOR DRAWS EVERY CARD FOR: the
 * member's own cards are handed exactly what the member's week page hands
 * them for somebody taking part whose group's facilitators are not named yet
 * (no names, no lead), with no tick, no word and no session to be due at, and
 * every box shown. The page that draws them is inert under no write
 * provider, so nothing in a card can be typed, pressed or sent.
 */
export const NO_TICKS: ReadonlyMap<string, CourseProgressDoc> = new Map();
export const NO_ROWS: ReadonlyMap<string, ExerciseResponseWire> = new Map();
export const nothing = (): void => {};
export const notDone = (): boolean => false;
/** No group, so no session to be due at: the cards read this only beside a box. */
export const NO_DUE: WeekDue = { at: null, by: "no-group" };
export const NO_MOMENT = new Date(0);

/** The lines the member's page puts under the first reflection, the first reading and a hand-in, for nobody named yet. */
export const PARTICIPANT_LINES = {
  reflections: { access: reflectionsReadByWords([], null), readOut: readOutWords([]) },
  ticks: ticksSeenByWords([], null),
  privateNote: PRIVATE_NOTE_HINT,
  handIn: { openFor: ["the admins"] as readonly string[], readers: taskReadersWords([]) },
} as const;
