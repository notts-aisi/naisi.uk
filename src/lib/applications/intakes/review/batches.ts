import { INTAKE_LIMITS, type ReviewBatch } from "../model";
import { TOO_MANY_BATCHES } from "./model";

/**
 * THE ARITHMETIC OF WHO REVIEWS WHAT. Pure: handed lists, hands back
 * batches. The writer (`./settingsWrite.ts`) decides who may ask, checks
 * every reviewer's standing and writes.
 */

export type SplitResult =
  | { ok: true; batches: ReviewBatch[]; fewer: number; sentence: string }
  | { ok: false; error: string };

const LETTERS = "ABCDEFGHIJKL";

/**
 * Split the applications between the reviewers so each has `reviewsNeeded`
 * readers where there are enough of them. The reviewers are dealt into
 * groups of at least `reviewsNeeded`, and the applications are dealt to the
 * groups, fewest first. An applicant who is also a reviewer is put with a
 * group they are not in when there is one, and an application whose reviewers
 * fall short says so in the sentence: a person never reviews their own.
 */
export function splitEvenly(input: { reviewerUids: readonly string[]; applicantUids: readonly string[]; reviewsNeeded: number }): SplitResult {
  const reviewers = [...input.reviewerUids];
  const applicants = [...input.applicantUids];
  const needed = Math.max(1, input.reviewsNeeded);
  const n = reviewers.length;
  const groups = Math.max(1, Math.min(Math.floor(n / needed), INTAKE_LIMITS.maxBatches));
  const batches: ReviewBatch[] = Array.from({ length: groups }, (_, at) => ({
    id: `batch-${LETTERS[at].toLowerCase()}`,
    label: `Batch ${LETTERS[at]}`,
    reviewerUids: reviewers.filter((_, index) => index % groups === at),
    applicantUids: [],
  }));
  for (const uid of applicants) {
    const open = batches.filter((batch) => !batch.reviewerUids.includes(uid));
    const pool = open.length > 0 ? open : batches;
    const target = pool.reduce((best, batch) => (batch.applicantUids.length < best.applicantUids.length ? batch : best), pool[0]);
    target.applicantUids.push(uid);
  }
  if (batches.some((batch) => batch.applicantUids.length > INTAKE_LIMITS.maxBatchApplicants)) {
    return { ok: false, error: `A batch takes at most ${INTAKE_LIMITS.maxBatchApplicants} applications.` };
  }
  let fewer = 0;
  for (const batch of batches) {
    for (const uid of batch.applicantUids) {
      if (batch.reviewerUids.filter((reviewer) => reviewer !== uid).length < needed) fewer += 1;
    }
  }
  const total = applicants.length;
  let sentence: string;
  if (n < needed) {
    sentence = `There ${n === 1 ? "is only 1 reviewer" : `are only ${n} reviewers`}, so each application will have at most ${n} ${n === 1 ? "review" : "reviews"}, not ${needed}.`;
  } else if (fewer > 0) {
    sentence = `${fewer} of ${total} applications will have fewer than ${needed} reviews, because there are not enough reviewers who are not the applicant.`;
  } else {
    sentence = `Every one of ${total} applications will have ${needed} ${needed === 1 ? "review" : "reviews"}.`;
  }
  return { ok: true, batches, fewer, sentence };
}

export type DealRestResult = { ok: true; batches: ReviewBatch[]; added: number; unplaced: number } | { ok: false; error: string };

/**
 * Deal ONLY the applications that are in no batch into the batches that
 * already exist, fewest first, and move nothing. An application goes only to
 * a batch that has a reader other than the applicant; one that has none to go
 * to is left in no batch and counted (`unplaced`). No batch is deleted,
 * renamed or given other readers, hand-made ones included.
 */
export function dealTheRest(batches: readonly ReviewBatch[], applicantUids: readonly string[]): DealRestResult {
  const inBatch = new Set(batches.flatMap((batch) => batch.applicantUids));
  const rest = applicantUids.filter((uid) => !inBatch.has(uid));
  const next: ReviewBatch[] = batches.map((batch) => ({ ...batch, reviewerUids: [...batch.reviewerUids], applicantUids: [...batch.applicantUids] }));
  if (next.length === 0) return { ok: true, batches: next, added: 0, unplaced: 0 };
  let unplaced = 0;
  for (const uid of rest) {
    const read = next.filter((batch) => batch.reviewerUids.some((reviewer) => reviewer !== uid));
    if (read.length === 0) {
      unplaced += 1;
      continue;
    }
    const target = read.reduce((best, batch) => (batch.applicantUids.length < best.applicantUids.length ? batch : best), read[0]);
    target.applicantUids.push(uid);
  }
  if (next.some((batch) => batch.applicantUids.length > INTAKE_LIMITS.maxBatchApplicants)) {
    return { ok: false, error: `A batch takes at most ${INTAKE_LIMITS.maxBatchApplicants} applications.` };
  }
  return { ok: true, batches: next, added: rest.length - unplaced, unplaced };
}

