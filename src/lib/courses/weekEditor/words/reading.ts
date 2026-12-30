/**
 * THE WEEK EDITOR'S WORDS FOR A READING'S SETTINGS, staff only (admins and
 * the course's lead). A reading's kinds are named by the model's own
 * `SOURCE_KIND_LABEL`, as the member's card names them.
 *
 * Pure: words and nothing else.
 */
export const READING_WORDS = {
  whatItIs: "What it is",
  title: "Title",
  link: "Link",
  opensInNewTab: "Opens in a new tab",
  openIt: "Open it",
  by: "By",
  byHint: "As it should read on the page.",
  date: "Date",
  minutes: "Minutes",
  min: "min",
  lead: "A line before it",
  leadPlaceholder: "For example, pages 3 to 9 of",
  note: "A note under it",
  /** A notebook's needs ("free Colab"): shown for a notebook alone. */
  compute: "What it needs to run",
  /** Asked when the link changes on a reading people have ticked. */
  sameQuestion: "Is this the same reading at a new address?",
  same: "Yes, the same reading",
  sameLine: "Every tick stays.",
  different: "No, a different one",
  differentLine: "That makes a new reading, and ticks start again.",
  asked: "Asked once people have ticked it. The new link isn’t kept until one is chosen.",
  /** Under the question on a reading nobody had ticked when the page opened: the Save decides then. */
  askedNobody:
    "Nobody had ticked it when you opened the week. If you don’t choose, Save keeps it as the same reading, and asks first if somebody has ticked, rated or written a note on it by then.",
  /** A link longer than the most a reading keeps: said, never cut short. */
  linkTooLong: (max: number) => `This link is longer than ${max} characters, so it can’t be saved. Use a shorter address.`,
} as const;

/** What a minutes field says when it does not take what was typed. */
export const MINUTES_WORDS = {
  refused: (max: number) => `Minutes are a whole number, up to ${max}. What you typed wasn’t taken.`,
} as const;
