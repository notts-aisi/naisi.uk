import {
  ACCEPT_MY_PLACE,
  DIFFERENT_GROUP,
  OFFER_ACCEPT_PLACE_AND_GROUP,
  answerBy,
  bookATimeOn,
  bookingLinkTarget,
  DECLINE_THE_PLACE,
  INTERVIEW_FIRST,
  OFFER_CONFIRMED_BY,
  OFFER_WELCOME,
  MEETING_HOW,
  meetingWhen,
  WAITING_LIST_FIRST,
  WAITING_LIST_WE_WILL_EMAIL,
  type ResultMeeting,
} from "../apply/outcome";
import type { EmailWording } from "../../model";
import { GROUP_ANSWER_ONLINE, groupAnswerFirstSession, groupAnswerWhere } from "@/lib/courses/sendGroups/answerEmail";
import type { OfferGroup } from "../apply/outcome";
import { secondPlaceMessageTemplate } from "../../intake/secondPlaceWords";
import { paragraphsOf } from "../confirmationWords";

/**
 * EVERY WORD OF THE EMAILS A DECISION SENDS, in one place.
 *
 * Ten kinds, each a template in `src/emails/` that draws its sentences from
 * {@link outcomeLines} and writes none of its own
 * (`tests/intake-decide-emails.test.mjs` holds the template to that). That is
 * what lets the test an intake needs before a kind may go
 * (`./outcomeTest.ts`) go stale when the words change: the fingerprint is taken
 * over what this says for fixed sample values and over the intake's own
 * wording, so editing a sentence here makes every recorded test stale.
 *
 * | Kind | To | Says |
 * | --- | --- | --- |
 * | `accept` | the applicant | a place on the course, this term, in one of two forms. Before the groups are made: when week 1 starts, the day their group's day, time and campus will be confirmed by, the day to answer by, and two choices that open their page. With a group (`offer.group`): when week 1 starts, the group's box (its name, when it meets, where, its first session), the day to answer by, and three choices that open their page |
 * | `lets-talk` | the applicant | the decider's own message, and a booking link if there is one (an interview chosen the older way) |
 * | `interview` | the applicant | the day, time and place or link of an interview, the decider's line and name |
 * | `another-course` | the applicant | that another course suits them better |
 * | `invitation` | the person invited | that they are invited, and where to answer |
 * | `waiting-list` | the applicant | that they are on the waiting list, and the decider's own words |
 * | `not-this-time` | the applicant | the intake's own kind no |
 * | `reversal` | the applicant | the admin's own message |
 * | `second-place` | the person | the admin's own message |
 * | `withdrawn` | the person | that their offer, never answered, is withdrawn: the sender's message, from approved words |
 *
 * NOTHING AN APPLICANT TYPED GOES INTO ONE. The words applicants never see
 * (waitlist, rejected, pool, on hold, score, lean) appear in none, and "waiting
 * list" only in the one sentence the waiting list email is for
 * (`WAITING_LIST_SENTENCE` in `../apply/outcome.ts`, which the person's page
 * says too). No kind says anything about how many places there
 * are or what the chances are.
 *
 * The waiting list, the interview and a place greet the person by name and
 * are signed off; their extra parts (`greeting`, `card`, `closing`,
 * `signOff`, and a place's `offer`) are set by those three kinds alone, so the
 * other six are drawn, and fingerprinted, exactly as before.
 *
 * A PLACE'S TWO CHOICES ONLY OPEN THE PERSON'S PAGE: both go to their own
 * application, where the answer is given and counts. Following either link
 * records nothing, so a mail scanner that opens every link answers for
 * nobody.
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
  | "second-place"
  | "withdrawn";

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
  "withdrawn",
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
  withdrawn: "Offer withdrawn",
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
  /**
   * A place's days, as the site says them in London ("Wed 10 Feb"): when week 1 starts ("" when the intake has no
   * first day), when the person's group's day, time and campus will be confirmed by (the day groups go out), and the
   * day to answer by ("" when none was set). Read by the Accepted email alone, which is never drawn without the second.
   */
  offer?: { week1: string; groupsBy: string; replyBy: string; group?: OfferGroupSaid | null } | null;
  /**
   * One line above a place's email when it is sent again to chase an answer: the reminder's
   * (`OFFER_REMINDER_LINE`) or more time's (`moreTimeLine`). Read by the Accepted email alone; never in the sample a
   * test is fingerprinted with, so the Accepted email's test stands for both.
   */
  above?: string;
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
  /** A place's email sent again to chase an answer: the one line above it, drawn before the first line. */
  above?: string;
  /** The interview's day and time, how it is held and where (the link's own address when remote, with `href` to open it). */
  card?: { when: string; how: string; where: string; href: string | null };
  /** A sentence whose first words are bold, after the paragraphs: the interview's. */
  closing?: { strong: string; rest: string };
  /** The last line of all: set by the waiting list, the interview and a place alone. */
  signOff?: string;
  /**
   * A place offered before the groups are made: the sentence that promises the day (its day in bold), the day to
   * answer by (bold, or null with none), and the two choices, each a button that opens the person's own page. Set by
   * the Accepted email alone, and drawn after the first line.
   */
  offer?: {
    /** Null for a place that names a group: it promises no day, it names the group. */
    promise: { before: string; day: string; after: string } | null;
    /** A place that names a group: the box's lines, the group's name first (drawn bold). Absent otherwise. */
    box?: string[];
    answerBy: string | null;
    choices: { label: string; href: string }[];
  };
};

