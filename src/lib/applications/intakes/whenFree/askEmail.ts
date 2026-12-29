import type { FreeReminderEmail } from "@/lib/courses/getReady/words";

/**
 * EVERY WORD OF THE EMAIL "ASK N PEOPLE" SENDS: the people holding a place on
 * an intake who have not yet said their week is still right and where they
 * can get to are asked to check both, before groups go out, with a button to
 * the page that asks it (`/applications/<term>/<course>/free`).
 *
 * The words are the approved email's, exactly, with the person's first name,
 * the course and the day filled in. TWO VERSIONS of it, both approved, chosen
 * for each person by one question, whether they have times on file for the
 * page the button opens (`hasTimesOnFile`, `../apply/timesOnFile.ts`, asked of
 * the week that page draws), never by how they came by their place: with
 * times, "Please check that the times you gave us are still right, …" and
 * "Check my times and campuses"; without, "Please tell us when you’re free
 * …" and "Add my times and campuses". The subject is the same. The day is the one the person's own
 * confirm page names (their offer's promised day, else the run's day its
 * groups go out), and the email is never drawn without one: a press while the
 * run has no day, or one that has passed, is refused before anybody is
 * emailed (`./ask.ts`). It is signed NAISI.
 *
 * The template (`src/emails/WhenFreeReminderEmail.tsx`) draws what this hands
 * it and adds no words, so the test a decider sends themselves first
 * (`./askTest.ts`, both versions) is exactly what a person gets, apart from
 * the test's mark, and goes stale when a sentence of either changes.
 *
 * Pure, with no server import.
 */

export const FREE_ASK_SUBJECT = "Two quick things before we place you in a group";
export const FREE_ASK_BUTTON = "Check my times and campuses";
/** The button of the version for somebody with no times on file. */
export const FREE_ASK_BUTTON_NO_TIMES = "Add my times and campuses";

export type FreeAskValues = {
  /** The person's first name, or "" to greet them as "there". */
  firstName: string;
  /** "AGI Strategy". */
  courseName: string;
  /** The day they will be placed by, as their own page names it, as the site says a day: "Tue 13 Jul". */
  day: string;
  /** The absolute address of the person's confirm page. */
  link: string;
  /** They have times on file for the page the button opens (`hasTimesOnFile`): which of the two versions they get. */
  timesOnFile: boolean;
};

/** Both versions, in the order a test sends them: with times on file, then without. */
export const FREE_ASK_VERSIONS: readonly boolean[] = [true, false];

/** The email for these values. */
export function freeAskEmail(values: FreeAskValues): FreeReminderEmail {
  const first = values.firstName.trim() || "there";
  const ask = values.timesOnFile
    ? "Please check that the times you gave us are still right, and tell us which campuses you can get to."
    : "Please tell us when you’re free and which campuses you can get to.";
  return {
    subject: FREE_ASK_SUBJECT,
    greeting: "",
    paragraphs: [`Hi ${first}, we’re about to put people into groups for ${values.courseName}. ${ask} It takes a minute. We’ll place you by ${values.day}.`],
    button: { label: values.timesOnFile ? FREE_ASK_BUTTON : FREE_ASK_BUTTON_NO_TIMES, href: values.link },
    signOff: { name: "NAISI", role: "" },
  };
}

/** The values the test's fingerprint draws the email with. Fixed: they are never a person's. */
export const FREE_ASK_SAMPLE: FreeAskValues = {
  firstName: "Sample",
  courseName: "Sample course",
  day: "Wed 9 Jan",
  link: "https://example.org/applications/sample-term/sample-course/free",
  timesOnFile: true,
};
