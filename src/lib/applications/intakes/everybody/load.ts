import "server-only";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { canReadApplication, opensProgrammeGroups, roleOnProgramme } from "@/lib/applications/access";
import { holdingOf } from "@/lib/applications/decisions";
import { RUNS_COLLECTION, readRun } from "@/lib/applications/handover/run";
import { own } from "@/lib/applications/keys";
import type { ApplicationDoc, DecisionDoc, ProgrammeSettings } from "@/lib/applications/model";
import { isId, type ApplicationForm } from "@/lib/applications/normalise";
import { listPlaceHolders } from "@/lib/applications/people/load";
import { programmePeople, type PeopleGroup, type PeopleSeat } from "@/lib/applications/people/model";
import { loadTermForHub } from "@/lib/applications/repo";
import { rankedProgrammes } from "@/lib/applications/sections";
import { listDecisions, listSentApplications } from "@/lib/applications/staffRepo";
import { isTimed } from "@/lib/applications/freedPlaces/groups";
import { groupTagOf } from "@/lib/courses/programmeAttendance";
import { coverIsLive } from "@/lib/courses/registerCover/model";
import { londonDateKey } from "@/lib/courses/weekPlan";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeCourseAttendance } from "@/lib/firestore/courseAttendance";
import { normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { compareGroupsByMeeting, normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { UNNAMED_APPLICANT } from "@/lib/applications/review/people";
import { nameOnRecord } from "@/lib/applications/handover/holders";
import type { IntakeApplicationDoc } from "../apply/model";
import { normaliseIntakeApplication } from "../apply/normalise";
import { holdsAPlace } from "../apply/replyRules";
import { INTAKE_APPLICATIONS_COLLECTION, isIdPart } from "../collections";
import { isPerCourseReading } from "../normalise";
import {
  accountFactOf,
  everybodyView,
  formSentPlace,
  holdersOf,
  intakeSentPlace,
  placeHolds,
  placeOf,
  type AccountFact,
  type CoverFact,
  type EverybodyReader,
  type EverybodyView,
  type GroupRef,
  type HubPlaces,
  type HubSeat,
  type ParticipantFact,
  type SeatFact,
} from "./model";

/**
 * EVERYBODY ON ONE COURSE IN A TERM, READ ON THE SERVER: the list behind an
 * intake's People, for a term of either kind, and the narrow answer the
 * course hub's screens read (`hubPlacesOn`). The list itself is worked out in
 * `./model.ts`; this file decides who may have it, and reads.
 *
 * ## Who is given it
 *
 * An admin, and the lead of THIS course, held to the lead's bar at the point
 * of use (`roleOnProgramme`, `opensProgrammeGroups`: the Groups and People
 * tabs' own gate), decided from the term's own document before the run or
 * anybody on it is read. A reviewer of the course is answered `not-yours`;
 * everybody else (signed out, a member, somebody taking the course, a
 * facilitator, the lead of another course, committee with no role on it, and
 * a view-as session, which IS the member it views as) is answered `none`, as
 * for a course that is not there. Never an empty list.
 *
 * ## What is read, for a course of about 40 people
 *
 *  - the term (one document) and the run it names (one document);
 *  - the run's groups, its seats, and the registers that name somebody given
 *    a session (each one equality on `runId`, the last with one more on
 *    `cover.kind`, so no declared index);
 *  - every site admin (one equality on `role`);
 *  - the accounts named, by id, in one read: the lead, the reviewers, the
 *    facilitators, anybody covering, and the people offered a place;
 *  - for an intake: the intake's applications (one equality on its two ids),
 *    and for each person holding a place, their own applications to the term
 *    (one equality on two fields each), to see a place on another course;
 *  - for a programme on a combined form, once decisions have gone out: the
 *    form's sent applications and its decisions, as the People tab reads them.
 *
 * WHAT IS WRITTEN: nothing.
 */

export type EverybodyOutcome =
  | { status: "ok"; view: EverybodyView }
  /** No such term or course on it, or no role on it. */
  | { status: "none" }
  /** A role on the course that is neither an admin's nor its lead's. Only the term was read. */
  | { status: "not-yours" };

export type EverybodyGate = { ok: true; reader: EverybodyReader } | { ok: false; status: "none" | "not-yours" };

/**
 * WHO MAY HAVE THE LIST: an admin, or this course's lead while they meet the
 * lead's bar. Pure: asked of the session and the term's own document, before
 * anything else is read.
 */
export function everybodyGate(
  actor: SessionUser | null | undefined,
  form: Pick<ApplicationForm, "programmeIds" | "programmes">,
  programmeId: string,
): EverybodyGate {
  if (!actor || !actor.uid) return { ok: false, status: "none" };
  const role = roleOnProgramme(actor, form, programmeId);
  if (role === null) return { ok: false, status: "none" };
  if (!opensProgrammeGroups(role)) return { ok: false, status: "not-yours" };
  return { ok: true, reader: role === "admin" ? "admin" : "lead" };
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

type RunFacts = { id: string; trackLeadUids: string[] };

/** The run the course names, while it is on the site and not being destroyed. */
async function runOf(db: Firestore, runId: string | null): Promise<RunFacts | null> {
  if (!runId || !isId(runId)) return null;
  const snap = await db.collection(RUNS_COLLECTION).doc(runId).get();
  const read = snap.exists ? readRun(snap.id, snap.data()) : null;
  if (!read || read.destroying) return null;
  return { id: read.run.id, trackLeadUids: read.run.trackLeadUids };
}

/** The run's groups that still meet, in the order every tab lists them. One equality on one field. */
async function liveGroupsOf(db: Firestore, runId: string): Promise<CourseGroupDoc[]> {
  const snap = await db.collection("courseGroups").where("runId", "==", runId).get();
  return snap.docs
    .map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {}))
    .filter((group) => !group.archived && group.runId === runId)
    .sort(compareGroupsByMeeting);
}

const groupNameOf = (group: Pick<CourseGroupDoc, "name">) => group.name.trim() || "Untitled group";

/** Each learner's seat on the run, by uid. One equality on one field. */
async function seatsOf(db: Firestore, runId: string): Promise<Map<string, SeatFact>> {
  const snap = await db.collection("courseEnrolments").where("runId", "==", runId).get();
  const seats = new Map<string, SeatFact>();
  for (const doc of snap.docs) {
    const seat = normalizeCourseEnrolment(doc.id, doc.data() ?? {});
    if (seat.runId !== runId || seat.role !== "learner" || !seat.uid) continue;
    seats.set(seat.uid, { groupId: seat.groupId, status: seat.status, told: placementIsTold(seat), leftAt: seat.droppedOutAt });
  }
  return seats;
}

/**
 * The sessions of the run given to somebody, while each cover holds: the
 * registers whose cover was given (two equalities, no declared index), kept
 * only while `coverIsLive`. A cover a lead or an admin took for themselves is
 * not read: they hold the Lead or Admin pill already.
 */
async function coversOf(db: Firestore, runId: string, now: Date): Promise<CoverFact[]> {
  const snap = await db.collection("courseAttendance").where("runId", "==", runId).where("cover.kind", "==", "given").get();
  const out: CoverFact[] = [];
  for (const doc of snap.docs) {
    const register = normalizeCourseAttendance(doc.id, doc.data() ?? {});
    const cover = register.cover;
    if (register.runId !== runId || !cover || cover.kind !== "given" || !cover.until || !coverIsLive(cover, now)) continue;
    out.push({ byUid: cover.byUid, groupId: register.groupId, weekNumber: register.weekNumber, occurrence: register.occurrence, until: cover.until });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The people offered a place
// ---------------------------------------------------------------------------

/** An intake's applications, by uid: those sent a place or an invitation. One equality on each of two fields. */
async function intakeApplicationsOf(db: Firestore, termId: string, intakeId: string): Promise<IntakeApplicationDoc[]> {
  const snap = await db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).where("intakeId", "==", intakeId).get();
  const out: IntakeApplicationDoc[] = [];
  for (const doc of snap.docs) {
    const application = normaliseIntakeApplication(doc.id, doc.data());
    if (application && application.termId === termId && application.intakeId === intakeId && application.result) out.push(application);
  }
  return out;
}

/** The name an intake's application carries, as the hand-over writes it onto the run's row. */
const intakeNameOnRecord = (application: IntakeApplicationDoc): string =>
  application.displayName.trim() || application.sharedSnapshot?.aboutYou.preferredName.trim() || UNNAMED_APPLICANT;

/**
 * Whether each of these people holds a place on another intake of the term:
 * their own applications to the term (one equality on each of two fields, as
 * the send and the reply ask it), by `holdsAPlace`.
 */
async function secondPlacesOf(db: Firestore, termId: string, intakeId: string, uids: readonly string[]): Promise<Set<string>> {
  const found = await Promise.all(
    uids.map(async (uid) => {
      const snap = await db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).where("uid", "==", uid).get();
      return snap.docs.some((doc) => {
        const other = normaliseIntakeApplication(doc.id, doc.data());
        return other !== null && other.termId === termId && other.uid === uid && other.intakeId !== intakeId && holdsAPlace(other);
      })
        ? uid
        : null;
    }),
  );
  return new Set(found.filter((uid): uid is string => uid !== null));
}

/** Everybody an intake sent a place or an invitation to, with their place. */
async function intakeParticipants(
  db: Firestore,
  termId: string,
  intakeId: string,
  seats: ReadonlyMap<string, SeatFact>,
  groups: ReadonlyMap<string, GroupRef>,
  withSecondPlaces: boolean,
): Promise<ParticipantFact[]> {
  const sent = (await intakeApplicationsOf(db, termId, intakeId))
    .map((application) => ({ application, sent: intakeSentPlace(application) }))
    .filter((each): each is { application: IntakeApplicationDoc; sent: NonNullable<ReturnType<typeof intakeSentPlace>> } => each.sent !== null);
  const holding = sent
    .filter(({ application, sent: place }) => placeHolds(placeOf(place, seats.get(application.uid) ?? null, groups, false)))
    .map(({ application }) => application.uid);
  const second = withSecondPlaces && holding.length > 0 ? await secondPlacesOf(db, termId, intakeId, holding) : new Set<string>();
  return sent.map(({ application, sent: place }) => ({
    uid: application.uid,
    nameOnRecord: intakeNameOnRecord(application),
    place: placeOf(place, seats.get(application.uid) ?? null, groups, second.has(application.uid)),
  }));
}

/**
 * Everybody on a combined form's programme, by the People tab's own model
 * (`programmePeople`), fed the same reads the tab makes, so the two cannot
 * disagree about who holds a place, who is invited and who gave one back.
 * Nobody until decisions have gone out.
 */
async function formParticipants(
  db: Firestore,
  actor: SessionUser,
  form: ApplicationForm,
  programme: Pick<ProgrammeSettings, "id">,
  groupDocs: readonly CourseGroupDoc[],
  runId: string | null,
  seats: ReadonlyMap<string, SeatFact>,
  groups: ReadonlyMap<string, GroupRef>,
  now: Date,
): Promise<ParticipantFact[]> {
  if (form.decisionsSentAt === null) return [];
  const [applications, decisions] = await Promise.all([listSentApplications(db, form), listDecisions(db, form.round.id)]);
  const facilitating = new Set(groupDocs.flatMap((group) => group.facilitatorUids));
  const peopleGroups: PeopleGroup[] = groupDocs.map((group) => ({
    id: group.id,
    name: groupNameOf(group),
    tag: groupTagOf(groupNameOf(group)),
    session:
      runId !== null && isTimed(group, runId)
        ? { weekday: group.session.weekday, startTimeLocal: group.session.startTimeLocal, durationMinutes: group.session.durationMinutes }
        : null,
  }));
  const peopleSeats = new Map<string, PeopleSeat>();
  for (const [uid, seat] of seats) {
    const left = seat.status === "withdrawn" || seat.status === "removed";
    peopleSeats.set(uid, {
      groupId: seat.groupId,
      left: left ? { at: seat.leftAt, by: seat.status === "removed" ? "staff" : "themselves" } : null,
      told: seat.told,
      facilitates: facilitating.has(uid),
      active: seat.status === "active",
    });
  }
  const model = programmePeople({
    form,
    programmeId: programme.id,
    applications,
    decisions,
    // The review screens' own rule for who may open one application: an
    // admin every one, the lead those that ranked or joined their programme.
    viewer: { uid: actor.uid, canRead: (ranked, joined) => canReadApplication(actor, form, ranked, joined) },
    groups: peopleGroups,
    seats: peopleSeats,
    programmePath: "",
    runNamed: runId !== null,
    today: londonDateKey(now),
  });
  const byUid = new Map(applications.map((application) => [application.uid, application] as const));
  const invitable = new Set(form.programmeIds);
  const out: ParticipantFact[] = [];
  for (const row of model.rows) {
    const application = byUid.get(row.uid);
    if (!application?.sent) continue;
    const sent = formSentPlace(row.category, application, programme.id, form.placeConfirmBy);
    out.push({
      uid: row.uid,
      nameOnRecord: nameOnRecord(application),
      place: placeOf(sent, seats.get(row.uid) ?? null, groups, holdsTwoPlaces(form, programme.id, application, decisions.get(row.uid) ?? null, invitable)),
    });
  }
  return out;
}

/** A combined form's own answer to whether somebody holds a place here and on another of its programmes. */
function holdsTwoPlaces(
  form: ApplicationForm,
  programmeId: string,
  application: ApplicationDoc,
  decision: DecisionDoc | null,
  invitable: ReadonlySet<string>,
): boolean {
  if (!application.sent) return false;
  const ranked = rankedProgrammes(form, application.sent).map((programme) => programme.id);
  const { places } = holdingOf({ uid: application.uid, ranked, decision, application }, invitable);
  return places.includes(programmeId) && places.some((id) => id !== programmeId);
}

// ---------------------------------------------------------------------------
// The accounts named
// ---------------------------------------------------------------------------

/** Every site admin, and their accounts. One equality on one field. */
async function adminsOf(db: Firestore): Promise<Map<string, AccountFact>> {
  const snap = await db.collection("users").where("role", "==", "admin").get();
  const out = new Map<string, AccountFact>();
  for (const doc of snap.docs) {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    if (data.role === "admin") out.set(doc.id, accountFactOf(doc.id, data));
  }
  return out;
}

/** These accounts, by id, in one read. An account that is gone has no entry. */
async function accountsOf(db: Firestore, uids: readonly string[]): Promise<Map<string, AccountFact>> {
  const wanted = [...new Set(uids.filter((uid) => isIdPart(uid)))];
  const out = new Map<string, AccountFact>();
  if (wanted.length === 0) return out;
  const snaps: DocumentSnapshot[] = await db.getAll(...wanted.map((uid) => db.collection("users").doc(uid)));
  for (const snap of snaps) {
    if (snap.exists) out.set(snap.id, accountFactOf(snap.id, (snap.data() ?? {}) as Record<string, unknown>));
  }
  return out;
}

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

/**
 * EVERYBODY ON ONE COURSE IN A TERM, for an admin or the course's lead. A
 * term of either kind (`loadTermForHub`): an intake of a per-course term, or
 * a programme on a combined form.
 */
export async function loadEverybodyOnIntake(
  db: Firestore,
  actor: SessionUser | null,
  termId: string,
  intakeId: string,
  now: Date = new Date(),
): Promise<EverybodyOutcome> {
  if (!isId(termId) || !isId(intakeId)) return { status: "none" };
  const form = await loadTermForHub(db, termId);
  if (!form) return { status: "none" };
  const programme = own(form.programmes, intakeId);
  if (!programme) return { status: "none" };
  // Who may, from the term's own document, before anything else is read.
  const gate = everybodyGate(actor, form, intakeId);
  if (!gate.ok || !actor) return { status: gate.ok ? "none" : gate.status };

  const perCourse = isPerCourseReading(form);
  const run = await runOf(db, programme.runId);
  const [groupDocs, seats, covers, admins] = await Promise.all([
    run ? liveGroupsOf(db, run.id) : Promise.resolve([] as CourseGroupDoc[]),
    run ? seatsOf(db, run.id) : Promise.resolve(new Map<string, SeatFact>()),
    run ? coversOf(db, run.id, now) : Promise.resolve([] as CoverFact[]),
    adminsOf(db),
  ]);
  const groups = new Map(groupDocs.map((group) => [group.id, { id: group.id, name: groupNameOf(group) }] as const));
  const participants = perCourse
    ? await intakeParticipants(db, form.round.id, programme.id, seats, groups, true)
    : await formParticipants(db, actor, form, programme, groupDocs, run?.id ?? null, seats, groups, now);

  const named = [
    programme.leadUid ?? "",
    ...programme.reviewerUids,
    ...(run?.trackLeadUids ?? []),
    ...groupDocs.flatMap((group) => group.facilitatorUids),
    ...covers.map((cover) => cover.byUid),
    ...participants.map((participant) => participant.uid),
  ].filter((uid) => uid && !admins.has(uid));
  const accounts = new Map([...admins, ...(await accountsOf(db, named))]);

  const view = everybodyView(
    {
      termKind: perCourse ? "per-course" : "combined",
      termId: form.round.id,
      intakeId: programme.id,
      courseName: programme.shortName.trim() || programme.name.trim(),
      runId: run?.id ?? null,
      leadUid: programme.leadUid,
      reviewerUids: programme.reviewerUids,
      groups: groupDocs.map((group) => ({ id: group.id, name: groupNameOf(group), facilitatorUids: group.facilitatorUids })),
      trackLeadUids: run?.trackLeadUids ?? [],
      covers,
      participants,
      adminUids: [...admins.keys()],
      accounts,
    },
    { kind: gate.reader, role: actor.role },
  );
  return { status: "ok", view };
}

// ---------------------------------------------------------------------------
// The narrow answer the course hub reads
// ---------------------------------------------------------------------------

const NO_PLACES = (): HubPlaces => ({ holders: [], seats: new Map() });

/**
 * WHO HOLDS A PLACE ON THIS COURSE, AND EACH ONE'S SEAT ON ITS RUN, for a
 * term of either kind, as the hub's screens already ask a combined form
 * (`listPlaceHolders`): a combined form is answered by exactly that call, and
 * an intake by the same rule as the list (`holdsAPlace` on the person's own
 * application, and not somebody who has left the run or been taken off it).
 *
 * For an admin and the course's lead (`everybodyGate`), as every screen that
 * asks it is today; nothing for anybody else. `form` is the term as the
 * caller read it, through `loadTermForHub` or `loadForm`.
 */
export async function hubPlacesOn(
  db: Firestore,
  actor: SessionUser | null,
  form: ApplicationForm,
  programmeId: string,
): Promise<HubPlaces> {
  const programme = own(form.programmes, programmeId);
  if (!programme || !everybodyGate(actor, form, programmeId).ok) return NO_PLACES();
  const run = await runOf(db, programme.runId);
  const seats = run ? await seatsOf(db, run.id) : new Map<string, SeatFact>();
  const holders = isPerCourseReading(form)
    ? holdersOf(await intakeParticipants(db, form.round.id, programme.id, seats, new Map(), false))
    : await listPlaceHolders(db, form, programme.id);
  const out = new Map<string, HubSeat>();
  for (const holder of holders) {
    const seat = seats.get(holder.uid);
    if (seat && (seat.status === "active" || seat.status === "completed")) out.set(holder.uid, { groupId: seat.groupId, told: seat.told });
  }
  return { holders, seats: out };
}
