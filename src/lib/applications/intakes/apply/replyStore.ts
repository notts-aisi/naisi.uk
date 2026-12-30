import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { buildFormPlaceRow, courseApplicationId, normalizeCourseApplication } from "@/lib/firestore/courseApplications";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { courseRunChannel } from "@/lib/firestore/courses";
import { unsubscribe } from "@/lib/firestore/subscriptions";
import { onlineWordsGoWithVisitsIn } from "@/lib/courses/joiningOnline/gone";
import { pressIsUnderWay, pressLockId } from "@/lib/courses/publishLock";
import { HAND_OVER_AUDIT_KIND } from "../../handover/blocker";
import { RUN_APPLICATIONS_COLLECTION, readRun, runRef, runStanding } from "../../handover/run";
import { isId, own } from "../../keys";
import { approveWaiting, inviterStillMay, isWaiting } from "../accountApproval";
import { INTAKE_APPLICATIONS_COLLECTION, INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId, isIdPart } from "../collections";
import { normaliseIntakeSettings } from "../normalise";
import { OFFER_MOVES_DRAFT_TO, offerOpening } from "../offerOpening";
import { readerOf } from "./context";
import { groupAnswerStateOf } from "./groupAnswer";
import { closeOwnAsk, joinCourseListAfterOfferSeat, openOwnAskIn, readOfferSeat, writeOfferSeat, type OfferSeat } from "./groupAskStore";
import type { GroupAskDoc } from "@/lib/firestore/courseMemberRequests";
import { NO_SUCH_FORM } from "./model";
import { normaliseIntakeApplication } from "./normalise";
import { readReply, readResult, storedReplySaysAnswered, storedResultNamesGroup, type ReplyAnswer } from "./outcome";
import {
  COULD_NOT_RECORD_REPLY,
  DOES_NOT_FIT,
  inAGroup,
  noPlaceSentence,
  type NoPlaceWhy,
  PLACEMENT_IN_HAND,
  alreadyHoldsAPlace,
  holdsAPlace,
  PLACE_NOT_OPEN,
  GROUP_CHANGED,
  decideReply,
  type ReplyGroup,
} from "./replyRules";
import { ApplyRefusal, openContext, type Applicant } from "./store";
import { alongsideOf, isSecondPlaceBeside } from "../heldAlongside";

