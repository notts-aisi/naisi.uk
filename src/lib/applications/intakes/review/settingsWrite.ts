import "server-only";
import { FieldValue, type DocumentData, type Firestore } from "firebase-admin/firestore";
import { readKeptBack } from "../apply/normalise";
import type { SessionUser } from "@/lib/firebase/session";
import { isId, own } from "../../keys";
import { isApplicationForm, isPerCourseTerm } from "../../normalise";
import { formRef } from "../../repo";
import { cannotBeNamed, ensureReviewerFlags, everyoneNamedOn, syncReviewerFlags } from "../../roles";
import { canManageReviewers, withoutOwnApplication } from "../access";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "../collections";
import { INTAKE_LIMITS } from "../model";
import { normaliseIntakeSettings, normalisePerCourseTerm } from "../normalise";
import { termRefusesWrites } from "../writable";
import { addBatch, dealTheRest, readableBy, reassign, splitEvenly, withoutReviewers, type BatchEmptied, type BatchMove } from "./batches";
import {
  addedToBatchesSentence,
  ALL_IN_BATCHES,
  BATCH_LABEL_NEEDED,
  couldNotPlaceSentence,
  BATCH_NEEDS_PEOPLE,
  BATCH_NEEDS_REVIEWERS,
  NOT_A_REVIEWER,
  NOTHING_TO_SPLIT,
  NOT_FOUND_ERROR,
  NO_REVIEWERS_TO_SPLIT,
  NO_SUCH_BATCH,
  REVIEWERS_FULL,
} from "./model";
import type { ReviewerChange, SettingsChange } from "./parse";
import type { Done, Refusal } from "./store";
import { accessOfIntake } from "./world";

/**
 * WHO REVIEWS WHAT: the intake's reviewers, and how its applications are
 * shared between them. Two writers, each ONE transaction that reads the term
 * and the intake's settings first and asks inside it who may
 * (`canManageReviewers`: an admin, or this intake's lead), whether the term
 * takes writes, and whether each person it names may be named at all (an
 * admin or SU-recognised committee, against their live user document:
 * `cannotBeNamed`, the check `setProgrammeRoles` makes for a combined form).
 *
 * A caller who may not is told "Not found", whatever the reason. Nobody is
 * emailed. Nothing of an applicant's own is written.
 *
 * THE BATCHES FAIL CLOSED WITH THE REVIEWERS: taking somebody off the intake
 * takes them out of every batch in the same write.
 */

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });

/**
 * What a settings document is made with when a change finds none. It names NO
 * review mode: one nobody has chosen reads as unreadable, so reviewers read
 * nothing until a decider picks one (or splits, which picks batches).
 */
const DEFAULT_SETTINGS = {
  reviewsNeeded: 1,
  batches: [],
  emailTests: {},
  outcomeWording: {},
  questionsLockedAt: null,
};

/**
 * Reviewers, ONE change at a time: one person added or one taken off, applied
 * to the list THIS transaction reads, so a screen that is out of date can
 * never write back a list somebody else has since changed. Adding somebody
 * already named, or removing somebody not named, is "ok" and changes nothing.
 * The term's own entry and its union follow.
 */
