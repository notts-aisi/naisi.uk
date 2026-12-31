import "server-only";
import { FieldValue, type Firestore, type Query } from "firebase-admin/firestore";
import {
  INTAKE_APPLICATIONS_COLLECTION,
  parseIntakeApplicationId,
  INTAKE_SETTINGS_COLLECTION,
  TERM_RANKINGS_COLLECTION,
  intakeSettingsId,
  isIdPart,
  storedApplicationWasSent,
} from "@/lib/applications/intakes/collections";
import {
  INTAKE_DECISIONS_COLLECTION,
  INTAKE_REVIEWS_COLLECTION,
  INTAKE_STAGE_EMAILS_COLLECTION,
} from "@/lib/applications/intakes/staffCollections";
import { storedResultSaysSent } from "@/lib/applications/intakes/apply/outcome";
import { isId } from "@/lib/applications/keys";
import { QUESTION_SETS_SUBCOLLECTION } from "@/lib/applications/model";
import { isPerCourseTerm } from "@/lib/applications/normalise";
import { DECISIONS_COLLECTION } from "@/lib/applications/staffRepo";
import { APPLICATIONS_COLLECTION } from "@/lib/firestore/admissionApplications";
import { ASSESSMENTS_COLLECTION } from "@/lib/firestore/admissionAssessments";
import {
  ROUNDS_COLLECTION,
  type AdmissionRoundDoc,
} from "@/lib/firestore/admissionRounds";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { DATA_EXPORTS_COLLECTION } from "@/lib/firestore/dataExports";
import {
  DESTROY_AUDITS_COLLECTION,
  accumulateDestroyAudit,
  claimDestroyAuditPass,
  completeDestroyAudit,
  openDestroyAudit,
  readDestroyAuditTotals,
  readInterruptedDestroyAudit,
  releaseDestroyAuditPass,
} from "@/lib/firestore/destroyAudit";
import { STAGES_SUBCOLLECTION } from "./roundRoutes";
import { writeRecordsForRound } from "./memberRecordSync";

/**
 * DESTROY an admission round: the irreversible end of an intake.
 *
 * A round can be CANCELLED, and cancelling is the everyday way to call one
 * off. It is a status, it keeps every application and every review readable
 * as history, and it is what an intake that did not happen should get.
 * Destroy is for the other cases: a round created by mistake, a test round on
 * dev, and data somebody has decided must not be retained. It removes the
 * round, its stages, every application on it with the access-requirements row
 * beside it, and every review written about those applications.
 *
 * A round that is an APPLICATION FORM (`src/lib/applications/`) keeps three
 * more kinds of document, and they go by the same rule: its question sets,
 * the decision document kept beside each application (each lead's decision,
 * the outcome picked for a pooled applicant, an admin's exception), and the
 * log lines written about those decisions. A decision is a judgement about a
 * named applicant, so it is destroyed with the application it is about and
 * never left behind. What decision day PUBLISHED lives on the application
 * itself, and that is what the member record below copies before anything is
 * removed.
 *
 * A round that is a TERM WHOSE COURSES EACH TAKE THEIR OWN APPLICATIONS
 * (`formVersion: 3`, `src/lib/applications/intakes/`) keeps its intakes'
 * documents in collections of their own, found by the `termId` each carries
 * (`intakes/collections.ts`), and they go by the same rules: every review and
 * decision about an application, every application with the decision at its
 * id in the same batch, the emails sent to a stage, every person's ranking of
 * the term's courses, and each intake's side document in `intakeSettings`.
 * What is a PERSON'S rather than the term's stays: their saved answers and
 * their week (`savedAnswers`, `availability`, one each, not per term), and a
 * course's testimonials, which are the course's. Such a term is held by its
 * intakes rather than its status, which stays "draft" on one: see
 * {@link perCourseTermBlockers}.
 *
 * This module is the engine. The routes own WHO and WHETHER (admin only, a
 * byte-equal typed confirmation, the refusal sentences); everything below
 * owns WHAT and IN WHAT ORDER, and it is written to the shape
 * `courseDeletion.ts` established for course runs, because a second dialect
 * of "how a destroy behaves" would be a second set of crash properties for
 * anybody to reason about. Same audit-row-first rule, same budgeted
 * delete-as-you-read pages, same resume-by-repeating-the-call contract, same
 * drained-guard throw.
 *
 * ## THE MEMBER RECORD IS WRITTEN FIRST, AND A FAILURE THERE REFUSES
 *
 * The rule this whole feature was built around: a destroy never deletes what
 * the committee wants to remember about a PERSON. Before a single document is
 * deleted, `writeRecordsForRound` makes sure each applicant has a record at
 * `memberRecords/{uid}/applications/{roundId}`: when they applied, what for,
 * the outcome, the score summary and the reviewers' notes as plain text. If
 * any one of those writes fails the cascade REFUSES and nothing is deleted
 * (`MemberRecordWriteError` → 409), because the alternative is a destroy that
 * quietly forgets one person.
 *
 * It writes the entries that are MISSING and leaves the ones that are already
 * there untouched. That is not an optimisation: rewriting a settled entry
 * would rebuild its reviewer notes from the reviews that survive today, and a
 * reviewer who has since deleted their account has had their reviews deleted
 * with it, so the rewrite would drop an assessment the settle had safely
 * preserved. `memberRecordSync.ts` argues that at length; the important
 * consequence here is that a destroy of a settled round normally writes
 * nothing and that is the healthy case, not a sweep that failed to run.
 *
 * It runs once per destroy rather than once per pass. The audit row carries
 * `recordsWrittenAt` as proof that the sweep finished, and a resume that
 * finds it skips the sweep: every application on the round is recorded before
 * anything is deleted, so the applications a resume still finds are a subset
 * of ones already recorded. A pass that died part-way through the sweep never
 * stamps it, so the resume runs it again.
 *
 * ## THE ROUND IS MARKED BEFORE THE FIRST DELETE
 *
 * Once the records are safe and before anything is removed, the round document
 * gets `destroying: true` and the audit id. A destroy runs in pages, so a big
 * round can be half gone between passes, and without the marker that half-gone
 * round is indistinguishable from a live closed one: the status route would
 * take `closed -> open` on it, `roundReadiness` would pass (the stages drain
 * last, so they are still there), and real applicants would file applications
 * into a round whose next resume deletes them. The status route refuses every
 * transition on a marked round, and the marker goes when the round document
 * does.
 *
 * ## What is NOT touched
 *
 * - `courseRuns` and the seat rows on them. A round feeds runs; the runs
 *   outlive it, and a member sitting on a cohort keeps their place when the
 *   intake that put them there is destroyed. The run destroy is the other
 *   direction of that relationship and it releases seats rather than deleting
 *   applications, for the mirror-image reason. An intake's run is the same:
 *   it was made for the intake as a programme's new run is made, and it is
 *   left exactly as a combined form's programmes leave theirs, draft or not,
 *   so no run that holds anybody is ever removed here. A draft run nobody is
 *   on is the run destroy's to remove.
 * - `emailSends`. The append-only delivery log is evidence about messages
 *   that reached people's inboxes and outlives the round they mention. It is
 *   COUNTED on the manifest and never deleted.
 * - `dataExports`. The append-only record of which spreadsheets were taken
 *   off the platform and by whom. Counted, never deleted, same reasoning.
 * - `memberRecords`. The point of the exercise.
 * - `schedulerMarkers`. The two families that name a round
 *   (`remind__{roundId}__…` and `stagerel__{roundId}__…`) are dedupe rows with
 *   no member content, and a round id is a slug with a RANDOM SUFFIX, so a
 *   marker left behind can never suppress a send on a LATER round the way a
 *   group-keyed marker can (which is why the run cascade does drain those).
 *   That argument is the whole reason they are left; expiry is not part of
 *   it. Only a SETTLED marker is given an `expiresAt` at all
 *   (`schedulerMarkers.ts`), so a marker left claimed but unsettled by a
 *   round that has gone may sit there for good. Harmless, by the
 *   random-suffix argument, and cheaper than a manifest line the dialog
 *   would have to explain.
 * - `courseAudit` rows keyed to a RUN. The decide route writes a line naming
 *   the appointee when somebody is made a facilitator out of a round, and
 *   that line survives. It is keyed to the run rather than the round, it is
 *   the run's operational history rather than the intake's, and the run
 *   outlives the round for the same reason the seats do. It is
 *   applicant-identifying text, so it is named here rather than left to be
 *   discovered; it is not on the manifest because the manifest's retained
 *   lines are the two append-only logs the round itself wrote.
 *
 *   The rows keyed to THIS ROUND are the other case and they DO go: an
 *   application form's routes log each decision under the form's own id
 *   (`roundId`, see `courseAudit.ts`), those lines describe applications this
 *   cascade is deleting, and a log line saying what was decided about a named
 *   applicant is the decision in sentence form. The run cascade drains the
 *   rows keyed to its run on exactly that reasoning.
 *
 * ## No email
 *
 * Nothing here sends anything. Applicants are not told a round was destroyed:
 * there is no honest message to send them, and telling somebody their
 * application has been deleted is a conversation a person should have, not a
 * template.
 */

