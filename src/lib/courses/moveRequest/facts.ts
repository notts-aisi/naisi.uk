import "server-only";
import type { DocumentReference, DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId } from "@/lib/applications/intakes/collections";
import { normaliseIntakeSettings } from "@/lib/applications/intakes/normalise";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { groupSizeOf } from "@/lib/applications/intakes/placing/size";
import { campusLabel } from "@/lib/courses/campus";
import { MAX_OWN } from "@/lib/courses/excused/ask";
import { firstNameOfUser, readNamingProgramme } from "@/lib/courses/programmeLead";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { compareGroupsByMeeting, normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import {
  normalizeMoveRequest,
  normalizeVisitRequest,
  type MoveRequestDoc,
  type VisitRequestDoc,
} from "@/lib/firestore/courseMemberRequests";
import { COURSE_REQUESTS_COLLECTION } from "@/lib/firestore/courseRequests";
import { normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import { moveWeekFor, placeTakesMove, readNotHeld, runMoveRefusal } from "../staffMove/plan";
import type { Reader } from "../visit/plan";
import { visitRequestStandingRead, type VisitRequestStanding } from "../visitRequest/standing";
import { moveStandingsOf, type MoveRequestStanding } from "./standing";
import { groupChoiceDetailWords, groupChoiceTitleWords } from "./words";

/**
 * WHAT A PERSON'S OWN REQUEST TO CHANGE GROUP FOR GOOD IS ASKED FROM: their
 * place on the run, the run's groups, and their own requests of the two kinds
 * that change where they go, each with where it stands now. Read the same way
 * for the card, the form's page and the ask's transaction (`reader`: the
 * database, or the transaction), so the three can never disagree.
 *
 * WHO CAN ASK AT ALL is who the staff move could move (`placeTakesMove` and
 * `runMoveRefusal`, the staff move's own predicates): an active learner's
 * place in a group that still meets, told by Publish, of somebody who
 * facilitates no group of the run that still meets, on a run that takes a
 * move, with more than one live group and no incubator. Anybody else is
 * answered `none`, whatever the reason: no answer says a run exists.
 *
 * WHICH GROUPS ARE OFFERED ("Groups with a place", `groupsWithAPlace`): every
 * other group of the run that still meets, by the staff move's own count of
 * places (its capacity less its people now; no limit, no number), the full
 * ones left out, in the order of their usual meeting, Monday first. The week
 * is never asked: it is the staff move's rule at the approval's press.
 *
 * ON A RUN AN INTAKE OF A PER-COURSE TERM NAMES (`intakeNamingRun`, read here
 * as `intake`) a full group is offered too, marked full: somebody decides the
 * request, and a group's places are no wall there (the staff move asks the
 * placing board's size warning at the approval instead). And FULL MEANS WHAT
 * IT MEANS ON THE BOARD: a group is full at the board's size with the board's
 * count (`intakeGroupCount`, every facilitator and every seat in it, each
 * once, against `groupSizeOf`), so a group the approval would warn about is
 * never offered as having room, and its places left are the board's. The
 * board itself is staff's, so the two are worked out here from what the run
 * stores. On every other run a full group is left out, by the run's own
 * count, exactly as before.
 */

export type ChangeFacts = {
  run: CourseRunDoc;
  destroying: boolean;
  /** Every group of the run, archived ones included. */
  groups: CourseGroupDoc[];
  place: CourseEnrolmentDoc;
  /** The group they are in now. */
  from: CourseGroupDoc;
  /** The facilitators' first names, by uid, when asked for; empty otherwise. */
  firstNames: Map<string, string>;
  visitRequests: VisitRequestDoc[];
  moveRequests: MoveRequestDoc[];
  visitStandings: Map<string, VisitRequestStanding>;
  moveStandings: Map<string, MoveRequestStanding>;
  /**
   * The staff move's week rule can give a week at all: false when their
   * group has no session with a time, or none still to come, so no move
   * could ever be approved and nothing is offered.
   */
  movable: boolean;
  /**
   * On a run an intake of a per-course term names (`intakeNamingRun`): each
   * other group that still meets, counted and sized as its placing board
   * counts it (`intakeGroupCount`), by id. A full group is offered there too,
   * marked full, and the course's lead decides with the admins. Null on every
   * other run.
   */
  intake: { sizes: Map<string, { count: number; size: number }> } | null;
};

/**
 * One group offered, as the form draws it. `why` is the line under it, filled
 * by the form's page (`changeGroupPageFor`); null here. `full` is there, true,
 * only for a full group on a run that offers full groups, a run an intake
 * names (`ChangeFacts.intake`).
 */
export type ChangeGroupChoice = { groupId: string; name: string; words: string; detail: string; why: string | null; full?: true };

export async function readChangeFacts(
  reader: Reader,
  db: Firestore,
  runId: string,
  uid: string,
  now: Date,
  opts: { names: boolean },
): Promise<{ ok: true; facts: ChangeFacts } | { ok: false }> {
  const none = { ok: false } as const;
  if (!runId || runId.includes("/") || !uid || uid.includes("/")) return none;
  const [[runSnap, placeSnap], groupSnap, requestSnap] = await Promise.all([
    reader.getAll([db.collection("courseRuns").doc(runId), db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid))]),
    reader.query(db.collection("courseGroups").where("runId", "==", runId)),
    reader.query(db.collection(COURSE_REQUESTS_COLLECTION).where("subjectUid", "==", uid).where("runId", "==", runId).limit(MAX_OWN)),
  ]);
  const place = placeSnap?.exists ? normalizeCourseEnrolment(placeSnap.id, placeSnap.data() ?? {}) : null;
  if (!place || place.runId !== runId || place.uid !== uid || !runSnap?.exists) return none;
  // A seat Publish has not told them about takes no part: nothing is offered and an ask is refused.
  if (!placementIsTold(place)) return none;
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const destroying = (runSnap.data() ?? {}).destroying === true;
  if (runMoveRefusal(run, destroying) !== null) return none;
  const groups = groupSnap.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})).filter((group) => group.runId === run.id);
  const live = groups.filter((group) => !group.archived);
  if (live.length < 2 || !placeTakesMove(place, live)) return none;
  const from = live.find((group) => group.id === place.groupId) ?? null;
  if (!from) return none;
  const naming = await readNamingProgramme(db, run.id);
  if (naming?.kind === "incubator") return none;

  const get = async (ref: DocumentReference): Promise<DocumentSnapshot> => (await reader.getAll([ref]))[0];
  const visitRequests = requestSnap.docs
    .map((doc) => normalizeVisitRequest(doc.id, doc.data() ?? {}))
    .filter((each): each is VisitRequestDoc => each !== null && each.runId === run.id && each.subjectUid === uid);
  const moveRequests = requestSnap.docs
    .map((doc) => normalizeMoveRequest(doc.id, doc.data() ?? {}))
    .filter((each): each is MoveRequestDoc => each !== null && each.runId === run.id && each.subjectUid === uid)
    .sort((a, b) => (b.askedAt?.getTime() ?? 0) - (a.askedAt?.getTime() ?? 0));
  // A visit request's standing reads its host's register that week, as every reader of that kind reads it.
  const visitStandings = new Map<string, VisitRequestStanding>();
  for (const request of visitRequests) {
    visitStandings.set(request.id, await visitRequestStandingRead(get, db, { request, run, groups, place, now }));
  }
  const moveStandings = moveStandingsOf({ run, destroying, groups, place, moveRequests });

  // The staff move's week rule, against any other live group: its two
  // refusals that are about their own group alone say no move could be made.
  const other = live.find((group) => group.id !== from.id) ?? null;
  const notHeld = await readNotHeld((refs) => reader.getAll(refs), db, run, place, groups, now);
  const week = other ? moveWeekFor(run, place, groups, other, now, notHeld) : null;
  const movable = week !== null && (week.ok || (week.refusal.kind !== "old-has-none-set" && week.refusal.kind !== "old-has-none-left"));

  const firstNames = new Map<string, string>();
  if (opts.names) {
    const uids = [...new Set(live.filter((group) => group.id !== from.id).flatMap((group) => group.facilitatorUids))].filter((each) => each && !each.includes("/") && each !== uid);
    const snaps = await reader.getAll(uids.map((each) => db.collection("users").doc(each)));
    for (const snap of snaps) if (snap.exists) firstNames.set(snap.id, firstNameOfUser(snap.data() ?? {}));
  }
  // Read as the run's naming programme is above: whether an intake names the run is no fact of this transaction.
  const namedBy = await intakeNamingRun(db, run.id);
  const intake = namedBy ? { sizes: await intakeSizesOf(reader, db, namedBy, run.id, live.filter((group) => group.id !== from.id)) } : null;
  return { ok: true, facts: { run, destroying, groups, place, from, firstNames, visitRequests, moveRequests, visitStandings, moveStandings, movable, intake } };
}

