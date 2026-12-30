import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { writeFirstPlacement } from "@/lib/courses/firstPlacement";
import { joinedWeekOnIntake } from "@/lib/courses/joinedWeekOnIntake";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { pressIsUnderWay, pressLockId } from "@/lib/courses/publishLock";
import { groupAnswerWhen } from "@/lib/courses/sendGroups/answerEmail";
import type { ShownCrest } from "@/lib/crests/resolve";
import { courseApplicationId, normalizeCourseApplication } from "@/lib/firestore/courseApplications";
import { courseEnrolmentId, groupAnswerAsked, normalizeCourseEnrolment, placementIsTold, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { compareGroupsByMeeting, normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { MOVE_KIND, normalizeGroupAsk, withMemberEvent, type GroupAskDoc } from "@/lib/firestore/courseMemberRequests";
import { COURSE_REQUESTS_COLLECTION } from "@/lib/firestore/courseRequests";
import { courseRunChannel, type CourseRunDoc } from "@/lib/firestore/courses";
import { subscribe } from "@/lib/firestore/subscriptions";
import { goByNameOf } from "@/lib/names/staffName";
import { standingUserOf } from "@/lib/courses/programmeLead";
import { RUN_APPLICATIONS_COLLECTION, readRun, runRef, runStanding } from "../../handover/run";
import { isId } from "../../keys";
import { leadsOf, leadsWithStanding } from "../../leads";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "../collections";
import { normaliseIntakeSettings } from "../normalise";
import { loadApplyContext, readerOf, type Reader } from "./context";
import { groupAnswerStateOf, ownApplicationPath } from "./groupAnswer";
import { groupAskIsOpen, groupPlacesLeft, type GroupAskPress, type GroupAskSeat } from "./groupAsk";
import { GROUP_ASK_REFUSAL } from "./groupAskWords";
import { NO_SUCH_FORM, type IntakeApplicationDoc } from "./model";
import { normaliseIntakeApplication } from "./normalise";
import { seatsOfOpenOffers } from "../placing/openOfferSeats";
import { openOffersByGroup } from "../placing/size";
import { COULD_NOT_RECORD_REPLY, DOES_NOT_FIT, NOTHING_SENT_YET, OFFER_GROUP_GONE, PLACE_NOT_OPEN, holdsAPlace } from "./replyRules";
import { ApplyRefusal, openContext, type Applicant } from "./store";

/**
 * ASKING FOR A DIFFERENT GROUP, the person's side: the page's reader, the
 * ask's transaction, and the one reader of the asks open on a run, which the
 * intake's Offers view asks too. THIS EMAILS NOBODY.
 *
 * WHAT IS READ: the term and the intake, the person's OWN application to it,
 * their OWN learner's seat on the run the intake names, the run's groups
 * (counts only), the intake's people in a group, their OWN requests on the
 * run, and the account of each of the intake's leads (the name they go by,
 * said to the person as who their ask goes to, for each lead who still meets
 * the bar). Nothing anybody else holds.
 *
 * WHAT THE ASK WRITES: one `courseRequests` document of the move kind with
 * the groups ticked (`normalizeGroupAsk`), in a transaction that reads the
 * person's seat, the run's groups and their own requests first, so two
 * presses cannot both land. Nothing on the seat, a group or a register; no
 * told stamp, so Send groups' press lock is not asked. Nobody is emailed.
 *
 * FROM AN OFFER THAT NAMED A GROUP, not answered yet ("Sending this accepts
 * your place"): the press on the offer's page only opened this page and
 * wrote nothing, so "Send my ask" ACCEPTS THE PLACE here, in the same one
 * transaction as the ask: the reply "coming" on their own application, their
 * seat in the offered group (`readOfferSeat`, `writeOfferSeat`, the one
 * writer both their yes and this use: born told by the offer and asked by
 * the offer's day to answer by, or with none the day of the group's first
 * session as the offer named it, passed or not), the group's count, and the
 * ask about that group, all at ONE instant (`now`), so the ask reads open
 * the moment it is written. Refused with nothing written while
 * Send groups is sending for the run, and when since the page loaded the
 * offer was withdrawn or answered or its group has gone. After the commit,
 * best effort, they go on the course's mailing list, as their yes puts them.
 */

/** A seat as an ask's standing reads it: whether its owner is asked about their group now (`groupAnswerAsked`). */
export function askSeatOf(seat: CourseEnrolmentDoc | null): GroupAskSeat | null {
  return seat
    ? {
        uid: seat.uid,
        runId: seat.runId,
        role: seat.role,
        status: seat.status,
        groupId: seat.groupId,
        asked: groupAnswerAsked(seat),
      }
    : null;
}

/** Most requests one person has made on one run: a term holds a handful. */
const MAX_OWN = 200;

const gone = () => new ApplyRefusal(404, NO_SUCH_FORM);

type Own = { application: IntakeApplicationDoc | null; seat: CourseEnrolmentDoc | null };

/** The person's own application and learner's seat, each at the id that is theirs. */
async function readOwn(db: Firestore, read: Reader, termId: string, intakeId: string, uid: string, runId: string | null): Promise<Own> {
  const appSnap = await read.doc(db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid)));
  const stored = appSnap.exists ? normaliseIntakeApplication(appSnap.id, appSnap.data()) : null;
  const application = stored && stored.uid === uid ? stored : null;
  if (!runId) return { application, seat: null };
  const seatSnap = await read.doc(db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)));
  const seat = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
  return { application, seat: seat && seat.uid === uid && seat.runId === runId && seat.role === "learner" ? seat : null };
}