// ---------------------------------------------------------------------------
// Tuning
// ---------------------------------------------------------------------------

/**
 * Rows per page for every drain that deletes one document per row.
 * Applications page smaller (below) because each one commits up to four.
 */
const DESTROY_PAGE_SIZE = 250;

/**
 * Applications per page. Each row commits its own delete AND the deletes of
 * the three documents that share its id, in the same batch: its
 * `admissionApplicationPrivate` twin, the decision document an application
 * form keeps beside it, and the assessment Claude and Pangram left there.
 * Four writes a row against Firestore's 500-write cap, so 125 rows is 500 at
 * the very most. That is the `accountDeletion.ts` arithmetic, restated here
 * because the reason is the pairing rather than the collection.
 */
const APPLICATION_PAGE_SIZE = 125;

/**
 * Documents one invocation may delete before returning `complete: false`.
 * A round is a few hundred rows at the very most, so this is sized to finish
 * an ordinary destroy in one call while keeping a pathological one off a
 * request that Cloud Run will kill at sixty seconds.
 */
const DESTROY_DOC_BUDGET = 500;

/**
 * Full-pass ceiling for the drain loop. Pass one does the work and pass two
 * is the empty verify pass; more than a handful means rows are being created
 * as fast as they are deleted, and the honest answer is a throw rather than a
 * busy loop (the `courseDeletion.ts` drained-guard, same reasoning).
 */
const MAX_PASSES = 5;

/** The audit kind this engine writes. Shared vocabulary; see destroyAudit.ts. */
const AUDIT_KIND = "admission-round" as const;

/** `admissionReviews`, as a literal. See the note in memberRecordSync.ts. */
const REVIEWS_COLLECTION = "admissionReviews";

/** `admissionApplicationPrivate`, addressed only, never queried. */
const APPLICATION_PRIVATE_COLLECTION = "admissionApplicationPrivate";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Everything a round destroy touches, counted LIVE at request time. The keys
 * are the shared count vocabulary and the manifest renders them in that
 * language, so two of them are worth reading twice:
 *
 * `memberRecordEntriesWritten` is NOT a deletion. It is the number of member
 * records this destroy guarantees before it removes anything, which is the
 * number of applications, because every application owes one. The destroy
 * writes the ones that are missing and leaves the ones already on file alone,
 * so the WRITES it actually makes can be fewer (usually zero, on a round that
 * settled); this number is the promise, not the write count, and the dialog
 * must present it as what survives rather than as what dies.
 *
 * `reviewerFlagsCleared` is not a deletion either: it is a boolean set to
 * false on some people's own user documents, which changes what their sidebar
 * offers and removes nothing.
 *
 * `emailSendRows` and `dataExportRows` are COUNTED AND KEPT. The dialog must
 * present both as history that outlives the round, never as part of what
 * dies.
 */
export type RoundDestroyCounts = {
  applications: number;
  /** The access-requirements rows, addressed by their application's id. */
  applicationPrivateRows: number;
  reviews: number;
  /**
   * Decision documents: what each lead decided about an application, the
   * outcome picked for a pooled applicant, and an admin's exception. One per
   * application at most, and only on a round that is an application form.
   */
  decisions: number;
  /**
   * What Claude and Pangram made of an application, at the application's id.
   * One per application at most. Deleted with the application it is about.
   */
  assessments: number;
  stages: number;
  /** The question sets of an application form. None on any other round. */
  questionSets: number;
  /** The log lines written about this round's decisions. See the module comment. */
  auditRows: number;
  /** Records guaranteed before anything is deleted. Not a deletion. */
  memberRecordEntriesWritten: number;
  /** People who lose the Admissions nav flag because nothing else names them. */
  reviewerFlagsCleared: number;
  /** Retained: the append-only delivery log. */
  emailSendRows: number;
  /** Retained: the append-only record of what was downloaded. */
  dataExportRows: number;
} & Partial<PerCourseTermCounts>;

/**
 * What a per-course term's own collections hold for it, counted the way the
 * cascade removes them. Present on a per-course term's counts only, so the
 * counts of every other round are exactly what they were.
 */
export type PerCourseTermCounts = {
  /** Applications to the term's intakes, sent or not. */
  intakeApplications: number;
  /** Decisions on them: by the term each names, and at each application's id, once each. */
  intakeDecisions: number;
  /** Reviews written about them. */
  intakeReviews: number;
  /** Emails sent to everybody at a stage of an intake. */
  intakeStageEmails: number;
  /** People's orders of preference for the term's courses. */
  termRankings: number;
  /** The intakes' side documents. */
  intakeSettings: number;
};

export type DestroyActor = {
  actorUid: string;
  /** Display name, never an email: the audit row is PII-light on purpose. */
  actorName: string;
};

export type RoundDestroyResult = {
  auditId: string;
  /**
   * The audit row's ACCUMULATED totals for this destroy, not this pass's, and
   * DELETIONS ONLY.
   *
   * Nothing that is not a deletion goes in here, and the reason is the receipt:
   * the dialog prints every key of this map under the sentence "and the records
   * listed below no longer exist". A destroy that ended by telling the admin
   * "member record entries written: 2" among the things that no longer exist
   * would be denying the one promise that makes it allowable. The audit row's
   * `deleted` map is the same map and carries the same rule; the writes that
   * are not deletions live in `writes`.
   */
  deleted: Record<string, number>;
  /**
   * The writes this destroy made that removed no rows: member records written,
   * records already on file it left alone, and reviewer nav flags cleared.
   * Accumulated on the audit row as its own top-level fields, never under
   * `deleted`, and reported separately so no surface can render them as losses.
   */
  writes: Record<string, number>;
  /** False = the page budget ran out; repeat the SAME call to resume. */
  complete: boolean;
  /** True when this call resumed a destroy an earlier one had begun. */
  resumed: boolean;
};

/**
 * Thrown when a destroy is refused outright. The routes map it to 409 with
 * the sentences intact. Only a FRESH destroy is ever blocked: a resume must
 * not re-evaluate blockers, because the decision has been made and half the
 * data is already gone, so re-blocking would wedge an interrupted cascade for
 * good.
 */
export class RoundDestroyBlockedError extends Error {
  readonly blockers: string[];
  constructor(blockers: string[]) {
    super(blockers[0] ?? "This destroy is blocked.");
    this.name = "RoundDestroyBlockedError";
    this.blockers = blockers;
  }
}

/**
 * Thrown when the member records could not all be written. The cascade throws
 * this BEFORE it deletes anything, and the route turns it into a 409 that
 * names the people whose record failed, because the whole reason a destroy is
 * allowed to remove an intake is that the committee keeps the part of it that
 * is about a person.
 */
