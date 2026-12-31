/**
 * ONE CARD ON A FACILITATOR'S HOME FOR A COURSE THEY FACILITATE WITH NO GROUP
 * YET, as the server hands it to the page (`./noGroupCards.ts` reads it;
 * `src/app/(app)/dashboard/HomeFacilitator.tsx` draws it). Named fields only:
 * the course, whether Availability needed reads for them, the two ways on,
 * and the run's training as the page that asks somebody to facilitate says
 * it. Nothing about any participant, nor any group.
 *
 * Pure, so the client component imports the shape.
 */
export type NoGroupYetCard = {
  /** The course: the card's key and its guide's. */
  courseId: string;
  /** The course's name, the card's heading. */
  courseName: string;
  /** Availability needed (added by hand, and no main campus and confirmed week since). */
  needed: boolean;
  /** Their own page for when they are free and their campuses, or null where the standing names no intake. */
  freeHref: string | null;
  /** The course's facilitator guide. */
  guideHref: string;
  /** The run's training, said as the page that asks somebody to facilitate says it, or null while none is set. */
  training: { line: string; text: string } | null;
};
