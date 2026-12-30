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
   * own check asks of it (the week's reader knows it by its first words).
   */
  beforeRule: "Start with a line that begins “Before you come”.",
  minutes: "Minutes",
  min: "min",
  /** Under Minutes while none are set. */
  noMinutes: "No minutes yet",
} as const;
