import "server-only";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import { isId } from "../keys";
import { leadsWithStanding } from "../leads";
import { canRunTerm } from "../access";
import { isIdPart, storedApplicationWasSent } from "./collections";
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
 *  - A DECIDER is an admin, or one of the intake's leads (`leadUid` and its
 *    co-leads, `coLeadUids`, asked through `leadsWithStanding`), for that
 *    intake only. The lead of another intake is nobody here.
 *  - A REVIEWER is somebody named in the intake's `reviewerUids`.
 *  - Being named is half of it. A lead or a reviewer must still be an admin or
 *    SU-recognised committee, asked at every use through `isNamedWithStanding`
 *    (`src/lib/firebase/eligibility.ts`), because nothing takes a name off an
 *    intake when its owner's standing changes. An intake is a programme entry
 *    on its term, so its lead and reviewers stand behind the same two bars a
 *    combined form's programme's do, and a batch's readers behind the
 *    reviewer's.
 *
 * ## Which applications a reviewer reads: it fails closed
 *
 * A reviewer reads every application of the intake only when its settings are
 * there and the mode STORED on them is exactly "everyone". In every other case
 * (switched to batches, a mode that is not one of the two or none at all, a
 * settings document that is missing) a reviewer reads an application only
 * when a batch names both them and its applicant, so with batches on and none
 * made, reviewers read nothing. A batch whose id cannot be read is dropped by
 * the normaliser, and so reads nobody anything. Deciders read every one
 * whatever the settings say.
 *
 * ## Nobody on their own application
 *
 * Nobody reviews, reads on a staff screen, or decides their own application,
 * an admin included. Every predicate here that takes an application refuses
 * when the applicant is the caller, before it asks anything else. The
 * intake-wide ones that take no application (the role, sending an email to a
 * stage, managing reviewers and batches) cannot see a list, so a route that
 * acts on a list of applications passes it through {@link withoutOwnApplication}
 * first. Their own application is theirs through {@link canReadOwnApplication}
 * alone.
 *
 * ## What these are handed
 *
 * Pure functions of the session, the intake (its ids, `leadUid`, `coLeadUids`
 * and `reviewerUids`, as `IntakeView` and the term's entry both carry them), its
 * review settings, and where needed the application's ids or what is stored on
 * it. Nothing is read here: a writer asks them of the documents its own
 * transaction read, so a lead replaced or a batch changed after the request
 * began meets the refusal.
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
  /** The co-leads beside the lead: each leads the intake as the lead does. */
  coLeadUids: readonly string[];
  reviewerUids: readonly string[];
};

/**
 * How the intake's applications are read, from `intakeSettings`, with what
 * reading it found out (`reviewModeUnreadable`). Null when the settings
 * document is not there: its reviewers then read nothing.
 */
export type IntakeReviewAccess = Pick<IntakeSettingsDoc, "reviewMode" | "reviewModeUnreadable" | "batches">;

/** One application, by the ids it is built from: its term, its intake and its applicant. */
export type ApplicationAccess = { termId: string; intakeId: string; uid: string };

/** The caller's role on one intake. */
export type IntakeRole = "admin" | "lead" | "reviewer";

/** A signed-out caller is `null`: refused by everything. */
type Caller = SessionUser | null | undefined;

/**
 * The caller's role on this intake, or null. An admin first; then a lead or a
 * co-lead, held to the lead's bar; then a reviewer, held to the reviewer's.
 *
 * It takes no application, so it does not leave the caller's own out of
 * anything: for a page's head and the intake-wide predicates below.
 * `tests/intakes-who-sees-what.test.mjs` lists every file that imports it or
 * {@link isDecider}, with why that file may.
 */
export function roleOnIntake(user: Caller, intake: IntakeAccess): IntakeRole | null {
  if (!user || !user.uid) return null;
  if (user.role === "admin") return "admin";
  if (leadsWithStanding(user, intake)) return "lead";
  if (isNamedWithStanding(user, "admissionRounds.reviewerUids", intake.reviewerUids)) return "reviewer";
  return null;
}

/** An admin, or this intake's lead with standing. Takes no application: see {@link roleOnIntake}. */
export function isDecider(user: Caller, intake: IntakeAccess): boolean {
  const role = roleOnIntake(user, intake);
  return role === "admin" || role === "lead";
}

/**
 * WHO IS SHOWN "TALK TO AN ADMIN FIRST" on this intake's applications, by the
 * caller's role on it ({@link roleOnIntake}, which holds the lead and each
 * co-lead to the lead's bar). The one answer: the marker itself
 * (`needsAnAdminFirst`) asks it before it reads anything, so every reader of
 * the marker asks it, and `tests/intake-admin-first.test.mjs` walks the tree
 * for any other reader.
 *
 *  - "flags": an admin, who reads the flags themselves beside every decision,
 *    so is never told the marker and never refused because of it.
 *  - "marker": each standing lead of this intake, told the marker and
 *    refused a decision that waits for an admin.
 *  - null: everybody else. A reviewer of the intake above all, and a lead or
 *    co-lead whose standing has ended, the lead of another intake, a
 *    facilitator and the applicant. Nothing of a flag is read for them, and
 *    every answer they are given is the one for nobody flagged: no marker,
 *    no count, no order that gives it away.
 */
export function markerShownAs(role: IntakeRole | null): "flags" | "marker" | null {
  if (role === "admin") return "flags";
  if (role === "lead") return "marker";
  return null;
}