/**
 * THE GROUP A PLACE NAMES, as its email says it: its name, when it meets ("Wednesdays, 2pm to 3:30pm"), where
 * ("{room}, {campus} campus", "{campus} campus", "{room}", or "Online", never a link; null with neither) and its first
 * session's day as the site says it ("Wed 3 Mar").
 */
export type OfferGroupSaid = { name: string; when: string; where: string | null; firstSession: string };

/** A group's where, as the box says it, from the group an offer keeps: the group email's own words for it. */
export function offerGroupWhere(group: Pick<OfferGroup, "campus" | "room">): string | null {
  if (group.campus === GROUP_ANSWER_ONLINE) return GROUP_ANSWER_ONLINE;
  return groupAnswerWhere(group.room ?? "", group.campus ?? "") || null;
}

/** The group an offer keeps, as its email says it, with its first session's day said by the caller. */
export const offerGroupSaid = (group: OfferGroup, firstSession: string): OfferGroupSaid => ({
  name: group.name,
  when: group.when,
  where: offerGroupWhere(group),
  firstSession,
});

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
  // Read by the Accepted email alone: every sentence it can carry, the day to answer by included.
  offer: { week1: "Mon 14 Jan", groupsBy: "Wed 9 Jan", replyBy: "Fri 4 Jan" },
};

/**
 * The Accepted email's other form: a place that names a group. Its test sends this as well as the first, and its
 * fingerprint covers both, so either form a place then takes has reached the sender. Fixed: never a person's or a
 * group's.
 */
