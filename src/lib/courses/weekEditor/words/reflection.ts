/**
 * THE WEEK EDITOR'S WORDS FOR A REFLECTION, staff only (admins and the
 * course's lead). What a member reads in a reflection is the member page's
 * own ("Reflect", "A sentence or two").
 *
 * Pure: words and nothing else.
 */
export const REFLECTION_WORDS = {
  questions: "Questions",
  one: "One",
  two: "Two",
  twoIsMost: "Two is the most. Add another reflection for a third.",
  minutes: "Minutes",
  min: "min",
  /** A question's name to assistive technology: "Reflection question 2". */
  questionLabel: (n: number) => `Reflection question ${n}`,
  /** What to write in an empty question. */
  questionPlaceholder: "A question, in a sentence",
  /** Said only near the limit, never as an error after. */
  upTo: (max: number) => `Each question up to ${max} characters`,
} as const;
