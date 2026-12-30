import { WEEK_BLOCK_LIMITS as L } from "../../weekBlocks/limits";
import { listWords } from "./blockLists";

/**
 * THE WEEK EDITOR'S WORDS FOR GO FURTHER, staff only (admins and the course's
 * lead). What a member reads is the member page's own: the heading (or "Go
 * further (optional)"), the count, "Not counted in your time or progress."
 * and each piece as typed.
 *
 * Pure: words and nothing else.
 */

/** What the member's page calls Go further while its heading is empty. */
export const GO_FURTHER_HEADING = "Go further (optional)";

export const GO_FURTHER_WORDS = {
  headingLabel: "Go further’s heading",
  headingPlaceholder: GO_FURTHER_HEADING,
  /** The words under the heading: their name, and what to write when nothing is. */
  introLabel: "Go further’s opening words",
  introPlaceholder: "What these are for, if you want to say",
  /** A piece's name in the panel while it has no title. */
  piece: (n: number) => `Piece ${n}`,
  list: listWords({ title: "Pieces", add: "Add a piece", one: "piece", many: "pieces", full: `Up to ${L.maxGoFurther} pieces` }),
  /** Under the list while there are none: the week's reader keeps no Go further without one. */
  needsAPiece: "Add a piece before you save.",
  /** The open piece's settings. */
  link: "Link for this piece",
  /** A link typed that is not an https address. */
  linkRefused: "Links start https://.",
  restIsAReading: "The rest of its form is a reading’s, with no ticks.",
  /** Its time as it reads on the page ("20 minutes"): a piece is never counted, so it keeps no minutes. */
  time: "Time",
  timePlaceholder: "For example, 20 minutes",
  /** The line under it, on why it is worth the time. */
  why: "A line on why",
} as const;
