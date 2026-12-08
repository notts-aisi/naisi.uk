import type { EmailWording } from "../model";

/**
 * EVERY WORD OF THE CONFIRMATION EMAIL, in one place.
 *
 * The email an applicant is sent when they send an application to an intake
 * (`src/emails/ApplicationReceivedEmail.tsx`) draws its sentences from
 * {@link confirmationLines} and writes none of its own
 * (`tests/intake-confirmation-email.test.mjs` holds the template to that).
 * That is what lets the test an intake needs before it opens
 * (`./confirmationTest.ts`) go stale when the words change: its fingerprint
 * is taken over what {@link confirmationLines} says for fixed sample values
 * and over any wording the intake carries of its own, so editing a sentence
 * here makes every recorded test stale.
 *
 * Pure: no server import, so the template, the fingerprint and a test read the
 * same words.
 */

/** The values the email is drawn with, as an applicant's send fills them in. */
export type ConfirmationValues = {
  /** "Technical AI Safety". */
  course: string;
  /** "Spring 2027". */
  term: string;
  /** Where the applicant reads their application back, or "" when the site has no address of its own. */
  applicationUrl: string;
};

/** What the email says, sentence by sentence. */
export type ConfirmationLines = {
  subject: string;
  /** The line under the heading. */
  received: string;
  /** The intake's own paragraphs, when it wrote a body. Plain text. */
  own: string[];
  /** What the link is called, or "" when there is no link. */
  linkLabel: string;
  /** The one sentence applicants see while we read. */
  reading: string;
};

/** The one sentence an applicant sees while we read, here and on their application's page. */
export const WHILE_WE_READ = "We’re reading applications as they come in, and we’ll be in touch.";

/** Put on the front of a test's subject, so nobody takes it for the real thing. */
export const TEST_SUBJECT_MARK = "[Test] ";

/** The values the fingerprint draws the email with. Fixed: they are never an applicant's. */
export const CONFIRMATION_SAMPLE: ConfirmationValues = {
  course: "Sample course",
  term: "Sample term",
  applicationUrl: "https://example.org/applications/sample-term/sample-course",
};

const MAX_OWN_PARAGRAPHS = 8;

/** A body's paragraphs: blank-line separated, trimmed, empty ones dropped. */
export function paragraphsOf(body: string): string[] {
  return body
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .slice(0, MAX_OWN_PARAGRAPHS);
}

/**
 * The email's sentences for these values. The intake's own subject replaces
 * the built-in one, and its own body is added under the first line; nothing
 * of the intake's wording replaces the sentence that says what we are doing.
 */
export function confirmationLines(
  values: ConfirmationValues,
  wording?: Pick<EmailWording, "subject" | "body"> | null,
): ConfirmationLines {
  const ownSubject = wording?.subject.trim() ?? "";
  return {
    subject: ownSubject || `We have your application for ${values.course}, ${values.term}`,
    received: `We have your application for ${values.course}, ${values.term}.`,
    own: wording ? paragraphsOf(wording.body) : [],
    linkLabel: values.applicationUrl ? "Read your application on the site" : "",
    reading: WHILE_WE_READ,
  };
}