/**
 * A PERSON'S ANSWER TO WHAT THEY WERE SENT, written in one transaction.
 *
 * Everything is decided from what the transaction reads, by the account id
 * the session names: the term, the intake, the person's own application, and
 * (for a place) the intake's run, the person's row on it and their seat. The
 * only thing read about the person's standing is their OWN record; nothing a
 * committee wrote is read here, and nothing here emails anybody.
 *
 * ## What it writes
 *
 * `reply { answer, at, reason }` on the person's own application, and nothing
 * else of theirs. Then, for the two answers that move a place:
 *
 *  - "cannot" ("I can’t make it") GIVES THE PLACE BACK. The place is the row
 *    the intake's run lists (`courseApplications/{runId}__{uid}`, from this
 *    intake). An accepted row is closed (`withdrawn`), exactly as Course
 *    run's take-off closes one, and the run's own counts move with it, in the
 *    same transaction. A person with no row has nothing to give back and the
 *    reply is still recorded (and the card then does not say a place went
 *    back). A person already in a group is refused, in a sentence that names
 *    the society's address and, for somebody told their group, the leave on
 *    their course's own page, and nothing is written: that leave tells their
 *    facilitators and sends its own note. ONE EXCEPTION: somebody Send groups
 *    asked to accept their group, who has not (`groupAnswerStateOf`, "asked":
 *    "Decline" on their group's card). Their "cannot" gives the place back
 *    AND ends their seat in the same transaction, as their own leave ends it
 *    (`withdrawn`, the day, no reason on the seat: theirs is on the reply;
 *    the group and the told stamp kept as the seat's record; the group's
 *    count down by one; the online words of any visit still to come gone),
 *    and emails nobody: no email goes to their group's facilitators ("Who
 *    has joined" waits for a yes), and the facilitators' own pages never
 *    named them (`placementIsNamedTo`: a seat asked to accept its group and
 *    not accepted is named to the lead and admins alone), so to them nobody
 *    left; no leaving survey goes. An ask of theirs for a different group, open, is closed in
 *    the same write.
 *    After the commit, best effort, they come off the course's mailing list,
 *    which Send groups put them on. Refused while Send groups is sending for
 *    the run (its press lock, read in this transaction), with nothing written.
 *    Their own application is ended by the reply itself: "cannot" is a place
 *    given back wherever a place is counted (`holdsAPlace`), in this same
 *    transaction as the seat.
 *  - "coming" to a place that NAMES A GROUP (`group`, the group the page
 *    showed: "Accept my place and this group") also SEATS THEM in that group,
 *    settled, in this same transaction, through the one reader and writer of
 *    a seat from an offer (`readOfferSeat`, `writeOfferSeat` in
 *    `./groupAskStore.ts`, which their ask for a different group sent from the
 *    offer uses too), the group's count up by one, never refused for its
 *    size. The offer told them the group, so the seat is stamped told with it:
 *    Send groups never sends them a first email, and "Who has joined" names
 *    them to the group's facilitators at its next press. "I’d like a
 *    different group" is NOT a reply: it opens the page that asks which
 *    groups, and its send accepts the place (`recordGroupAsk`).
 *    Refused, with nothing written: the group no longer meets, or the course
 *    is not running (`OFFER_GROUP_GONE`); the place no longer on the run
 *    (`PLACE_NOT_OPEN`); Send groups sending for the run (its press lock, read
 *    in this transaction, as a decline reads it). A seat staff made before
 *    they answered is left as it is, and the yes is the plain yes. After the
 *    commit, best effort, they go on the course's mailing list, as Send
 *    groups puts anybody it tells. Nothing is emailed.
 *  - "accepted" TAKES THE PLACE. The row is made the way the combined form's
 *    hand-over makes one (`buildFormPlaceRow`, from this intake, accepted),
 *    with the run's accepted count, and one line in the course log. A row
 *    that is already theirs and accepted is left as it is. Placing them in a
 *    group stays somebody's decision. A run that is still a DRAFT is moved on
 *    to Applications open in the same transaction, as a decider's offer moves
 *    one (`../offerOpening.ts`), and never further: an invitation sent before
 *    offers moved runs on can still sit on a draft, and taking it up must
 *    not meet one. A draft whose week ids have drifted cannot leave draft, so
 *    that one acceptance is refused in the words for a run not ready yet. A
 *    run that is over, and one in open enrolment, are each refused in a
 *    sentence that is true of it.
 *
 * Because the reply and the place are one transaction, a retry that finds the
 * reply written finds the place moved as well, and a press that fails writes
 * neither.
 */

export type RecordedReply = {
  answer: ReplyAnswer;
  /** False when the same answer had been given already and nothing was written. */
  changed: boolean;
};

/** What each way a named run can fail to stand is told as. */
const NO_PLACE_WHY: Record<Exclude<ReturnType<typeof runStanding>, { ok: true }>["why"], NoPlaceWhy> = {
  "no-course": "not-ready",
  gone: "not-ready",
  "other-course": "not-ready",
  archived: "ended",
  over: "ended",
  "open-enrolment": "open-enrolment",
};

const gone = () => new ApplyRefusal(404, NO_SUCH_FORM);