/**
 * A group's count as its intake's placing board counts it (everybody its
 * column lists: every facilitator, and everybody placed in it, each once),
 * from what the run stores: its count of seats, with each facilitator whose
 * own seat is not one of them. `seatedHere` holds those of its facilitators
 * whose seat on the run is an active learner's in this group. Pure.
 */
export function intakeGroupCount(group: Pick<CourseGroupDoc, "memberCount" | "facilitatorUids">, seatedHere: ReadonlySet<string>): number {
  return group.memberCount + [...new Set(group.facilitatorUids)].filter((uid) => !seatedHere.has(uid)).length;
}

/**
 * Each of these groups, counted and sized as the intake's placing board
 * counts it: `intakeGroupCount` against `groupSizeOf` (the group's own places,
 * else the intake's people in a group, else 15). Reads the intake's settings
 * by id and each facilitator's seat on the run by id, through `reader`.
 */
async function intakeSizesOf(
  reader: Reader,
  db: Firestore,
  intake: { termId: string; intakeId: string },
  runId: string,
  groups: readonly CourseGroupDoc[],
): Promise<Map<string, { count: number; size: number }>> {
  const facilitators = [...new Set(groups.flatMap((group) => group.facilitatorUids))].filter((uid) => uid && !uid.includes("/"));
  const [settingsSnap, ...seatSnaps] = await reader.getAll([
    db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(intake.termId, intake.intakeId)),
    ...facilitators.map((uid) => db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid))),
  ]);
  const settings = normaliseIntakeSettings(settingsSnap?.id ?? "", settingsSnap?.exists ? settingsSnap.data() : {});
  // Where each facilitator's own seat is: an active learner's, in which group.
  const seatedIn = new Map<string, string>();
  facilitators.forEach((uid, at) => {
    const snap = seatSnaps[at];
    if (!snap?.exists) return;
    const seat = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
    if (seat.runId === runId && seat.uid === uid && seat.role === "learner" && seat.status === "active" && seat.groupId) seatedIn.set(uid, seat.groupId);
  });
  const out = new Map<string, { count: number; size: number }>();
  for (const group of groups) {
    const seatedHere = new Set(group.facilitatorUids.filter((uid) => seatedIn.get(uid) === group.id));
    out.set(group.id, { count: intakeGroupCount(group, seatedHere), size: groupSizeOf(group, settings.peoplePerGroup) });
  }
  return out;
}