export const OUTCOME_SAMPLE_WITH_GROUP: OutcomeValues = {
  ...OUTCOME_SAMPLE,
  offer: {
    week1: "Mon 14 Jan",
    groupsBy: "",
    replyBy: "Fri 4 Jan",
    group: { name: "Sample group", when: "Mondays, 10am to 11:30am", where: groupAnswerWhere("Sample room", "Sample"), firstSession: "Mon 14 Jan" },
  },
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
const NO_THIS_TIME = "We can’t offer you a place this time.";
const SIGN_OFF = "NAISI";
/** The email's own way to say no more: a reply reaches the society's inbox. The page says it with the address. */
export const WAITING_LIST_REPLY = "If you no longer want a place, reply to this email and tell us.";
/** The interview email's first line when it changes the day, time or place of an interview already sent. */
export const INTERVIEW_MOVED_FIRST = "We’ve found a new time for our conversation:";
/** The interview email's closing line, its first words in bold. */
export const INTERVIEW_CANT_MAKE_IT = { strong: "If you can’t make it, reply to this email", rest: " and we’ll find another time." } as const;
export { INTERVIEW_FIRST, WAITING_LIST_FIRST, WAITING_LIST_WE_WILL_EMAIL };
/** A place that names a group: "We’d love you to join us. Week 1 starts on {day}, and this is your group:". */
export const offerWithGroupFirst = (week1: string) =>
  week1 ? `${OFFER_WELCOME} Week 1 starts on ${week1}, and this is your group:` : `${OFFER_WELCOME} This is your group:`;
/** A place's subject: "You’re in: {course}, {term}". */
export const offerSubject = (course: string, term: string) => `You’re in: ${course}, ${term}`;
/** "Week 1 starts on Mon 15 Feb.", after the welcome, in the email. */
export const weekOneStartsOn = (day: string) => `Week 1 starts on ${day}.`;
/** What follows the promised day in the email: the page says the promise alone. */
export const OFFER_ASK_AGAIN = ". If you can’t make it, you can ask for a different one then.";
export { ACCEPT_MY_PLACE, DECLINE_THE_PLACE, OFFER_CONFIRMED_BY, OFFER_WELCOME, answerBy };

/** "Hi Bea,", or "Hi there," with no name. */
export const greetingOf = (firstName: string | undefined) => `Hi ${(firstName ?? "").trim() || "there"},`;

/** The line above a place's email when one person is reminded of it, sent again with its days unchanged. */
export const OFFER_REMINDER_LINE = "A reminder: we haven’t had your answer yet.";
/** The line above a place's email when they are given more time, sent again with the new day. */
export const moreTimeLine = (day: string) => `We’ve given you a little longer: please answer by ${day}.`;

/** The subject of the email that withdraws an offer: "Your place on {course}". */
export const withdrawnSubject = (course: string) => `Your place on ${course}`;

/**
 * The message box of a withdrawal, filled in for the sender to edit, in the approved words: the person's first name,
 * the course, the day the place was offered and the day it asked to be answered by, as the site says them.
 */
export function withdrawnMessageTemplate(input: { firstName: string; course: string; offeredOn: string; replyBy: string }): string {
  const name = input.firstName.trim() || "there";
  return `Hi ${name}, we offered you a place on ${input.course} on ${input.offeredOn} and asked for an answer by ${input.replyBy}. We haven’t heard from you, so we have withdrawn the offer. If you’d still like a place, reply to this email and tell us.`;
}

/** What the withdrawal's test is drawn with, and its fingerprint is taken over: fixed, never a person's. */
export const WITHDRAWN_SAMPLE = { firstName: "Sample", course: "Sample course", offeredOn: "Mon 31 Dec", replyBy: "Fri 4 Jan" } as const;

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
      // A place offered before the groups are made: the day the group is promised by, the day to answer by, and the
      // two choices, which open the person's page and record nothing there. The decider's note and the intake's own
      // wording, when there are some, come after the promise.
      const offer = v.offer ?? null;
      const week1 = offer?.week1.trim() ?? "";
      const replyBy = offer?.replyBy.trim() ?? "";
      // Sent again to chase an answer: the one line above it, which a mail app shows beside the subject.
      const above = v.above?.trim() ?? "";
      // A PLACE THAT NAMES A GROUP: the group's box in place of the promise, and three choices, each opening the
      // person's page and recording nothing there. The decider's note and the intake's own wording follow the box.
      const group = offer?.group ?? null;
      if (group) {
        return {
          ...base,
          subject: ownSubject || offerSubject(v.course, v.term),
          greeting: greetingOf(v.firstName),
          ...(above ? { above, preheader: above } : {}),
          received: offerWithGroupFirst(week1),
          paragraphs: [...own, ...said],
          offer: {
            promise: null,
            box: [group.name, group.when, ...(group.where ? [group.where] : []), groupAnswerFirstSession(group.firstSession)],
            answerBy: replyBy ? answerBy(replyBy) : null,
            choices: [
              { label: OFFER_ACCEPT_PLACE_AND_GROUP, href: v.applicationUrl },
              { label: DIFFERENT_GROUP, href: v.applicationUrl },
              { label: DECLINE_THE_PLACE, href: v.applicationUrl },
            ],
          },
          signOff: SIGN_OFF,
        };
      }
      return {
        ...base,
        subject: ownSubject || offerSubject(v.course, v.term),
        greeting: greetingOf(v.firstName),
        ...(above ? { above, preheader: above } : {}),
        received: week1 ? `${OFFER_WELCOME} ${weekOneStartsOn(week1)}` : OFFER_WELCOME,
        paragraphs: [...own, ...said],
        offer: {
          promise: { before: `${OFFER_CONFIRMED_BY} `, day: offer?.groupsBy.trim() ?? "", after: OFFER_ASK_AGAIN },
          answerBy: replyBy ? answerBy(replyBy) : null,
          choices: [
            { label: ACCEPT_MY_PLACE, href: v.applicationUrl },
            { label: DECLINE_THE_PLACE, href: v.applicationUrl },
          ],
        },
        signOff: SIGN_OFF,
      };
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
    case "withdrawn": {
      // The sender's own message, written from the approved words and edited before it went, then the sign-off.
      const [first = "", ...rest] = said;
      return { ...base, subject: ownSubject || withdrawnSubject(v.course), received: first, paragraphs: rest, signOff: SIGN_OFF };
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
