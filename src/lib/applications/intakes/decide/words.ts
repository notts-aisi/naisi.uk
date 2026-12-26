import {
  bookATimeOn,
  bookingLinkTarget,
  INTERVIEW_FIRST,
  MEETING_HOW,
  meetingWhen,
  WAITING_LIST_FIRST,
  WAITING_LIST_WE_WILL_EMAIL,
  type ResultMeeting,
} from "../apply/outcome";
import type { EmailWording } from "../../model";
import { secondPlaceMessageTemplate } from "../../intake/secondPlaceWords";
import { paragraphsOf } from "../confirmationWords";

/**
 * EVERY WORD OF THE EMAILS A DECISION SENDS, in one place.
 *
 * Nine kinds, each a template in `src/emails/` that draws its sentences from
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
 * | `lets-talk` | the applicant | the decider's own message, and a booking link if there is one (an interview chosen the older way) |
 * | `interview` | the applicant | the day, time and place or link of an interview, the decider's line and name |
 * | `another-course` | the applicant | that another course suits them better |
 * | `invitation` | the person invited | that they are invited, and where to answer |
 * | `waiting-list` | the applicant | that they are on the waiting list, and the decider's own words |
 * | `not-this-time` | the applicant | the intake's own kind no |
 * | `reversal` | the applicant | the admin's own message |
 * | `second-place` | the person | the admin's own message |
 *
 * NOTHING AN APPLICANT TYPED GOES INTO ONE. The words applicants never see
 * (waitlist, rejected, pool, on hold, score, lean) appear in none, and "waiting
 * list" only in the one sentence the waiting list email is for
 * (`WAITING_LIST_SENTENCE` in `../apply/outcome.ts`, which the person's page
 * says too). No kind says anything about how many places there
 * are or what the chances are.
 *
 * The waiting list and the interview greet the person by name and are signed
 * off; their extra parts (`greeting`, `card`, `closing`, `signOff`) are set by
 * those two kinds alone, so the other seven are drawn, and fingerprinted,
 * exactly as before.
 *
 * Pure: no server import, so a template, the fingerprint, a preview and a test
 * read the same words.
 */

export type OutcomeEmailKind =
  | "accept"
  | "lets-talk"
  | "interview"
  | "another-course"
  | "invitation"
  | "waiting-list"
  | "not-this-time"
  | "reversal"
  | "second-place";

export const OUTCOME_EMAIL_KINDS: readonly OutcomeEmailKind[] = [
  "accept",
  "lets-talk",
  "interview",
  "another-course",
  "invitation",
  "waiting-list",
  "not-this-time",
  "reversal",
  "second-place",
];

/** What a person (a decider) reads for each kind: "the Accepted email". */
export const OUTCOME_KIND_LABEL: Record<OutcomeEmailKind, string> = {
  accept: "Accepted",
  "lets-talk": "Let’s talk",
  interview: "Interview",
  "another-course": "Another course",
  invitation: "Invitation",
  "waiting-list": "Waiting list",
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
  /** The person's first name, for the greeting of the kinds that have one. "" greets them as "there". */
  firstName?: string;
  /** An interview's day, time and place or link. Read by the Interview email alone. */
  meeting?: ResultMeeting | null;
  /** The first name of whoever sent an interview, as staff are named to applicants. "" leaves the line unsigned. */
  senderName?: string;
  /** The interview changes the day, time or place of one still open: its first sentence says so. */
  moved?: boolean;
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
  /** "Hi Bea,": set by the waiting list and the interview alone. */
  greeting?: string;
  /** The interview's day and time, how it is held and where (the link's own address when remote, with `href` to open it). */
  card?: { when: string; how: string; where: string; href: string | null };
  /** A sentence whose first words are bold, after the paragraphs: the interview's. */
  closing?: { strong: string; rest: string };
  /** The last line of all: set by the waiting list and the interview alone. */
  signOff?: string;
};

/** The values the fingerprint draws every kind with. Fixed: never a person's. */
export const OUTCOME_SAMPLE: OutcomeValues = {
  course: "Sample course",
  term: "Sample term",
  applicationUrl: "https://example.org/applications/sample-term/sample-course",
  message: "Sample message from the person who decided.",
  bookingLink: "https://example.org/book",
  otherCourse: "Sample other course",
  firstName: "Sample",
  meeting: { at: new Date("2030-01-15T14:00:00Z"), mode: "in-person", place: "Sample place", link: "" },
  senderName: "Sample sender",
};

/**
 * The Interview email's other form: held remotely, at a new time for an interview already sent. Its test sends this as
 * well as the first, and its fingerprint covers both, so every sentence the kind can carry has reached the sender.
 */
export const OUTCOME_SAMPLE_MOVED: OutcomeValues = {
  ...OUTCOME_SAMPLE,
  meeting: { at: new Date("2030-01-15T14:00:00Z"), mode: "remote", place: "", link: "https://example.org/meet" },
  moved: true,
};

export const OUTCOME_LINK_LABEL = "Open your application on the site";

const EVENTS_SENTENCE = "We’d love to see you at our events.";
const COMING_SENTENCE = "Open your application to tell us you’re coming, or let us know if you can’t make it.";
const NO_THIS_TIME = "We can’t offer you a place this time.";
const SIGN_OFF = "NAISI";
/** The email's own way to say no more: a reply reaches the society's inbox. The page says it with the address. */
export const WAITING_LIST_REPLY = "If you no longer want a place, reply to this email and tell us.";
/** The interview email's first line when it changes the day, time or place of an interview already sent. */
export const INTERVIEW_MOVED_FIRST = "Here’s a new time for our conversation about your application:";
/** The interview email's closing line, its first words in bold. */
export const INTERVIEW_CANT_MAKE_IT = { strong: "If you can’t make it, reply to this email", rest: " and we’ll find another time." } as const;
export { INTERVIEW_FIRST, WAITING_LIST_FIRST, WAITING_LIST_WE_WILL_EMAIL };

/** "Hi Bea,", or "Hi there," with no name. */
export const greetingOf = (firstName: string | undefined) => `Hi ${(firstName ?? "").trim() || "there"},`;

export { meetingWhen };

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
    case "interview": {
      const meeting = v.meeting ?? null;
      const target = meeting && meeting.mode === "remote" ? bookingLinkTarget(meeting.link) : null;
      const sender = (v.senderName ?? "").trim();
      return {
        ...base,
        subject: ownSubject || `Can we meet? ${v.course}`,
        greeting: greetingOf(v.firstName),
        received: v.moved ? INTERVIEW_MOVED_FIRST : INTERVIEW_FIRST,
        ...(meeting
          ? {
              card: {
                when: meetingWhen(meeting.at),
                how: MEETING_HOW[meeting.mode],
                where: meeting.mode === "in-person" ? meeting.place : meeting.link,
                href: target ? target.href : null,
              },
            }
          : {}),
        paragraphs: [...own, ...said, ...(sender ? [sender] : [])],
        closing: { strong: INTERVIEW_CANT_MAKE_IT.strong, rest: INTERVIEW_CANT_MAKE_IT.rest },
        signOff: SIGN_OFF,
      };
    }
    case "waiting-list":
      return {
        ...base,
        subject: ownSubject || `Your application to ${v.course}`,
        greeting: greetingOf(v.firstName),
        received: WAITING_LIST_FIRST,
        paragraphs: [...own, ...said, WAITING_LIST_WE_WILL_EMAIL, WAITING_LIST_REPLY],
        signOff: SIGN_OFF,
      };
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