export class MemberRecordWriteError extends Error {
  /** Named, not just addressed: a list of uids is not an answer to an admin. */
  readonly failed: { uid: string; name: string; message: string }[];
  constructor(failed: { uid: string; name: string; message: string }[]) {
    super(
      `Nothing was deleted: the member record could not be written for ${failed.length} ${failed.length === 1 ? "applicant" : "applicants"}. A destroy never removes what the committee keeps about a person, so it refuses until every record is safely written.`,
    );
    this.name = "MemberRecordWriteError";
    this.failed = failed;
  }
}

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

type Budget = { remaining: number };

type DrainResult = { deleted: number; drained: boolean };

async function countAgg(query: Query): Promise<number> {
  return (await query.count().get()).data().count;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Drain one collection query with delete-as-you-read pagination. There is no
 * cursor to persist: deleting the page makes the next query's first page the
 * next unprocessed page, which is the property the whole resume contract
 * rides on.
 *
 * The repeated-first-id guard THROWS rather than stopping quietly. A delete
 * that is not taking effect would otherwise loop while the audit row inflated
 * over rows that are still there, and a destroy reporting a clean sweep over
 * surviving applications is the one outcome worse than a visible failure.
 */
async function drainQuery(
  db: Firestore,
  label: string,
  buildQuery: () => Query,
  budget: Budget,
  pageSize = DESTROY_PAGE_SIZE,
): Promise<DrainResult> {
  let deleted = 0;
  let prevFirstId: string | null = null;
  while (budget.remaining > 0) {
    const limit = Math.min(pageSize, budget.remaining);
    const snap = await buildQuery().limit(limit).get();
    if (snap.empty) return { deleted, drained: true };

    const firstId = snap.docs[0].id;
    if (firstId === prevFirstId) {
      throw new Error(
        `admissionsDestroy: ${label} page did not shrink after a committed delete, ` +
          "aborting rather than looping (a silent stop would report progress over rows that are still there)",
      );
    }
    prevFirstId = firstId;

    const batch = db.batch();
    for (const doc of snap.docs) batch.delete(doc.ref);
    await batch.commit();
    deleted += snap.size;
    budget.remaining -= snap.size;

    if (snap.size < limit) return { deleted, drained: true };
  }
  return { deleted, drained: false };
}

/**
 * Drain the round's applications AND their access-requirements rows, one page
 * at a time, both halves in ONE batch.
 *
 * This is the `accountDeletion.ts` pairing rule, and it is not tidiness.
 * `admissionApplicationPrivate` holds the answer to "is there anything we
 * should know about access requirements", which in practice is disability and
 * health information. The collection deliberately carries nothing but that
 * answer (no uid, no roundId), so no reader can join it by accident, and the
 * price of that design is that the ONLY handle back to a private row is the
 * application id it shares. Delete the applications first and those rows are
 * stranded for good in a collection nothing on the site can name.
 *
 * So they travel together: a failure leaves both, and the retry is the same
 * operation over the smaller remainder.
 *
 * The private rows are READ before the batch only so the count is honest:
 * `batch.delete` on a missing document succeeds silently, so counting refs
 * would report rows that never existed.
 *
 * The two counts are returned separately because the manifest names them
 * separately, and `extra` is where the private total lands: the drain
 * contract is one number per stage, and the private rows are charged no
 * budget of their own (there is at most one per application, so the
 * applications already bound them).
 *
 * ## The decision document rides in the same batch
 *
 * An application form keeps a decision document AT THE APPLICATION'S OWN ID.
 * The `decisions` stage before this one has already drained every one that
 * names this round, so normally there is nothing left here to find. This is
 * the half that does not depend on a field: whatever a decision document
 * says about itself, the one at an application's id is that applicant's, and
 * it cannot be left standing once the application it judged has gone. It is
 * read first and counted for the reason the private row is, and its total
 * lands in `extra.decisions`, beside what the stage drained.
 *
 * ## And the assessment
 *
 * What Claude and Pangram made of the application sits at its id too, and is
 * worth nothing without it. Taken by address in the same batch, counted the
 * same way, into `extra.assessments`.
 */
async function drainApplications(
  db: Firestore,
  roundId: string,
  budget: Budget,
  extra: Record<string, number>,
): Promise<DrainResult> {
  let deleted = 0;
  let prevFirstId: string | null = null;
  while (budget.remaining > 0) {
    const limit = Math.min(APPLICATION_PAGE_SIZE, budget.remaining);
    const snap = await db
      .collection(APPLICATIONS_COLLECTION)
      .where("roundId", "==", roundId)
      .limit(limit)
      .get();
    if (snap.empty) return { deleted, drained: true };

    const firstId = snap.docs[0].id;
    if (firstId === prevFirstId) {
      throw new Error(
        "admissionsDestroy: applications page did not shrink after a committed delete, " +
          "aborting rather than looping (a silent stop would report progress over rows that are still there)",
      );
    }
    prevFirstId = firstId;

    // One round trip for the three twins. `getAll` answers in the order it
    // was asked: the private rows, then the decisions, then the assessments.
    const twins = await db.getAll(
      ...snap.docs.map((doc) => db.collection(APPLICATION_PRIVATE_COLLECTION).doc(doc.id)),
      ...snap.docs.map((doc) => db.collection(DECISIONS_COLLECTION).doc(doc.id)),
      ...snap.docs.map((doc) => db.collection(ASSESSMENTS_COLLECTION).doc(doc.id)),
    );
    const livePrivate = twins.slice(0, snap.size).filter((doc) => doc.exists);
    const liveDecisions = twins.slice(snap.size, snap.size * 2).filter((doc) => doc.exists);
    const liveAssessments = twins.slice(snap.size * 2).filter((doc) => doc.exists);

    const batch = db.batch();
    for (const doc of livePrivate) batch.delete(doc.ref);
    for (const doc of liveDecisions) batch.delete(doc.ref);
    for (const doc of liveAssessments) batch.delete(doc.ref);
    for (const doc of snap.docs) batch.delete(doc.ref);
    await batch.commit();

    deleted += snap.size;
    budget.remaining -= snap.size;
    extra.applicationPrivateRows =
      (extra.applicationPrivateRows ?? 0) + livePrivate.length;
    extra.decisions = (extra.decisions ?? 0) + liveDecisions.length;
    extra.assessments = (extra.assessments ?? 0) + liveAssessments.length;

    if (snap.size < limit) return { deleted, drained: true };
  }
  return { deleted, drained: false };
}

// ---------------------------------------------------------------------------
// A per-course term's own collections
// ---------------------------------------------------------------------------

/**
 * What the cascade needs to know of a round that is a per-course term, read
 * off the STORED document as it is: every intake id it mentions (its order,
 * and its `programmes` map's own keys, so an entry the term's reader would
 * leave out is still found), and the name of each intake whose applications
 * are switched open. Null for any other round, and for one that is not
 * there.
 */
type PerCourseFacts = { intakeIds: string[]; openIntakes: string[] };

async function readPerCourseFacts(db: Firestore, roundId: string): Promise<PerCourseFacts | null> {
  const snap = await db.collection(ROUNDS_COLLECTION).doc(roundId).get();
  const data = snap.exists ? snap.data() : undefined;
  if (!isPerCourseTerm(data)) return null;
  const raw = (data ?? {}) as Record<string, unknown>;
  const programmes =
    raw.programmes && typeof raw.programmes === "object" && !Array.isArray(raw.programmes)
      ? (raw.programmes as Record<string, unknown>)
      : {};
  const order = Array.isArray(raw.programmeIds) ? raw.programmeIds : [];
  // A side document's id is built from the term's id, so an id that is not
  // one addresses none.
  const intakeIds = isId(roundId) ? [...new Set([...order, ...Object.keys(programmes)])].filter(isIdPart) : [];
  const openIntakes: string[] = [];
  for (const [id, entry] of Object.entries(programmes)) {
    if (!entry || typeof entry !== "object") continue;
    const intake = entry as Record<string, unknown>;
    if (intake.applications !== "open") continue;
    openIntakes.push(typeof intake.name === "string" && intake.name.trim() ? intake.name.trim() : id);
  }
  return { intakeIds, openIntakes };
}

/**
 * How many applications to the term have been sent, read by the `termId` each carries. An application whose `result`
 * is readable in any way counts as sent too (an invitation is a record with a result and no `sentAt`), so a term whose
 * only records are invitations is held to the same protocol as one with sent applications.
 */
async function countSentIntakeApplications(db: Firestore, termId: string): Promise<number> {
  const snap = await db
    .collection(INTAKE_APPLICATIONS_COLLECTION)
    .where("termId", "==", termId)
    .select("sentAt", "stage", "result")
    .get();
  return snap.docs.filter((doc) => storedApplicationWasSent(doc.data()) || storedResultSaysSent((doc.data() ?? {}).result)).length;
}

/**
 * The applications to a per-course term's intakes AND the decision at each
 * one's id, a page at a time, both in ONE batch: the rule
 * `drainApplications` keeps for a combined form, for the same reason. A
 * decision is a judgement about a named applicant and never outlives the
 * application it is about (`tests/application-decision-lifetime.test.mjs`).
 * The decisions that name the term have gone in the stage before this one;
 * this is the half that does not depend on a field. Read first, so the count
 * is of documents that were there, into `extra` under the decisions' key.
 */
async function drainIntakeApplications(
  db: Firestore,
  termId: string,
  budget: Budget,
  extra: Record<string, number>,
): Promise<DrainResult> {
  let deleted = 0;
  let prevFirstId: string | null = null;
  while (budget.remaining > 0) {
    const limit = Math.min(APPLICATION_PAGE_SIZE, budget.remaining);
    const snap = await db
      .collection(INTAKE_APPLICATIONS_COLLECTION)
      .where("termId", "==", termId)
      .limit(limit)
      .get();
    if (snap.empty) return { deleted, drained: true };

    const firstId = snap.docs[0].id;
    if (firstId === prevFirstId) {
      throw new Error(
        "admissionsDestroy: intake applications page did not shrink after a committed delete, " +
          "aborting rather than looping (a silent stop would report progress over rows that are still there)",
      );
    }
    prevFirstId = firstId;

    const liveDecisions = (
      await db.getAll(...snap.docs.map((doc) => db.collection(INTAKE_DECISIONS_COLLECTION).doc(doc.id)))
    ).filter((doc) => doc.exists);

    // The access-requirements answer of a per-course term is one row for a person and a term
    // (`admissionApplicationPrivate/{termId}__{uid}`), found only through their applications, so it
    // goes in the batch that deletes them. Read first, so the count is of rows that were there.
    const privateIds = new Set<string>();
    for (const doc of snap.docs) {
      const key = parseIntakeApplicationId(doc.id);
      if (key && key.termId === termId) privateIds.add(`${key.termId}__${key.uid}`);
    }
    const livePrivate = (
      await db.getAll(...[...privateIds].map((id) => db.collection(APPLICATION_PRIVATE_COLLECTION).doc(id)))
    ).filter((doc) => doc.exists);

    const batch = db.batch();
    for (const doc of liveDecisions) batch.delete(doc.ref);
    for (const doc of livePrivate) batch.delete(doc.ref);
    for (const doc of snap.docs) batch.delete(doc.ref);
    await batch.commit();
    extra.applicationPrivateRows = (extra.applicationPrivateRows ?? 0) + livePrivate.length;

    deleted += snap.size;
    budget.remaining -= snap.size;
    // Beside what the decisions stage drained, under the same key.
    extra[INTAKE_DECISIONS_COLLECTION] = (extra[INTAKE_DECISIONS_COLLECTION] ?? 0) + liveDecisions.length;

    if (snap.size < limit) return { deleted, drained: true };
  }
  return { deleted, drained: false };
}

/**
 * Each intake's side document: every one that names the term, and then each
 * one at the id an intake the term mentions would have, whatever it says
 * about itself.
 */
async function drainIntakeSettings(
  db: Firestore,
  termId: string,
  intakeIds: readonly string[],
  budget: Budget,
): Promise<DrainResult> {
  const named = await drainQuery(
    db,
    INTAKE_SETTINGS_COLLECTION,
    () => db.collection(INTAKE_SETTINGS_COLLECTION).where("termId", "==", termId),
    budget,
  );
  if (!named.drained || intakeIds.length === 0) return named;
  const live = (
    await db.getAll(
      ...intakeIds.map((intakeId) => db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId))),
    )
  ).filter((doc) => doc.exists);
  if (live.length === 0) return named;
  const batch = db.batch();
  for (const doc of live) batch.delete(doc.ref);
  await batch.commit();
  budget.remaining -= live.length;
  return { deleted: named.deleted + live.length, drained: true };
}

