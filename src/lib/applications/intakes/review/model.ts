/**
 * REVIEWING AN INTAKE'S APPLICATIONS: the shapes, in one place. Types, limits
 * and the sentences a refusal is made of. No behaviour and no server import,
 * so a screen, a route and a test read the same ones.
 *
 * ## The records
 *
 *  - A REVIEW, `intakeReviews/{applicationId}__{reviewerUid}`: one reviewer's
 *    scores, notes, lean and flag about one application. Written by its
 *    reviewer alone, read by its reviewer and the intake's deciders alone.
 *  - A DECISION, `intakeDecisions/{applicationId}`: read here, written by the
 *    package that decides (`./decision.ts` reads it).
 *  - WHO REVIEWS WHAT, on `intakeSettings`: `reviewMode`, `reviewsNeeded` and
 *    `batches`, and on the term's entry for the intake `reviewerUids`.
 *
 * ## A stage is worked out, never stored
 *
 * See `./stage.ts`: one function, used by the counts, the filter and the list.
 */

import { NOT_FINAL_OUTCOMES, type DecideOutcome } from "../decide/model";

/** A reviewer's suggestion. It decides nothing. */
export type Lean = "accept" | "interview" | "another-course" | "not-this-time" | "unsure";

export const LEANS: readonly Lean[] = ["accept", "interview", "another-course", "not-this-time", "unsure"];

export const LEAN_LABEL: Record<Lean, string> = {
  accept: "Accept",
  interview: "Interview",
  "another-course": "Another course",
  "not-this-time": "Not this time",
  unsure: "Unsure",
};

/** "+ Standout" or "− Worrying", with a one-line reason. */
export type FlagKind = "standout" | "worrying";

export const FLAG_KINDS: readonly FlagKind[] = ["standout", "worrying"];

export const FLAG_LABEL: Record<FlagKind, string> = { standout: "+ Standout", worrying: "− Worrying" };

export type ReviewFlag = { kind: FlagKind; reason: string };

export const REVIEW_LIMITS = {
  minScore: 1,
  maxScore: 5,
  /** A note on one answer. */
  note: 2_000,
  /** A note on one section. */
  sectionNote: 2_000,
  /** "Your overall impression". */
  candidateNote: 4_000,
  /** A flag's reason is one line. */
  flagReason: 140,
  /** The most questions an intake's sections can hold: 8 shared sets and 6 of its own, 12 questions each. */
  maxKeys: 168,
  maxSections: 14,
} as const;

/** `intakeReviews/{id}`, as this system reads it. */
export type IntakeReviewDoc = {
  id: string;
  applicationId: string;
  termId: string;
  intakeId: string;
  applicantUid: string;
  reviewerUid: string;
  /** Keyed `"setId.questionId"`, scored questions only, each a whole number 1 to 5. */
  scores: Record<string, number>;
  notes: Record<string, string>;
  /** Keyed by section id. A section's own score is worked out, never kept. */
  sectionNotes: Record<string, string>;
  candidateNote: string;
  lean: Lean | null;
  flag: ReviewFlag | null;
  submittedAt: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
};

/** What a reviewer sends to save or submit their review. Parsed in `./parse.ts`. */
export type ReviewInput = {
  scores: Record<string, number>;
  notes: Record<string, string>;
  sectionNotes: Record<string, string>;
  candidateNote: string;
  lean: Lean | null;
  flag: ReviewFlag | null;
  submit: boolean;
};

// ---------------------------------------------------------------------------
// Stages
// ---------------------------------------------------------------------------

/**
 * Where one application stands, as ONE value. WORKED OUT, never stored:
 *
 *  - `started`: made and not sent;
 *  - `invited`: a decider invited them to an invitation-only course; they have applied for nothing;
 *  - `kept-back`: sent by a waiting account whose university email was absent or not confirmed, and not yet let
 *    through by an admin. In no list, count, tile, filter, batch or email group of the Review tab; the deciders see
 *    it in a block of its own ("Sent, waiting for a check");
 *  - `sent`: sent, with no review submitted yet and no decision;
 *  - `in-review`: at least one review submitted, no decision;
 *  - `on-hold`: a decider has parked it;
 *  - `ready-to-send`: decided and not yet sent to the applicant;
 *  - `decision-sent`: the applicant has been told.
 */
export type StageName = "started" | "invited" | "kept-back" | "sent" | "in-review" | "on-hold" | "ready-to-send" | "decision-sent";

/** The stages a tile, a count and a filter exist for: every stage but `kept-back`, which is in none of them. */
export type ListedStage = Exclude<StageName, "kept-back">;

export const STAGE_NAMES: readonly ListedStage[] = ["started", "invited", "sent", "in-review", "on-hold", "ready-to-send", "decision-sent"];

export const STAGE_LABEL: Record<StageName, string> = {
  started: "Started, not sent",
  invited: "Invited",
  "kept-back": "Sent, waiting for a check",
  sent: "Sent",
  "in-review": "In review",
  "on-hold": "On hold",
  "ready-to-send": "Ready to send",
  "decision-sent": "Decision sent",
};

