/**
 * ONE CARD ON A FACILITATOR'S HOME FOR A RUN OF A COURSE THEY FACILITATE WITH
 * NO GROUP YET, as the server hands it to the page (`./noGroupCards.ts` reads
 * it; `src/app/(app)/dashboard/HomeNoGroupYet.tsx` draws it, on the server).
 * Named fields only: the course, whether Availability needed reads for them,
 * the two ways on, and the run's training as the page that asks somebody to
 * facilitate says it. Nothing about any participant, nor any group.
 *
 * Pure, with no server import, so the page and the component share the shape.
 */
export type NoGroupYetCard = {
  /** The run the standing is on: the card's key. */
  runId: string;
  /** The course: its guide's. */
  courseId: string;
  /** The course's name, the card's heading. */
  courseName: string;
  /** Availability needed (added by hand, and no main campus and confirmed week since). */
  needed: boolean;
  /** Their own page for when they are free and their campuses, or null where the standing names no intake. */
  freeHref: string | null;
  /** The course's facilitator guide. */
  guideHref: string;
  /** The run's training, said as the page that asks somebody to facilitate says it, or null while none is set or once its day has passed. */
  training: { line: string; text: string } | null;
};