/**
 * Live counts of a per-course term's own collections, the way the cascade
 * removes them. Every query is one equality on `termId`.
 */
async function countPerCourseTerm(
  db: Firestore,
  termId: string,
  facts: PerCourseFacts,
): Promise<PerCourseTermCounts> {
  const applicationIds = (
    await db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).select().get()
  ).docs.map((doc) => doc.id);
  // Found the two ways the cascade removes them, and counted once each.
  const decisionIds = new Set(
    (await db.collection(INTAKE_DECISIONS_COLLECTION).where("termId", "==", termId).select().get()).docs.map(
      (doc) => doc.id,
    ),
  );
  for (const ids of chunk(applicationIds, APPLICATION_PAGE_SIZE)) {
    const docs = await db.getAll(...ids.map((id) => db.collection(INTAKE_DECISIONS_COLLECTION).doc(id)));
    for (const doc of docs) if (doc.exists) decisionIds.add(doc.id);
  }
  const settingsIds = new Set(
    (await db.collection(INTAKE_SETTINGS_COLLECTION).where("termId", "==", termId).select().get()).docs.map(
      (doc) => doc.id,
    ),
  );
  if (facts.intakeIds.length > 0) {
    const docs = await db.getAll(
      ...facts.intakeIds.map((intakeId) =>
        db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)),
      ),
    );
    for (const doc of docs) if (doc.exists) settingsIds.add(doc.id);
  }
  const [intakeReviews, intakeStageEmails, termRankings] = await Promise.all([
    countAgg(db.collection(INTAKE_REVIEWS_COLLECTION).where("termId", "==", termId)),
    countAgg(db.collection(INTAKE_STAGE_EMAILS_COLLECTION).where("termId", "==", termId)),
    countAgg(db.collection(TERM_RANKINGS_COLLECTION).where("termId", "==", termId)),
  ]);
  return {
    intakeApplications: applicationIds.length,
    intakeDecisions: decisionIds.size,
    intakeReviews,
    intakeStageEmails,
    termRankings,
    intakeSettings: settingsIds.size,
  };
}

// ---------------------------------------------------------------------------
// The reviewer nav flag
// ---------------------------------------------------------------------------

/**
 * Everybody a stored `programmes` map names: each programme's lead, an
 * intake's co-leads, and its reviewers. Read off the stored map as it is, with no id or shape filter,
 * because the question is who a document mentions and not which of its
 * entries the form would show.
 */
function namedOnProgrammes(programmes: unknown): string[] {
  if (!programmes || typeof programmes !== "object" || Array.isArray(programmes)) return [];
  const named: string[] = [];
  for (const entry of Object.values(programmes as Record<string, unknown>)) {
    if (!entry || typeof entry !== "object") continue;
    const programme = entry as Record<string, unknown>;
    if (typeof programme.leadUid === "string" && programme.leadUid) {
      named.push(programme.leadUid);
    }
    // An intake's co-leads, beside its lead.
    if (Array.isArray(programme.coLeadUids)) {
      for (const uid of programme.coLeadUids) {
        if (typeof uid === "string" && uid) named.push(uid);
      }
    }
    if (Array.isArray(programme.reviewerUids)) {
      for (const uid of programme.reviewerUids) {
        if (typeof uid === "string" && uid) named.push(uid);
      }
    }
  }
  return named;
}

