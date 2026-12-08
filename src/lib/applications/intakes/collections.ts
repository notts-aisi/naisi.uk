import { isId } from "../keys";

/**
 * THE COLLECTIONS OF A TERM WHOSE COURSES EACH TAKE THEIR OWN APPLICATIONS,
 * NAMED ONCE, AND THEIR IDS, BUILT AND READ BACK ONCE.
 *
 * Pure, with no server import, so an applicant's route, a test and the two
 * cascades all build an id the same way.
 *
 * | Collection | Id | Holds |
 * | --- | --- | --- |
 * | `intakeSettings` | `{termId}__{intakeId}` | what the hub never reads about an intake |
 * | `intakeApplications` | `{termId}__{intakeId}__{uid}` | one person's application to one intake |
 * | `intakeReviews` | `{applicationId}__{reviewerUid}` | one reviewer's review of one application |
 * | `intakeDecisions` | `{applicationId}` | the decision on one application |
 * | `intakeStageEmails` | generated | one email sent to everybody at a stage |
 * | `savedAnswers` | `{uid}` | a person's answers to shared questions |
 * | `termRankings` | `{termId}__{uid}` | a person's order of preference for a term |
 * | `courseTestimonials` | generated | one testimonial of a course |
 * | `availability` | `{uid}` | a person's usual week and week-by-week changes |
 *
 * ## Three of them are named somewhere else
 *
 * `intakeReviews`, `intakeDecisions` and `intakeStageEmails` hold what the
 * committee thinks and does about applicants, and they are named in
 * `./staffCollections.ts`, which is server-only. Nothing an applicant's request
 * or a public page loads may reach a file that names them
 * (`tests/applications-boundary.test.mjs`), so this module, which an
 * applicant's route needs, cannot be where they are named. The ids of all
 * nine are built here: an id names no collection.
 *
 * ## Every one of them is shut to every browser
 *
 * `allow read, write: if false` in `firestore.rules`, the owner of a document
 * included. Routes on the Admin SDK are the only readers and writers.
 * `tests/intake-collections.test.mjs` holds each name here to its block.
 *
 * ## The fields the two cascades find a document by
 *
 * Destroying a term (`src/lib/admissions/destroy.ts`) and deleting an account
 * (`src/lib/firestore/accountDeletion.ts`) find these documents by the fields
 * below, with one equality each, and a document that leaves its field out is
 * one nothing ever deletes. So every writer stores them:
 *
 *  - `intakeSettings`: `termId`, `intakeId`;
 *  - `intakeApplications`: `termId`, `intakeId`, `uid`, and `sentAt` (null
 *    until the application is sent; see {@link storedApplicationWasSent});
 *  - `intakeReviews`: `termId`, `intakeId`, `applicantUid`, `reviewerUid`;
 *  - `intakeDecisions`: `termId`, `intakeId`, `uid`;
 *  - `intakeStageEmails`: `termId`, `intakeId`;
 *  - `termRankings`: `termId`, `uid`;
 *  - `savedAnswers` and `availability`: `uid`, beside the id that is it;
 *  - `courseTestimonials`: `courseId`.
 *
 * ## An id's parts
 *
 * Every part is an id (`isId`: letters, digits, hyphen and underscore). The
 * parts are joined by a double underscore, and a term's id has one of its own
 * (`spring-2027__k3f9a2b1`), so an id is read back from the RIGHT, and every
 * part after the term's (an intake's id, a person's uid) is held to two more
 * rules: it carries no double underscore, and it does not begin with one. That
 * is what makes the split one way only. An intake's id is minted
 * (`mintId`, a slug and a suffix) and a uid is Firebase's, and neither ever
 * breaks either rule.
 *
 * A builder THROWS on a part that breaks these rules. A route asks `isId` (or
 * {@link isIdPart}) of what it was sent and answers its own refusal first, so a
 * throw here is a bug in its caller and never an answer to a request. An id is
 * read back apart only by the parsers below, which check every part and that
 * the parts build the id again, and answer null for anything else.
 *
 * A parser reads a SHAPE. An intake's side-document id on a term whose own id
 * has a double underscore has the shape of an application's id on a term
 * whose id has none, so a caller parses the kind of id it read from the
 * collection it read it from. The cascades parse nothing: they find each
 * document by the fields it carries (below).
 */

export const INTAKE_SETTINGS_COLLECTION = "intakeSettings";
export const INTAKE_APPLICATIONS_COLLECTION = "intakeApplications";
export const SAVED_ANSWERS_COLLECTION = "savedAnswers";
export const TERM_RANKINGS_COLLECTION = "termRankings";
export const COURSE_TESTIMONIALS_COLLECTION = "courseTestimonials";
export const AVAILABILITY_COLLECTION = "availability";

/** What joins the parts of an id. */
const JOIN = "__";

/**
 * A part that may come after a term's id: an id, with no double underscore in
 * it and not beginning with an underscore. An intake's id, a person's uid.
 */
export function isIdPart(v: unknown): v is string {
  return isId(v) && !v.includes(JOIN) && !v.startsWith("_");
}

/** Thrown by a builder handed a part that is not one. A bug in the caller. */
export class IntakeIdError extends Error {
  constructor(what: string) {
    super(`Not an id: ${what}. Ask isId of a part before building an id from it.`);
    this.name = "IntakeIdError";
  }
}

