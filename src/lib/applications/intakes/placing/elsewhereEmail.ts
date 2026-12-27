import type { FreeReminderEmail } from "@/lib/courses/getReady/words";

/**
 * EVERY WORD OF "ASK IF THEY CAN GET ELSEWHERE": the email the placing
 * board's panel sends one person holding a place on an intake when no group
 * is possible at their main campus (too few people there at the times they
 * are free, and nowhere else ticked), asking whether they could get to
 * another campus, with a button to the page where they tick where they can
 * get to (`/applications/<term>/<course>/free`).
 *
 * The words are the approved email's, exactly, with the person's first name
 * and their main campus filled in. It is signed NAISI. The template
 * (`src/emails/WhenFreeReminderEmail.tsx`) draws what this hands it and adds
 * no words, so the test a decider sends themselves first is exactly what a
 * person gets, apart from the test's mark, and goes stale when a sentence
 * here changes (`./elsewhereTest.ts`).
 *
 * Pure, with no server import.
 */

export const ELSEWHERE_SUBJECT = "Can you get to another campus?";
export const ELSEWHERE_BUTTON = "Tell us where I can get to";

export type ElsewhereValues = {
  /** The person's first name, or "" to greet them as "there". */
  firstName: string;
  /** Their main campus, as a page names it: "Sutton Bonington". */
  campus: string;
  /** The absolute address of the person's confirm page. */
  link: string;
};

/** The email for these values. */
export function elsewhereEmail(values: ElsewhereValues): FreeReminderEmail {
  const first = values.firstName.trim() || "there";
  return {
    subject: ELSEWHERE_SUBJECT,
    greeting: "",
    paragraphs: [
      `Hi ${first}, there aren’t enough people at ${values.campus} at the times you’re free to make a group there. Could you get to another campus? Free buses run between campuses on weekdays. Please open the form and tick any you could reach.`,
    ],
    button: { label: ELSEWHERE_BUTTON, href: values.link },
    signOff: { name: "NAISI", role: "" },
  };
}

/** The values the test's fingerprint draws the email with. Fixed: they are never a person's. */
export const ELSEWHERE_SAMPLE: ElsewhereValues = {
  firstName: "Sample",
  campus: "Sample campus",
  link: "https://example.org/applications/sample-term/sample-course/free",
};