/**
 * The people who lose `users.admissionsReviewer` when this round goes.
 *
 * ONE predicate, used by the manifest and by the cascade, so the number an
 * admin reads and the number of people whose sidebar changes cannot disagree.
 * It reproduces the roles route's rule exactly: a person keeps the flag if
 * ANOTHER round still names them as a reviewer or as its final decider. This
 * round is excluded by id, which is what lets the sweep run while the round
 * document is still there.
 *
 * An application form names people a second way: each programme in its
 * `programmes` map has a lead and its own reviewers. The round's
 * `reviewerUids` is kept as their union (`src/lib/applications/roles.ts`), so
 * that list normally says it all, but it is read here as a second witness and
 * not as the only one, on both sides of the predicate: everybody THIS round's
 * programmes name is a candidate to lose the flag, and everybody ANOTHER
 * round's programmes name keeps it. A list that has drifted from its
 * programmes, or one longer than the round's own reader keeps, then still
 * gives the right answer.
 *
 * Every round is read in one query rather than two queries per person: a
 * round names up to forty reviewers, and rounds are counted in tens. The read
 * is projected down to the three fields the answer needs.
 *
 * Two filters after that, and both are load-bearing rather than defensive:
 *
 *  - the user document must EXIST. `batch.update` on a missing document
 *    rejects the whole batch, so one deleted account among the reviewers
 *    would take the entire flag sweep down with it (the roles route learned
 *    this the same way). A deleted account's flag went with its document.
 *  - the flag must currently be `true`. Clearing a flag that is already false
 *    is a write that changes nothing, and counting it would make the manifest
 *    promise an effect nobody would see. It also makes the count
 *    self-correcting across a resume: the second pass finds them already
 *    false and reports none.
 */
async function reviewerFlagsToClear(
  db: Firestore,
  round: Pick<AdmissionRoundDoc, "id" | "reviewerUids" | "finalDeciderUid">,
): Promise<string[]> {
  const roundsSnap = await db
    .collection(ROUNDS_COLLECTION)
    .select("reviewerUids", "finalDeciderUid", "programmes")
    .get();
  const namedHere = new Set<string>([
    ...round.reviewerUids,
    ...(round.finalDeciderUid ? [round.finalDeciderUid] : []),
  ]);
  const namedElsewhere = new Set<string>();
  for (const doc of roundsSnap.docs) {
    const data = doc.data() ?? {};
    if (doc.id === round.id) {
      for (const uid of namedOnProgrammes(data.programmes)) namedHere.add(uid);
      continue;
    }
    const reviewers = data.reviewerUids;
    if (Array.isArray(reviewers)) {
      for (const uid of reviewers) if (typeof uid === "string") namedElsewhere.add(uid);
    }
    if (typeof data.finalDeciderUid === "string" && data.finalDeciderUid) {
      namedElsewhere.add(data.finalDeciderUid);
    }
    for (const uid of namedOnProgrammes(data.programmes)) namedElsewhere.add(uid);
  }

  const candidates = [...namedHere].filter((uid) => !namedElsewhere.has(uid));
  if (candidates.length === 0) return [];

  const userDocs = await db.getAll(
    ...candidates.map((uid) => db.collection("users").doc(uid)),
  );
  return userDocs
    .filter((doc) => doc.exists && (doc.data() ?? {}).admissionsReviewer === true)
    .map((doc) => doc.id);
}

/**
 * Clear the flag on everyone the predicate names. Idempotent: a second run
 * finds them already false, names nobody, and writes nothing.
 */
async function clearReviewerFlags(
  db: Firestore,
  round: Pick<AdmissionRoundDoc, "id" | "reviewerUids" | "finalDeciderUid">,
): Promise<number> {
  const uids = await reviewerFlagsToClear(db, round);
  if (uids.length === 0) return 0;
  const batch = db.batch();
  for (const uid of uids) {
    batch.update(db.collection("users").doc(uid), { admissionsReviewer: false });
  }
  await batch.commit();
  return uids.length;
}

// ---------------------------------------------------------------------------
// Manifest counts + blockers
// ---------------------------------------------------------------------------

/**
 * Live counts of everything a round destroy would touch, read at request time
 * so the dialog shows what dies NOW rather than what a denormalised counter
 * last said. `applicationCounts` on the round is deliberately not used: it is
 * a counter maintained by the apply, submit and decide transactions, and this
 * is the last screen somebody reads before typing a name they cannot untype.
 *
 * Every query here is a single equality with no ordering, so all of them are
 * served by the automatic single-field indexes and nothing was added to
 * `firestore.indexes.json`.
 */
export async function countRoundDestroyTargets(
  db: Firestore,
  round: AdmissionRoundDoc,
): Promise<RoundDestroyCounts> {
  // The ids are read with a projection because they are needed twice: as the
  // application count, and as the only address the private rows have.
  const idSnap = await db
    .collection(APPLICATIONS_COLLECTION)
    .where("roundId", "==", round.id)
    .select()
    .get();
  const applicationIds = idSnap.docs.map((doc) => doc.id);

  // The decision documents are found the two ways the cascade removes them,
  // and counted ONCE each: by naming this round, and by sitting at one of its
  // applications' ids. The ids are collected into one set because a document
  // normally satisfies both, and a manifest that counted it twice would
  // promise more deletions than the receipt then reports.
  const decisionIdSnap = await db
    .collection(DECISIONS_COLLECTION)
    .where("roundId", "==", round.id)
    .select()
    .get();
  const decisionIds = new Set(decisionIdSnap.docs.map((doc) => doc.id));

  let assessments = 0;
  const privateCounts = await Promise.all(
    chunk(applicationIds, APPLICATION_PAGE_SIZE).map(async (batch) => {
      // The three twins in one round trip, in the order the cascade reads them.
      const docs = await db.getAll(
        ...batch.map((id) => db.collection(APPLICATION_PRIVATE_COLLECTION).doc(id)),
        ...batch.map((id) => db.collection(DECISIONS_COLLECTION).doc(id)),
        ...batch.map((id) => db.collection(ASSESSMENTS_COLLECTION).doc(id)),
      );
      for (const doc of docs.slice(batch.length, batch.length * 2)) {
        if (doc.exists) decisionIds.add(doc.id);
      }
      assessments += docs.slice(batch.length * 2).filter((doc) => doc.exists).length;
      return docs.slice(0, batch.length).filter((doc) => doc.exists).length;
    }),
  );

  const [reviews, stages, questionSets, auditRows, reviewerFlags, emailSendRows, dataExportRows] =
    await Promise.all([
      countAgg(db.collection(REVIEWS_COLLECTION).where("roundId", "==", round.id)),
      countAgg(
        db.collection(ROUNDS_COLLECTION).doc(round.id).collection(STAGES_SUBCOLLECTION),
      ),
      countAgg(
        db
          .collection(ROUNDS_COLLECTION)
          .doc(round.id)
          .collection(QUESTION_SETS_SUBCOLLECTION),
      ),
      // The log lines an application form's routes wrote under this round's id.
      // Rows keyed to a run carry no `roundId` and are not this cascade's.
      countAgg(db.collection(COURSE_AUDIT_COLLECTION).where("roundId", "==", round.id)),
      reviewerFlagsToClear(db, round).then((uids) => uids.length),
      // Admission mail logs `referenceId: roundId` (see admissionEmails.ts), so
      // this is "how much of the delivery log mentions this round". Retained.
      countAgg(db.collection("emailSends").where("referenceId", "==", round.id)),
      // An export row records what it covered in a `scope` map; a round-scoped
      // export writes `scope.roundId`. A nested key is an ordinary field to
      // Firestore and is auto-indexed like any other. Retained.
      countAgg(
        db.collection(DATA_EXPORTS_COLLECTION).where("scope.roundId", "==", round.id),
      ),
    ]);

  // A per-course term's own collections, on a per-course term alone, so every
  // other round's counts carry exactly the keys they always have.
  const facts = await readPerCourseFacts(db, round.id);
  const perCourse = facts ? await countPerCourseTerm(db, round.id, facts) : {};

  return {
    ...perCourse,
    applications: applicationIds.length,
    applicationPrivateRows: privateCounts.reduce((a, b) => a + b, 0),
    reviews,
    decisions: decisionIds.size,
    assessments,
    stages,
    questionSets,
    auditRows,
    // One record per application, guaranteed before anything is deleted. The
    // destroy writes the entries that are missing, so the WRITES it makes can
    // be fewer; this is how many records must exist for it to proceed.
    memberRecordEntriesWritten: applicationIds.length,
    reviewerFlagsCleared: reviewerFlags,
    emailSendRows,
    dataExportRows,
  };
}

