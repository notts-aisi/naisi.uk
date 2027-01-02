import "server-only";
import type { DocumentReference, DocumentSnapshot, Firestore, Query, QueryDocumentSnapshot, Transaction } from "firebase-admin/firestore";
import type { SessionSlot } from "@/lib/admissions/availability";
import { isAddressableId } from "@/lib/addressableId";
import { aboutYouFromAccount } from "@/lib/applications/applicant/account";
import { normaliseAvailability, type AvailabilityRecord } from "@/lib/applications/availability/model";
import { studyLine } from "@/lib/applications/decisionDay/boardWords";
import { placingWeekOf } from "@/lib/applications/handover/paintedWeekOfAvailability";
import { hasSessionTime } from "@/lib/applications/handover/times";
import { roleOnIntake, type IntakeRole } from "@/lib/applications/intakes/access";
import type { ReadOnlyQuestion } from "@/lib/applications/intakes/apply/mine";
import { normaliseIntakeApplication } from "@/lib/applications/intakes/apply/normalise";
import {
  AVAILABILITY_COLLECTION,
  INTAKE_APPLICATIONS_COLLECTION,
  INTAKE_SETTINGS_COLLECTION,
  availabilityId,
  intakeApplicationId,
  intakeSettingsId,
  isIdPart,
} from "@/lib/applications/intakes/collections";
import { facilitatorDecisionsTested } from "@/lib/applications/intakes/decide/facilitatorDecisionTest";
import { readIntakePlaces } from "@/lib/applications/intakes/decide/places";
import type { IntakeEntry } from "@/lib/applications/intakes/model";
import { normaliseIntakeSettings, normalisePerCourseTerm } from "@/lib/applications/intakes/normalise";
import { canMakeGroupsWords, groupNamesWords } from "@/lib/applications/intakes/placing/words";
import { placeable } from "@/lib/applications/intakes/whenFree/counts";
import { NO_WEEK_ON_FILE } from "@/lib/applications/intakes/whenFree/words";
import { termRefusesWrites } from "@/lib/applications/intakes/writable";
import { isId, own } from "@/lib/applications/keys";
import { isApplicationForm, isPerCourseTerm } from "@/lib/applications/normalise";
import { formRef } from "@/lib/applications/repo";
import { availabilityViewFor } from "@/lib/applications/review/availabilityView";
import { questionSegments } from "@/lib/answers/questionMaths";
import { mainCampusOf } from "@/lib/courses/campus";
import { placingFit } from "@/lib/courses/campusPlacing";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { finishedForMember, liveGroupsOf } from "@/lib/courses/finishing/record";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import type { SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { courseEnrolmentId, normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { compareGroupsByMeeting, normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import { accountNamesOf, goByNameOf, nameForViewer } from "@/lib/names/staffName";
import { decisionEmailState, type FacilitatorApplication, type FacilitatorDecision } from "./application";
import { readFacilitatorApplication, readFacilitatorApplicationsOfRun, readOpenCoFacilitatorOffersOfRun } from "./applicationStore";
import * as W from "./applyWords";
import { placeHeldElsewhere, secondPlaceNoAdminGave } from "./coFacilitatorAnswer";
import { REFUSAL_WORDS, placeOnIntake } from "./coFacilitatorPlace";
import * as C from "./coFacilitatorWords";
import * as D from "./decideWords";
import { standingHolds } from "./standing";
import { readStandingsOfRun } from "./standingStore";
import { intakeAccessOf } from "./intakeAccess";
import { NO_GROUP_YET, alreadyAFacilitator } from "./words";

/**
 * THE ONE READER, FOR STAFF, OF A SENT APPLICATION TO FACILITATE: the page an
 * admin, the intake's lead or one of its reviewers reads one on, and the list
 * of them on the Facilitators view. Every staff screen of an application to
 * facilitate asks here (`tests/facilitator-decide.test.mjs` walks `src` for
 * it), and it reads SENT applications only: a draft is the person's own.
 *
 * ## Who may, decided by the role on the intake first
 *
 * From the term's own document, before anything about a person is read
 * (`readFacilitatorGate`): a per-course term with the intake on it and a run
 * it names that is there and not being destroyed, and the caller's role on
 * the intake (`roleOnIntake`): an admin, the intake's lead, or one of its
 * reviewers, each held to their bar. Reviewers read every application to
 * facilitate (the owner, 26 Dec 2026), batches or none. Everybody else, a
 * combined form's programme and an id that names nothing are answered the
 * same "Not found". Nobody reads their own application here, an admin
 * included, as with every application on a staff screen
 * (`src/lib/applications/intakes/access.ts`); it is left out of the list and
 * of "{n} of {m} to decide".
 *
 * WHO LEADS is asked of ONE place, `intakeAccessOf` (`./intakeAccess.ts`):
 * the lead and the co-leads on the intake's entry, each of whom
 * `roleOnIntake` answers "lead" while they meet the bar a lead is held to,
 * so every standing lead reads, decides and tests as the lead does.
 *
 * ## What is read, and what leaves
 *
 * Of the application: the answers as sent beside the questions as they read
 * when it was sent, when it was sent, and the decision (who decided, when).
 * Of the person, for every reader: their name, through `accountNamesOf` as
 * the viewer may see it (never an address), what they study and when they
 * graduate as their account holds it (`aboutYouFromAccount`), and whether
 * they finished an earlier run of the same course (`finishedForMember`, the
 * one answer to "finished": a place they finished).
 *
 * WHERE AND WHEN THEY CAN BE IS A DECIDER'S ALONE (the owner, 2 Jan 2027):
 * an admin and every standing lead, never a reviewer. For a decider, their
 * own saved week and campuses (`availability/{uid}`): the main campus, the
 * usual week in words (`availabilityViewFor`), and which of the run's groups
 * that still meet they can make (the placing board's rule, `placingFit` read
 * through `placeable`, over the usual week as placing reads it,
 * `placingWeekOf`). The week leaves as words alone. For a reviewer the
 * reader makes neither read (the person's `availability/{uid}` and the run's
 * `courseGroups`), so nothing of the three, and nothing worked out from them,
 * is in what it answers: `about` holds what they study and "Done this
 * course" alone. Whether each email of a decision is tested is read for a
 * decider only.
 *
 * ## The email of a decision, from the record on every read
 *
 * For a DECIDED application whose email has not gone (`toldAt` empty), every
 * reader of the page is told so ("The email to {first} didn’t go.", and
 * "Email didn’t go" on its row), or, while a claim on it stands, "That email
 * is being sent now.", or, while the stamp of a send that threw stands,
 * "Nobody can say whether the email to {first} went." (and "Email may not
 * have gone" on its row) (`decisionEmailState`). Only a decider is given the
 * press that sends it again, and never while a claim stands, nor for a No
 * whose person has been made a facilitator since.
 *
 * ## Somebody who already facilitates the course
 *
 * An UNDECIDED application whose person holds a standing on the run that has
 * not ended (added by hand, before or after they applied) is not to decide:
 * worked out at each read from the standing, with nothing written, for a
 * decider (`holdingStanding`). Its row says "Already a facilitator" in place
 * of "To decide", it is left out of "{n} of {m} to decide" and Next never
 * walks to it, and its page says "{Name} is already a facilitator on this
 * course." where the panel would be, with no choices. Were the standing ever
 * ended (nothing ends one today), the same rule makes it to decide again. A
 * reviewer, who is shown no standing anywhere, reads it as before.
 *
 * ## An offer to co-facilitate
 *
 * For a decider while it is to decide, the Co-facilitator choice's facts
 * (`offer`): whether its email is tested, where the person stands on the
 * intake (`placeOnIntake`, the one answer the writer asks too), as the
 * refusal's sentence or the line beside "Emails 1 person." ("{Name} takes 1
 * of the {n} places left on the course.", from the places count, or "{Name}
 * already holds a place on the course."). Once offered, the decided line
 * says who offered it, and to a decider alone, once answered, what they
 * answered and when (`answered`): being a co-facilitator is told to admins and
 * the intake's leads, never to its reviewers.
 */

/** An admin or the intake's lead: the two who decide. */
export const decides = (role: IntakeRole | null): boolean => role === "admin" || role === "lead";

export type FacilitatorGate = {
  termId: string;
  intakeId: string;
  entry: IntakeEntry;
  runId: string;
  role: IntakeRole;
  /** The term as stored, for whether it takes writes. */
  stored: unknown;
};

/** Who may read, from the term's own document: null for no term, a combined form, no intake, no run named and no role. */
export function gateOfTerm(actor: SessionUser | null, termId: string, intakeId: string, stored: unknown, id: string): FacilitatorGate | null {
  if (!actor || !stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) return null;
  const entry = own(normalisePerCourseTerm(id, stored).programmes, intakeId);
  const runId = entry?.runId && isId(entry.runId) ? entry.runId : null;
  if (!entry || !runId) return null;
  const role = roleOnIntake(actor, intakeAccessOf(termId, intakeId, entry));
  return role ? { termId, intakeId, entry, runId, role, stored } : null;
}

/** The gate, read: the term, then the run it names (there, and not being destroyed). */
export async function readFacilitatorGate(db: Firestore, actor: SessionUser | null, termId: string, intakeId: string): Promise<FacilitatorGate | null> {
  if (!actor || !isId(termId) || !isIdPart(intakeId)) return null;
  const termSnap = await formRef(db, termId).get();
  const gate = termSnap.exists ? gateOfTerm(actor, termId, intakeId, termSnap.data(), termSnap.id) : null;
  if (!gate) return null;
  const run = await db.collection("courseRuns").doc(gate.runId).get();
  return run.exists && (run.data() ?? {}).destroying !== true ? gate : null;
}

/** Why the decision cannot be made on this course now (taken off its term, or a term that takes no writes), or null. */
export function decisionClosedWhy(gate: Pick<FacilitatorGate, "entry" | "stored">): string | null {
  return termRefusesWrites(gate.stored) ?? (gate.entry.closed ? W.TAKEN_OFF : null);
}

/** These accounts, by id, in one read. */
async function accountsOf(db: Firestore, uids: readonly string[]): Promise<Map<string, DocumentSnapshot>> {
  const wanted = [...new Set(uids)].filter(isAddressableId);
  const out = new Map<string, DocumentSnapshot>();
  if (wanted.length === 0) return out;
  const snaps = await db.getAll(...wanted.map((uid) => db.collection("users").doc(uid)));
  snaps.forEach((snap, at) => out.set(wanted[at], snap));
  return out;
}

const nameOf = (actor: SessionUser, account: DocumentSnapshot | undefined, fallback: string) =>
  nameForViewer(actor, accountNamesOf(account?.exists ? account.data() : {}), fallback);

/** An offer to co-facilitate that the person has answered. */
const offerAnswered = (application: Pick<FacilitatorApplication, "decision" | "answer">) => application.decision === "co-facilitator" && application.answer !== null;

/** For a decider, who holds a standing on the run that has not ended; nobody, for a reviewer. */
async function holdingStanding(db: Firestore, gate: FacilitatorGate): Promise<ReadonlySet<string>> {
  if (!decides(gate.role)) return new Set();
  return new Set((await readStandingsOfRun(db, gate.runId)).filter(standingHolds).map((each) => each.uid));
}

/** The sent applications staff read, the caller's own left out, oldest sent first. */
async function sentApplications(db: Firestore, actor: SessionUser, gate: FacilitatorGate): Promise<FacilitatorApplication[]> {
  const all = await readFacilitatorApplicationsOfRun(db, gate.runId);
  return all
    .filter((each) => each.uid !== actor.uid && each.termId === gate.termId && each.intakeId === gate.intakeId)
    .sort((a, b) => (a.sentAt?.getTime() ?? 0) - (b.sentAt?.getTime() ?? 0) || a.uid.localeCompare(b.uid));
}

// ---------------------------------------------------------------------------
// The list on the Facilitators view
// ---------------------------------------------------------------------------

export type ApplicationRow = {
  uid: string;
  name: string;
  appliedOn: string;
  state: string;
  toDecide: boolean;
  /** Decided, and its email has not gone (no claim on it standing, no send of it that threw): "Email didn’t go" on the row. */
  emailDidntGo: boolean;
  /** Decided, and nobody can say whether its email went (a send of it threw, no claim standing): "Email may not have gone". */
  emailMayHaveGone: boolean;
};

/**
 * Every sent application to facilitate the intake's course, oldest first, for an admin and the intake's lead (the
 * Facilitators view's readers); null for anybody else, the intake's reviewers included.
 */
export async function listFacilitatorApplications(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  now: Date = new Date(),
): Promise<ApplicationRow[] | null> {
  const gate = await readFacilitatorGate(db, actor, termId, intakeId);
  if (!gate || !decides(gate.role)) return null;
  const [applications, holding] = await Promise.all([sentApplications(db, actor, gate), holdingStanding(db, gate)]);
  const accounts = await accountsOf(db, applications.map((each) => each.uid));
  return applications.map((each) => {
    const already = each.decision === null && holding.has(each.uid);
    return {
      uid: each.uid,
      name: nameOf(actor, accounts.get(each.uid), "No name"),
      appliedOn: each.sentAt ? D.appliedOn(londonDayLabel(each.sentAt)) : "",
      state: each.decision ? D.DECISION_WORD[each.decision] : already ? D.ALREADY_A_FACILITATOR : D.TO_DECIDE,
      toDecide: each.decision === null && !already,
      // An offer they answered asks them nothing more: its email is not spoken of.
      emailDidntGo: !offerAnswered(each) && decisionEmailState(each, now) === "not-gone",
      emailMayHaveGone: !offerAnswered(each) && decisionEmailState(each, now) === "unknown",
    };
  });
}

// ---------------------------------------------------------------------------
// One application
// ---------------------------------------------------------------------------

/** Their main campus, their usual week in words and which of the run's groups they can make: an admin's and a standing lead's alone. */
export type WhereAndWhen = { mainCampus: string; free: string[]; canMake: string | null };

/** What every reader of the page is told about them. */
type AboutEveryReader = { studying: string; done: boolean };

/** About them: what they study and "Done this course" to every reader; where and when they can be, to a decider alone. */
export type AboutThem = AboutEveryReader | (AboutEveryReader & WhereAndWhen);

export type FacilitatorApplicationView = {
  termId: string;
  intakeId: string;
  uid: string;
  courseName: string;
  name: string;
  /** The first name the buttons and the note's label use. */
  first: string;
  /** The way back, from the caller's role: a reviewer to the Review tab, an admin and the lead to the Facilitators view. */
  backTo: "review" | "facilitators";
  appliedOn: string;
  /** "Decided: Facilitator, by {name}, {day}.", or null while it is to decide. */
  decided: string | null;
  /** For a decider, undecided and its person holds a standing on the run: "{Name} is already a facilitator on this course.", in place of the panel. */
  already: string | null;
  about: AboutThem;
  answers: ReadOnlyQuestion[];
  /** "{n} of {m} to decide" while this one is, and the next to decide (oldest sent first, round again), or null. */
  walk: { line: string | null; nextUid: string | null };
  /** For a decider while it is to decide: whether each email is tested, and why it cannot be decided now. Null for a reviewer. */
  decide: { tested: Record<"yes" | "no", boolean>; closed: string | null } | null;
  /**
   * For a decider while it is to decide, the Co-facilitator choice: whether its email is tested, why they cannot be
   * offered it (or null), and the line beside "Emails 1 person." (or null). Null for a reviewer.
   */
  offer: { tested: boolean; refusal: string | null; line: string | null } | null;
  /** For a decider, an offer they answered: "Said yes, {day}" or "Chose to take part as a participant, {day}"; else null. */
  answered: string | null;
  /**
   * Decided, and its email has not gone: the line every reader is shown, and for a decider while no claim on it stands,
   * the press that sends it again (which email, whether it is tested, and why it cannot go now). Null otherwise.
   */
  email: { line: string; again: { kind: D.DecisionEmailKind; tested: boolean; closed: string | null } | null } | null;
};

export type FacilitatorApplicationRead = { ok: true; view: FacilitatorApplicationView; gate: FacilitatorGate } | { ok: false; status: 404; error: string };

const notFound = (): FacilitatorApplicationRead => ({ ok: false, status: 404, error: D.NOT_FOUND });

const readOnlyType = (type: FacilitatorApplication["questions"][number]["type"]): ReadOnlyQuestion["type"] => (type === "grid" ? "long" : type);

/** "Groups A and C" of the run's groups that still meet they can make; "No group yet" with none; null while no group has a weekly time. */
function canMakeOf(record: AvailabilityRecord | null, groups: { name: string; session: SessionSlot; campus: unknown }[]): string | null {
  if (groups.length === 0) return NO_GROUP_YET;
  const timed = groups.filter((group) => hasSessionTime(group.session));
  if (timed.length === 0) return null;
  const week = placingWeekOf(record, null);
  const person = {
    week,
    mainCampus: record?.mainCampus ?? null,
    weekdayCampuses: record?.weekdayCampuses ?? null,
    weekendCampuses: record?.weekendCampuses ?? null,
  };
  const names = timed.filter((group) => placeable(placingFit(person, group))).map((group) => group.name.trim() || "a group");
  return names.length === 0 ? canMakeGroupsWords(0, timed.length) : D.canMakeGroups(groupNamesWords(names));
}

/**
 * Where and when they can be, for a decider: their main campus, their usual
 * week in words and which of the run's groups that still meet they can make,
 * from their own saved week and the run's groups, both read by the caller
 * for a decider alone.
 */
function whereAndWhenOf(runId: string, weekSnap: DocumentSnapshot, groupDocs: readonly QueryDocumentSnapshot[]): WhereAndWhen {
  const record = weekSnap.exists ? normaliseAvailability(weekSnap.data()) : null;
  const groups = liveGroupsOf(runId, groupDocs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {}))).sort(compareGroupsByMeeting);
  const main = mainCampusOf(record?.mainCampus ?? null);
  const free = record ? availabilityViewFor(record.usualWeek).lines : [];
  return {
    mainCampus: main ? CAMPUS_LABEL[main] : NO_WEEK_ON_FILE,
    free: free.length > 0 ? free : [NO_WEEK_ON_FILE],
    canMake: canMakeOf(
      record,
      groups.map((group) => ({
        name: group.name,
        session: { weekday: group.session.weekday, startTimeLocal: group.session.startTimeLocal, durationMinutes: group.session.durationMinutes },
        campus: group.campus,
      })),
    ),
  };
}

/**
 * Whether they finished an earlier run of the same course: a learner's place
 * on another run of the run's course that the finished record says they
 * finished. A run that is not over finishes nobody, so only an earlier one can.
 */
async function finishedTheCourseBefore(db: Firestore, uid: string, run: CourseRunDoc, now: Date): Promise<boolean> {
  if (!run.courseId) return false;
  const seats = await db.collection("courseEnrolments").where("uid", "==", uid).limit(100).get();
  const elsewhere = seats.docs
    .map((doc) => normalizeCourseEnrolment(doc.id, doc.data() ?? {}))
    .filter((seat) => seat.uid === uid && seat.role === "learner" && seat.runId !== run.id && isAddressableId(seat.runId));
  if (elsewhere.length === 0) return false;
  const runs = await db.getAll(...[...new Set(elsewhere.map((seat) => seat.runId))].map((id) => db.collection("courseRuns").doc(id)));
  const sameCourse = new Map<string, CourseRunDoc>();
  for (const snap of runs) {
    if (!snap.exists || (snap.data() ?? {}).destroying === true) continue;
    const other = normalizeCourseRun(snap.id, snap.data() ?? {});
    if (other.courseId === run.courseId) sameCourse.set(other.id, other);
  }
  for (const seat of elsewhere) {
    const other = sameCourse.get(seat.runId);
    if (other && (await finishedForMember(db, other, seat, now))) return true;
  }
  return false;
}

const ANSWERED_ON: Record<NonNullable<FacilitatorApplication["answer"]>, (day: string) => string> = { yes: C.saidYesOn, participant: C.choseParticipantOn };

/**
 * HOW MANY PLACES THE OPEN OFFERS TO CO-FACILITATE HOLD on an intake: each offer not answered yet, made on this intake,
 * to somebody who holds nothing on it now (`placeOnIntake` says "none": their answer, either way, gives them a place).
 * An offer to somebody who holds a place already takes none (theirs is counted among the places held), and one whose
 * answer could only be refused takes none: what they held changed since (`placeOnIntake` refuses it), or a place they
 * have taken on another course of the term since, beside which no admin gave a second place (the answer's own
 * `placeHeldElsewhere` and `secondPlaceNoAdminGave`, with their applications of the term and the intake's list of
 * courses held alongside it). Read in the caller's transaction when it hands one, so two offers made at once for the
 * last place meet, as two sends of a place do. Counted beside the places held, both by the panel's line and by the
 * question an offer past the places set asks; a course's own offers of a place are counted as before.
 */
export async function openOffersTakingAPlace(db: Firestore, gate: Pick<FacilitatorGate, "runId" | "termId" | "intakeId">, tx?: Transaction): Promise<number> {
  const open = (await readOpenCoFacilitatorOffersOfRun(db, gate.runId, tx)).filter(
    (each) => each.termId === gate.termId && each.intakeId === gate.intakeId && isIdPart(each.uid),
  );
  if (open.length === 0) return 0;
  const get = (ref: DocumentReference) => (tx ? tx.get(ref) : ref.get());
  const standings = await Promise.all(
    open.map(async (each) => {
      const [recordSnap, seatSnap] = await Promise.all([
        get(db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(gate.termId, gate.intakeId, each.uid))),
        get(db.collection("courseEnrolments").doc(courseEnrolmentId(gate.runId, each.uid))),
      ]);
      const seat = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
      return placeOnIntake(recordSnap.exists ? { id: recordSnap.id, raw: (recordSnap.data() ?? {}) as Record<string, unknown> } : null, seat);
    }),
  );
  const none = open.filter((_, at) => standings[at].kind === "none");
  if (none.length === 0) return 0;
  const ask = (query: Query) => (tx ? tx.get(query) : query.get());
  const [settingsSnap, terms] = await Promise.all([
    get(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(gate.termId, gate.intakeId))),
    Promise.all(none.map((each) => ask(db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", gate.termId).where("uid", "==", each.uid)))),
  ]);
  const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
  return none.filter((each, at) => {
    const theirs = terms[at].docs.map((doc) => normaliseIntakeApplication(doc.id, doc.data()));
    return secondPlaceNoAdminGave(each, placeHeldElsewhere(gate.termId, gate.intakeId, each.uid, theirs, settings)) === null;
  }).length;
}

/**
 * The Co-facilitator choice's facts for a decider: where the person stands on the intake (their record there and
 * their seat on the run), as the refusal's sentence or the line beside "Emails 1 person.": the places left are the
 * places set less those held and those the open offers to co-facilitate hold (`openOffersTakingAPlace`, as the
 * offer's own question counts them). With none left, or no number set, there is no line.
 */
async function offerFactsOf(
  db: Firestore,
  gate: FacilitatorGate,
  uid: string,
  name: string,
  tested: boolean,
): Promise<NonNullable<FacilitatorApplicationView["offer"]>> {
  const [recordSnap, seatSnap, places] = await Promise.all([
    db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(gate.termId, gate.intakeId, uid)).get(),
    db.collection("courseEnrolments").doc(courseEnrolmentId(gate.runId, uid)).get(),
    readIntakePlaces(db, gate.termId, gate.intakeId),
  ]);
  const seat = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
  const place = placeOnIntake(recordSnap.exists ? { id: recordSnap.id, raw: (recordSnap.data() ?? {}) as Record<string, unknown> } : null, seat);
  if (place.kind === "refused") return { tested, refusal: REFUSAL_WORDS[place.why](name), line: null };
  if (place.kind === "holds") return { tested, refusal: null, line: C.holdsAPlaceAlready(name) };
  const offered = places && places.places !== null ? await openOffersTakingAPlace(db, gate) : 0;
  const left = places && places.places !== null ? places.places - places.held - offered : null;
  return { tested, refusal: null, line: left !== null && left >= 1 ? C.takesAPlace(name, left) : null };
}

/** One sent application to facilitate, for the intake's staff: the page's facts, chosen for the caller's role. */
export async function readFacilitatorApplicationForStaff(
  db: Firestore,
  actor: SessionUser | null,
  termId: string,
  intakeId: string,
  uid: string,
  now: Date = new Date(),
): Promise<FacilitatorApplicationRead> {
  if (!actor || !isIdPart(uid) || uid === actor.uid) return notFound();
  const gate = await readFacilitatorGate(db, actor, termId, intakeId);
  if (!gate) return notFound();
  const application = await readFacilitatorApplication(db, gate.runId, uid);
  if (!application || !application.sentAt || application.termId !== termId || application.intakeId !== intakeId) return notFound();

  // An offer they answered asks them nothing more: its email is not spoken of, nor sent again.
  const emailState = offerAnswered(application) ? null : decisionEmailState(application, now);
  const holding = await holdingStanding(db, gate);
  const alreadyFacilitates = application.decision === null && holding.has(uid);
  // Where and when they can be is a decider's alone: for a reviewer, neither their week nor the run's groups is read.
  const decider = decides(gate.role);
  const [accounts, weekSnap, runSnap, groupSnap, sent, tested] = await Promise.all([
    accountsOf(db, application.byUid ? [uid, application.byUid] : [uid]),
    decider ? db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(uid)).get() : Promise.resolve(null),
    db.collection("courseRuns").doc(gate.runId).get(),
    decider ? db.collection("courseGroups").where("runId", "==", gate.runId).get() : Promise.resolve(null),
    sentApplications(db, actor, gate),
    decider && ((application.decision === null && !alreadyFacilitates) || emailState === "not-gone" || emailState === "unknown")
      ? facilitatorDecisionsTested(db, termId, intakeId)
      : Promise.resolve(null),
  ]);
  if (!runSnap.exists) return notFound();
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const account = accounts.get(uid);
  const name = nameOf(actor, account, "No name");
  const about = aboutYouFromAccount(account?.exists ? account.data() : {});
  const studying = [about.subject, studyLine(about)].filter((part) => part.trim()).join(" · ") || D.NOTHING_SAID;
  const done = await finishedTheCourseBefore(db, uid, run, now);
  const where = weekSnap && groupSnap ? whereAndWhenOf(gate.runId, weekSnap, groupSnap.docs) : null;

  const toDecide = sent.filter((each) => each.decision === null && !holding.has(each.uid));
  const at = toDecide.findIndex((each) => each.uid === uid);
  const nextUid =
    at >= 0 ? (toDecide.length > 1 ? toDecide[(at + 1) % toDecide.length].uid : null) : (toDecide[0]?.uid ?? null);

  const decision: FacilitatorDecision | null = application.decision;
  const decided =
    decision !== null
      ? D.decidedLine(decision, nameOf(actor, accounts.get(application.byUid), D.DECIDER_GONE), application.decidedAt ? londonDayLabel(application.decidedAt) : "")
      : null;

  // Their first name as the viewer may see it; a nameless account is "this person" inside a sentence, "This person" at its start.
  const named = firstWord(goByNameOf(account?.exists ? account.data() : {}) ?? "") || firstWord(nameOf(actor, account, ""));
  const first = named || D.THIS_PERSON;
  const kind = decision !== null ? D.EMAIL_OF[decision] ?? null : null;
  const offer =
    decides(gate.role) && decision === null && !alreadyFacilitates && tested
      ? await offerFactsOf(db, gate, uid, named || D.THIS_PERSON_START, tested["co-facilitator"])
      : null;
  // The press, for a decider: never for a No whose person has since been made a facilitator by hand (the route refuses it too).
  const again = tested && kind && !(decision === "no" && holding.has(uid)) ? { kind, tested: tested[kind], closed: decisionClosedWhy(gate) } : null;
  const email: FacilitatorApplicationView["email"] =
    emailState === "sending"
      ? { line: D.BEING_SENT_NOW, again: null }
      : emailState === "unknown"
        ? { line: D.emailMayHaveGone(first), again }
        : emailState === "not-gone"
          ? { line: D.emailDidntGo(first), again }
          : null;

  return {
    ok: true,
    gate,
    view: {
      termId,
      intakeId,
      uid,
      courseName: gate.entry.name,
      name,
      first,
      backTo: gate.role === "reviewer" ? "review" : "facilitators",
      appliedOn: D.appliedToFacilitateOn(londonDayLabel(application.sentAt)),
      decided,
      already: alreadyFacilitates ? alreadyAFacilitator(named || D.THIS_PERSON_START) : null,
      about: where ? { studying, done, ...where } : { studying, done },
      answers: application.questions.map((question) => ({
        id: question.id,
        segments: questionSegments(question.text),
        type: readOnlyType(question.type),
        value: own(application.answers, question.id) ?? null,
      })),
      walk: { line: at >= 0 ? D.toDecideCount(at + 1, toDecide.length) : null, nextUid },
      decide: tested && decision === null ? { tested: { yes: tested.yes, no: tested.no }, closed: decisionClosedWhy(gate) } : null,
      offer,
      answered:
        decides(gate.role) && application.answer !== null && application.answeredAt !== null
          ? ANSWERED_ON[application.answer](londonDayLabel(application.answeredAt))
          : null,
      email,
    },
  };
}