/**
 * Whether the person's own application is an OFFER THAT NAMES A GROUP waiting for their answer: a place sent with a
 * group that reads, nothing answered (a stored reply that cannot be read is an answer given), still held (not given
 * back, ended or by hand). With no seat on the run, the page that asks for a different group is theirs to open from
 * it, and its send accepts the place. A kept group that cannot be read is none: their page says it no longer meets.
 */
function offerWaitsWithGroup(own: Own): boolean {
  const app = own.application;
  if (!app || app.via === "hand" || app.placeEnded || app.result?.outcome !== "accept" || !app.result.group) return false;
  return !app.replyWasGiven && holdsAPlace(app);
}

/** The day a seat made by an ask sent from an offer is asked by: the offer's own day to answer by, else the day of the group's first session as the offer named it, passed or not. */
const offerAskedBy = (replyBy: string | null, firstSession: string): string => replyBy ?? firstSession;

/** Whether the person is asked about their group now (`groupAnswerStateOf`), from their own application and seat. */
function askedNow(own: Own): boolean {
  const seat = own.seat;
  return groupAnswerStateOf(own.application, seat ? { ...seat, told: placementIsTold(seat) } : null) === "asked";
}

/** This person's asks on this run, newest first: two equalities, served by the automatic single-field indexes. */
async function ownAsks(db: Firestore, read: Reader, uid: string, runId: string): Promise<GroupAskDoc[]> {
  const snap = await read.query(db.collection(COURSE_REQUESTS_COLLECTION).where("subjectUid", "==", uid).where("runId", "==", runId).limit(MAX_OWN));
  return snap.docs
    .map((doc) => normalizeGroupAsk(doc.id, doc.data() ?? {}))
    .filter((each): each is GroupAskDoc => each !== null && each.runId === runId && each.subjectUid === uid)
    .sort((a, b) => (b.askedAt?.getTime() ?? 0) - (a.askedAt?.getTime() ?? 0));
}

/** The run's groups that still meet, in the order of their usual meeting. */
async function liveGroups(db: Firestore, read: Reader, runId: string): Promise<CourseGroupDoc[]> {
  const snap = await read.query(db.collection("courseGroups").where("runId", "==", runId));
  return snap.docs
    .map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {}))
    .filter((group) => group.runId === runId && !group.archived)
    .sort(compareGroupsByMeeting);
}

