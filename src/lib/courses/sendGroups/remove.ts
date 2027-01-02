import "server-only";
import type { DocumentReference, DocumentSnapshot, Firestore, Query, QueryDocumentSnapshot, QuerySnapshot, Transaction } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { normalizeExcusedRequest } from "@/lib/firestore/courseExcusedRequests";
import { normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { normalizeGroupAsk, normalizeMoveRequest, normalizeVisitRequest } from "@/lib/firestore/courseMemberRequests";
import { normalizeCourseRequest } from "@/lib/firestore/courseRequests";
import { COURSE_UPDATES_COLLECTION } from "@/lib/firestore/courseUpdates";
import { INTAKE_APPLICATIONS_COLLECTION } from "@/lib/applications/intakes/collections";
import { INTAKE_DECISIONS_COLLECTION } from "@/lib/applications/intakes/staffCollections";

/**
 * REMOVING A GROUP NOBODY IS IN, THAT HAS NEVER MET: the one delete of a
 * group outside the run's destroy (`src/lib/firestore/courseDeletion.ts`),
 * and the only delete this module makes. An empty group stops an intake's
 * groups being sent, and removing it is the remedy.
 *
 * ## Deleted outright, only when everything below holds
 *
 * Read inside ONE transaction against what is stored, each read by id or by
 * one equality on the group's id or on its run's (`REMOVAL_CHECKS`):
 *
 *  - the group is there, still meets (not archived) and names its run;
 *  - NO SEAT NAMES IT NOW: every seat on the run, of every status, is looked
 *    through for the group's id (its group, a week's group, a visit, the
 *    group a person was last told about, whatever field of the place it is
 *    in);
 *  - NO REGISTER OF IT EXISTS for any week (`courseAttendance`, which also
 *    holds a week's room, its cover and its changes);
 *  - NO FACILITATOR WAS TOLD ABOUT IT: no marker of it in `courseNudges` (a
 *    facilitator told, who has joined, who left, a week's nudge);
 *  - NO HISTORY ROW names anything but the group's own settings
 *    (`GROUP_OWN_KINDS`: its time, room, link, places, name and who
 *    facilitates it): a row about a person in it, a session, a register or a
 *    week keeps it;
 *  - NO OTHER RECORD THE RUN'S DESTROY KNOWS NAMES IT: requests of every
 *    kind, notes, shared notes, session reports, placement notes, updates,
 *    explainers, teams, pitches, pairs, ratings, facilitator asks, check-in
 *    markers, emails sent about it, downloads of it, a freed place offered
 *    in its name, a reviewer's group for somebody, the run's tasks, week
 *    reviews, and its own copy of any week;
 *  - NO PLACE OFFERED NAMES IT: no intake application whose result (the
 *    offer as it was sent, answered or not) names the group, and no decision
 *    that chose it for an offer (each send copies the decision's group).
 *
 * Read strictly: anything at all that names it keeps it. A run with more of
 * one kind of record than one press can look through keeps it too
 * (`MOST_TO_LOOK_THROUGH`), rather than delete what could not be checked.
 *
 * WHAT THIS CANNOT SEE: only what is stored now. Nothing records a seat as it
 * was before it moved, so two groups pass these checks and are deleted
 * though somebody once sat in them: a group somebody was placed in and moved
 * out of before anybody told them (no placement writes a history row, and the
 * seat names only the group it is in now); and a group somebody was told
 * about and then moved out of by a later press (that press writes the new
 * group as the one they were told about and forgets the markers of the old
 * one, and the email log names the run, not the group), when the group had
 * no facilitator to hold a marker of it. Neither ever held a session, so
 * neither breaks the rule this keeps (only an empty group that never held a
 * session is deleted); seeing either would need a stored record of a seat's
 * earlier groups, which nothing keeps.
 *
 * ## Otherwise closed and kept
 *
 * Through today's archive route (`/api/courses/groups/[groupId]/archive`),
 * with its refusals and its words, unchanged: the board presses that route
 * itself for an intake's lead (who never deletes) and for an admin whenever
 * this module would keep the group. Nothing here archives.
 *
 * Only the group's own document is deleted: not its history, not anything
 * that names it (nothing does, or it is not deleted), not by the destroy's
 * functions and not recursively. Nobody is emailed.
 */

/** Look through at most this many records of one kind on one run; more, and the group is kept rather than deleted unchecked. */
export const MOST_TO_LOOK_THROUGH = 1000;

/**
 * The history rows about a group's own settings, which make no record of
 * anybody in it, any session or any register: a group that has only these
 * can still go for good. Every other kind naming it keeps it, one added
 * later included.
 */
export const GROUP_OWN_KINDS: readonly string[] = [
  "group-time-changed",
  "group-room-changed",
  "group-link-set",
  "group-places-changed",
  "group-renamed",
  "facilitator-appointed",
  "facilitator-removed",
];

/**
 * HOW EACH KIND OF RECORD IS ASKED WHETHER IT NAMES THE GROUP. `by: "group"`
 * is one equality of `field` on the group's id; `by: "run"` is one equality
 * of `field` on the run's id, every record read through its kind's
 * normaliser or the field that names a group (`runRecordNamesGroup`), and
 * its id looked through; `history` is the run's history rows naming the
 * group, by kind; `own-weeks` is the group's own copy of any week.
 * `tests/intake-send-groups.test.mjs` holds that every kind of record the
 * run's destroy counts is here or in `NOT_KEYED_BY_A_GROUP`, and nothing else.
 */
export type RemovalCheck =
  | { collection: string; by: "group"; field: string; trace: string }
  | { collection: string; by: "run"; field: string; trace: string }
  | { collection: string; by: "history"; trace: string }
  | { collection: string; by: "own-weeks"; trace: string };

export const REMOVAL_CHECKS: readonly RemovalCheck[] = [
  { collection: "courseEnrolments", by: "run", field: "runId", trace: "a seat" },
  { collection: "courseAttendance", by: "group", field: "groupId", trace: "a register" },
  { collection: "courseNudges", by: "group", field: "groupId", trace: "somebody told" },
  { collection: "courseAudit", by: "history", trace: "a history row" },
  { collection: "courseGroups/weeks", by: "own-weeks", trace: "its own week" },
  { collection: "courseRequests", by: "run", field: "runId", trace: "a request" },
  { collection: "courseGroupNotes", by: "group", field: "groupId", trace: "a note" },
  { collection: "courseGroupSharedNotes", by: "group", field: "groupId", trace: "a shared note" },
  { collection: "courseSessionReports", by: "group", field: "groupId", trace: "a session report" },
  { collection: "coursePlacementNotes", by: "group", field: "groupId", trace: "a placement note" },
  { collection: COURSE_UPDATES_COLLECTION, by: "group", field: "groupId", trace: "an update" },
  { collection: "courseExplainers", by: "group", field: "groupId", trace: "an explainer" },
  { collection: "courseTeams", by: "group", field: "groupId", trace: "a team" },
  { collection: "courseTeamEntries", by: "group", field: "groupId", trace: "a team entry" },
  { collection: "coursePitches", by: "group", field: "groupId", trace: "a pitch" },
  { collection: "coursePairs", by: "group", field: "groupId", trace: "a pair" },
  { collection: "courseFacilitating", by: "group", field: "groupId", trace: "a facilitator ask" },
  { collection: "programmeRatings", by: "group", field: "groupId", trace: "a rating" },
  { collection: "schedulerMarkers", by: "group", field: "groupId", trace: "a reminder marker" },
  { collection: "emailSends", by: "group", field: "referenceId", trace: "an email" },
  { collection: "dataExports", by: "group", field: "scope.groupId", trace: "a download" },
  { collection: "admissionApplications", by: "group", field: "freedPlace.groupId", trace: "a freed place" },
  { collection: "courseApplications", by: "group", field: "reviewerPreferredGroupId", trace: "a reviewer's group" },
  { collection: "courseWeekReviews", by: "run", field: "runId", trace: "a week review" },
  { collection: "tasks", by: "run", field: "sourceRef.cohortId", trace: "a task" },
  // A place offered that NAMES THE GROUP: the person's own result (kept as it went, answered or not) and the decision
  // that chose it. One equality on each field: every send of an offer copies the decision's group.
  { collection: INTAKE_APPLICATIONS_COLLECTION, by: "group", field: "result.group.id", trace: "an offer" },
  { collection: INTAKE_DECISIONS_COLLECTION, by: "group", field: "groupId", trace: "a decision" },
];

/**
 * Every other kind of record the run's destroy counts, and why none can name
 * a group: each is keyed by the run, a person, a week or a form, never by a
 * group.
 */
export const NOT_KEYED_BY_A_GROUP: Readonly<Record<string, string>> = {
  "courseRuns/weeks": "The run's own weeks: one per week of the course, for everybody, keyed by the run.",
  courseGroups: "The run's groups themselves: this one is read by id above, and its neighbours name no group.",
  courseProgress: "Each person's tick on each item: keyed by the run, the person and the item (`courseProgressId`).",
  courseExerciseResponses: "Each person's answer to an exercise: keyed by the run, the person and the exercise.",
  courseMaterialNotes: "A facilitator's notes on a week's material: keyed by the run and the week, not a group.",
  courseFinishing: "The run's finishing rule, each person's decision and each person's presenting record: keyed by the run and the person.",
  courseCertificates: "A certificate: keyed by the run, the person and its kind.",
  courseBestAnswers: "A best answer chosen for a week: keyed by the run, the week and the person.",
  coursePangramChecks: "A reading of a person's work: keyed by the run, the person and the piece of work.",
  courseNoteDrafts: "A drafted note on a person's work: keyed by the run and the person.",
  coursePacksAndCases: "A person's draw for a week: keyed by the run, the person and the block (`packCaseRecordId`).",
  courseWeekWork: "Where a person's week stands: keyed by the run, the person and the week (`courseWeekWorkId`).",
  courseWorkLog: "What happened to a person's work: keyed by the run, the person and the week.",
  courseFeedback: "Feedback on a person's work: keyed by the run, the person and the week.",
  courseFeedbackSends: "A press of the feedback send: keyed by the run.",
  courseWorkRatings: "A rating of a person's work for the team: keyed by the run and the person.",
  coursePredictions: "A person's sealed predictions: keyed by the run and the person (`predictionsRecordId`).",
  recordOpenings: "Who opened a person's record: keyed by the run and the person.",
  checkInWeeks: "The week a run's check-ins were fixed for: keyed by the run and the week (`checkInWeekId`).",
  courseLookedAt: "When a member of staff last looked at the run's Feedback tab: keyed by the run and the person (`courseLookedAtId`).",
  anonymousFeedbackForms: "The run's anonymous form: keyed by the run.",
  anonymousFeedbackWaiting: "Who may still answer the run's anonymous form: keyed by the run and the person.",
  anonymousFeedback: "An anonymous answer: keyed by the run, and on purpose by nobody.",
  subscriptions: "The run's mailing channel: keyed by the run, never a group.",
};

/** What one look decided: deleted, kept with what names it, or not there to remove. */
export type RemovalOutcome =
  | { kind: "deleted"; name: string }
  | { kind: "kept"; name: string; traces: string[] }
  | { kind: "gone" }
  | { kind: "archived"; name: string };

type Reader = {
  get(ref: DocumentReference): Promise<DocumentSnapshot>;
  query(query: Query): Promise<QuerySnapshot>;
};

const readerOf = (tx?: Transaction): Reader =>
  tx
    ? { get: (ref) => tx.get(ref), query: (query) => tx.get(query) }
    : { get: (ref) => ref.get(), query: (query) => query.get() };

/** Whether a value names the group: its id as any string in it, at any depth. Handed only what a normaliser or a named field gave. */
export function namesGroup(value: unknown, groupId: string): boolean {
  if (typeof value === "string") return value === groupId;
  if (Array.isArray(value)) return value.some((each) => namesGroup(each, groupId));
  if (value && typeof value === "object") return Object.entries(value as Record<string, unknown>).some(([key, each]) => key === groupId || namesGroup(each, groupId));
  return false;
}

/** Whether a record's own id names the group: as one of the parts its id is made of. */
export function idNamesGroup(id: string, groupId: string): boolean {
  return id === groupId || id.split("__").includes(groupId);
}

/**
 * Everything that keeps the group, as the checks name it; empty when it may
 * go for good. Reads only, through `tx` when given.
 */
export async function removalTraces(db: Firestore, group: CourseGroupDoc, tx?: Transaction): Promise<string[]> {
  const read = readerOf(tx);
  const runId = group.runId;
  const traces: string[] = [];
  for (const check of REMOVAL_CHECKS) {
    let found = false;
    if (check.by === "group") {
      const snap = await read.query(db.collection(check.collection).where(check.field, "==", group.id).limit(1));
      found = snap.docs.length > 0;
    } else if (check.by === "run") {
      const snap = await read.query(db.collection(check.collection).where(check.field, "==", runId).limit(MOST_TO_LOOK_THROUGH + 1));
      found =
        snap.docs.length > MOST_TO_LOOK_THROUGH ||
        snap.docs.some((doc) => idNamesGroup(doc.id, group.id) || runRecordNamesGroup(check.collection, doc, group.id));
    } else if (check.by === "history") {
      const snap = await read.query(db.collection(check.collection).where("groupId", "==", group.id));
      found = snap.docs.some((doc) => {
        const kind = (doc.data() ?? {}).kind;
        return typeof kind !== "string" || !GROUP_OWN_KINDS.includes(kind);
      });
    } else {
      const snap = await read.query(db.collection("courseGroups").doc(group.id).collection("weeks").limit(1));
      found = snap.docs.length > 0;
    }
    if (found) traces.push(check.trace);
  }
  return traces;
}

/**
 * Whether one record of the run, read by one equality on the run, names the
 * group: each kind read through its own normaliser or by the field that
 * names a group, never handed on whole. A place: anything its normalised
 * form holds (its group, a week's group, a visit, the group it was told
 * about). A request: through the normaliser of its kind (a register
 * correction, an excused week, a visit, an ask for a different group with
 * every group it ticked, a move: a run holds no other kind,
 * so one that none reads keeps the group). A week review: its `groupIds`. A
 * task: its `sourceRef`. A kind this does not know keeps the group.
 */
function runRecordNamesGroup(collection: string, doc: QueryDocumentSnapshot, groupId: string): boolean {
  switch (collection) {
    case "courseEnrolments":
      return namesGroup(normalizeCourseEnrolment(doc.id, doc.data() ?? {}), groupId);
    case "courseRequests": {
      const data = doc.data() ?? {};
      const visit = normalizeVisitRequest(doc.id, data);
      if (visit) return visit.groupId === groupId || visit.change.hostGroupId === groupId;
      // An ask for a different group names the group it was asked from, every group it ticked, and the group a move took it to.
      const ask = normalizeGroupAsk(doc.id, data);
      if (ask) return ask.groupId === groupId || ask.change.tickedGroupIds.includes(groupId) || ask.change.toGroupId === groupId || ask.change.recordAsked.includes(groupId);
      const move = normalizeMoveRequest(doc.id, data);
      if (move) return move.groupId === groupId || move.change.toGroupId === groupId || move.change.recordAsked.includes(groupId);
      const excused = normalizeExcusedRequest(doc.id, data);
      if (excused) return excused.groupId === groupId;
      const correction = normalizeCourseRequest(doc.id, data);
      if (correction) return correction.groupId === groupId;
      return true;
    }
    case "courseWeekReviews": {
      const ids = (doc.data() ?? {}).groupIds;
      return Array.isArray(ids) ? ids.includes(groupId) : ids !== undefined;
    }
    case "tasks": {
      const ref = (doc.data() ?? {}).sourceRef;
      return namesGroup(ref, groupId);
    }
    default:
      return true;
  }
}

/** The group, read by id: null when it is not there or its id cannot be one. */
async function readGroup(db: Firestore, groupId: string, read: Reader): Promise<CourseGroupDoc | null> {
  if (!isAddressableId(groupId)) return null;
  const snap = await read.get(db.collection("courseGroups").doc(groupId));
  if (!snap.exists) return null;
  const group = normalizeCourseGroup(snap.id, snap.data() ?? {});
  return isAddressableId(group.runId) ? group : null;
}

/**
 * What removing the group would do now, read outside any transaction: for
 * the board to say before the press whether it goes for good.
 */
export async function removalOf(db: Firestore, groupId: string): Promise<RemovalOutcome> {
  const read = readerOf();
  const group = await readGroup(db, groupId, read);
  if (!group) return { kind: "gone" };
  if (group.archived) return { kind: "archived", name: group.name };
  const traces = await removalTraces(db, group);
  return traces.length === 0 ? { kind: "deleted", name: group.name } : { kind: "kept", name: group.name, traces };
}

/**
 * Remove the group for good when nothing names it, deciding on what one
 * transaction reads; otherwise write nothing and say what keeps it. The only
 * write is the delete of the group's own document.
 */
export async function deleteEmptyGroup(db: Firestore, groupId: string): Promise<RemovalOutcome> {
  return db.runTransaction(async (tx): Promise<RemovalOutcome> => {
    const read = readerOf(tx);
    const group = await readGroup(db, groupId, read);
    if (!group) return { kind: "gone" };
    if (group.archived) return { kind: "archived", name: group.name };
    const traces = await removalTraces(db, group, tx);
    if (traces.length > 0) return { kind: "kept", name: group.name, traces };
    tx.delete(db.collection("courseGroups").doc(group.id));
    return { kind: "deleted", name: group.name };
  });
}