/**
 * The refuse-outright conditions, as sentences shown verbatim in the dialog.
 * Each names the state AND the way out, because destroy is never the first
 * tool: a round that is finished with should be cancelled or settled, and a
 * round that is merely in the way should be archived.
 *
 * Pure and synchronous: for every round but a per-course term the status is
 * the whole question. For a per-course term it is not, and
 * `destroyBlockersFor` asks this and the term's intakes together; that is
 * what the cascade asks on a fresh destroy and what the destroy dialog's
 * manifest shows, so the two cannot disagree.
 *
 * A destroy pass already running is NOT a blocker here. It is a 409 from the
 * cascade with its own sentence, the same shape the run routes use: a
 * manifest that reported it as a blocker would hide the Resume button behind
 * a refusal the server would not actually make once the claim lapsed.
 */
export function roundDestroyBlockers(
  round: Pick<AdmissionRoundDoc, "status">,
): string[] {
  const blockers: string[] = [];
  if (round.status === "open") {
    blockers.push(
      "This round is open for applications. Close or settle the round first: destroying an intake somebody can still apply to would take an application away from them mid-sentence.",
    );
  }
  if (round.status === "deciding") {
    blockers.push(
      "This round is still being decided. Close or settle the round first, so the decisions are recorded on the people they are about before the applications go.",
    );
  }
  return blockers;
}

/**
 * What holds the destroy of a TERM WHOSE COURSES EACH TAKE THEIR OWN
 * APPLICATIONS. Its own `status` stays "draft" whatever its intakes do, so
 * `roundDestroyBlockers` alone would never hold one. It is held by its
 * intakes instead, the way an open combined form is held:
 *
 *  - an intake whose applications are switched open (whatever its dates say,
 *    so one past its deadline, which still takes late applications, holds it
 *    too), because destroying it would take an application away from
 *    somebody mid-sentence;
 *  - any application that has been sent, because nothing yet writes a member
 *    record for an intake's applicant, so destroying the term would forget
 *    what somebody sent. A term holding only applications never sent can go.
 *
 * Pure: the cascade and the manifest read the facts and ask this.
 */
export function perCourseTermBlockers(facts: {
  openIntakes: readonly string[];
  sentApplications: number;
}): string[] {
  const blockers: string[] = [];
  if (facts.openIntakes.length > 0) {
    blockers.push(
      `Applications are open on ${facts.openIntakes.join(", ")}. Close ${facts.openIntakes.length === 1 ? "it" : "them"} first: destroying a term somebody can still apply to would take an application away from them mid-sentence.`,
    );
  }
  if (facts.sentApplications > 0) {
    blockers.push(
      `${facts.sentApplications === 1 ? "An application to this term has" : `${facts.sentApplications} applications to this term have`} been sent. A term holding what people sent is kept, so it cannot be destroyed here.`,
    );
  }
  return blockers;
}

/**
 * Every blocker on this round: its status, and when it is a per-course term,
 * its intakes. Reads the stored round and, for a per-course term, the sent
 * applications. What the cascade asks on a fresh destroy, and what the
 * destroy dialog's manifest shows.
 */
export async function destroyBlockersFor(
  db: Firestore,
  round: Pick<AdmissionRoundDoc, "id" | "status">,
): Promise<string[]> {
  const blockers = roundDestroyBlockers(round);
  const facts = await readPerCourseFacts(db, round.id);
  if (!facts) return blockers;
  const sentApplications = await countSentIntakeApplications(db, round.id);
  return [...blockers, ...perCourseTermBlockers({ openIntakes: facts.openIntakes, sentApplications })];
}

// ---------------------------------------------------------------------------
// The audit row's own bookkeeping
// ---------------------------------------------------------------------------

/**
 * The fields this engine writes onto its own audit row on top of what
 * `destroyAudit.ts` puts there. All four are TOP-LEVEL fields and none of them
 * goes into the row's `deleted` map:
 *
 *  - `recordsWrittenAt`, the proof that the member-record sweep finished;
 *  - `memberRecordEntriesWritten`, how many records this destroy wrote;
 *  - `memberRecordEntriesAlreadyPresent`, how many were already on file and
 *    were deliberately left alone;
 *  - `reviewerFlagsCleared`, how many people's Admissions nav flag was turned
 *    off.
 *
 * THE `deleted` MAP IS DELETIONS ONLY, and keeping these out of it is a
 * correctness rule rather than tidiness. `destroyAudit.ts` documents that map
 * as per-collection deletion counts and calls the row the only surviving
 * evidence of a destroy, and the dialog renders every key of it under "and the
 * records listed below no longer exist". Put "member record entries written" in
 * there and both the audit log and the receipt end up asserting that the thing
 * the destroy exists to preserve has been destroyed.
 *
 * They live here rather than in the shared module because they are properties
 * of THIS cascade rather than of an audit. The shared row records what a
 * destroy removed; whether the records were written first is the round
 * cascade's own precondition, and the circulation cascade beside it has no
 * equivalent.
 *
 * `set(..., { merge: true })` with a plain number rather than `increment`,
 * because the sweep runs at most once per destroy and a resume that re-runs it
 * (a pass that died inside the sweep, so the stamp was never written) has to
 * REPLACE the half-finished count rather than add to it.
 *
 * A resume that finds the stamp skips the sweep, which is what keeps
 * `memberRecordEntriesWritten` an exact count rather than a sum over
 * overlapping rewrites: the records are written for EVERY application on the
 * round before anything is deleted, so the applications a resume still finds
 * are a subset of ones already recorded. A pass that died inside the sweep
 * never wrote the stamp, so the resume runs the sweep again.
 *
 * The lease that keeps two passes off one row is the shared
 * `claimDestroyAuditPass` / `releaseDestroyAuditPass` pair, so every destroy
 * in the codebase contends the same way.
 *
 * THE RESIDUAL RACE, stated rather than hidden: two admins pressing Destroy
 * on the same round in the same instant, on two Cloud Run instances, can both
 * find no interrupted row and both open one. The claim then keeps each pass
 * out of the other's row, so the cost is a second line in the audit log
 * rather than a lost or doubled count. The `destroying` marker this cascade
 * writes on the round is NOT that guard: it is written after the record sweep
 * rather than in the audit row's own transaction, and it exists to stop the
 * round being reopened to applicants while it is half gone, which is a
 * different failure entirely.
 */
async function stampRecordWrites(
  db: Firestore,
  auditId: string,
  counts: { written: number; alreadyPresent: number },
  { finished }: { finished: boolean },
): Promise<void> {
  await db
    .collection(DESTROY_AUDITS_COLLECTION)
    .doc(auditId)
    .set(
      {
        memberRecordEntriesWritten: counts.written,
        memberRecordEntriesAlreadyPresent: counts.alreadyPresent,
        // Only a sweep that reached the end stamps this, because the stamp is
        // what a resume reads to decide it can skip the sweep.
        ...(finished ? { recordsWrittenAt: FieldValue.serverTimestamp() } : {}),
      },
      { merge: true },
    );
}

