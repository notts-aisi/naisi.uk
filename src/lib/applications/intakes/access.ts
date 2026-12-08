import "server-only";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import { canRunTerm } from "../access";
import type { IntakeSettingsDoc } from "./model";

/**
 * WHO SEES WHAT ON AN INTAKE: the only predicates a staff route for an intake
 * of a per-course term uses.
 *
 * |                                                    | Applicant                 | Reviewer | Decider     |
 * | -------------------------------------------------- | ------------------------- | -------- | ----------- |
 * | Their own application and its outcome              | yes (read-only once sent) |          |             |
 * | Applications in their batch (all, if no batches)   |                           | yes      | yes, all    |
 * | Applicants' names                                  |                           | yes      | yes         |
 * | Applicants' email addresses                        |                           | NO       | yes         |
 * | Write their own review                             |                           | yes      | yes         |
 * | Other reviewers' scores, leans, flags and notes    |                           | NEVER    | yes         |
 * | Pangram results and the Claude read                |                           | no       | ADMINS ONLY |
 * | Decide, hold, send                                 |                           |          | yes         |
 * | Reverse a sent decision                            |                           |          | admins only |
 * | Add reviewers and set batches                      |                           |          | yes         |
 * | Email by stage                                     |                           |          | yes         |
 * | Testimonials                                       |                           |          | admins only |
 * | Make a term, add a course, edit shared sections    |                           |          | admins only |
 *
 * ## Who is who
 *
 *  - A DECIDER is an admin, or the intake's lead (`leadUid`), for that intake
 *    only. The lead of another intake is nobody here.
 *  - A REVIEWER is somebody named in the intake's `reviewerUids`. With batches
 *    on (`reviewMode: "batches"` and at least one batch), a reviewer reads
 *    only the applications of the people in a batch they are in, and has to
 *    be named on the intake as well as on the batch.
 *  - Being named is half of it. A lead or a reviewer must still be an admin or
 *    SU-recognised committee, asked at every use through `isNamedWithStanding`
 *    (`src/lib/firebase/eligibility.ts`), because nothing takes a name off an
 *    intake when its owner's standing changes. An intake is a programme entry
 *    on its term, so its lead and reviewers stand behind the same two bars a
 *    combined form's programme's do, and a batch's readers behind the
 *    reviewer's.
 *
 * ## Nobody on their own application
 *
 * Nobody reviews, reads on a staff screen, or decides their own application,
 * an admin included. Every predicate here that takes an application refuses
 * when the applicant is the caller, before it asks anything else. Their own
 * application is theirs through {@link canReadOwnApplication} alone.
 *
 * ## What these are handed
 *
 * Pure functions of the session, the intake (its ids, `leadUid` and
 * `reviewerUids`, as `IntakeView` and the term's entry both carry them), its
 * review settings, and where needed the application's ids. Nothing is read
 * here: a writer asks them of the documents its own transaction read, so a
 * lead replaced or a batch changed after the request began meets the
 * refusal.
 *
 * AN ADMIN IN A VIEW-AS SESSION IS THE MEMBER, NOT AN ADMIN. View-as swaps the
 * session, so these predicates, handed it, answer for the member. Every route
 * calls the view-as guard (`assertNotImpersonating()`) as its first statement,
 * reads included, before it asks anything here.
 *
 * A REFUSAL SAYS NOTHING. A route answers every application its caller may not
 * read the same way, whatever the reason (no such application, another
 * intake's, not in their batch, their own): `NOT_FOUND` from
 * `../review/refusals.ts`, with no name beside it.
 */

/** The intake, as `IntakeView` and an intake's entry on its term both carry it. */
export type IntakeAccess = {
  termId: string;
  intakeId: string;
  leadUid: string | null;
  reviewerUids: readonly string[];
};

/** How the intake's applications are read, from `intakeSettings`. */
export type IntakeReviewAccess = Pick<IntakeSettingsDoc, "reviewMode" | "batches">;

/** One application, by the ids it is built from: its term, its intake and its applicant. */
export type ApplicationAccess = { termId: string; intakeId: string; uid: string };

/** The caller's role on one intake. */
export type IntakeRole = "admin" | "lead" | "reviewer";

/** A signed-out caller is `null`: refused by everything. */
type Caller = SessionUser | null | undefined;

/**
 * The caller's role on this intake, or null. An admin first; then the lead,
 * held to the lead's bar; then a reviewer, held to the reviewer's.
 */
export function roleOnIntake(user: Caller, intake: IntakeAccess): IntakeRole | null {
  if (!user || !user.uid) return null;
  if (user.role === "admin") return "admin";
  if (isNamedWithStanding(user, "admissionRounds.leadUid", intake.leadUid)) return "lead";
  if (isNamedWithStanding(user, "admissionRounds.reviewerUids", intake.reviewerUids)) return "reviewer";
  return null;
}

/** An admin, or this intake's lead with standing. */
export function isDecider(user: Caller, intake: IntakeAccess): boolean {
  const role = roleOnIntake(user, intake);
  return role === "admin" || role === "lead";
}

/** Whether the intake is read in batches: switched to batches, and holding at least one. */
export function readInBatches(review: IntakeReviewAccess): boolean {
  return review.reviewMode === "batches" && review.batches.length > 0;
}