export async function recordIntakeReply(
  db: Firestore,
  user: Applicant,
  termId: string,
  intakeId: string,
  answer: ReplyAnswer,
  reason: string,
  now: Date,
  /** A yes to a place that names a group: the group the page showed. */
  group: ReplyGroup | null = null,
): Promise<RecordedReply> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(user.uid)) throw gone();
  const recorded = await db.runTransaction(async (tx: Transaction): Promise<RecordedReply & { endedSeatOn: string | null; seatedOn: string | null }> => {
    const reader = readerOf(db, tx);
    const ctx = await openContext(db, reader, termId, intakeId, now, { needsTaking: false, uid: user.uid });
    const appRef = db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, user.uid));
    const appSnap = await reader.doc(appRef);
    if (!appSnap.exists) throw gone();
    const application = normaliseIntakeApplication(appSnap.id, appSnap.data());
    // Another person's document at this address is nobody's.
    if (!application || application.uid !== user.uid) throw gone();
    // A place staff ended (taken off the course, or recorded as having left it) takes no answer of any kind.
    if (application.placeEnded) throw new ApplyRefusal(409, PLACE_NOT_OPEN);

    const stored = (appSnap.data() ?? {}) as Record<string, unknown>;
    const sent = readResult(stored.result);
    const said = readReply(stored.reply);
    const existing: ReplyAnswer | "unreadable" | null = storedReplySaysAnswered(stored.reply) ? (said ? said.answer : "unreadable") : null;
    // A place given by hand asks for no answer: only "I can't make it", which gives it back as it gives back any place.
    if (application.via === "hand" && answer !== "cannot") throw new ApplyRefusal(409, DOES_NOT_FIT);
    const decision = decideReply(sent ? sent.outcome : null, existing, answer);
    if (decision.kind === "refuse") throw new ApplyRefusal(decision.status, decision.error);
    if (decision.kind === "same") return { answer, changed: false, endedSeatOn: null, seatedOn: null };

    // A PLACE THAT NAMES A GROUP takes its yes with the group the page showed; a place that names none takes no group.
    // ONE EXCEPTION, THE SEAT WINS: somebody staff seated in another group before they answered takes the plain yes
    // (their page offers the place alone), and a yes naming the offered group is then refused as a group changed.
    const namesGroup = sent?.outcome === "accept" && storedResultNamesGroup(stored.result);
    if (answer === "coming" && !namesGroup && group !== null) throw new ApplyRefusal(409, DOES_NOT_FIT);
    if (group && sent?.group?.id !== group.id) throw new ApplyRefusal(409, GROUP_CHANGED);
    let seatedElsewhere = false;

    // A SECOND PLACE IN A TERM IS AN ADMIN'S ALONE, wherever the place is taken: an invitation is accepted beside
    // another place only when an admin's own account made it one, or when the intake's settings say a place on it
    // may be held beside the other (read here, in this transaction). The person's OWN other applications are read.
    if (answer === "accepted" && application.secondPlaceByUid === null) {
      const [mine, settingsSnap] = await Promise.all([
        reader.query(db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).where("uid", "==", user.uid)),
        reader.doc(db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId))),
      ]);
      const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
      for (const doc of mine.docs) {
        const other = normaliseIntakeApplication(doc.id, doc.data());
        if (!other || other.uid !== user.uid) continue;
        if (holdsAPlace(other) && isSecondPlaceBeside({ termId, intakeId }, other, alongsideOf(settings))) {
          const there = own(ctx.term.programmes, other.intakeId);
          throw new ApplyRefusal(409, alreadyHoldsAPlace(there ? there.name : ""));
        }
      }
    }

    // Everything the place needs is read before anything is written.
    const entry = ctx.entry;
    const runId = entry.runId && isId(entry.runId) ? entry.runId : null;
    const moves = answer === "cannot" || answer === "accepted" || group !== null || (answer === "coming" && namesGroup);
    let rowRef: DocumentReference | null = null;
    let rowStatus: string | null = null;
    let rowIsOurs = false;
    let courseId = "";
    // A decline of the group they were asked to accept: the seat it ends, its group's count, and the visits' words.
    let ending: { seatRef: DocumentReference; groupRef: DocumentReference | null; selfEnrolled: boolean; wordsGo: () => void; ask: GroupAskDoc | null } | null = null;
    // The run is still a draft and this acceptance moves it on to Applications open.
    let opensRun = false;
    // A yes to a place that names a group: the seat it makes, in that group, told by the offer (see the note at the top).
    let seating: OfferSeat | null = null;
    if (moves && runId) {
      const runSnap = await reader.doc(runRef(db, runId));
      const run = runSnap.exists ? readRun(runSnap.id, runSnap.data()) : null;
      rowRef = db.collection(RUN_APPLICATIONS_COLLECTION).doc(courseApplicationId(runId, user.uid));
      const seatRef = db.collection("courseEnrolments").doc(courseEnrolmentId(runId, user.uid));
      const [rowSnap, seatSnap] = await reader.docs([rowRef, seatRef]);
      if (rowSnap.exists) {
        const row = normalizeCourseApplication(rowSnap.id, rowSnap.data() ?? {});
        rowStatus = row.status;
        rowIsOurs =
          row.uid === user.uid &&
          row.runId === runId &&
          row.fromForm !== null &&
          row.fromForm.roundId === termId &&
          row.fromForm.programmeId === intakeId;
      }
      if (answer === "cannot" && seatSnap.exists) {
        const seat = normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {});
        if (seat.uid === user.uid && seat.runId === runId && seat.role === "learner" && seat.status === "active") {
          const told = placementIsTold(seat);
          if (!told) throw new ApplyRefusal(409, PLACEMENT_IN_HAND);
          // Told: the member's own leave page is where a person in a group leaves, and the society's address is the other
          // way. Somebody who accepted their group, or was never asked to (a place by hand, an invitation), keeps that.
          if (groupAnswerStateOf(application, { ...seat, told }) !== "asked") {
            throw new ApplyRefusal(409, inAGroup(entry.name), { leaveHref: `/learn/${encodeURIComponent(runId)}/leave` });
          }
          // ASKED TO ACCEPT THEIR GROUP AND HAS NOT: "Decline" ends the seat with the place (see the note at the top),
          // never while Send groups is sending for the run, which reads every seat it tells.
          // An asked seat is always in a group (`groupAnswerStateOf`).
          const groupRef = db.collection("courseGroups").doc(seat.groupId ?? "");
          const [lockSnap, groupSnap] = await reader.docs([db.collection("courseNudges").doc(pressLockId(runId)), groupRef]);
          if (pressIsUnderWay(lockSnap.exists ? lockSnap.data() : undefined, now.getTime())) throw new ApplyRefusal(409, COULD_NOT_RECORD_REPLY);
          const wordsGo = run ? await onlineWordsGoWithVisitsIn(tx, db, { run: run.run, uid: user.uid, visits: seat.visits ?? [], now }) : () => {};
          // An ask of theirs for a different group, open: closed in the same write, so nothing is left to decide.
          const ask = await openOwnAskIn(reader, db, user.uid, runId, seat);
          ending = { seatRef, groupRef: groupSnap.exists ? groupRef : null, selfEnrolled: seat.selfEnrolled === true, wordsGo, ask };
        }
      }
      if (answer === "coming" && namesGroup && seatSnap.exists) {
        const seat = normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {});
        seatedElsewhere = seat.uid === user.uid && seat.role === "learner" && seat.status === "active" && seat.groupId !== null && seat.groupId !== (sent?.group?.id ?? null);
        if (group && seatedElsewhere) throw new ApplyRefusal(409, GROUP_CHANGED);
      }
      if (group) {
        // The place was handed onto the run when it was sent: their row there, theirs and accepted, is the place. A seat
        // staff made for them before they answered is left as it is (null): the yes is then the yes it always was.
        seating = await readOfferSeat(reader, db, { runId, courseId: entry.courseId, termId, intakeId, uid: user.uid, groupId: group.id, now });
      }
      if (answer === "accepted") {
        const standing = runStanding(run, entry.courseId);
        if (!standing.ok) throw new ApplyRefusal(409, noPlaceSentence(NO_PLACE_WHY[standing.why], entry.name));
        if (!run) throw new ApplyRefusal(409, noPlaceSentence("not-ready", entry.name));
        // A draft run's own members cannot read it, so nobody is put on one: taking up the place moves it on, as an offer does.
        const opening = offerOpening(run.run);
        if (opening.opens && opening.blocked) throw new ApplyRefusal(409, noPlaceSentence("not-ready", entry.name));
        opensRun = opening.opens;
        courseId = run.run.courseId;
        if (rowSnap.exists && !(rowIsOurs && rowStatus === "accepted")) throw new ApplyRefusal(409, PLACE_NOT_OPEN);
      }
    } else if (answer === "accepted") {
      throw new ApplyRefusal(409, noPlaceSentence("not-ready", entry.name));
    }
    if (answer === "coming" && namesGroup && group === null && !seatedElsewhere) throw new ApplyRefusal(409, DOES_NOT_FIT);

    // An invitation ACCEPTED approves an account that is still waiting, in the name of whoever sent the invitation (an
    // admin, or this intake's lead, as they stand now). Read here with the rest, before the first write.
    let toApprove: Awaited<ReturnType<typeof reader.doc>> | null = null;
    let approvedBy: string | null = null;
    if (answer === "accepted" && application.via === "invitation") {
      const sender = stored.invitedByUid;
      if (isIdPart(sender)) {
        const [accountSnap, senderSnap] = await reader.docs([db.collection("users").doc(user.uid), db.collection("users").doc(sender)]);
        if (isWaiting(accountSnap) && inviterStillMay(senderSnap, ctx.entry)) {
          toApprove = accountSnap;
          approvedBy = sender;
        }
      }
    }

    // ---- writes ----------------------------------------------------------
    tx.update(appRef, {
      reply: { answer, at: FieldValue.serverTimestamp(), reason: answer === "cannot" ? reason : "" },
    });
    if (toApprove && approvedBy) approveWaiting(tx, toApprove, approvedBy);

    if (runId && rowRef) {
      const closesRow = answer === "cannot" && rowIsOurs && rowStatus === "accepted";
      if (closesRow) tx.update(rowRef, { status: "withdrawn", updatedAt: FieldValue.serverTimestamp() });
      if (ending) {
        // Their group's decline ends the seat as their own leave does (`leaveRun`): withdrawn, the day, no reason here.
        tx.update(ending.seatRef, {
          status: "withdrawn",
          droppedOutAt: FieldValue.serverTimestamp(),
          dropOutReason: null,
          updatedAt: FieldValue.serverTimestamp(),
        });
        if (ending.groupRef) tx.update(ending.groupRef, { memberCount: FieldValue.increment(-1), updatedAt: FieldValue.serverTimestamp() });
        ending.wordsGo();
        if (ending.ask) closeOwnAsk(tx, db, ending.ask, user.uid, now);
      }
      // The run's counts, in one write: the row closed, and a seat a member took themselves.
      if (closesRow || ending?.selfEnrolled) {
        tx.update(runRef(db, runId), {
          ...(closesRow ? { "applicationCounts.accepted": FieldValue.increment(-1), "applicationCounts.withdrawn": FieldValue.increment(1) } : {}),
          ...(ending?.selfEnrolled ? { enrolledCount: FieldValue.increment(-1) } : {}),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      // THEIR SEAT IN THE GROUP THEIR OFFER NAMED, made by their own yes, told by that offer and settled.
      if (seating) writeOfferSeat(tx, seating, user.uid, FieldValue.serverTimestamp(), null);
      if (answer === "accepted" && rowStatus !== null && opensRun) {
        // Their place is already on the run: the run still leaves draft, so they can read what they hold.
        tx.update(runRef(db, runId), { status: OFFER_MOVES_DRAFT_TO, updatedAt: FieldValue.serverTimestamp() });
      }
      if (answer === "accepted" && rowStatus === null) {
        const name = (application.displayName || user.displayName || "").trim() || "A member";
        tx.create(rowRef, {
          ...buildFormPlaceRow({ runId, courseId, uid: user.uid, displayName: name, fromForm: { roundId: termId, programmeId: intakeId } }),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.update(runRef(db, runId), {
          "applicationCounts.accepted": FieldValue.increment(1),
          ...(opensRun ? { status: OFFER_MOVES_DRAFT_TO } : {}),
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(db.collection(COURSE_AUDIT_COLLECTION).doc(), {
          kind: HAND_OVER_AUDIT_KIND,
          runId,
          roundId: null,
          groupId: null,
          subjectUid: user.uid,
          // Their own acceptance is what did it.
          actorUid: user.uid,
          actorName: name,
          targetLabel: `${ctx.term.round.label} · ${entry.shortName}`,
          detail: `${name} accepted an invitation to ${entry.shortName} and was put on this run’s list by it.`,
          ...(opensRun ? { before: { status: "draft" }, after: { status: OFFER_MOVES_DRAFT_TO } } : {}),
          at: FieldValue.serverTimestamp(),
        });
      }
    }
    return { answer, changed: true, endedSeatOn: ending ? runId : null, seatedOn: seating ? runId : null };
  });
  // Onto the course's mailing list, as Send groups puts everybody it tells their group: best effort, after the commit.
  if (recorded.seatedOn) await joinCourseListAfterOfferSeat(db, user, recorded.seatedOn);
  // Off the course's mailing list, which Send groups put them on: best effort, after the commit.
  if (recorded.endedSeatOn && user.email) {
    try {
      await unsubscribe(db, {
        email: user.email,
        channel: courseRunChannel(recorded.endedSeatOn),
        actor: { kind: "member", uid: user.uid, label: user.displayName?.trim() || "NAISI member" },
      });
    } catch (err) {
      console.warn("[intake-apply] cohort unsubscribe after a group's decline failed", recorded.endedSeatOn, user.uid, err);
    }
  }
  return { answer: recorded.answer, changed: recorded.changed };
}

/** What a failure that is not a refusal is told as. */
export const REPLY_FAILED = COULD_NOT_RECORD_REPLY;