/** The reviewer-flag total, on the row and outside the `deleted` map. */
async function stampReviewerFlagsCleared(
  db: Firestore,
  auditId: string,
  cleared: number,
): Promise<void> {
  await db
    .collection(DESTROY_AUDITS_COLLECTION)
    .doc(auditId)
    .set({ reviewerFlagsCleared: cleared }, { merge: true });
}

/** Non-negative integers only, from a row that a resume is reading back. */
function count(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0
    ? Math.floor(raw)
    : 0;
}

type RecordSweepState = {
  /** Has the member-record sweep already finished for this destroy? */
  done: boolean;
  written: number;
  alreadyPresent: number;
  reviewerFlagsCleared: number;
};

/**
 * The row's own non-deletion fields, read once per pass.
 *
 * A resume needs them for two reasons: to decide whether the record sweep still
 * has to run, and to report the whole destroy's non-deletion totals rather than
 * this pass's (a resume can be driven from a tab that never saw the first pass,
 * exactly as with the `deleted` map).
 */
async function readRecordSweepState(
  db: Firestore,
  auditId: string,
): Promise<RecordSweepState> {
  const snap = await db.collection(DESTROY_AUDITS_COLLECTION).doc(auditId).get();
  const raw = snap.data() ?? {};
  return {
    done: Boolean(raw.recordsWrittenAt),
    written: count(raw.memberRecordEntriesWritten),
    alreadyPresent: count(raw.memberRecordEntriesAlreadyPresent),
    reviewerFlagsCleared: count(raw.reviewerFlagsCleared),
  };
}

/** Only the keys that moved, so an untouched stage writes nothing. */
function nonZero(totals: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(totals)) if (value > 0) out[key] = value;
  return out;
}

/**
 * The non-deletion totals, as the result reports them.
 *
 * Every key is present even at zero, unlike the `deleted` map: "0 member record
 * entries written" is the normal and reassuring outcome of destroying a round
 * that settled (they were all already on file), and a key that vanished at zero
 * would leave a reader unable to tell that from a sweep that never ran.
 */
function writeTotals(sweep: RecordSweepState): Record<string, number> {
  return {
    memberRecordEntriesWritten: sweep.written,
    memberRecordEntriesAlreadyPresent: sweep.alreadyPresent,
    reviewerFlagsCleared: sweep.reviewerFlagsCleared,
  };
}

// ---------------------------------------------------------------------------
// The cascade
// ---------------------------------------------------------------------------

/**
 * Destroy one admission round. Admin-only (enforced at the route), resumable
 * by repeating the identical call.
 *
 * ORDER OF OPERATIONS, each step with the reason it sits where it does:
 *
 *  0. Blockers, on a FRESH destroy only, then the audit row. Audit first is
 *     the crash-safety property: from that write onward an open row exists
 *     for anything that dies.
 *  1. THE MEMBER RECORDS, before a single delete, refusing the whole destroy
 *     if any of them failed. See the module comment.
 *  2. THE `destroying` MARKER on the round, after the records are safe and
 *     before the first delete, so a round that is half destroyed between
 *     passes cannot be reopened to applicants. Also see the module comment.
 *  3. Reviews, then decisions. Both are written ABOUT the applications, so
 *     they go first: a review or a decision whose application is gone names
 *     nothing, and the review rows are the only place a reviewer's notes live
 *     until step 1 has copied them. The decisions are found by the round they
 *     name here, and again by address in step 4.
 *  4. Applications, each with its access-requirements row and any decision
 *     document still at its id in the SAME batch. See `drainApplications` for
 *     why the pairing is not negotiable.
 *
 *     On a per-course term, its own collections go first, in the same order
 *     and by the same rules: the intakes' reviews and decisions, then their
 *     applications with the decision at each one's id in the same batch
 *     (`drainIntakeApplications`), then the stage emails, the rankings and
 *     the intakes' side documents.
 *  5. Stages and question sets, the round's questions. After the
 *     applications, because an answer is keyed by the stage or the set it was
 *     given in, and that text is what makes a surviving answer legible.
 *  6. The log lines keyed to this round, once the documents they describe
 *     have gone.
 *  7. The reviewer nav flags, while the round document still exists, so the
 *     "named on another round" predicate can exclude this one by id.
 *  8. The round document LAST, then the audit row's completion stamp. While
 *     the round exists a resumed cascade can still find everything by name;
 *     deleting it is the write that makes the destroy final.
 *
 * The drain loop runs FULL PASSES until a pass deletes nothing. Pass one does
 * the work and the mandatory zero-delete pass is the verification: nothing
 * client-side can write any of these collections (`admissionApplications`,
 * `admissionReviews`, `admissionDecisions`, the stages, the question sets,
 * `courseAudit` and a per-course term's own collections are all write-shut to
 * every client), so a pass that finds them
 * empty found them empty of anything a browser could put back. A route can
 * still write one while a pass is running (a lead deciding as an admin
 * destroys), and the same loop is what catches it: that write makes the pass
 * a deleting one, and the cascade does not finish until a whole pass deletes
 * nothing.
 *
 * THE ROUND MUST STILL EXIST. There is no finishing mode for a cascade whose
 * round document has already gone: the route reads the round first and answers
 * 404 without ever calling this, and a mode nothing can reach is a mode nothing
 * tests. The window it would have covered is between the round delete in step 8
 * and the completion stamp on the line after it, and what it leaves behind is an
 * audit row with no `completedAt` on a round id that no longer resolves. That
 * row is a cosmetic wart in the destroy log rather than a hazard: everything is
 * already deleted, round ids carry a random suffix so a later round cannot
 * inherit it, and no surface reads an open row for a round that is not there.
 */
