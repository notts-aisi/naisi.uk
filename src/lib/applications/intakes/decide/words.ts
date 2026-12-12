import { bookATimeOn, bookingLinkTarget } from "../apply/outcome";
import type { EmailWording } from "../../model";
import { secondPlaceMessageTemplate } from "../../intake/secondPlaceWords";
import { paragraphsOf } from "../confirmationWords";

/**
 * EVERY WORD OF THE EMAILS A DECISION SENDS, in one place.
 *
 * Seven kinds, each a template in `src/emails/` that draws its sentences from
 * {@link outcomeLines} and writes none of its own
 * (`tests/intake-decide-emails.test.mjs` holds the template to that). That is
 * what lets the test an intake needs before a kind may go
 * (`./outcomeTest.ts`) go stale when the words change: the fingerprint is taken
 * over what this says for fixed sample values and over the intake's own
 * wording, so editing a sentence here makes every recorded test stale.
 *
 * | Kind | To | Says |
 * | --- | --- | --- |
 * | `accept` | the applicant | a place on the course, this term |
 * | `lets-talk` | the applicant | the decider's own message, and a booking link if there is one |
 * | `another-course` | the applicant | that another course suits them better |
 * | `invitation` | the person invited | that they are invited, and where to answer |
 * | `not-this-time` | the applicant | the intake's own kind no |
 * | `reversal` | the applicant | the admin's own message |
 * | `second-place` | the person | the admin's own message |
 *
 * NOTHING AN APPLICANT TYPED GOES INTO ONE. The words applicants never see
 * (waitlist, rejected, pool, on hold, score, lean) appear in none.
 *
 * Pure: no server import, so a template, the fingerprint, a preview and a test
 * read the same words.
 */

export type OutcomeEmailKind = "accept" | "lets-talk" | "another-course" | "invitation" | "not-this-time" | "reversal" | "second-place";

export const OUTCOME_EMAIL_KINDS: readonly OutcomeEmailKind[] = [
  "accept",
  "lets-talk",
  "another-course",
  "invitation",
  "not-this-time",
  "reversal",
  "second-place",
];

/** What a person (a decider) reads for each kind: "the Accepted email". */
export const OUTCOME_KIND_LABEL: Record<OutcomeEmailKind, string> = {
  accept: "Accepted",
  "lets-talk": "Let’s talk",
  "another-course": "Another course",
  invitation: "Invitation",
  "not-this-time": "Not this time",
  reversal: "Reversal",
  "second-place": "Second place",
};

export type OutcomeValues = {
  /** A course's name, as the intake gives it. */
  course: string;
  /** A term's label. */
  term: string;
  /** Where the person reads their application, or "" when the site has no address of its own. */
  applicationUrl: string;
  /** The decider's own words (Let’s talk, Another course, an accept's note) or the admin's message (reversal, second place). Plain text. */
  message: string;
  /** A booking link the site would open, or "". */
  bookingLink: string;
  /** The other course a suggestion names, or "". */
  otherCourse: string;
};

export type OutcomeLines = {
  subject: string;
  /** The first line. */
  received: string;
  /** What a mail app shows beside the subject: the first line, except for an admin's own message, whose greeting is not worth a preview. */
  preheader: string;
  /** Every further paragraph, in order. Plain text. */
  paragraphs: string[];
  /** "Book a time on [site]" with its address, or null. */
  button: { label: string; href: string } | null;
  /** What the link to the application is called, or "" when there is none. */
  linkLabel: string;
};

/** The values the fingerprint draws every kind with. Fixed: never a person's. */
export const OUTCOME_SAMPLE: OutcomeValues = {
  course: "Sample course",
  term: "Sample term",
  applicationUrl: "https://example.org/applications/sample-term/sample-course",
  message: "Sample message from the person who decided.",
  bookingLink: "https://example.org/book",
  otherCourse: "Sample other course",
};

export const OUTCOME_LINK_LABEL = "Open your application on the site";

const EVENTS_SENTENCE = "We’d love to see you at our events.";
const COMING_SENTENCE = "Open your application to tell us you’re coming, or let us know if you can’t make it.";
const NO_THIS_TIME = "We can’t offer you a place this time.";

/** The email's sentences for these values. Wording the intake wrote of its own is added under the first line. */
export function outcomeLines(
  kind: OutcomeEmailKind,
  v: OutcomeValues,
  wording?: Pick<EmailWording, "subject" | "body"> | null,
): OutcomeLines {
  const lines = outcomeLinesRaw(kind, v, wording);
  return { ...lines, preheader: lines.preheader || lines.received };
}

