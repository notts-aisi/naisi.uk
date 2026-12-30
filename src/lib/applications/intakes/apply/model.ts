import type { AvailabilityMask } from "@/lib/admissions/availability";
import type { CampusList, MainCampus } from "@/lib/courses/campus";
import type { AboutYou } from "../../model";
import type { ApplicationReply, ApplicationResult } from "./outcome";

/**
 * AN APPLICANT'S RECORDS FOR A PER-COURSE TERM: their shape, in one place.
 * Types, limits and the sentences a refusal is made of. No behaviour (that is
 * `./normalise.ts`, `./answers.ts`, `./progress.ts` and `./store.ts`) and no
 * server import, so a screen, a route and a test read the same ones.
 *
 * ## The four records
 *
 *  - AN APPLICATION, `intakeApplications/{termId}__{intakeId}__{uid}`: one
 *    person's application to one intake. It holds the answers to the intake's
 *    OWN sections only. The answers to the term's shared sections are the
 *    person's, in `savedAnswers`, until the application is sent, and are
 *    copied into `sharedSnapshot` at the moment it is.
 *  - SAVED ANSWERS, `savedAnswers/{uid}`: the one place an unsent
 *    application's answers to shared questions live.
 *  - A RANKING, `termRankings/{termId}__{uid}`: one per person per term, the
 *    order they would rather do the term's courses in.
 *  - THE ACCESS-REQUIREMENTS ANSWER stays where the combined form keeps it
 *    (`admissionApplicationPrivate/{termId}__{uid}`), through a door of its
 *    own (`../accessRequirements.ts`). It is never in any of the above.
 *
 * Every one is `allow read, write: if false` in the rules: routes on the Admin
 * SDK are the only way in or out.
 */

/** One answer: writing, a link or one option as a string; several options as a list. */
export type AnswerValue = string | string[];

export const APPLY_LIMITS = {
  /** A short answer is one line. */
  shortChars: 600,
  /** A long answer: the form builder allows 1,000 words, and this is room for them. */
  longChars: 12_000,
  /** One answer to a link question: up to five addresses. */
  linkChars: 2_000,
  /** The most answers one application's own sections hold. */
  maxAnswersPerApplication: 120,
  /** The most answers a person's saved answers hold. */
  maxSavedAnswers: 300,
  /** The most intakes a ranking can order. */
  maxRanked: 24,
  /** What the account's About you fields hold in a snapshot is cut to these in `./normalise.ts`. */
  displayName: 200,
  email: 320,
} as const;

/** An application's stage as it is READ for showing. See `wasSent` for what refuses a change. */
export type ApplicationStage = "started" | "sent";

/** What the account said about the person when they sent, and what they said they were free for. */
export type SharedSnapshot = {
  aboutYou: AboutYou;
  /** The answers to the term's shared questions as they were in saved answers when it was sent. */
  answers: Record<string, AnswerValue>;
  /** The usual week as it was, or null when the person had painted none. */
  availability: AvailabilityMask | null;
  /**
   * The person's main campus as it was, kept with the week (`availability/{uid}.mainCampus`), or null for a
   * snapshot taken before the question existed. Read by whoever reads the snapshot's week, and by nobody new.
   */
  mainCampus: MainCampus | null;
  /**
   * Where else they could get to on weekdays and where at weekends, as they were, kept with the main campus
   * (`availability/{uid}`). Null for a list not said, which is every snapshot taken before the questions existed;
   * a said list may be empty. Read by nobody new, as the main campus.
   */
  weekdayCampuses: CampusList;
  weekendCampuses: CampusList;
  takenAt: Date | null;
};

/**
 * An application that was sent and is KEPT BACK: nobody on the committee reads it until an admin lets it through.
 * Written by the send, for an account still waiting for approval whose university email was absent or not
 * confirmed at that moment. Cleared (the field deleted) by the admin who lets it through, which cannot be undone.
 *
 * `reason` is `unconfirmed-email` for what a send writes, and `unreadable` for a stored value that is there and
 * cannot be read: it FAILS CLOSED, so it is kept out of review and for nothing else.
 */
export type KeptBack = {
  reason: "unconfirmed-email" | "unreadable";
  /** What the account's university email was when it sent: absent (`none`) or there and not confirmed. Null when unreadable. */
  email: "none" | "unconfirmed" | null;
  /** When it was sent kept back. Null when unreadable. */
  at: Date | null;
};

/**
 * THE PLACE THIS APPLICATION GAVE HAS ENDED: written by staff taking the person off the intake's course (the run's
 * remove route), or by the person's own leave (`leaveRun`, "Leave the programme"), in the same transaction as their
 * seat, on an application that held a place (a sent accept, or an accepted invitation). `left` is "They've left" (they
 * asked to leave, or left themselves, when `byUid` is their own account), `taken-off` is the team's choice. It holds no
 * words: why is kept on the course's History, never here, because the person reads their own application. Cleared
 * (the field deleted) by putting them back on the run. A stored value that is there and cannot be read FAILS CLOSED
 * as `taken-off`: the place does not count as held, and nothing is answered on it.
 */
export type PlaceEnded = {
  how: "left" | "taken-off";
  /** When, or null when unreadable. */
  at: Date | null;
  /** Who recorded it, or null when unreadable. */
  byUid: string | null;
};