// ---------------------------------------------------------------------------
// The ask
// ---------------------------------------------------------------------------

export async function recordGroupAsk(
  db: Firestore,
  user: Applicant,
  termId: string,
  intakeId: string,
  press: GroupAskPress,
  now: Date,
): Promise<{ askedAt: Date }> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(user.uid)) throw gone();
  const recorded = await db.runTransaction(async (tx: Transaction): Promise<{ askedAt: Date; seatedOn: string | null }> => {
    const read = readerOf(db, tx);
    const ctx = await openContext(db, read, termId, intakeId, now, { needsTaking: false, uid: user.uid });
    const runId = ctx.entry.runId && isId(ctx.entry.runId) ? ctx.entry.runId : null;
    const own = await readOwn(db, read, termId, intakeId, user.uid, runId);
    const { application, seat } = own;
    if (!application) throw gone();
    if (application.placeEnded || (application.result?.outcome === "accept" && application.reply?.answer === "cannot")) {
      throw new ApplyRefusal(409, PLACE_NOT_OPEN);
    }
    if (!runId) throw new ApplyRefusal(409, NOTHING_SENT_YET);
    if (seat && seat.status !== "active") throw new ApplyRefusal(409, PLACE_NOT_OPEN);
    // An offer withdrawn since its page was drawn takes no answer: the reply's own refusal.
    if (!seat && application.result?.outcome === "withdrawn") throw new ApplyRefusal(409, DOES_NOT_FIT);
    // From an offer that names a group, not answered yet (see the note at the top): the place, the seat and the ask together.
    const fromOffer = !seat && offerWaitsWithGroup(own);
    let seating: OfferSeat | null = null;
    let askedBy: string | null = null;
    const offer = fromOffer ? application.result : null;
    if (offer?.group) {
      seating = await readOfferSeat(read, db, { runId, courseId: ctx.entry.courseId, termId, intakeId, uid: user.uid, groupId: offer.group.id, now });
      // A seat staff made since the page was drawn: the offer is no longer what it showed.
      if (!seating) throw new ApplyRefusal(409, DOES_NOT_FIT);
      askedBy = offerAskedBy(offer.replyBy, offer.group.firstSession);
    }
    const [groups, asks] = await Promise.all([liveGroups(db, read, runId), ownAsks(db, read, user.uid, runId)]);
    // At most one ask open at a time.
    if (asks.some((ask) => groupAskIsOpen(ask, askSeatOf(seat)))) throw new ApplyRefusal(409, GROUP_ASK_REFUSAL.alreadyAsked);
    if (!seating && (!seat || !askedNow(own))) throw new ApplyRefusal(409, seat && seat.groupId !== null && placementIsTold(seat) ? DOES_NOT_FIT : NOTHING_SENT_YET);
    // The group they were given: their seat's, or the one the offer named.
    const from = seating ? seating.group.id : (seat?.groupId ?? null);
    // Each group ticked is one of the run's that still meets, never their own. A full one can be asked for.
    const offered = new Set(groups.filter((group) => group.id !== from).map((group) => group.id));
    if (!press.tickedGroupIds.every((id) => offered.has(id))) throw new ApplyRefusal(409, GROUP_ASK_REFUSAL.notOffered);

    if (seating) {
      // Their place accepted, in the words of their own yes, and their seat in the offered group told and asked, at
      // the one instant the ask is made.
      tx.update(db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, user.uid)), {
        reply: { answer: "coming", at: now, reason: "" },
      });
      writeOfferSeat(tx, seating, user.uid, now, askedBy);
    }
    const ref = db.collection(COURSE_REQUESTS_COLLECTION).doc();
    tx.create(ref, {
      kind: MOVE_KIND,
      runId,
      groupId: from,
      roundId: termId,
      programmeId: intakeId,
      sessionKey: "",
      weekId: "",
      subjectUid: user.uid,
      askedByUid: user.uid,
      askedAt: now,
      change: {
        tickedGroupIds: press.tickedGroupIds,
        fromWeek: null,
        // A seat made in this write holds no record of groups by week yet.
        recordAsked: seating ? "" : (seat?.groupsByWeek ?? []).map((entry) => `${entry.groupId}@${entry.fromWeek}`).join(","),
        replies: [],
      },
      reason: press.words,
      status: "waiting",
      handlingUid: null,
      handlingAt: null,
      decidedByUid: null,
      decidedAt: null,
      withdrawnAt: null,
      dismissedAt: null,
      reply: "",
      history: [{ what: "asked", byUid: user.uid, at: now }],
      updatedAt: now,
    });
    return { askedAt: now, seatedOn: seating ? runId : null };
  });
  if (recorded.seatedOn) await joinCourseListAfterOfferSeat(db, user, recorded.seatedOn);
  return { askedAt: recorded.askedAt };
}