function outcomeLinesRaw(
  kind: OutcomeEmailKind,
  v: OutcomeValues,
  wording?: Pick<EmailWording, "subject" | "body"> | null,
): Omit<OutcomeLines, "preheader"> & { preheader?: string } {
  const ownSubject = wording?.subject.trim() ?? "";
  const own = wording ? paragraphsOf(wording.body) : [];
  const said = paragraphsOf(v.message);
  const link = v.applicationUrl ? OUTCOME_LINK_LABEL : "";
  // The button goes where the site's link rule says the address goes, never to the typed text.
  const target = v.bookingLink ? bookingLinkTarget(v.bookingLink) : null;
  const base = { button: null, linkLabel: link };
  switch (kind) {
    case "accept": {
      const received = `You have a place on ${v.course}, ${v.term}.`;
      return { ...base, subject: ownSubject || `You have a place on ${v.course}, ${v.term}`, received, paragraphs: [COMING_SENTENCE, ...own, ...said] };
    }
    case "lets-talk": {
      const received = `Thank you for applying to ${v.course}, ${v.term}. We’d like to talk with you.`;
      return {
        ...base,
        subject: ownSubject || `We’d like to talk about ${v.course}, ${v.term}`,
        received,
        paragraphs: [...own, ...said],
        button: target ? { label: bookATimeOn(target.host), href: target.href } : null,
      };
    }
    case "another-course": {
      const received = `Thank you for applying to ${v.course}, ${v.term}. We can’t offer you a place on it this time, but we think ${v.otherCourse} would suit you better.`;
      return { ...base, subject: ownSubject || `A suggestion about your application to ${v.course}`, received, paragraphs: [...own, ...said] };
    }
    case "invitation": {
      const received = `You’re invited to join ${v.course}, ${v.term}.`;
      return {
        ...base,
        subject: ownSubject || received,
        received,
        paragraphs: [...own, "Open your application on the site to accept the invitation or to decline it."],
      };
    }
    case "not-this-time": {
      const received = `Thank you for applying to ${v.course}, ${v.term}. ${NO_THIS_TIME}`;
      return { ...base, subject: ownSubject || `Your application to ${v.course}, ${v.term}`, received, paragraphs: [...own, EVENTS_SENTENCE] };
    }
    case "reversal": {
      const [first = "", ...rest] = said;
      return { ...base, subject: ownSubject || `About your application to ${v.course}, ${v.term}`, received: first, preheader: rest[0] ?? first, paragraphs: rest };
    }
    case "second-place": {
      const [first = "", ...rest] = said;
      return { ...base, subject: ownSubject || `A second place on ${v.course}, ${v.term}`, received: first, preheader: rest[0] ?? first, paragraphs: rest };
    }
  }
}

/** The message box of a reversal, filled in for the admin to edit. They press send themselves. */
/** The preview of a second place before the admin has written their message. */
export const YOUR_OWN_MESSAGE_GOES_HERE = "Your own message goes here.";

export function reversalTemplate(input: { firstName: string; course: string; term: string }): string {
  return [
    `Hello ${input.firstName},`,
    `We’ve changed what we told you about your application to ${input.course}, ${input.term}. Please read your application on the site for where it stands now.`,
    "We’re sorry for the confusion.",
  ].join("\n\n");
}

/** The message box of a second place, filled in for the admin to edit. They press send themselves. One template for both forms. */
export function secondPlaceTemplate(input: { firstName: string; course: string; term: string }): string {
  return secondPlaceMessageTemplate({ firstName: input.firstName, programme: input.course, term: input.term });
}

/** The message box of a second place that is an INVITATION to an invitation-only course: it says the place waits to be accepted on the site. */
export function secondPlaceInvitationTemplate(input: { firstName: string; course: string; term: string }): string {
  return [
    `Hello ${input.firstName},`,
    `We’d like to invite you to ${input.course}, ${input.term}. This would be a second place this term, beside the one you already hold. To take it, accept the invitation on your application on the site.`,
  ].join("\n\n");
}

/** What the second-place box is filled with for a row: the course the email is about, and the invitation's words when the place is one. */
export function secondPlaceBoxTemplate(input: { firstName: string; course: string; term: string; invitation: boolean }): string {
  return input.invitation ? secondPlaceInvitationTemplate(input) : secondPlaceTemplate(input);
}