/** `intakeApplications/{termId}__{intakeId}__{uid}`, as this system reads it. */
export type IntakeApplicationDoc = {
  id: string;
  termId: string;
  intakeId: string;
  courseId: string | null;
  uid: string;
  /** From the session, never from a request. */
  email: string;
  displayName: string;
  /**
   * `invitation` when a decider created it by inviting the person to an invitation-only intake; `hand` when an admin
   * or the intake's lead gave the person a place by hand (`../byHand/add.ts`): no answers, no shared copy, never sent
   * and so never reviewed, and a `result` of a place with no message whose `sentAt` is the moment it was given.
   */
  via: "form" | "invitation" | "hand";
  /**
   * `sent` only when the stored stage says exactly so. A stage that cannot be
   * read is not "sent" for showing it, and IS sent for refusing a change:
   * read {@link IntakeApplicationDoc.wasSent} before letting anything write.
   */
  stage: ApplicationStage;
  /** True when the document reads as sent in ANY way (`storedApplicationWasSent`). Never stored. */
  wasSent: boolean;
  /** Keyed by section id, then question id. The intake's own sections only. */
  answers: Record<string, Record<string, AnswerValue>>;
  /** Null until sent. */
  sharedSnapshot: SharedSnapshot | null;
  sentAt: Date | null;
  /** Sent after the apply-by instant. */
  afterDeadline: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
  /** What a send wrote (`./outcome.ts`). Null until one did, and for one that cannot be read. */
  result: ApplicationResult | null;
  /** True when the stored `result` says sent in any way. Never stored. Refuses a change to the decision. */
  resultWasSent: boolean;
  /** What the person answered. Null until they did. Written only by the applicant's own routes. */
  reply: ApplicationReply | null;
  /**
   * True when the stored `reply` says an answer was given in ANY way, readable or not (`storedReplySaysAnswered`).
   * Never stored. A reply this build cannot read is still an answer: a place's email is not sent again after one.
   */
  replyWasGiven: boolean;
  /**
   * True only when the stored `result` names a group that cannot be read (`result.group` is then null, failing
   * closed): the person's page says that group no longer meets, with Decline alone. Never stored; absent otherwise.
   */
  resultGroupUnreadable?: true;
  /**
   * The admin whose account made this a second place in the term: on an invitation, the one mark that lets it be
   * accepted beside a place already held; on a place staff ended and an admin put back beside another
   * (`src/lib/courses/takeOff/placeEnded.ts`), that it is one. (A place sent as a second place is marked on its send.)
   * Null for everything else, and for a value that cannot be read as an id.
   */
  secondPlaceByUid: string | null;
  /** Null for an application that is not kept back. See {@link KeptBack}. */
  keptBack: KeptBack | null;
  /** Who gave a place by hand (`via: "hand"`), by account; null for every other record, and for a value that is not an id. */
  addedByUid: string | null;
  /** Null while the place it gave (if any) stands. See {@link PlaceEnded}. */
  placeEnded: PlaceEnded | null;
};

/**
 * Whether the committee reads this application: it is sent, and it is not kept back. EVERY staff reader and writer
 * asks this where it used to ask whether the stage is `sent`, so an application kept back for a check is in no queue,
 * batch, count, group or decision until an admin lets it through.
 */
export const isReviewable = (application: Pick<IntakeApplicationDoc, "stage" | "keptBack">): boolean =>
  application.stage === "sent" && application.keptBack === null;

/** One saved answer to a shared question. */
export type SavedAnswer = { value: AnswerValue; updatedAt: Date | null };

/** `savedAnswers/{uid}`, as this system reads it. */
export type SavedAnswersDoc = {
  uid: string;
  answers: Record<string, SavedAnswer>;
  updatedAt: Date | null;
};

/** `termRankings/{termId}__{uid}`: the place each intake holds in the person's order, 1 first. */
export type TermRankingDoc = {
  id: string;
  termId: string;
  uid: string;
  places: Record<string, number>;
  updatedAt: Date | null;
};

// ---------------------------------------------------------------------------
// Sentences a refusal is made of
// ---------------------------------------------------------------------------

export const NO_SUCH_FORM = "There is no application form here.";
export const NOT_TAKING = "This course isn’t taking applications.";
export const NOT_OPEN_YET = "Applications for this course haven’t opened yet.";
export const HAVE_CLOSED = "Applications for this course have closed.";
export const BY_INVITATION = "This course is joined by invitation, so there is no application to make.";
export const ALREADY_SENT = "You have already sent this application, so it can no longer be changed.";
export const NOT_STARTED = "You haven’t started this application yet.";
export const NOTHING_TO_SAVE = "There was nothing to save. Reload the page and try again.";
export const NO_SUCH_SECTION = "That section isn’t part of this application.";
export const SETTINGS_UNREADABLE = "This course’s settings could not be read, so the application cannot be sent.";
export const TERM_UNREADABLE = "This term’s settings could not be read, so the application cannot be sent.";
export const FINISH_JOINING_FIRST = "Finish setting up your account first, then start your application.";
export const KEPT_BACK_ALREADY_THROUGH = "That application is not waiting for a check.";
export const KEPT_BACK_ONLY_ADMINS = "Only an admin can let an application through.";
export const KEPT_BACK_ACCOUNT_REFUSED = "This person's account was turned down in Approvals, so their application can't be let into review.";
export const KEPT_BACK_NO_LONGER_FITS =
  "The questions changed after this was sent, so its answers no longer fit them. It stays waiting for a check.";
export const NEEDS_SIGN_IN = "Sign in to apply.";
export const COULD_NOT_SAVE = "We could not save that. Try again in a moment.";
export const COULD_NOT_SEND = "We could not send your application. Try again in a moment.";
export const NOT_YOUR_ORDER = "Put every course you have applied to in your order.";
export const NO_LONGER_FITS = "This answer no longer fits the question as it is asked now.";
export const ORDER_CLOSED = "None of the courses you applied to this term is taking applications now, so the order can’t be changed.";
export const ORDER_FIRST = "Choose which course you would rather do before you send.";