/**
 * Whether a reviewer of this intake reads every application: only when the
 * settings are there and "everyone" is what they store.
 */
export function reviewersReadEverything(review: IntakeReviewAccess | null | undefined): boolean {
  return review != null && review.reviewModeUnreadable === false && review.reviewMode === "everyone";
}

/**
 * The application is this intake's, and it is not the caller's own. Asked
 * first by every predicate that takes an application. A term, an intake or a
 * person that is not an id, on either side, matches nothing.
 */
function isOtherPersonsApplicationHere(user: SessionUser, intake: IntakeAccess, application: ApplicationAccess): boolean {
  if (!isIdPart(user.uid) || !isIdPart(application.uid) || application.uid === user.uid) return false;
  if (!isId(intake.termId) || !isId(application.termId) || !isIdPart(intake.intakeId) || !isIdPart(application.intakeId)) {
    return false;
  }
  return application.termId === intake.termId && application.intakeId === intake.intakeId;
}

/**
 * A list of applications (or of their applicants' uids) WITHOUT THE CALLER'S
 * OWN. Every route that acts on more than one application of an intake (an
 * email to everybody at a stage, a batch being set, a send) passes its list
 * through this before it acts, because the intake-wide predicates that let it
 * act take no application and cannot leave the caller's own out. A signed-out
 * caller acts on nothing.
 */
export function withoutOwnApplication<T extends string | { uid: string }>(user: Caller, items: readonly T[]): T[] {
  if (!user || !user.uid) return [];
  return items.filter((item) => (typeof item === "string" ? item : item.uid) !== user.uid);
}

// ---------------------------------------------------------------------------
// The applicant
// ---------------------------------------------------------------------------

/** Their own application, and its outcome once it is sent to them. The applicant alone. */
export function canReadOwnApplication(user: Caller, application: ApplicationAccess): boolean {
  return Boolean(user && isIdPart(user.uid) && application.uid === user.uid);
}

/**
 * Their own application can still change: theirs, and not sent. Read-only
 * once sent, and "sent" is decided from what is STORED on the application
 * (`stage`, `sentAt`) by `storedApplicationWasSent`, which fails closed: it is
 * sent if either says so.
 */
export function canChangeOwnApplication(
  user: Caller,
  application: ApplicationAccess & { stage: unknown; sentAt: unknown },
): boolean {
  return canReadOwnApplication(user, application) && !storedApplicationWasSent(application);
}

// ---------------------------------------------------------------------------
// Reading applications
// ---------------------------------------------------------------------------

/**
 * Read this application on a staff screen: a decider reads every one of the
 * intake's; a reviewer reads every one only when the intake's stored mode is
 * exactly "everyone", and otherwise those of the people in a batch the
 * reviewer is in. Never the caller's own.
 */
export function canReadIntakeApplication(
  user: Caller,
  intake: IntakeAccess,
  review: IntakeReviewAccess | null,
  application: ApplicationAccess,
): boolean {
  if (!user || !isOtherPersonsApplicationHere(user, intake, application)) return false;
  const role = roleOnIntake(user, intake);
  if (role === "admin" || role === "lead") return true;
  if (role !== "reviewer") return false;
  if (reviewersReadEverything(review)) return true;
  return (review?.batches ?? []).some(
    (batch) =>
      batch.applicantUids.includes(application.uid) &&
      isNamedWithStanding(user, "admissionRounds.reviewerUids", batch.reviewerUids),
  );
}

/** The applicant's name: whoever may read the application. */
export function canSeeApplicantName(
  user: Caller,
  intake: IntakeAccess,
  review: IntakeReviewAccess | null,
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

/**
 * Write a review of this application: only the review whose reviewer is the
 * caller (`reviewerUid`, the review's own, as its id and its document carry
 * it), and only where the caller may read the application. A review belongs
 * to one reviewer; nobody, an admin included, writes another's.
 */
export function canWriteOwnReview(
  user: Caller,
  intake: IntakeAccess,
  review: IntakeReviewAccess | null,
  application: ApplicationAccess,
  reviewerUid: string,
): boolean {
  if (!user || !isIdPart(reviewerUid) || reviewerUid !== user.uid) return false;
  return canReadIntakeApplication(user, intake, review, application);
}

/** Read a review of this application as its own reviewer: the same question as writing it. */
export function canReadOwnReview(
  user: Caller,
  intake: IntakeAccess,
  review: IntakeReviewAccess | null,
  application: ApplicationAccess,
  reviewerUid: string,
): boolean {
  return canWriteOwnReview(user, intake, review, application, reviewerUid);
}

/**
 * Read the other reviewers' scores, leans, flags and notes on this
 * application: a decider. A reviewer never does, in a batch or out of one;
 * they read their own review alone ({@link canReadOwnReview}).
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

/**
 * Add and remove the intake's reviewers, and set its batches: a decider. It
 * takes no application, so a route that puts applicants into a batch passes
 * the list through {@link withoutOwnApplication} first: nobody batches their
 * own application for somebody to read.
 */
export function canManageReviewers(user: Caller, intake: IntakeAccess): boolean {
  return isDecider(user, intake);
}

/**
 * Email everybody at a stage of the intake: a decider. It takes no
 * application, so the route passes the list of who is at the stage through
 * {@link withoutOwnApplication} first: nobody emails their own application.
 */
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