/**
 * The application is this intake's, and it is not the caller's own. Asked
 * first by every predicate that takes an application.
 */
function isOtherPersonsApplicationHere(user: SessionUser, intake: IntakeAccess, application: ApplicationAccess): boolean {
  if (!application.uid || application.uid === user.uid) return false;
  return application.termId === intake.termId && application.intakeId === intake.intakeId;
}

// ---------------------------------------------------------------------------
// The applicant
// ---------------------------------------------------------------------------

/** Their own application, and its outcome once it is sent to them. The applicant alone. */
export function canReadOwnApplication(user: Caller, application: ApplicationAccess): boolean {
  return Boolean(user && user.uid && application.uid === user.uid);
}

/** Their own application can still change: theirs, and not sent. Read-only once sent. */
export function canChangeOwnApplication(
  user: Caller,
  application: ApplicationAccess & { sent: boolean },
): boolean {
  return canReadOwnApplication(user, application) && !application.sent;
}

// ---------------------------------------------------------------------------
// Reading applications
// ---------------------------------------------------------------------------

/**
 * Read this application on a staff screen: a decider reads every one of the
 * intake's; a reviewer reads every one, or with batches on, those of the
 * people in a batch the reviewer is in. Never the caller's own.
 */
export function canReadIntakeApplication(
  user: Caller,
  intake: IntakeAccess,
  review: IntakeReviewAccess,
  application: ApplicationAccess,
): boolean {
  if (!user || !isOtherPersonsApplicationHere(user, intake, application)) return false;
  const role = roleOnIntake(user, intake);
  if (role === "admin" || role === "lead") return true;
  if (role !== "reviewer") return false;
  if (!readInBatches(review)) return true;
  return review.batches.some(
    (batch) =>
      batch.applicantUids.includes(application.uid) &&
      isNamedWithStanding(user, "admissionRounds.reviewerUids", batch.reviewerUids),
  );
}

/** The applicant's name: whoever may read the application. */
export function canSeeApplicantName(
  user: Caller,
  intake: IntakeAccess,
  review: IntakeReviewAccess,
  application: ApplicationAccess,
): boolean {
  return canReadIntakeApplication(user, intake, review, application);
}

/** The applicant's email address: a decider, never a reviewer. */
export function canSeeApplicantEmail(user: Caller, intake: IntakeAccess, application: ApplicationAccess): boolean {
  if (!user || !isOtherPersonsApplicationHere(user, intake, application)) return false;
  return isDecider(user, intake);
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

/** Write the caller's own review of this application: whoever may read it. */
export function canWriteReview(
  user: Caller,
  intake: IntakeAccess,
  review: IntakeReviewAccess,
  application: ApplicationAccess,
): boolean {
  return canReadIntakeApplication(user, intake, review, application);
}

/**
 * Read the other reviewers' scores, leans, flags and notes on this
 * application: a decider. A reviewer never does, in a batch or out of one;
 * they read their own review alone.
 */
export function canReadOtherReviews(user: Caller, intake: IntakeAccess, application: ApplicationAccess): boolean {
  if (!user || !isOtherPersonsApplicationHere(user, intake, application)) return false;
  return isDecider(user, intake);
}

/** Pangram's results and Claude's read of this application: an admin alone, and never the intake's lead. */
export function canReadAssessment(user: Caller, intake: IntakeAccess, application: ApplicationAccess): boolean {
  if (!user || !isOtherPersonsApplicationHere(user, intake, application)) return false;
  return roleOnIntake(user, intake) === "admin";
}

// ---------------------------------------------------------------------------
// Deciding
// ---------------------------------------------------------------------------

/** Decide this application, put it on hold, or send its decision: a decider, never on their own. */
export function canDecide(user: Caller, intake: IntakeAccess, application: ApplicationAccess): boolean {
  if (!user || !isOtherPersonsApplicationHere(user, intake, application)) return false;
  return isDecider(user, intake);
}

/** Reverse a decision already sent to the applicant: an admin alone, never on their own. */
export function canReverseSentDecision(user: Caller, intake: IntakeAccess, application: ApplicationAccess): boolean {
  if (!user || !isOtherPersonsApplicationHere(user, intake, application)) return false;
  return roleOnIntake(user, intake) === "admin";
}

/** Add and remove the intake's reviewers, and set its batches: a decider. */
export function canManageReviewers(user: Caller, intake: IntakeAccess): boolean {
  return isDecider(user, intake);
}

/** Email everybody at a stage of the intake: a decider. */
export function canEmailByStage(user: Caller, intake: IntakeAccess): boolean {
  return isDecider(user, intake);
}

// ---------------------------------------------------------------------------
// An admin's alone
// ---------------------------------------------------------------------------

/** A course's testimonials: an admin alone. */
export function canManageTestimonials(user: Caller): boolean {
  return user ? canRunTerm(user) : false;
}

/**
 * Make a term, add a course to one, and edit its shared sections: an admin
 * alone. The same question `canRunTerm` asks, which the two writers in
 * `./write.ts` ask today.
 */
export function canEditTerm(user: Caller): boolean {
  return user ? canRunTerm(user) : false;
}
