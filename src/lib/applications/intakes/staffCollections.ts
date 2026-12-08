import "server-only";

/**
 * THE THREE COLLECTIONS OF A PER-COURSE TERM THAT HOLD WHAT THE COMMITTEE
 * THINKS AND DOES ABOUT APPLICANTS, named here and nowhere else.
 *
 *  - `intakeReviews/{applicationId}__{reviewerUid}`: one reviewer's scores,
 *    notes, lean and flag about one application. Seen by its writer and the
 *    intake's deciders only.
 *  - `intakeDecisions/{applicationId}`: the decision on one application,
 *    waiting in Ready to send, or on hold.
 *  - `intakeStageEmails/{autoId}`: one email a decider sent to everybody at a
 *    stage.
 *
 * Their ids are built in `./collections.ts`, beside the other six collections'
 * names, because an id names no collection. These three names are kept apart
 * for one reason: NOTHING THAT SERVES AN APPLICANT OR A PUBLIC PAGE MAY REACH
 * A FILE THAT NAMES THEM. An applicant's own document changes only when they
 * act or when a decision is sent to them, and everything in between lives
 * here. `tests/applications-boundary.test.mjs` walks every import graph that
 * starts at an applicant's route, a public page or `./collections.ts` and
 * fails on one that arrives here, and lists every file that names them.
 *
 * All three are `allow read, write: if false` in `firestore.rules`. See
 * `./collections.ts` for the fields each document carries, which the two
 * cascades find it by.
 */

export const INTAKE_REVIEWS_COLLECTION = "intakeReviews";
export const INTAKE_DECISIONS_COLLECTION = "intakeDecisions";
export const INTAKE_STAGE_EMAILS_COLLECTION = "intakeStageEmails";