/** The staff move's own count of places in a group now: its capacity less its people; null with no limit. */
export function placesLeftNow(group: Pick<CourseGroupDoc, "capacity" | "memberCount">): number | null {
  return group.capacity === null ? null : group.capacity - group.memberCount;
}

/**
 * Every other group that still meets, with its places left and whether it is
 * full now: by the staff move's own `targetOf` rule (the run's count against
 * the group's own places), or on a run an intake names by the placing
 * board's (`ChangeFacts.intake`, its count against its size).
 */
function otherLiveGroups(facts: Pick<ChangeFacts, "groups" | "from" | "intake">): Array<{ group: CourseGroupDoc; left: number | null; full: boolean }> {
  return facts.groups
    .filter((group) => !group.archived && group.id !== facts.from.id)
    .sort(compareGroupsByMeeting)
    .map((group) => {
      const board = facts.intake?.sizes.get(group.id) ?? null;
      const left = board ? board.size - board.count : placesLeftNow(group);
      return { group, left, full: left !== null && left <= 0 };
    });
}

/**
 * "Groups with a place": the groups the form offers, full ones left out; on
 * a run an intake names (`intake`), every group, a full one marked full with
 * no count of places.
 */
export function groupsWithAPlace(facts: Pick<ChangeFacts, "groups" | "from" | "firstNames" | "intake">): ChangeGroupChoice[] {
  return otherLiveGroups(facts)
    .filter((each) => facts.intake !== null || !each.full)
    .map(({ group, left, full }) => ({
      groupId: group.id,
      name: group.name.trim() || "Untitled group",
      words: groupChoiceTitleWords(group.name, group.session),
      detail: groupChoiceDetailWords({
        campus: campusLabel(group.campus),
        room: group.session.location ?? "",
        facilitatorFirstNames: group.facilitatorUids.map((each) => facts.firstNames.get(each) ?? "").filter(Boolean),
        // A full group says so by its mark, never by a count of nought or less.
        placesLeft: full ? null : left,
      }),
      why: null,
      ...(full ? { full: true as const } : {}),
    }));
}

/**
 * What an ask for `toGroupId` would meet now: offered, full, or not offered
 * at all. A full group is offered too on a run an intake names (`intake`):
 * there it can be asked for, and the approval asks the size.
 */
export function choiceStateOf(facts: Pick<ChangeFacts, "groups" | "from" | "intake">, toGroupId: string): "offered" | "full" | "not-offered" {
  const found = otherLiveGroups(facts).find((each) => each.group.id === toGroupId);
  if (!found) return "not-offered";
  return found.full && facts.intake === null ? "full" : "offered";
}
