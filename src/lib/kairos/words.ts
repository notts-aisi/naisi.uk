/**
 * KAIROS, IN WORDS: the Kairos page and its card on Reports, and each
 * programme's report of totals. Nothing here asks a person about sharing
 * their details: no survey or page does any more, and an answer that still
 * carries a choice is kept without it (src/lib/surveys/answer.ts), so no
 * sentence answers it.
 *
 * Pure: words only.
 */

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