export type BatchMove = { label: string; count: number };

/** A reviewer who leaves a batch that has nobody left to read it. */
export type BatchEmptied = { reviewerUid: string; batchLabel: string };

export type Added = { ok: true; batches: ReviewBatch[]; moved: BatchMove[]; emptied: BatchEmptied[] } | { ok: false; error: string };

/**
 * The applicants a batch with these reviewers can really be read by: an
 * applicant is left out only when the batch's one reader is themselves, since
 * nobody reads their own application. The count of those left out is for the
 * sentence, never a name.
 */
export function readableBy(applicantUids: readonly string[], reviewerUids: readonly string[]): { kept: string[]; leftOut: number } {
  const kept = applicantUids.filter((uid) => reviewerUids.some((reviewer) => reviewer !== uid));
  return { kept, leftOut: applicantUids.length - kept.length };
}

/**
 * A new batch for these applicants and reviewers. They leave every other
 * batch (an application sits in one batch, and a reviewer reads one), and
 * `moved` says how many applications left which batch, so the screen can say
 * it before it is done and the sentence after.
 */
export function addBatch(
  batches: readonly ReviewBatch[],
  make: { label: string; reviewerUids: readonly string[]; applicantUids: readonly string[] },
): Added {
  if (batches.length >= INTAKE_LIMITS.maxBatches) return { ok: false, error: TOO_MANY_BATCHES };
  if (make.applicantUids.length > INTAKE_LIMITS.maxBatchApplicants) {
    return { ok: false, error: `A batch takes at most ${INTAKE_LIMITS.maxBatchApplicants} applications.` };
  }
  let at = batches.length + 1;
  while (batches.some((batch) => batch.id === `batch-${at}`)) at += 1;
  const movedApplicants = new Set(make.applicantUids);
  const movedReviewers = new Set(make.reviewerUids);
  const moved: BatchMove[] = [];
  const emptied: BatchEmptied[] = [];
  const kept = batches.map((batch) => {
    const applicantUids = batch.applicantUids.filter((uid) => !movedApplicants.has(uid));
    if (applicantUids.length < batch.applicantUids.length) moved.push({ label: batch.label, count: batch.applicantUids.length - applicantUids.length });
    const reviewerUids = batch.reviewerUids.filter((uid) => !movedReviewers.has(uid));
    // A batch that had readers and will have none: said before it is done.
    if (batch.reviewerUids.length > 0 && reviewerUids.length === 0) {
      for (const reviewerUid of batch.reviewerUids) emptied.push({ reviewerUid, batchLabel: batch.label });
    }
    return { ...batch, reviewerUids, applicantUids };
  });
  return {
    ok: true,
    moved,
    emptied,
    batches: [...kept, { id: `batch-${at}`, label: make.label, reviewerUids: [...make.reviewerUids], applicantUids: [...make.applicantUids] }],
  };
}

/** Move one reviewer to a batch, or to none. A reviewer reads one batch. */
export function reassign(batches: readonly ReviewBatch[], reviewerUid: string, batchId: string | null): ReviewBatch[] | null {
  if (batchId !== null && !batches.some((batch) => batch.id === batchId)) return null;
  return batches.map((batch) => {
    const without = batch.reviewerUids.filter((uid) => uid !== reviewerUid);
    return { ...batch, reviewerUids: batch.id === batchId ? [...without, reviewerUid] : without, applicantUids: [...batch.applicantUids] };
  });
}

/** Every batch without the people who are no longer named on the intake. */
export function withoutReviewers(batches: readonly ReviewBatch[], gone: ReadonlySet<string>): ReviewBatch[] {
  return batches.map((batch) => ({
    ...batch,
    reviewerUids: batch.reviewerUids.filter((uid) => !gone.has(uid)),
    applicantUids: [...batch.applicantUids],
  }));
}