export async function destroyRoundCascade(
  db: Firestore,
  roundId: string,
  round: AdmissionRoundDoc,
  actor: DestroyActor,
): Promise<RoundDestroyResult> {
  const interrupted = await readInterruptedDestroyAudit(db, AUDIT_KIND, roundId);

  // Blockers on a FRESH destroy only. A resume must never be re-blocked, or an
  // interrupted cascade wedges on a state its own first pass created. A
  // per-course term is held by its intakes as well as its status.
  if (!interrupted) {
    const blockers = await destroyBlockersFor(db, round);
    if (blockers.length > 0) throw new RoundDestroyBlockedError(blockers);
  }

  const auditId =
    interrupted?.auditId ??
    (await openDestroyAudit(db, {
      kind: AUDIT_KIND,
      targetId: roundId,
      label: round.label,
      actorUid: actor.actorUid,
      actorName: actor.actorName,
    }));

  // The shared claim, so a second invocation arriving mid-pass is refused
  // (`DestroyPassInFlightError` → 409) rather than allowed to count the same
  // pages into the same row twice. `first` on a freshly opened row, so the
  // pass that started the destroy is not recorded as a resume.
  await claimDestroyAuditPass(db, auditId, { first: interrupted === null });

  const totals: Record<string, number> = {};
  const budget: Budget = { remaining: DESTROY_DOC_BUDGET };
  // A row this call just opened has nothing on it to read back, so only a
  // RESUME pays for the read.
  let sweep: RecordSweepState =
    interrupted === null
      ? { done: false, written: 0, alreadyPresent: 0, reviewerFlagsCleared: 0 }
      : await readRecordSweepState(db, auditId);

  try {
    // ---- 1. The member records, before anything is deleted ----------------
    if (!sweep.done) {
      const sync = await writeRecordsForRound(db, round, "destroy", actor.actorUid);
      if (sync.failed.length > 0) {
        // The partial totals are stamped WITHOUT `recordsWrittenAt`, so the row
        // says how far the refused attempt got and a later attempt still runs
        // the sweep again.
        await stampRecordWrites(db, auditId, sync, { finished: false });
        // A refusal, and NOTHING has been deleted, so this attempt is
        // FINISHED rather than interrupted. The row is closed for two
        // reasons, and the second is the one that matters: an open row is
        // read as a destroy to resume, which suppresses the blockers (a
        // resume must never be re-blocked). Leaving it open would mean a
        // round reopened after a failed attempt could then be destroyed
        // while it was live. Closing it costs nothing, because there is no
        // progress to carry: the entries that did land are the ones a later
        // attempt would have skipped anyway.
        await completeDestroyAudit(db, auditId);
        throw new MemberRecordWriteError(sync.failed);
      }
      // Stamped only after every record landed, so a sweep that died part-way
      // is a sweep the resume runs again.
      await stampRecordWrites(db, auditId, sync, { finished: true });
      sweep = {
        done: true,
        written: sync.written,
        alreadyPresent: sync.alreadyPresent,
        reviewerFlagsCleared: sweep.reviewerFlagsCleared,
      };
    }

    // ---- 2. The marker, after the records and before the first delete ------
    // Written every pass rather than once: it is a two-field merge onto a
    // document that is about to be deleted anyway, and paying for it each pass
    // is cheaper than a read to find out whether it is already there.
    await db
      .collection(ROUNDS_COLLECTION)
      .doc(roundId)
      .update({ destroying: true, destroyAuditId: auditId });

    // ---- 3-6. The drain ---------------------------------------------------
    // A per-course term's own collections, read off the round as it is
    // stored, which is still there: it goes last, in step 8.
    const perCourse = await readPerCourseFacts(db, roundId);
    const perCourseStages: { key: string; drain: () => Promise<DrainResult> }[] = perCourse
      ? [
          // Written ABOUT the applications, so before them, as on a form.
          {
            key: INTAKE_REVIEWS_COLLECTION,
            drain: () =>
              drainQuery(
                db,
                INTAKE_REVIEWS_COLLECTION,
                () => db.collection(INTAKE_REVIEWS_COLLECTION).where("termId", "==", roundId),
                budget,
              ),
          },
          {
            key: INTAKE_DECISIONS_COLLECTION,
            drain: () =>
              drainQuery(
                db,
                INTAKE_DECISIONS_COLLECTION,
                () => db.collection(INTAKE_DECISIONS_COLLECTION).where("termId", "==", roundId),
                budget,
              ),
          },
          {
            key: INTAKE_APPLICATIONS_COLLECTION,
            drain: () => drainIntakeApplications(db, roundId, budget, totals),
          },
          {
            key: INTAKE_STAGE_EMAILS_COLLECTION,
            drain: () =>
              drainQuery(
                db,
                INTAKE_STAGE_EMAILS_COLLECTION,
                () => db.collection(INTAKE_STAGE_EMAILS_COLLECTION).where("termId", "==", roundId),
                budget,
              ),
          },
          {
            key: TERM_RANKINGS_COLLECTION,
            drain: () =>
              drainQuery(
                db,
                TERM_RANKINGS_COLLECTION,
                () => db.collection(TERM_RANKINGS_COLLECTION).where("termId", "==", roundId),
                budget,
              ),
          },
          {
            key: INTAKE_SETTINGS_COLLECTION,
            drain: () => drainIntakeSettings(db, roundId, perCourse.intakeIds, budget),
          },
        ]
      : [];
    const stages: { key: string; drain: () => Promise<DrainResult> }[] = [
      ...perCourseStages,
      {
        key: "reviews",
        drain: () =>
          drainQuery(
            db,
            REVIEWS_COLLECTION,
            () => db.collection(REVIEWS_COLLECTION).where("roundId", "==", roundId),
            budget,
          ),
      },
      {
        // Every decision document that names this round. The ones that do not
        // say which round they are for are taken by address with their
        // application, in the stage below.
        key: "decisions",
        drain: () =>
          drainQuery(
            db,
            DECISIONS_COLLECTION,
            () => db.collection(DECISIONS_COLLECTION).where("roundId", "==", roundId),
            budget,
          ),
      },
      {
        key: "applications",
        drain: () => drainApplications(db, roundId, budget, totals),
      },
      {
        key: "stages",
        drain: () =>
          drainQuery(
            db,
            STAGES_SUBCOLLECTION,
            () =>
              db
                .collection(ROUNDS_COLLECTION)
                .doc(roundId)
                .collection(STAGES_SUBCOLLECTION),
            budget,
          ),
      },
      {
        key: "questionSets",
        drain: () =>
          drainQuery(
            db,
            QUESTION_SETS_SUBCOLLECTION,
            () =>
              db
                .collection(ROUNDS_COLLECTION)
                .doc(roundId)
                .collection(QUESTION_SETS_SUBCOLLECTION),
            budget,
          ),
      },
      {
        // Only the rows that carry this round's id. A row keyed to a run has
        // no `roundId` and is the run's to keep or remove.
        key: "auditRows",
        drain: () =>
          drainQuery(
            db,
            COURSE_AUDIT_COLLECTION,
            () => db.collection(COURSE_AUDIT_COLLECTION).where("roundId", "==", roundId),
            budget,
          ),
      },
    ];

    let complete = false;
    for (let pass = 1; ; pass += 1) {
      if (pass > MAX_PASSES) {
        throw new Error(
          `admissionsDestroy: round ${roundId} still producing rows after ${MAX_PASSES} full passes, aborting`,
        );
      }
      let passDeleted = 0;
      let allDrained = true;
      for (const stage of stages) {
        if (budget.remaining <= 0) {
          allDrained = false;
          break;
        }
        const result = await stage.drain();
        totals[stage.key] = (totals[stage.key] ?? 0) + result.deleted;
        passDeleted += result.deleted;
        if (!result.drained) allDrained = false;
      }
      // A stage reports un-drained only when the budget ran out: a stage that
      // stops making progress throws inside the drain rather than returning.
      if (!allDrained) break;
      if (passDeleted === 0) {
        complete = true;
        break;
      }
    }

    if (!complete) {
      await accumulateDestroyAudit(db, auditId, nonZero(totals));
      await releaseDestroyAuditPass(db, auditId);
      return {
        auditId,
        deleted: await readDestroyAuditTotals(db, auditId, totals),
        writes: writeTotals(sweep),
        complete: false,
        resumed: interrupted !== null,
      };
    }

    // ---- 7. The nav flags, while the round is still readable --------------
    // The count lands on the audit row as its own field rather than in
    // `totals`, which is the map that becomes `deleted`. Turning a boolean off
    // on somebody's user document is not a row this destroy removed.
    const flagsCleared = await clearReviewerFlags(db, round);
    await stampReviewerFlagsCleared(db, auditId, flagsCleared);
    sweep = { ...sweep, reviewerFlagsCleared: flagsCleared };

    // ---- 8. The round document, then the completion stamp -----------------
    await db.collection(ROUNDS_COLLECTION).doc(roundId).delete();
    totals.round = 1;
    await accumulateDestroyAudit(db, auditId, nonZero(totals));
    // Stamps `completedAt` and hands the claim back in the same write, so a
    // finished row never holds a lease over a target somebody recreates.
    await completeDestroyAudit(db, auditId);

    return {
      auditId,
      deleted: await readDestroyAuditTotals(db, auditId, totals),
      writes: writeTotals(sweep),
      complete: true,
      resumed: interrupted !== null,
    };
  } catch (err) {
    // Best-effort, and it swallows its own failure: the interesting error is
    // the one already being thrown, and an unreleased claim lapses on its
    // own. A process killed outright never gets here at all, which is the
    // window the shared lease documents.
    await releaseDestroyAuditPass(db, auditId);
    throw err;
  }
}

/**
 * The interrupted report for one round, as the manifest route hands it to the
 * client. A thin pass-through so every surface asks the same question of the
 * same collection, and so the route does not have to know the audit kind
 * string.
 */
export async function readInterruptedRoundDestroy(db: Firestore, roundId: string) {
  return readInterruptedDestroyAudit(db, AUDIT_KIND, roundId);
}
