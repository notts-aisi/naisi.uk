/**
 * THE KAIROS CHOICE, IN WORDS: the block every programme survey's form ends
 * with, and the section on a person's profile. The boards draw neither, so
 * these words are listed in the build notes for the boards' designers to
 * confirm. The privacy policy says the same at more length, and
 * `tests/privacy-policy.test.mjs` holds the two together.
 *
 * Every version says the three things the choice rests on: what goes to
 * Kairos, that sharing helps NAISI make its case to its funders and sponsors,
 * and that saying no stops only what goes with the person's name.
 *
 * Pure: words only, so the form and the profile's panel can import them.
 */

/**
 * The answer routes' refusal of an answer that carries a Kairos choice: a
 * form drawn while surveys still asked it, left open in a tab. No survey asks
 * it, so the answer is refused whole, in the sentence a survey that never
 * asked it always gave.
 */
export const KAIROS_REFUSAL = {
  notOnSurvey: "This survey doesn’t ask about sharing with Kairos.",
} as const;

/**
 * The Kairos page, and its card on Reports: the way to each programme's
 * report of totals. No file with names is made.
 */
export const KAIROS_PAGE_WORDS = {
  title: "Kairos",
  lede: "What goes to Kairos, our funder, programme by programme: the report of totals.",
  none: "No programme names a course run yet.",
} as const;

/** The Kairos report's page. */
export const KAIROS_REPORT_WORDS = {
  crumb: "Kairos",
  title: (programme: string) => `${programme}: the Kairos report`,
  lede: (term: string) =>
    `${term ? `${term}. ` : ""}The questionnaire’s fourteen measures, in totals, never a name. Every figure has its n beside it.`,
  selfReported: "Self-reported",
  howHeading: "How these are counted",
  see: "See the report",
  missingTitle: "There is no programme here",
  missing: "It may have been removed, or the link may be wrong. The programmes are listed on the Kairos page.",
} as const;
