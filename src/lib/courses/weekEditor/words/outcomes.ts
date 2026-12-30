import { WEEK_BLOCK_LIMITS as L } from "../../weekBlocks/limits";
import { listWords } from "./blockLists";

/**
 * THE WEEK EDITOR'S WORDS FOR "AFTER THIS WEEK YOU CAN" (the outcomes),
 * staff only (admins and the course's lead). What a member reads is the
 * member page's own: the heading and the lines as typed.
 *
 * Pure: words and nothing else.
 */

/** The heading an outcomes block starts with, and what the member's page draws when it has none. */
export const OUTCOMES_HEADING = "After this week you can";

export const OUTCOMES_WORDS = {
  /** The heading's name to assistive technology, and what to write when nothing is. */
  headingLabel: "The outcomes’ heading",
  headingPlaceholder: OUTCOMES_HEADING,
  /** One line's name to assistive technology, its name in the panel while it has no words, and what to write. */
  line: (n: number) => `Line ${n}`,
  linePlaceholder: "Something people can do after this week",
  /** The list in the panel. */
  list: listWords({ title: "Lines", add: "Add a line", one: "line", many: "lines", full: `Up to ${L.maxOutcomes} lines` }),
  /** Under the list when no line has words yet: the Save's own check refuses outcomes with none. */
  needsALine: "Write at least one line before you save.",
} as const;