export async function setIntakeReviewers(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  change: ReviewerChange,
): Promise<Done<{ added: string[]; removed: string[]; named: string[] }> | Refusal> {
  if (!isId(termId) || !isIdPart(intakeId)) return refuse(404, NOT_FOUND_ERROR);
  const adding = "add" in change ? change.add : null;
  const removing = "remove" in change ? change.remove : null;
  const person = adding ?? removing;
  if (person === null || !isIdPart(person)) return refuse(400, NOT_A_REVIEWER);
  const termRef = formRef(db, termId);
  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));

  const outcome = await db.runTransaction(async (tx): Promise<Done<{ added: string[]; removed: string[]; named: string[] }> | Refusal> => {
    const termSnap = await tx.get(termRef);
    if (!termSnap.exists) return refuse(404, NOT_FOUND_ERROR);
    const stored = termSnap.data();
    if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return refuse(404, NOT_FOUND_ERROR);
    const term = normalisePerCourseTerm(termSnap.id, stored);
    const entry = own(term.programmes, intakeId);
    if (!entry) return refuse(404, NOT_FOUND_ERROR);
    const settingsSnap = await tx.get(settingsRef);
    // WHO MAY, from the term this transaction read. Asked before whether the
    // term takes writes, so a stranger is never told what state a term is in.
    if (!canManageReviewers(actor, accessOfIntake(termId, intakeId, entry))) return refuse(404, NOT_FOUND_ERROR);
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    // The list THIS transaction read, with the one change applied to it.
    const current = entry.reviewerUids;
    const reviewers = adding !== null ? (current.includes(adding) ? [...current] : [...current, adding]) : current.filter((uid) => uid !== removing);
    if (reviewers.length > INTAKE_LIMITS.maxBatchReviewers) return refuse(400, REVIEWERS_FULL);
    // WHO MAY BE NAMED, against their live documents: EVERYBODY the list
    // keeps, as `setProgrammeRoles` checks them. Somebody who has lost
    // standing is taken off by removing them, which keeps nobody to check.
    if (reviewers.length > 0) {
      const unnameable = cannotBeNamed(await tx.getAll(...reviewers.map((uid) => db.collection("users").doc(uid))));
      if (unnameable) return refuse(400, unnameable.error);
    }
    const finalDecider = term.round.finalDeciderUid ? [term.round.finalDeciderUid] : [];
    if (reviewers.length === current.length && reviewers.every((uid) => current.includes(uid))) {
      // Nothing changes, but everybody named still has their flag checked: a retry after a failed flag write mends it.
      return { ok: true, value: { added: [], removed: [], named: [...new Set([...everyoneNamedOn(term), ...finalDecider])] } };
    }
    const namedBefore = new Set([...term.round.reviewerUids, ...everyoneNamedOn(term), ...finalDecider]);
    const union = everyoneNamedOn({
      programmeIds: term.programmeIds,
      programmes: { ...term.programmes, [intakeId]: { ...entry, reviewerUids: reviewers } },
    });
    const namedAfter = new Set([...union, ...finalDecider]);
    tx.update(termRef, {
      [`programmes.${intakeId}.reviewerUids`]: reviewers,
      reviewerUids: union,
      updatedAt: FieldValue.serverTimestamp(),
    });
    const gone = new Set(entry.reviewerUids.filter((uid) => !reviewers.includes(uid)));
    if (settingsSnap.exists && gone.size > 0) {
      const settings = normaliseIntakeSettings(settingsSnap.id, settingsSnap.data());
      tx.update(settingsRef, { batches: withoutReviewers(settings.batches, gone), updatedAt: FieldValue.serverTimestamp() });
    }
    return {
      ok: true,
      value: {
        added: [...namedAfter].filter((uid) => !namedBefore.has(uid)),
        removed: [...namedBefore].filter((uid) => !namedAfter.has(uid)),
        named: [...namedAfter],
      },
    };
  });
  if (!outcome.ok) return outcome;
  await syncReviewerFlags(db, termId, outcome.value.added, outcome.value.removed);
  await ensureReviewerFlags(db, outcome.value.named);
  return outcome;
}

/** What "Make a batch from the filter" would do, said before it is done. */
export type BatchPreview = { picked: number; leftOut: number; moving: BatchMove[]; leaving: BatchEmptied[] };

export type Changed = { sentence: string | null; preview: BatchPreview | null };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const OWN_LEFT_OUT = "Your own application is left out; another admin or lead has to place it.";

const leftOutSentence = (n: number) =>
  `${plural(n, "application was", "applications were")} left out because ${n === 1 ? "it is" : "they are"} a reviewer’s own.`;

const movedSentence = (moved: readonly BatchMove[]) =>
  moved.map((each) => `${plural(each.count, "application", "applications")} moved out of ${each.label}.`).join(" ");

/**
 * The mode, the number of reviews wanted, and the batches. `applicantUids` is
 * what the caller read before the transaction (sent applications, oldest
 * first, the caller's own among them when it matched); the transaction takes
 * the caller's own out, says so, and asks again that each is sent.
 *
 * A batch from a filter may be asked about first (`dryRun`): it answers what
 * it would do, including how many applications would move out of other
 * batches, and writes nothing.
 */