function termPart(termId: unknown): string {
  if (!isId(termId)) throw new IntakeIdError("the term");
  return termId;
}

function part(v: unknown, what: string): string {
  if (!isIdPart(v)) throw new IntakeIdError(what);
  return v;
}

/**
 * The last part of an id and what comes before it, or null. A last part has
 * to be an {@link isIdPart}, so splitting at the last double underscore is the
 * only split there is.
 */
function splitLast(id: string): { rest: string; last: string } | null {
  const at = id.lastIndexOf(JOIN);
  if (at <= 0) return null;
  const last = id.slice(at + JOIN.length);
  return isIdPart(last) ? { rest: id.slice(0, at), last } : null;
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

/** `intakeSettings/{termId}__{intakeId}`. */
export function intakeSettingsId(termId: string, intakeId: string): string {
  return `${termPart(termId)}${JOIN}${part(intakeId, "the intake")}`;
}

/** `intakeApplications/{termId}__{intakeId}__{uid}`. */
export function intakeApplicationId(termId: string, intakeId: string, uid: string): string {
  return `${intakeSettingsId(termId, intakeId)}${JOIN}${part(uid, "the applicant")}`;
}

/** `intakeReviews/{applicationId}__{reviewerUid}`. The application's id is checked as the parser checks it. */
export function intakeReviewId(applicationId: string, reviewerUid: string): string {
  if (!parseIntakeApplicationId(applicationId)) throw new IntakeIdError("the application");
  return `${applicationId}${JOIN}${part(reviewerUid, "the reviewer")}`;
}

/**
 * `intakeDecisions/{applicationId}`: the decision sits at its application's
 * own id, so whatever deletes an application deletes the decision at its id
 * in the same batch (`tests/application-decision-lifetime.test.mjs`).
 */
export function intakeDecisionId(applicationId: string): string {
  if (!parseIntakeApplicationId(applicationId)) throw new IntakeIdError("the application");
  return applicationId;
}

/** `savedAnswers/{uid}`. */
export function savedAnswersId(uid: string): string {
  return part(uid, "the person");
}

/** `termRankings/{termId}__{uid}`. */
export function termRankingId(termId: string, uid: string): string {
  return `${termPart(termId)}${JOIN}${part(uid, "the person")}`;
}

/** `availability/{uid}`. */
export function availabilityId(uid: string): string {
  return part(uid, "the person");
}

// ---------------------------------------------------------------------------
// Reading an id back
// ---------------------------------------------------------------------------

export type IntakeKey = { termId: string; intakeId: string };
export type IntakeApplicationKey = IntakeKey & { uid: string };
export type IntakeReviewKey = IntakeApplicationKey & { applicationId: string; reviewerUid: string };

/** An `intakeSettings` id's two parts, or null. */
export function parseIntakeSettingsId(id: unknown): IntakeKey | null {
  if (typeof id !== "string") return null;
  const split = splitLast(id);
  if (!split || !isId(split.rest)) return null;
  const key = { termId: split.rest, intakeId: split.last };
  return intakeSettingsId(key.termId, key.intakeId) === id ? key : null;
}

/** An `intakeApplications` (and `intakeDecisions`) id's three parts, or null. */
export function parseIntakeApplicationId(id: unknown): IntakeApplicationKey | null {
  if (typeof id !== "string") return null;
  const split = splitLast(id);
  if (!split) return null;
  const intake = parseIntakeSettingsId(split.rest);
  if (!intake) return null;
  const key = { ...intake, uid: split.last };
  return `${intakeSettingsId(key.termId, key.intakeId)}${JOIN}${key.uid}` === id ? key : null;
}

/** An `intakeReviews` id's parts, the application's own id among them, or null. */
export function parseIntakeReviewId(id: unknown): IntakeReviewKey | null {
  if (typeof id !== "string") return null;
  const split = splitLast(id);
  if (!split) return null;
  const application = parseIntakeApplicationId(split.rest);
  if (!application) return null;
  return { ...application, applicationId: split.rest, reviewerUid: split.last };
}

/** A `termRankings` id's two parts, or null. */
export function parseTermRankingId(id: unknown): { termId: string; uid: string } | null {
  if (typeof id !== "string") return null;
  const split = splitLast(id);
  if (!split || !isId(split.rest)) return null;
  const key = { termId: split.rest, uid: split.last };
  return termRankingId(key.termId, key.uid) === id ? key : null;
}

// ---------------------------------------------------------------------------
// What the cascades read of a stored document
// ---------------------------------------------------------------------------

/**
 * Whether a stored `intakeApplications` document has been sent, for the
 * destroy that a sent application holds. FAILS CLOSED: it is unsent only when
 * it positively reads as unsent, with no `sentAt` stored and, when it says a
 * stage, the stage `started`. Anything else (a `sentAt` of any kind, a stage
 * this build does not know) reads as sent.
 */
export function storedApplicationWasSent(data: unknown): boolean {
  const raw = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  if (raw.sentAt !== undefined && raw.sentAt !== null) return true;
  if (raw.stage !== undefined && raw.stage !== "started") return true;
  return false;
}