// ---------------------------------------------------------------------------
// A seat in the group an offer named
// ---------------------------------------------------------------------------

/** The seat a person's own answer to an offer that named a group makes: read and checked, ready to write. */
export type OfferSeat = { seatRef: DocumentReference; groupRef: DocumentReference; group: CourseGroupDoc; run: CourseRunDoc };

/**
 * A SEAT IN THE GROUP AN OFFER NAMED, made by the person's own answer to that offer: their yes ("Accept my place and
 * this group", `recordIntakeReply`) or their ask for a different group sent from the offer (`recordGroupAsk`), the
 * ONE place both read it. Read in the caller's transaction, before any write: the intake's run (standing, else
 * `OFFER_GROUP_GONE`), their row on it (theirs and accepted, as the send handed the place over, else
 * `PLACE_NOT_OPEN`), their seat (one that exists, made by staff before they answered, is left as it is: null), the
 * group the offer named (one of the run's that still meets, else `OFFER_GROUP_GONE`), and Send groups' press lock
 * (held fresh: `COULD_NOT_RECORD_REPLY`, since the seat is told in this write and the press would email them too).
 */
export async function readOfferSeat(
  read: Reader,
  db: Firestore,
  at: { runId: string; courseId: string | null; termId: string; intakeId: string; uid: string; groupId: string; now: Date },
): Promise<OfferSeat | null> {
  const runSnap = await read.doc(runRef(db, at.runId));
  const run = runSnap.exists ? readRun(runSnap.id, runSnap.data()) : null;
  if (!run || !runStanding(run, at.courseId).ok) throw new ApplyRefusal(409, OFFER_GROUP_GONE);
  const rowRef = db.collection(RUN_APPLICATIONS_COLLECTION).doc(courseApplicationId(at.runId, at.uid));
  const seatRef = db.collection("courseEnrolments").doc(courseEnrolmentId(at.runId, at.uid));
  const [rowSnap, seatSnap] = await read.docs([rowRef, seatRef]);
  const row = rowSnap.exists ? normalizeCourseApplication(rowSnap.id, rowSnap.data() ?? {}) : null;
  const ours = row !== null && row.uid === at.uid && row.runId === at.runId && row.fromForm?.roundId === at.termId && row.fromForm?.programmeId === at.intakeId;
  if (!ours || row.status !== "accepted") throw new ApplyRefusal(409, PLACE_NOT_OPEN);
  if (seatSnap.exists) return null;
  const groupRef = db.collection("courseGroups").doc(at.groupId);
  const [groupSnap, lockSnap] = await read.docs([groupRef, db.collection("courseNudges").doc(pressLockId(at.runId))]);
  const group = groupSnap.exists ? normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {}) : null;
  if (!group || group.runId !== at.runId || group.archived) throw new ApplyRefusal(409, OFFER_GROUP_GONE);
  if (pressIsUnderWay(lockSnap.exists ? lockSnap.data() : undefined, at.now.getTime())) throw new ApplyRefusal(409, COULD_NOT_RECORD_REPLY);
  return { seatRef, groupRef, group, run: run.run };
}