export async function changeReviewSettings(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  change: SettingsChange,
  applicantUids: readonly string[],
): Promise<Done<Changed> | Refusal> {
  if (!isId(termId) || !isIdPart(intakeId)) return refuse(404, NOT_FOUND_ERROR);
  const termRef = formRef(db, termId);
  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
  const asked = applicantUids.filter(isIdPart).slice(0, 5_000);
  const wanted = withoutOwnApplication(actor, asked);
  const ownLeft = wanted.length < asked.length;

  return db.runTransaction(async (tx): Promise<Done<Changed> | Refusal> => {
    const termSnap = await tx.get(termRef);
    if (!termSnap.exists) return refuse(404, NOT_FOUND_ERROR);
    const stored = termSnap.data();
    if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return refuse(404, NOT_FOUND_ERROR);
    const term = normalisePerCourseTerm(termSnap.id, stored);
    const entry = own(term.programmes, intakeId);
    if (!entry) return refuse(404, NOT_FOUND_ERROR);
    const settingsSnap = await tx.get(settingsRef);
    // Who may is asked before whether the term takes writes: a stranger is never told what state a term is in.
    if (!canManageReviewers(actor, accessOfIntake(termId, intakeId, entry))) return refuse(404, NOT_FOUND_ERROR);
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    const settings = normaliseIntakeSettings(settingsRef.id, settingsSnap.exists ? settingsSnap.data() : {});

    const patch: DocumentData = {};
    let sentence: string | null = null;
    let preview: BatchPreview | null = null;

    if (change.kind === "mode") patch.reviewMode = change.reviewMode;
    else if (change.kind === "needed") patch.reviewsNeeded = change.reviewsNeeded;
    else {
      // The three that move people: the reviewers named must still clear the bar, now.
      const reviewers = change.kind === "reassign" ? [change.reviewerUid] : change.kind === "from-filter" ? change.reviewerUids : [...entry.reviewerUids];
      if (reviewers.some((uid) => !entry.reviewerUids.includes(uid))) return refuse(400, NOT_A_REVIEWER);
      if (reviewers.length > 0) {
        const unnameable = cannotBeNamed(await tx.getAll(...reviewers.map((uid) => db.collection("users").doc(uid))));
        if (unnameable) return refuse(400, unnameable.error);
      }
      if (change.kind === "reassign") {
        const moved = reassign(settings.batches, change.reviewerUid, change.batchId);
        if (!moved) return refuse(404, NO_SUCH_BATCH);
        patch.batches = moved;
      } else {
        // Each applicant is read again here: it has to be a sent application.
        const apps = wanted.length === 0 ? [] : await tx.getAll(...wanted.map((uid) => db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid))));
        const sent = wanted.filter((_, at) => apps[at]?.exists && apps[at].data()?.stage === "sent" && apps[at].data()?.sentAt != null && readKeptBack(apps[at].data()?.keptBack) === null);
        if (change.kind === "split") {
          if (entry.reviewerUids.length === 0) return refuse(409, NO_REVIEWERS_TO_SPLIT);
          if (sent.length === 0) return refuse(409, NOTHING_TO_SPLIT);
          if (settings.batches.length > 0) {
            // Batches exist: nothing already in one moves. Only what is in none is dealt, into the ones there are.
            const rest = dealTheRest(settings.batches, sent);
            if (!rest.ok) return refuse(409, rest.error);
            if (rest.added === 0) return refuse(409, rest.unplaced > 0 ? couldNotPlaceSentence(rest.unplaced) : ALL_IN_BATCHES);
            patch.batches = rest.batches;
            patch.reviewMode = "batches";
            const said = rest.unplaced > 0 ? `${addedToBatchesSentence(rest.added)} ${couldNotPlaceSentence(rest.unplaced)}` : addedToBatchesSentence(rest.added);
            sentence = ownLeft ? `${said} ${OWN_LEFT_OUT}` : said;
          } else {
            const split = splitEvenly({ reviewerUids: entry.reviewerUids, applicantUids: sent, reviewsNeeded: settings.reviewsNeeded });
            if (!split.ok) return refuse(409, split.error);
            patch.batches = split.batches;
            patch.reviewMode = "batches";
            sentence = ownLeft ? `${split.sentence} ${OWN_LEFT_OUT}` : split.sentence;
          }
        } else {
          if (!change.label) return refuse(400, BATCH_LABEL_NEEDED);
          if (change.reviewerUids.length === 0) return refuse(400, BATCH_NEEDS_REVIEWERS);
          const { kept, leftOut } = readableBy(sent, change.reviewerUids);
          if (kept.length === 0) return refuse(409, BATCH_NEEDS_PEOPLE);
          const added = addBatch(settings.batches, { label: change.label, reviewerUids: change.reviewerUids, applicantUids: kept });
          if (!added.ok) return refuse(409, added.error);
          preview = { picked: kept.length, leftOut, moving: added.moved, leaving: added.emptied };
          if (change.dryRun) return { ok: true, value: { sentence: null, preview } };
          patch.batches = added.batches;
          sentence = [
            `${plural(kept.length, "application is", "applications are")} now in ${change.label}.`,
            movedSentence(added.moved),
            leftOut > 0 ? leftOutSentence(leftOut) : "",
            ownLeft ? OWN_LEFT_OUT : "",
          ]
            .filter(Boolean)
            .join(" ");
        }
      }
    }

    if (settingsSnap.exists) tx.update(settingsRef, { ...patch, updatedAt: FieldValue.serverTimestamp() });
    else {
      tx.create(settingsRef, {
        termId,
        intakeId,
        timeline: { phases: [], weeks: [] },
        ...DEFAULT_SETTINGS,
        ...patch,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    return { ok: true, value: { sentence, preview } };
  });
}
