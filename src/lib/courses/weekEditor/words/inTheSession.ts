/**
 * THE WEEK EDITOR'S WORDS FOR IN THE SESSION, staff only (admins and the
 * course's lead). What a member reads is the member page's own: its heading,
 * "In the session", and the words as typed.
 *
 * Pure: words and nothing else.
 */
export const IN_THE_SESSION_WORDS = {
  /** The session's words: their name to assistive technology, and what to write when nothing is. */
  bodyLabel: "In the session",
  bodyPlaceholder: "What will happen in the session",
  /** What to do before coming: its name, and what to write (the week's reader knows it by these first words). */
  beforeLabel: "Before you come",
  beforePlaceholder: "Before you come, what to read, bring or try",
  /**
   * Under what to do before coming, while it can be typed: what the week's
   * own check asks of it (the week's reader knows it by its first words). The
   * check reads the first paragraph and passes over a list, so a list that
   * opens with those words is refused: the line says a sentence, not a list.
   */
  beforeRule: "Start with a sentence, not a list, that begins “Before you come”.",
  minutes: "Minutes",
  min: "min",
  /** Under Minutes while none are set. */
  noMinutes: "No minutes yet",
  /** The panel's switch for a session in pairs, and the line under it. */
  pairs: "People work in pairs this week",
  pairsHint: "Facilitators get a page for setting the pairs.",
  /** The switch for laptops, offered only while the session is in pairs, and what the site does with it (the pairs page and each person's week page). */
  laptop: "Bring a laptop",
  laptopHint: "Facilitators note on the pairs page who is bringing one, and anybody in a pair with none is asked to tell them if they can.",
  /** Under the switches while the block stores neither: its words before you come decide what they show. */
  byWords: "Set by this week’s words until you change it.",
} as const;