/** The word in a row's Stage column. */
export const STAGE_ROW_LABEL: Record<StageName, string> = {
  started: "Started",
  invited: "Invited",
  "kept-back": "Waiting for a check",
  sent: "Sent",
  "in-review": "In review",
  "on-hold": "On hold",
  "ready-to-send": "Ready to send",
  "decision-sent": "Decision sent",
};

// ---------------------------------------------------------------------------
// Sentences
// ---------------------------------------------------------------------------

export const NOT_FOUND_ERROR = "Not found";
/** The deciders' block of applications kept back for a check (`KeptBack`). Staff words, never an applicant's. */
export const WAITING_TITLE = "Sent, waiting for a check";
export const WAITING_LEDE =
  "These were sent by accounts that are still waiting for approval and have no confirmed university email. Nobody reads them until an admin lets them through.";
export const ADMIN_LETS_THROUGH = "An admin lets these through.";
export const LET_THROUGH = "Let it into review";
/** The admin's second step, after being told the questions changed: the sentence and the button. */
export const LET_THROUGH_ANYWAY = "Let it into review anyway";
export const LET_THROUGH_ANYWAY_NOTE = "The questions changed after this was sent, so some answers no longer match. Whoever reads it will see those marked ‘question changed after sending’.";
export const NOT_CONFIRMED_YET = "Not confirmed yet";
/** A waiting row whose person has confirmed their university email since they sent: ready for an admin to let through. */
export const READY_TO_LET_THROUGH = "Email confirmed, ready to let through";
/** The block's heading: how many wait, and how many of them are ready to let through. */
export const waitingHeading = (count: number, ready: number) => `${WAITING_TITLE} · ${count} (${ready} ready to let through)`;
export const COULD_NOT_LET_THROUGH = "That did not work. Try again in a moment.";
export const DECISION_SENT_REVIEW =
  "A decision on this application has been sent, so reviews of it can no longer change.";
/**
 * THE QUIET LINE ABOVE A REVIEW THAT STAYS OPEN after something not final was sent, for the application's deciders:
 * one sentence for each outcome reviews stay open after (`REVIEWS_STAY_OPEN_AFTER`, `../decide/state.ts`: the waiting
 * list and an interview, never an offer withdrawn, which keeps them locked), and "They" when there is no first
 * name to hand. Asked of any other outcome, or of none, it answers null, so no line is drawn.
 */
const STILL_OPEN_FIRST: Partial<Record<DecideOutcome, { named: (firstName: string) => string; unnamed: string }>> = {
  "waiting-list": { named: (firstName) => `${firstName} is on the waiting list.`, unnamed: "They are on the waiting list." },
  interview: { named: (firstName) => `${firstName} has been invited to an interview.`, unnamed: "They have been invited to an interview." },
};
export const STILL_OPEN_REVIEW = "You can still add to your review or change it.";

export function stillOpenReviewLine(outcome: DecideOutcome | null, firstName: string): string | null {
  if (outcome === null || !NOT_FINAL_OUTCOMES.includes(outcome)) return null;
  const first = STILL_OPEN_FIRST[outcome];
  if (!first) return null;
  const name = firstName.trim();
  return `${name ? first.named(name) : first.unnamed} ${STILL_OPEN_REVIEW}`;
}
export const NEEDS_A_LEAN = "Pick your lean before you submit your review.";
export const FLAG_NEEDS_REASON = "A flag needs a one-line reason.";
export const BODY_NOT_READ = "That could not be read. Reload the page and try again.";
export const COULD_NOT_SAVE_REVIEW = "We could not save your review. Try again in a moment.";
/** A staff change that is not a review (a let-through, the setup, the reviewers): said when it throws. */
export const COULD_NOT_SAVE_THAT = "We could not save that. Try again in a moment.";
export const NO_INTAKE_HERE = "There is no course here.";
export const ONLY_DECIDERS = "Only admins and this course’s lead can do that.";
export const REVIEWERS_FULL = "A course takes at most 12 reviewers.";
export const NO_REVIEWERS_TO_SPLIT = "Add at least one reviewer to this course before splitting applications between them.";
export const NOTHING_TO_SPLIT = "There are no sent applications to split yet.";
export const ALL_IN_BATCHES = "Every application is already in a batch.";
export const couldNotPlaceSentence = (n: number) =>
  `${n} could not be placed, because no batch has a reviewer who could read ${n === 1 ? "it" : "them"}. Move a reviewer into a batch first.`;
export const addedToBatchesSentence = (n: number) => `${n} added to the batches. Nothing already in a batch moved.`;
export const BATCH_NEEDS_PEOPLE = "No sent application matches that filter, so there is nothing to put in a batch.";
export const BATCH_NEEDS_REVIEWERS = "Choose at least one reviewer for the batch.";
export const BATCH_LABEL_NEEDED = "Give the batch a name.";
export const TOO_MANY_BATCHES = "A course takes at most 12 batches.";
export const NOT_A_REVIEWER = "That person is not a reviewer of this course. Add them first.";
export const NO_SUCH_BATCH = "There is no such batch.";
