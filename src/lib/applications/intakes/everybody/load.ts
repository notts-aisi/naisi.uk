import "server-only";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { canReadApplication, opensProgrammeGroups, roleOnProgramme } from "@/lib/applications/access";
import { placementFor } from "@/lib/applications/decisions";
import { RUN_APPLICATIONS_COLLECTION, RUNS_COLLECTION, readRun } from "@/lib/applications/handover/run";
import { own } from "@/lib/applications/keys";
import { leadsOf } from "@/lib/applications/leads";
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
import { readRunLead } from "@/lib/courses/programmeLead";
import { runStaffingOf } from "@/lib/courses/runStaffing";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeCourseApplication, rowIsServedTo } from "@/lib/firestore/courseApplications";
import { normalizeCourseAttendance } from "@/lib/firestore/courseAttendance";
import { groupAnswerAsked, normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { compareGroupsByMeeting, normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { UNNAMED_APPLICANT } from "@/lib/applications/review/people";
import { nameOnRecord } from "@/lib/applications/handover/holders";
import type { IntakeApplicationDoc } from "../apply/model";
import { normaliseIntakeApplication, readKeptBack } from "../apply/normalise";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "../collections";
import { readSecondPlacesSent } from "../decide/read";
import { isPerCourseReading } from "../normalise";
import {
  FALLBACK_NAME,
  accountFactOf,
  everybodyView,
  formSentPlace,
  holdersOf,
  intakeSentPlace,
  nameSeenBy,
  placeOf,
  sentWithoutOffer,
  type AccountFact,
  type CoverFact,
  type EverybodyReader,
  type EverybodyView,
  type GroupRef,
  type HubPlaces,
  type HubSeat,
  type OnFile,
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
 * any view-as session, whoever it views as) is answered `none`, as for a
 * course that is not there. Never an empty list. A view-as session is refused
 * by its marker before anything is read, as the staff routes' own guard
 * refuses one: its session IS the member viewed, so the gate alone would let
 * a session viewing the lead read as the lead.
 *
 * ## What is read, for a course of about 40 people
 *
 *  - the term (one document) and the run it names (one document);
 *  - the run's groups, its seats, and the registers that name somebody given
 *    a session (each one equality on `runId`, the last with one more on
 *    `cover.kind`, so no declared index);
 *  - every site admin (one equality on `role`);
 *  - with a session given to somebody, who leads the programme naming the run
 *    (`readRunLead`, the one door: the terms of both kinds and the lead's own
 *    account);
 *  - the accounts named, by id, in one read: the lead, the reviewers, the
 *    facilitators, anybody covering, the people offered a place, and whoever
 *    gave a place by hand;
 *  - for an intake: the intake's applications sent a place or an invitation
 *    (equalities on its two ids, and the result's outcome among the two),
 *    and which of the places sent were sent as a second place, off those
 *    people's own decisions read by their ids, through the deciders' own
 *    reader (`readSecondPlacesSent`, which asks the reader's role on THIS
 *    intake again); never another intake's record, and nothing that grows
 *    with the applications nobody has sent anything;
 *  - for an intake with a run, the run's own rows (one equality on `runId`,
 *    four fields of each), for who the run has accepted with no offer or
 *    invitation sent, kept only where `rowIsServedTo` serves the row to the
 *    reader (for a lead, with their standing on the run, `runStaffingOf`,
 *    which reads the terms); about one row per place the run has given, some
 *    forty for a course of forty. For the people the run alone places (none
 *    on an ordinary course): their own application's document on this
 *    intake, by id, in one read, two fields of each (a field mask), for
 *    whether one is on file at all and whether it is kept back (not read for
 *    the hub's answer of who holds a place, which uses neither); and their
 *    accounts, by id, in one read before the rest, not read again;
 *  - for a programme on a combined form, once decisions have gone out: the
 *    form's sent applications and its decisions, as the People tab reads them.
 *
 * ## The people the run alone places, and the lead's list
 *
 * One rule, for an admin and the intake's lead alike: EVERY learner's seat
 * on the run is listed, gated by nothing but the list's own gate; an
 * accepted row with no seat is listed only where `rowIsServedTo` serves it
 * to the reader, the gate every staff reader of the run's rows asks. An
 * admin is served every row. So the lead's list is shorter than an admin's
 * in two cases, both of an accepted row with no seat: a row another
 * programme's hand-over wrote on this run; and, while more than one
 * programme in any term names this run (when nobody is its lead to
 * `runStaffingOf`), every row a form's hand-over wrote, this intake's own
 * included. A row made by hand (from no form) is served to both. Somebody
 * with a seat is listed to both, whatever their row says. `hubPlacesOn`, and
 * so `holdsPlaceOnIntake`, answers each reader from the same reads, so their
 * answer is always their list's.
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
    seats.set(seat.uid, {
      groupId: seat.groupId,
      status: seat.status,
      told: placementIsTold(seat),
      leftAt: seat.droppedOutAt,
      // Asked to accept their group and not answered: the day they were asked to answer by, while it stands.
      groupAnswerBy: groupAnswerAsked(seat) ? (seat.groupReplyBy ?? null) : null,
    });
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

/**
 * The results that are a place or an invitation sent, or a place withdrawn before it was answered: the only
 * applications the list has anybody from. A withdrawn place is read so the list says so (`withdrawn`, in no filter),
 * and never as a place.
 */
const SENT_OUTCOMES = ["accept", "invitation", "withdrawn"];

/**
 * An intake's applications sent a place or an invitation, by uid: one
 * equality on each of two fields and the result's outcome among the two, so
 * the read is the people sent something and never grows with the
 * applications nobody has sent anything.
 */
async function intakeApplicationsOf(db: Firestore, termId: string, intakeId: string): Promise<IntakeApplicationDoc[]> {
  const snap = await db
    .collection(INTAKE_APPLICATIONS_COLLECTION)
    .where("termId", "==", termId)
    .where("intakeId", "==", intakeId)
    .where("result.outcome", "in", SENT_OUTCOMES)
    .get();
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
 * Whether this intake's place was given as a second place, as its own record
 * says: an invitation carries the admin who made it one (`secondPlaceByUid`,
 * on the person's own application), and an accept was sent as one when the
 * send marked its decision (`secondSent`, read by the deciders' reader). A
 * place staff ended that an admin put back beside another carries the same
 * mark as an invitation, whatever gave it.
 */
function intakeSecondPlace(application: Pick<IntakeApplicationDoc, "uid" | "result" | "secondPlaceByUid">, secondSent: ReadonlySet<string>): boolean {
  if (application.secondPlaceByUid !== null) return true;
  return application.result?.outcome === "accept" && secondSent.has(application.uid);
}

/**
 * Who has an ACCEPTED row on the run, by uid, among the rows served to the
 * reader (`rowIsServedTo`, with their own standing on the run): every row to
 * an admin; to the intake's lead the rows their intake's hand-over wrote and
 * those made by hand. One equality on one field, the status told apart here,
 * so the read is the run's rows (one per place it has given, and each given
 * back), never another run's, and only four fields of each.
 */
async function acceptedRowsOf(db: Firestore, actor: SessionUser, run: RunFacts): Promise<Set<string>> {
  const staffing = await runStaffingOf(db, actor, run);
  const snap = await db.collection(RUN_APPLICATIONS_COLLECTION).where("runId", "==", run.id).select("runId", "uid", "status", "fromForm").get();
  const out = new Set<string>();
  for (const doc of snap.docs) {
    const row = normalizeCourseApplication(doc.id, doc.data() ?? {});
    if (row.runId !== run.id || row.status !== "accepted" || !row.uid || !rowIsServedTo(row, staffing)) continue;
    out.add(row.uid);
  }
  return out;
}

/** The name the reader sees for each of these people, who no record names. */
type NamesOf = (uids: readonly string[]) => Promise<ReadonlyMap<string, string>>;

/**
 * Names people no record names from their accounts, by the list's own rule
 * (`nameSeenBy`, for the reader's role), never from anything else. Each
 * account is read once, by id, and kept in `read` for the caller; one already
 * there is not read again.
 */
function namerFor(db: Firestore, reader: Pick<SessionUser, "role">, read: Map<string, AccountFact>): NamesOf {
  const viewer = { role: reader.role };
  return async (uids) => {
    for (const [uid, account] of await accountsOf(db, uids.filter((uid) => !read.has(uid)))) read.set(uid, account);
    return new Map(uids.map((uid) => [uid, nameSeenBy(viewer, read.get(uid), FALLBACK_NAME)] as const));
  };
}

/** What is on file at each of these people's own id on this intake; nobody missing reads as nothing. */
type OnFileOf = (uids: readonly string[]) => Promise<ReadonlyMap<string, OnFile>>;

/** The two fields of an application that say what is on file: whose record it is, and whether it is kept back. */
const ON_FILE_FIELDS = ["via", "keptBack"];

/**
 * What these people have on file on this intake: a document at their own id
 * (`intakeApplicationId`), read by id in one read bounded by how many they
 * are, and of each only the two fields that say (`ON_FILE_FIELDS`, the read's
 * field mask). An invitation's record is no application, so it reads as
 * nothing; an application kept back for a check (by the normaliser's own
 * reading, `readKeptBack`) as kept back; any other document there as an
 * application (a place given by hand is none either). Nothing of it is handed
 * on but that.
 */
function applicationsOnFile(db: Firestore, termId: string, intakeId: string): OnFileOf {
  return async (uids) => {
    const byId = new Map(uids.filter((uid) => isIdPart(uid)).map((uid) => [intakeApplicationId(termId, intakeId, uid), uid] as const));
    const out = new Map<string, OnFile>();
    if (byId.size === 0) return out;
    const refs = [...byId.keys()].map((id) => db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(id));
    const snaps: DocumentSnapshot[] = await db.getAll(...refs, { fieldMask: ON_FILE_FIELDS });
    for (const snap of snaps) {
      const uid = byId.get(snap.id);
      if (!uid || !snap.exists) continue;
      const stored = (snap.data() ?? {}) as Record<string, unknown>;
      // An invitation's record, and a place given by hand, are no application.
      if (stored.via === "invitation" || stored.via === "hand") continue;
      out.set(uid, readKeptBack(stored.keptBack) !== null ? "kept-back" : "application");
    }
    return out;
  };
}

/**
 * EVERYBODY ON AN INTAKE, with their place: everybody it sent a place or an
 * invitation to, and then everybody its run holds a place for that no offer
 * and no invitation gave (`place.placeWithoutOffer`, with `noApplication`
 * when no application of theirs is on file here at all):
 *
 *  1. a LEARNER'S SEAT on the run, of anybody not listed already, laid over a
 *     place held and not yet placed (`sentWithoutOffer`) by the rule every
 *     place follows (`placeOf`): placed in their group, told or not; in no
 *     group yet; finished; left; taken off;
 *  2. an ACCEPTED ROW on the run, of anybody with neither a seat nor an
 *     application sent a place, where the row is served to the reader: holding
 *     a place, in no group yet.
 *
 * Somebody put on the course who facilitates a group too is a facilitator and
 * a participant, once (`rolesOf` gives one person both roles). A
 * facilitator's own seat is no place (`seatsOf` reads learners' seats alone).
 *
 * WHICH WINS when the run and an application on file disagree. An application
 * that was sent a place or an invitation is read first, and the seat is laid
 * over it by `placeOf`, never put in its place. Beside an ACTIVE seat, the
 * person's own answer wins: a "No thanks" to an invitation, or an "I can't
 * make it", stays their answer, holding nothing, with the seat's group shown
 * for staff to see the two disagree; it is the person's own word, on the
 * record their own page is drawn from. Beside any other seat the seat wins,
 * as it does for everybody: a completed seat reads finished (a place held), a
 * withdrawn one left, a removed one taken off. An application that gave no
 * place (not sent, on hold, told not this time, kept back, or an invitation
 * whose result was withdrawn) is never read by the list's own read, so the
 * run's seat or row is the place, and the person is on the course with no
 * state of their own.
 */
async function intakeParticipants(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  run: RunFacts | null,
  seats: ReadonlyMap<string, SeatFact>,
  groups: ReadonlyMap<string, GroupRef>,
  secondSentOf: (acceptedUids: string[]) => Promise<ReadonlySet<string>>,
  namesOf: NamesOf,
  onFileOf: OnFileOf,
): Promise<ParticipantFact[]> {
  const out: ParticipantFact[] = [];
  const [applications, accepted] = await Promise.all([
    intakeApplicationsOf(db, termId, intakeId),
    run ? acceptedRowsOf(db, actor, run) : Promise.resolve(new Set<string>()),
  ]);
  // Which accepts went as a second place: off those people's own decisions alone.
  const secondSent = await secondSentOf(applications.filter((application) => application.result?.outcome === "accept").map((application) => application.uid));
  for (const application of applications) {
    const sent = intakeSentPlace(application);
    if (!sent) continue;
    out.push({
      uid: application.uid,
      nameOnRecord: intakeNameOnRecord(application),
      place: placeOf(sent, seats.get(application.uid) ?? null, groups, intakeSecondPlace(application, secondSent)),
    });
  }
  const listed = new Set(out.map((participant) => participant.uid));
  const bySeat = [...seats.keys()].filter((uid) => !listed.has(uid));
  const byRow = [...accepted].filter((uid) => !listed.has(uid) && !seats.has(uid));
  const runOnly = [...bySeat, ...byRow];
  if (runOnly.length === 0) return out;
  const [names, onFile] = await Promise.all([namesOf(runOnly), onFileOf(runOnly)]);
  for (const uid of runOnly) {
    out.push({
      uid,
      nameOnRecord: names.get(uid) ?? FALLBACK_NAME,
      place: placeOf(sentWithoutOffer(onFile.get(uid) ?? "nothing"), seats.get(uid) ?? null, groups, false),
    });
  }
  return out;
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
  const out: ParticipantFact[] = [];
  for (const row of model.rows) {
    const application = byUid.get(row.uid);
    if (!application?.sent) continue;
    const sent = formSentPlace(row.category, application, programme.id, form.placeConfirmBy);
    out.push({
      uid: row.uid,
      nameOnRecord: nameOnRecord(application),
      place: placeOf(sent, seats.get(row.uid) ?? null, groups, formSecondPlace(form, programme.id, application, decisions.get(row.uid) ?? null)),
    });
  }
  return out;
}

/**
 * Whether this programme's place was given as a second place, as the
 * decision says: an admin's exception names the programme, and it is not the
 * place the person's own ranking gave them (`placementFor`).
 */
function formSecondPlace(form: ApplicationForm, programmeId: string, application: ApplicationDoc, decision: DecisionDoc | null): boolean {
  if (!application.sent || !decision?.exception?.programmeIds.includes(programmeId)) return false;
  const ranked = rankedProgrammes(form, application.sent).map((programme) => programme.id);
  return placementFor(ranked, decision) !== programmeId;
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
  if (await viewingAs(actor)) return { status: "none" };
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
  // The accounts read so far: the admins', then any the run alone names a participant by.
  const read = new Map(admins);
  const [participants, runLead] = await Promise.all([
    perCourse
      ? intakeParticipants(
          db,
          actor,
          form.round.id,
          programme.id,
          run,
          seats,
          groups,
          (uids) => readSecondPlacesSent(db, actor, form.round.id, programme.id, uids),
          namerFor(db, actor, read),
          applicationsOnFile(db, form.round.id, programme.id),
        )
      : formParticipants(db, actor, form, programme, groupDocs, run?.id ?? null, seats, groups, now),
    // Who leads the programme naming the run, by the one door, only when a session was given to somebody.
    run && covers.length > 0 ? readRunLead(db, run.id) : Promise.resolve(null),
  ]);

  const named = [
    ...leadsOf(programme),
    ...programme.reviewerUids,
    ...(run?.trackLeadUids ?? []),
    ...groupDocs.flatMap((group) => group.facilitatorUids),
    ...covers.map((cover) => cover.byUid),
    ...participants.map((participant) => participant.uid),
    // Who gave a place by hand, named on the place's mark for this reader.
    ...participants.flatMap((participant) => participant.place.marks.byHand?.byUid ?? []),
  ].filter((uid) => uid && !read.has(uid));
  const accounts = new Map([...read, ...(await accountsOf(db, named))]);

  const view = everybodyView(
    {
      termKind: perCourse ? "per-course" : "combined",
      termId: form.round.id,
      intakeId: programme.id,
      courseName: programme.shortName.trim() || programme.name.trim(),
      runId: run?.id ?? null,
      leadUid: programme.leadUid,
      ...(programme.coLeadUids && programme.coLeadUids.length > 0 ? { coLeadUids: [...programme.coLeadUids] } : {}),
      runLeadUid: runLead?.uid ?? null,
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

/**
 * Whether the session in hand is an admin viewing the site as somebody: its
 * marker is live. Refused before anything is read, as the staff routes' own
 * guard (`assertNotImpersonating`) refuses one.
 */
async function viewingAs(actor: SessionUser | null): Promise<boolean> {
  return actor !== null && markerIsLive(await getImpersonator(), actor.uid);
}

export type HubPlacesOutcome =
  | { status: "ok"; places: HubPlaces }
  /** No such course on the term, no role on it, or a view-as session. */
  | { status: "none" }
  /** A role on the course that is neither an admin's nor its lead's. Nothing was read. */
  | { status: "not-yours" };

/**
 * WHO HOLDS A PLACE ON THIS COURSE, AND EACH ONE'S SEAT ON ITS RUN, for a
 * term of either kind, as the hub's screens already ask a combined form
 * (`listPlaceHolders`): a combined form is answered by exactly that call, and
 * an intake by the same rule as the list (`holdsAPlace` on the person's own
 * application, or with no offer or invitation sent a learner's seat on the
 * run or its accepted row served to this reader, and not somebody who has
 * left the run or been taken off it). A holder no record names is named by
 * their account, for this reader.
 *
 * For an admin and the course's lead (`everybodyGate`), as every screen that
 * asks it is today. Anybody else is REFUSED, in the list's own words
 * (`none`, `not-yours`), never answered as a course nobody holds a place on,
 * so a screen built on it refuses instead of drawing an empty course. `form`
 * is the term as the caller read it, through `loadTermForHub` or `loadForm`.
 */
export async function hubPlacesOn(
  db: Firestore,
  actor: SessionUser | null,
  form: ApplicationForm,
  programmeId: string,
): Promise<HubPlacesOutcome> {
  if (await viewingAs(actor)) return { status: "none" };
  const programme = own(form.programmes, programmeId);
  if (!programme) return { status: "none" };
  const gate = everybodyGate(actor, form, programmeId);
  if (!gate.ok || !actor) return { status: gate.ok ? "none" : gate.status };
  const run = await runOf(db, programme.runId);
  const seats = run ? await seatsOf(db, run.id) : new Map<string, SeatFact>();
  const holders = isPerCourseReading(form)
    ? holdersOf(
        // Who holds a place, and their name: nothing of what is on file is read (`holdersOf` reads neither fact).
        await intakeParticipants(db, actor, form.round.id, programme.id, run, seats, new Map(), async () => new Set(), namerFor(db, actor, new Map()), async () => new Map()),
      )
    : await listPlaceHolders(db, form, programme.id);
  const out = new Map<string, HubSeat>();
  for (const holder of holders) {
    const seat = seats.get(holder.uid);
    if (seat && (seat.status === "active" || seat.status === "completed")) out.set(holder.uid, { groupId: seat.groupId, told: seat.told });
  }
  return { status: "ok", places: { holders, seats: out } };
}