/**
 * Writes the seat `readOfferSeat` read, in the same transaction: through the one writer of a first placement, born
 * told with the group the offer named (the offer was the telling: Send groups owes them no first email, and "Who has
 * joined" names them to its facilitators at its next press) at `toldAt`, and either settled at that moment (their
 * yes: `askedBy` null) or asked by `askedBy` (their ask sent from the offer); the group's count up by one, never
 * refused for its size (places warn, they never block).
 */
export function writeOfferSeat(tx: Transaction, seat: OfferSeat, uid: string, toldAt: Date | FieldValue, askedBy: string | null): void {
  // Placed and told at once: from the first week whose session in the group had not started then (`joinedWeekOnIntake`).
  const at = toldAt instanceof Date ? toldAt : new Date();
  writeFirstPlacement(
    tx,
    seat.seatRef,
    seat.run,
    uid,
    seat.group,
    {
      allocatedEmailAt: toldAt,
      allocatedEmailDelivery: "sent",
      toldGroupId: seat.group.id,
      ...(askedBy ? { groupReplyBy: askedBy } : { groupAcceptedAt: toldAt, groupAcceptedGroupId: seat.group.id }),
    },
    joinedWeekOnIntake(seat.run, seat.group, at),
  );
  tx.update(seat.groupRef, { memberCount: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
}

/** Onto the course's mailing list once a seat from an offer is made, as Send groups puts everybody it tells: best effort, after the commit. */
export async function joinCourseListAfterOfferSeat(db: Firestore, user: Applicant, runId: string): Promise<void> {
  if (!user.email) return;
  try {
    await subscribe(db, {
      email: user.email,
      channel: courseRunChannel(runId),
      audience: "user",
      audienceId: user.uid,
      source: "course-allocation",
      actor: { kind: "member", uid: user.uid, label: user.displayName?.trim() || "NAISI member" },
      inboxProven: true,
      ...(user.displayName?.trim() ? { name: user.displayName.trim() } : {}),
    });
  } catch (err) {
    console.warn("[intake-apply] cohort subscribe after a seat from an offer failed", runId, user.uid, err);
  }
}

/**
 * The person's own ask open now, read in their answer's transaction (`read`): their accept of their group, or their
 * decline of the place. Each closes it in the same write (`closeOwnAsk`): they have settled on their group, or given
 * the place back, so nothing is left for anybody to decide.
 */
export async function openOwnAskIn(read: Reader, db: Firestore, uid: string, runId: string, seat: CourseEnrolmentDoc | null): Promise<GroupAskDoc | null> {
  if (!seat) return null;
  return (await ownAsks(db, read, uid, runId)).find((ask) => groupAskIsOpen(ask, askSeatOf(seat))) ?? null;
}

/**
 * A STAFF MOVE SUPERSEDES AN OPEN ASK: the person's ask open now on the run, read in the transaction of a staff move
 * of their seat to another group (the People tab's move, through `saveMove`; a move on the allocation board, before
 * term in the allocate route and mid-term through `saveBoardMove`), before that transaction writes; the mover closes it
 * in the same write (`closeOwnAsk`, by the staff member who moved them). Only a seat asked about its group can have an
 * open ask, so any other seat costs no read.
 */
export async function openAskBeforeStaffMove(tx: Transaction, db: Firestore, uid: string, runId: string, seat: CourseEnrolmentDoc | null): Promise<GroupAskDoc | null> {
  if (!askSeatOf(seat)?.asked || !isIdPart(uid) || !isId(runId)) return null;
  return openOwnAskIn(readerOf(db, tx), db, uid, runId, seat);
}

/**
 * A SEAT THAT ENDS, OR IS PUT BACK, CLOSES EVERY ASK OF ITS PERSON STILL STORED AS WAITING: the person's own asks on
 * the run that wait, read in the transaction of the write that ends the seat (taken off, "they’ve left" recorded by
 * staff, their own leave) or puts it back (the allocation board), before that transaction writes; the writer closes
 * each in the same write (`closeOwnAsk`, by whoever ended or put back the seat). Every ask stored as waiting, not only
 * one open now: a seat ended or put back is asked nothing, so nothing of it may wait to come back with a later telling.
 * An ask is made only while its seat is asked about its group, which leaves the day to answer by on the seat, and only
 * an acceptance (closing the ask in its own write) or a put back (this) takes that day off a seat on the run again: a
 * seat with no such day, or nobody's learner seat, costs no read.
 */
export async function waitingAsksIn(
  tx: Transaction,
  db: Firestore,
  seat: Pick<CourseEnrolmentDoc, "uid" | "runId" | "role" | "groupReplyBy">,
): Promise<GroupAskDoc[]> {
  if (seat.role !== "learner" || seat.groupReplyBy === undefined || !isIdPart(seat.uid) || !isId(seat.runId)) return [];
  return (await ownAsks(db, readerOf(db, tx), seat.uid, seat.runId)).filter((ask) => ask.status === "waiting");
}

/**
 * Closes an open ask, in the caller's transaction: withdrawn, when, and by whom (the person, by their own answer to
 * their group or their place, or by their own leave; or the staff member whose move of their seat supersedes it, who
 * took them off, recorded that they left, or put them back).
 */
export function closeOwnAsk(tx: Transaction, db: Firestore, ask: GroupAskDoc, byUid: string, now: Date): void {
  tx.update(db.collection(COURSE_REQUESTS_COLLECTION).doc(ask.id), {
    status: "withdrawn",
    withdrawnAt: now,
    history: withMemberEvent(ask.history, "withdrawn", byUid, now),
    updatedAt: now,
  });
}

/**
 * The ask a move settled, for their own page once they are in the group it moved them to: the one of theirs decided
 * with a move to `groupId` whose decision IS the seat's acceptance (`acceptedAt`: the move writes the two at one
 * instant, in one transaction), or null. An acceptance of their own (taken off, put back, asked again and accepting
 * the same group) is never read as the move's.
 */
export async function movedByAsk(db: Firestore, uid: string, runId: string, groupId: string, acceptedAt: Date): Promise<GroupAskDoc | null> {
  if (!isIdPart(uid) || !isId(runId)) return null;
  return (
    (await ownAsks(db, readerOf(db), uid, runId)).find(
      (ask) => ask.status === "approved" && ask.change.toGroupId === groupId && ask.decidedAt !== null && ask.decidedAt.getTime() === acceptedAt.getTime(),
    ) ?? null
  );
}

/** The person's own ask open now on the run, for their own page: null with none. */
export async function ownOpenGroupAsk(db: Firestore, uid: string, runId: string, seat: CourseEnrolmentDoc | null): Promise<GroupAskDoc | null> {
  if (!isIdPart(uid) || !isId(runId) || !seat) return null;
  return (await ownAsks(db, readerOf(db), uid, runId)).find((ask) => groupAskIsOpen(ask, askSeatOf(seat))) ?? null;
}

// ---------------------------------------------------------------------------
// The open asks on a run, for every reader but the person
// ---------------------------------------------------------------------------

/**
 * THE ASKS OPEN ON A RUN, by the person's uid, for the people named
 * (`uids`): every ask of the run read once (two equalities, the run and the
 * kind, served by the automatic single-field indexes), the seats of the
 * people with one read by id, and each ask kept while it is open
 * (`groupAskIsOpen`). A person never has two open: the newest is kept.
 */
export async function openGroupAsksOn(db: Firestore, runId: string | null, uids: readonly string[]): Promise<Map<string, GroupAskDoc>> {
  const out = new Map<string, GroupAskDoc>();
  const wanted = new Set(uids.filter((uid) => isIdPart(uid)));
  if (!runId || !isId(runId) || wanted.size === 0) return out;
  const snap = await db.collection(COURSE_REQUESTS_COLLECTION).where("runId", "==", runId).where("kind", "==", MOVE_KIND).get();
  const asks = snap.docs
    .map((doc) => normalizeGroupAsk(doc.id, doc.data() ?? {}))
    .filter((ask): ask is GroupAskDoc => ask !== null && ask.runId === runId && ask.status === "waiting" && wanted.has(ask.subjectUid));
  if (asks.length === 0) return out;
  const people = [...new Set(asks.map((ask) => ask.subjectUid))];
  const seats = new Map(
    (await db.getAll(...people.map((uid) => db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)))))
      .filter((each) => each.exists)
      .map((each) => normalizeCourseEnrolment(each.id, each.data() ?? {}))
      .map((seat) => [seat.uid, seat] as const),
  );
  for (const ask of asks.sort((a, b) => (a.askedAt?.getTime() ?? 0) - (b.askedAt?.getTime() ?? 0))) {
    if (groupAskIsOpen(ask, askSeatOf(seats.get(ask.subjectUid) ?? null))) out.set(ask.subjectUid, ask);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

/** One group they could tick, as its row says it: when, its name and campus, and its places left (below one: Full). */
export type GroupAskRow = { groupId: string; when: string | null; name: string; campus: string | null; places: number };

export type GroupAskPage =
  | { state: "missing" }
  /** Theirs to ask from, but no other group of the course still meets: one line where the form would be (`NO_OTHER_GROUP`). */
  | { state: "none"; courseName: string; term: string; shownCrest: ShownCrest; back: string; fromOffer: boolean }
  | {
      state: "open";
      courseName: string;
      term: string;
      shownCrest: ShownCrest;
      /** Their own application page, the way back. */
      back: string;
      /** Their place came from an offer that named their group: the way back is "Your offer", and the form says the offer's two lines. */
      fromOffer: boolean;
      /** "{day}": the day they asked. */
      askedOn: string | null;
    }
  | {
      state: "ask";
      courseName: string;
      term: string;
      shownCrest: ShownCrest;
      back: string;
      fromOffer: boolean;
      /** The group they were given: its name and when it meets ("{weekdays} {start} to {end}"). */
      given: { name: string; when: string | null };
      rows: GroupAskRow[];
      /**
       * The name each lead of the intake who stands goes by (the lead first, then each co-lead): who their ask goes
       * to, beside the admins.
       */
      leads: string[];
    };

const MISSING: GroupAskPage = { state: "missing" };

/**
 * The intake's offers that name a group and are not answered yet, by group (`openOffersByGroup`): each is one of
 * that group's places taken where places left are shown, but an offer whose person staff have seated in another group
 * on the run, which counts nowhere, as on the placing board (`seatsOfOpenOffers`). Counts only: one equality query on
 * the intake's applications that hold a place, and those people's seats by id, read for the counts and never shown.
 */
export async function openOffersOn(db: Firestore, termId: string, intakeId: string, runId: string | null): Promise<Map<string, number>> {
  const snap = await db
    .collection(INTAKE_APPLICATIONS_COLLECTION)
    .where("termId", "==", termId)
    .where("intakeId", "==", intakeId)
    .where("result.outcome", "==", "accept")
    .get();
  const apps = snap.docs.flatMap((doc) => {
    const read = normaliseIntakeApplication(doc.id, doc.data());
    return read && read.termId === termId && read.intakeId === intakeId ? [read] : [];
  });
  return openOffersByGroup(apps, await seatsOfOpenOffers(db, runId, apps));
}

/** A group's name as the person reads it. */
const nameOf = (group: CourseGroupDoc) => group.name.trim() || "A group";
/** Where a group meets, as a row says it: its campus, "Online", or nothing. */
const campusOf = (group: CourseGroupDoc) => (group.campus ? CAMPUS_LABEL[group.campus] : null);

/**
 * The page for the signed-in person, or `missing` for anybody nothing asks
 * this of (no application here, no seat asked about its group, a place given
 * back or ended). While an ask of theirs is open, the day they asked.
 *
 * ONE MORE PERSON MAY OPEN IT WITH NO SEAT: somebody whose offer names a
 * group and waits for their answer (`offerWaitsWithGroup`), while that group
 * still meets and another does. Their group is the offered one, read live;
 * the form says the offer's two lines, and its send accepts the place
 * (`recordGroupAsk`). Opening it writes nothing.
 */
export async function loadGroupAskPage(db: Firestore, uid: string, termId: string, intakeId: string, now: Date): Promise<GroupAskPage> {
  if (!isIdPart(uid)) return MISSING;
  const loaded = await loadApplyContext(db, readerOf(db), termId, intakeId, now, { withSets: false });
  if (!loaded.ok) return MISSING;
  const ctx = loaded.context;
  const runId = ctx.entry.runId && isId(ctx.entry.runId) ? ctx.entry.runId : null;
  if (!runId) return MISSING;
  const read = readerOf(db);
  const runSnap = await db.collection("courseRuns").doc(runId).get();
  if (!runSnap.exists || runSnap.data()?.destroying === true) return MISSING;
  const own = await readOwn(db, read, termId, intakeId, uid, runId);
  // With no seat, only an offer that names a group and waits for their answer opens it (the note above).
  const offeredId = !own.seat && offerWaitsWithGroup(own) ? (own.application?.result?.group?.id ?? null) : null;
  if (!own.application || (!own.seat && !offeredId)) return MISSING;
  const shown = {
    courseName: ctx.entry.name,
    term: ctx.term.round.label,
    shownCrest: ctx.view.crest,
    back: ownApplicationPath(termId, intakeId),
    // Only somebody asking straight from an unanswered offer: once their place is accepted (a second ask after a Write
    // back, or a seat staff made before Send groups asked them), the page is their group's, never "Your offer".
    fromOffer: offeredId !== null,
  };

  const open = own.seat ? ((await ownAsks(db, read, uid, runId)).find((ask) => groupAskIsOpen(ask, askSeatOf(own.seat))) ?? null) : null;
  if (open) return { state: "open", ...shown, askedOn: open.askedAt ? londonDayLabel(open.askedAt) : null };
  if (!offeredId && !askedNow(own)) return MISSING;

  // Every lead of the intake (the lead first, then each co-lead), never the person themselves: who decides the ask.
  const leadUids = leadsOf(ctx.entry).filter((each) => isIdPart(each) && each !== uid);
  const [groups, settingsSnap, leadSnaps, offers] = await Promise.all([
    liveGroups(db, read, runId),
    db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get(),
    Promise.all(leadUids.map((each) => db.collection("users").doc(each).get())),
    openOffersOn(db, termId, intakeId, runId),
  ]);
  const theirs = groups.find((group) => group.id === (offeredId ?? own.seat?.groupId)) ?? null;
  if (!theirs) return MISSING;
  // No other group of the course still meets: nothing to ask for (their own page offers no way here, so only the
  // page's address reaches this), said where the form would be, with the way back.
  if (!groups.some((group) => group.id !== theirs.id)) return { state: "none", ...shown };
  const settings = normaliseIntakeSettings(settingsSnap.id, settingsSnap.exists ? settingsSnap.data() : {});
  // The name each goes by, for every lead who still meets the bar a lead is held to, so decides the ask, in that order.
  const leads = leadSnaps.flatMap((snap) => {
    const data = snap.exists ? (snap.data() ?? {}) : null;
    const name = data && leadsWithStanding(standingUserOf(snap.id, data), ctx.entry) ? goByNameOf(data) : null;
    return name ? [name] : [];
  });
  const when = groupAnswerWhen(theirs.session);
  return {
    state: "ask",
    ...shown,
    // "{weekdays} {start} to {end}": the lead sentence says when it meets with no comma after the day.
    given: { name: nameOf(theirs), when: when ? when.replace(", ", " ") : null },
    rows: groups
      .filter((group) => group.id !== theirs.id)
      .map((group) => ({
        groupId: group.id,
        when: groupAnswerWhen(group.session),
        name: nameOf(group),
        campus: campusOf(group),
        places: groupPlacesLeft(group, settings.peoplePerGroup, offers.get(group.id) ?? 0),
      })),
    leads,
  };
}
