import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { PlacingWarningKind } from "@/lib/applications/intakes/placing/model";
import { parseWarningsSeen, stillAsChecked, type WarningsChecked } from "@/lib/applications/intakes/placing/warningsAgain";
import { own } from "@/lib/applications/keys";
import { formRef } from "@/lib/applications/repo";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { moveFromWeek, type MoveFromWeekRead } from "@/lib/courses/moveFromWeek";
import { placementWhere } from "@/lib/courses/placementEmail";
import { firstNameOfUser } from "@/lib/courses/programmeLead";
import { pressLockId, releasePressLock, takePressLock } from "@/lib/courses/publishLock";
import { claimJoined, forgetMoveMarkers, joinedMarkerId, leftMarkerId, settleJoined } from "@/lib/courses/allocationPublish";
import { firstSessionStartsAt, meetingFromOf } from "@/lib/courses/sessions";
import { groupAnswerWhen } from "@/lib/courses/sendGroups/answerEmail";
import { couldDecideMoveRequests, decidesMoveRequestsOn } from "@/lib/courses/moveRequest/decider";
import { joinedGroupEmail, moveWeekFor, readMoveFacts, readNotHeld, runMoveRefusal, type MoveFacts } from "@/lib/courses/staffMove/plan";
import { SIZE_WARNING, askSizeAgain } from "@/lib/courses/staffMove/size";
import { MOVE_REFUSAL } from "@/lib/courses/staffMove/words";
import { moveGroupUrl, sendMoveEmail } from "@/lib/email/moveEmail";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { couldBeFollowed } from "@/lib/courses/followable";
import { parseReplyBody } from "@/lib/courses/visitRequest/model";
import { sendCourseApplicationEmail, type CourseEmailDelivery } from "@/lib/email/courseApplicationEmails";
import type { SessionUser } from "@/lib/firebase/session";
import { courseEnrolmentId, normalizeCourseEnrolment, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { compareGroupsByMeeting, normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { normalizeGroupAsk, withMemberEvent, type GroupAskDoc } from "@/lib/firestore/courseMemberRequests";
import { COURSE_REQUESTS_COLLECTION } from "@/lib/firestore/courseRequests";
import { normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import { readRoleOnIntake } from "../review/world";
import { groupAskIsOpen, groupPlacesLeft } from "../apply/groupAsk";
import { askSeatOf, openOffersOn } from "../apply/groupAskStore";
import { ownApplicationPath } from "../apply/groupAnswer";
import * as A from "../apply/groupAskWords";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
import { isId } from "../../keys";
import { normaliseIntakeSettings } from "../normalise";
import { SEND_GROUPS_HELD } from "../placing/sendWords";
import { NOT_DELIVERED_ME, testAddressFor } from "../testDestination";
import { ASK_REFUSAL as WHEN_FREE_REFUSAL } from "../whenFree/words";
import { readTerm } from "../view";
import { termRefusesWrites } from "../writable";
import { NO_INTAKE_TO_TEST, NO_SETTINGS_TO_TEST } from "./outcomeRecord";
import { WORDS_MOVED_OUTCOME as WORDS_MOVED, NOT_FOUND_ERROR } from "./model";
import {
  GROUP_ASK_TEST_KIND,
  MOVED_AS_ASKED_SAMPLES,
  WRITTEN_BACK_SAMPLE,
  composeMovedAsAsked,
  composeWrittenBack,
  groupAskFingerprint,
  groupAskTestIsCurrent,
} from "./groupAskEmail";

/**
 * AN ASK FOR A DIFFERENT GROUP, FOR THE INTAKE'S DECIDERS: the line under
 * Needs you on the Offers view with the decision opened in place, and the
 * three presses behind it (Move, Write back, and the test of their emails).
 *
 * WHO DECIDES: an admin, or the intake's lead while they stand as one
 * (`decidesMoveRequestsOn`, the one answer to who decides a request to change
 * group), never on their own application. Anybody below the lead's bar is
 * refused before anything is read; anybody else learns nothing of the ask
 * (404). A view-as session is refused by the route first.
 *
 * MOVE ("Move to {group} and email {first}"), holding Send groups' press lock
 * from before the seat moves until its email is done and the seat is told,
 * as a place given by hand holds it (while a press or such an add holds the
 * run, the move is refused with nothing written). In ONE transaction through
 * the staff move's writer (`moveFromWeek`, from the week its rule gives, so
 * "who is due where" stays true): the seat moves to the group chosen, one of
 * the groups they ticked; their answer is SETTLED, for that group
 * (`groupAcceptedAt`, `groupAcceptedGroupId`), at the instant the ask is
 * decided (`decidedAt`), with the group and the week. Then ONE email, to the
 * person, and only once it is told (handed over, held, or stopped by the
 * do-not-email list, as Send groups records a telling) is the seat told that
 * group (`toldGroupId`), with its told moment written again
 * (`allocatedEmailAt`) only while none of their sessions there has begun, so
 * the next Send groups names them to the new group's facilitators ("Who has
 * joined" names people told after the facilitator was). An email that did not
 * go (no address, or the send failed) leaves the seat told about the group
 * they left, so the next Send groups owes them "You’ve moved" about the group
 * they are in and sends it (to an address, once they have one), with its own
 * announcements to both groups' facilitators. The answer says which
 * (`emailed`), and the decision says it in words. No group history row is
 * written. A group at or past its size asks the placing board's size warning
 * (409 with `warnings`, nothing written) and the same press naming it goes
 * on.
 *
 * WRITE BACK: the ask is declined with the decider's words (the decline's
 * own reply field). Nothing moves: the person keeps their group, still asked
 * to accept it by the same day, even one passed. Then ONE email, the approved
 * words, to the person.
 *
 * THE TEST: both emails, drawn with fixed samples, to the caller's own
 * address; recorded once delivered (`emailTests["different-group"]`). Move
 * and Write back are refused until it counts.
 */

// ---------------------------------------------------------------------------
// The intake, and who may
// ---------------------------------------------------------------------------

type Intake = { name: string; runId: string | null; access: { termId: string; intakeId: string }; closed: string | null };

async function readIntake(db: Firestore, termId: string, intakeId: string): Promise<Intake | null> {
  if (!isId(termId) || !isIdPart(intakeId)) return null;
  const snap = await formRef(db, termId).get();
  if (!snap.exists) return null;
  const term = readTerm(snap.id, snap.data());
  if (!term || term.kind !== "per-course") return null;
  const entry = own(term.term.programmes, intakeId);
  if (!entry) return null;
  return {
    name: entry.name,
    runId: entry.runId && isId(entry.runId) ? entry.runId : null,
    access: { termId, intakeId },
    closed: termRefusesWrites(snap.data()),
  };
}

export type Refused = { ok: false; status: number; error: string; warnings?: PlacingWarningKind[] };
const refuse = (status: number, error: string): Refused => ({ ok: false, status, error });

/** Whether this person decides on the intake: an admin, or its lead with standing (`readRoleOnIntake`, from the term alone). */
async function decidesIntake(db: Firestore, actor: SessionUser, termId: string, intakeId: string): Promise<boolean> {
  const opened = await readRoleOnIntake(db, actor, termId, intakeId);
  return opened !== null && (opened.role === "admin" || opened.role === "lead");
}

/** The intake, for one of its deciders; anybody else learns nothing of it. */
async function forDecider(db: Firestore, actor: SessionUser, termId: string, intakeId: string): Promise<{ ok: true; intake: Intake } | Refused> {
  if (!couldDecideMoveRequests(actor)) return refuse(403, "Forbidden");
  // The role is asked of the term alone (an admin, or the intake's lead with standing), before the intake is read.
  if (!(await decidesIntake(db, actor, termId, intakeId))) return refuse(404, NOT_FOUND_ERROR);
  const intake = await readIntake(db, termId, intakeId);
  if (!intake) return refuse(404, NOT_FOUND_ERROR);
  if (intake.closed) return refuse(409, intake.closed);
  return { ok: true, intake };
}

/** The ask, on this intake's run, for whoever decides it there and never for the person who asked. */
async function askFor(db: Firestore, actor: SessionUser, intake: Intake, requestId: string): Promise<{ ok: true; ask: GroupAskDoc } | Refused> {
  if (!intake.runId || !isIdPart(requestId) || requestId.length > 128) return refuse(404, NOT_FOUND_ERROR);
  const snap = await db.collection(COURSE_REQUESTS_COLLECTION).doc(requestId).get();
  const ask = snap.exists ? normalizeGroupAsk(snap.id, snap.data() ?? {}) : null;
  if (!ask || ask.runId !== intake.runId || ask.roundId !== intake.access.termId || ask.programmeId !== intake.access.intakeId) return refuse(404, NOT_FOUND_ERROR);
  if (ask.askedByUid === actor.uid || ask.subjectUid === actor.uid) return refuse(404, NOT_FOUND_ERROR);
  if (!(await decidesMoveRequestsOn(db, actor, ask.runId))) return refuse(404, NOT_FOUND_ERROR);
  return { ok: true, ask };
}

/** Whether the test of both emails counts for this intake, read by id. */
async function tested(db: Firestore, termId: string, intakeId: string): Promise<boolean> {
  const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get();
  return snap.exists && groupAskTestIsCurrent(normaliseIntakeSettings(snap.id, snap.data()));
}

const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");

// ---------------------------------------------------------------------------
// The body
// ---------------------------------------------------------------------------

export type GroupAskPress =
  | { action: "move"; requestId: string; groupId: string; warningsSeen: PlacingWarningKind[] }
  | { action: "write-back"; requestId: string; words: string }
  | { action: "test" };

const isRef = (value: unknown): value is string => typeof value === "string" && value !== "" && value.length <= 200 && !value.includes("/");

/** The body, read whole before anything else is: any field a press does not know refuses it. */
export function parseGroupAskPress(raw: unknown): { ok: true; value: GroupAskPress } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: A.DECIDE_REFUSAL.body };
  const body = raw as Record<string, unknown>;
  const only = (fields: readonly string[]) => Object.keys(body).every((key) => fields.includes(key));
  if (body.action === "test") return only(["action"]) ? { ok: true, value: { action: "test" } } : { ok: false, error: A.DECIDE_REFUSAL.body };
  if (!isRef(body.requestId)) return { ok: false, error: A.DECIDE_REFUSAL.body };
  if (body.action === "move") {
    if (!only(["action", "requestId", "groupId", "warningsSeen"])) return { ok: false, error: A.DECIDE_REFUSAL.body };
    if (!isRef(body.groupId)) return { ok: false, error: A.DECIDE_REFUSAL.notTicked };
    const seen = parseWarningsSeen(body);
    if (!seen.ok) return { ok: false, error: A.DECIDE_REFUSAL.body };
    return { ok: true, value: { action: "move", requestId: body.requestId, groupId: body.groupId, warningsSeen: seen.seen ?? [] } };
  }
  if (body.action === "write-back") {
    if (!only(["action", "requestId", "words"])) return { ok: false, error: A.DECIDE_REFUSAL.body };
    // The decline's own reply rules: needed, one line, capped, no link.
    const words = parseReplyBody({ reply: body.words }, "reply");
    if (!words.ok) return { ok: false, error: typeof body.words === "string" && body.words.trim() ? words.error : A.DECIDE_REFUSAL.noWords };
    return { ok: true, value: { action: "write-back", requestId: body.requestId, words: words.value.reply } };
  }
  return { ok: false, error: A.DECIDE_REFUSAL.body };
}

// ---------------------------------------------------------------------------
// The presses
// ---------------------------------------------------------------------------

export type GroupAskDone = { ok: true; emailed: CourseEmailDelivery | "failed" | "no-address" | "test" };

export async function decideGroupAsk(db: Firestore, actor: SessionUser, termId: string, intakeId: string, press: GroupAskPress, now: Date): Promise<GroupAskDone | Refused> {
  const found = await forDecider(db, actor, termId, intakeId);
  if (!found.ok) return found;
  const { intake } = found;
  if (press.action === "test") return testGroupAskEmails(db, actor, intake);
  const asked = await askFor(db, actor, intake, press.requestId);
  if (!asked.ok) return asked;
  if (!(await tested(db, termId, intakeId))) return refuse(409, A.DECIDE_REFUSAL.test);
  return press.action === "move" ? moveAsAsked(db, actor, intake, asked.ask, press, now) : writeBack(db, actor, intake, asked.ask, press.words, now);
}

type Stop = { kind: "again" } | { kind: "refuse"; status: number; error: string };

/** The ask read again in a transaction, still open with the seat that transaction read. */
async function stillOpen(tx: Transaction, db: Firestore, askId: string, seat: CourseEnrolmentDoc | null): Promise<GroupAskDoc | null> {
  const snap = await tx.get(db.collection(COURSE_REQUESTS_COLLECTION).doc(askId));
  const fresh = snap.exists ? normalizeGroupAsk(snap.id, snap.data() ?? {}) : null;
  return fresh && groupAskIsOpen(fresh, askSeatOf(seat)) ? fresh : null;
}

async function moveAsAsked(
  db: Firestore,
  actor: SessionUser,
  intake: Intake,
  ask: GroupAskDoc,
  press: Extract<GroupAskPress, { action: "move" }>,
  now: Date,
): Promise<GroupAskDone | Refused> {
  if (!ask.change.tickedGroupIds.includes(press.groupId)) return refuse(409, A.DECIDE_REFUSAL.notTicked);
  // The staff move's own reader: each refusal in its own words (the caller decides this intake's asks).
  const read = await readMoveFacts(db, ask.runId, ask.subjectUid);
  if (!read.ok) return read;
  const { facts } = read;
  if (!groupAskIsOpen(ask, askSeatOf(facts.place))) return refuse(409, A.DECIDE_REFUSAL.notOpen);
  const to = facts.groups.find((group) => group.id === press.groupId && !group.archived) ?? null;
  if (!to) return refuse(409, A.DECIDE_REFUSAL.notTicked);
  // The week, by the staff move's rule: the first of theirs still to come.
  const notHeld = await readNotHeld((refs) => db.getAll(...refs), db, facts.run, facts.place, facts.groups, now);
  const week = moveWeekFor(facts.run, facts.place, facts.groups, to, now, notHeld);
  if (!week.ok) return refuse(409, MOVE_REFUSAL.changed);

  // THE RUN IS HELD from before the seat moves until its email is done and the seat is told (Send groups' press lock,
  // as a place given by hand holds it): a press never reads the seat moved and not yet told, and sends a second email.
  let lock: Awaited<ReturnType<typeof takePressLock>>;
  try {
    lock = await takePressLock(db, ask.runId, actor.uid);
  } catch (err) {
    console.error("[group ask] could not hold the run", ask.runId, err instanceof Error ? err.message : "unknown");
    return refuse(500, A.NOT_DONE);
  }
  if (!lock.ok) return refuse(409, SEND_GROUPS_HELD);
  try {
    return await moveHeld(db, actor, ask, press, facts, to, week.weekNumber, lock.token, now);
  } finally {
    await releasePressLock(db, ask.runId, lock.token).catch((err) => {
      console.error("[group ask] could not give the run back", ask.runId, err instanceof Error ? err.message : "unknown");
    });
  }
}

/**
 * Whether none of the person's sessions in the group they move to has begun: the move is from week 1, and the
 * group's first session (cancelled or not) starts after `at`, or none can be dated. Only then is the told moment
 * written again: Late is measured from it (`weekDueOf`), and a session met before it would read as joined late.
 */
function noSessionBegun(run: CourseRunDoc, group: CourseGroupDoc, weekNumber: number, at: Date): boolean {
  if (weekNumber !== 1) return false;
  const first = firstSessionStartsAt(run, group);
  return first === null || first.getTime() > at.getTime();
}

/** The move, its one email and the told stamp, while this press holds the run (`token`). */
async function moveHeld(
  db: Firestore,
  actor: SessionUser,
  ask: GroupAskDoc,
  press: Extract<GroupAskPress, { action: "move" }>,
  facts: MoveFacts,
  to: CourseGroupDoc,
  weekNumber: number,
  token: string,
  now: Date,
): Promise<GroupAskDone | Refused> {
  const askRef = db.collection(COURSE_REQUESTS_COLLECTION).doc(ask.id);
  const seatRef = db.collection("courseEnrolments").doc(courseEnrolmentId(ask.runId, ask.subjectUid));

  // What the move's own transaction read, once it committed.
  const done: { seen: MoveFromWeekRead | null } = { seen: null };
  for (let round = 1; round <= 3 && done.seen === null; round += 1) {
    // The placing board's size warning, from what is stored now; the same press naming it goes on.
    const sized = await askSizeAgain(db, actor, facts, to.id, press.warningsSeen, now);
    if (sized.kind === "ask") return { ok: false, status: 409, error: sized.sentence, warnings: [SIZE_WARNING] };
    const checked: WarningsChecked | null = sized.kind === "clear" ? sized.checked : null;
    const result = await moveFromWeek<Stop>(
      db,
      { runId: ask.runId, uid: ask.subjectUid, toGroupId: to.id, fromWeek: weekNumber, placesNoWall: true },
      {
        // Told by this move's own email, once it is told (below): until then the seat stays told about the group it
        // was told about, so if the email does not go, the next Send groups owes them "You’ve moved" and sends it.
        toldAtPublish: true,
        async confirm(tx, at) {
          if (checked !== null && !stillAsChecked(checked, at.to, at.place)) return { kind: "again" };
          // The run is still this press's: a hold left by a crash and taken over by a press is somebody else's.
          const lockSnap = await tx.get(db.collection("courseNudges").doc(pressLockId(ask.runId)));
          if (!lockSnap.exists || (lockSnap.data() ?? {}).token !== token) return { kind: "refuse", status: 409, error: SEND_GROUPS_HELD };
          const runRefusal = runMoveRefusal(at.run, at.destroying);
          if (runRefusal) return { kind: "refuse", status: 409, error: runRefusal };
          if (!(await stillOpen(tx, db, ask.id, at.place))) return { kind: "refuse", status: 409, error: A.DECIDE_REFUSAL.notOpen };
          const held = await readNotHeld((refs) => tx.getAll(...refs), db, at.run, at.place, at.groups, now);
          const again = moveWeekFor(at.run, at.place, at.groups, at.to, now, held);
          if (!again.ok || again.weekNumber !== weekNumber) return { kind: "refuse", status: 409, error: MOVE_REFUSAL.changed };
          done.seen = at;
          return null;
        },
        alsoWrite(tx) {
          // Settled, for the group they move to: the seat's answer and the ask's decision at ONE instant (`now`), so
          // their own page can tell a move's acceptance from one of their own.
          tx.update(seatRef, {
            groupAcceptedAt: now,
            groupAcceptedGroupId: to.id,
            updatedAt: FieldValue.serverTimestamp(),
          });
          tx.update(askRef, {
            status: "approved",
            decidedByUid: actor.uid,
            decidedAt: now,
            reply: "",
            history: withMemberEvent(ask.history, "approved", actor.uid, now),
            "change.toGroupId": to.id,
            "change.fromWeek": weekNumber,
            updatedAt: now,
          });
        },
      },
    );
    if (!result.ok) {
      done.seen = null;
      if (result.refusal === "stopped") {
        if (result.stop.kind === "again") continue;
        return refuse(result.stop.status, result.stop.error);
      }
      return refuse(409, MOVE_REFUSAL.changed);
    }
  }
  const at = done.seen;
  if (at === null) return refuse(409, MOVE_REFUSAL.changed);

  // ONE email, to the person, once the move is written: a failed send never undoes it.
  const email = facts.person.email;
  const first = meetingFromOf(at.run, at.to, now);
  // WHERE THIS MOVE LEFT THE SEAT: active, a learner's, in the group it moved them to, settled there by this move's own
  // acceptance, and still told about the group the move left it told about. Somebody who moved them again in the
  // seconds since (the People tab, which tells by its own emails), took them off or put them back left it elsewhere.
  const toldLeft = at.place.toldGroupId ?? at.from.id;
  const whereTheMoveLeftIt = (seat: ReturnType<typeof normalizeCourseEnrolment>): boolean => {
    const settledHere = seat.groupAcceptedAt instanceof Date && seat.groupAcceptedAt.getTime() === now.getTime() && seat.groupAcceptedGroupId === at.to.id;
    return seat.role === "learner" && seat.status === "active" && seat.groupId === at.to.id && settledHere && seat.toldGroupId === toldLeft;
  };
  // From week 2 on, the group joined is told whatever became of the person's own email (see the end), but only while
  // the seat is still where this move left it, read again first: never a group they are no longer in. A read that
  // fails keeps the telling, as the stamp's own transaction does.
  const tellJoinedIfBegun = async () => {
    if (noSessionBegun(at.run, at.to, weekNumber, new Date())) return;
    const still = await seatRef
      .get()
      .then((snap) => snap.exists && whereTheMoveLeftIt(normalizeCourseEnrolment(snap.id, snap.data() ?? {})))
      .catch(() => true);
    if (still) await tellGroupJoined(db, actor, ask, facts, at.to, weekNumber, first?.dateKey ?? "", now);
  };
  if (!email) {
    await tellJoinedIfBegun();
    return { ok: true, emailed: "no-address" };
  }
  let delivery: CourseEmailDelivery;
  try {
    delivery = await sendCourseApplicationEmail({
      kind: "moved-as-asked",
      to: email,
      composed: composeMovedAsAsked({
        firstName: facts.person.firstName,
        groupName: at.to.name,
        session: at.to.session,
        where: placementWhere(at.to.session, null),
        campus: at.to.campus,
        firstSession: first ? (formatRunStartShort(first.dateKey) ?? null) : null,
      }),
      uid: ask.subjectUid,
      runId: ask.runId,
    });
  } catch (err) {
    // Not told: the seat stays told about the group it was told about, and the next Send groups owes them "You’ve moved".
    console.error("[group ask] the move's email failed", ask.runId, err instanceof Error ? err.message : "unknown");
    await tellJoinedIfBegun();
    return { ok: true, emailed: "failed" };
  }
  // TOLD, BY SEND GROUPS' OWN RULE: the stamp goes after the send, and records told, never tried; an email held or
  // stopped by the do-not-email list is settled too, and not tried again. Beside it, the group the email was about.
  // The told moment is written again only while none of their sessions there has begun (`noSessionBegun`): then the
  // next Send groups names them to the new group's facilitators. After that, Late stays measured from when they were
  // first told, and the new group's facilitators see them on their group's page, as after any staff move.
  const restamp = noSessionBegun(at.run, at.to, weekNumber, new Date());
  // WRITTEN HAVING READ THE SEAT: only while it is still where this move left it (active, in the group it moved them
  // to, settled there by this move's own acceptance, and told about the group the move left it told about). Somebody
  // who moved them again in the seconds since (the People tab, which tells by its own emails), took them off or put
  // them back is not written over: what is stored then is that writer's, and so is what the next Send groups owes.
  let stillTheMoves = true;
  try {
    stillTheMoves = await db.runTransaction(async (tx) => {
      const snap = await tx.get(seatRef);
      if (!snap.exists) return false;
      if (!whereTheMoveLeftIt(normalizeCourseEnrolment(snap.id, snap.data() ?? {}))) return false;
      tx.update(seatRef, {
        toldGroupId: at.to.id,
        ...(restamp ? { allocatedEmailAt: FieldValue.serverTimestamp(), allocatedEmailDelivery: delivery } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return true;
    });
    // What Send groups forgets after "You’ve moved": their time in the group they left, and any earlier time out of
    // the group they joined.
    if (stillTheMoves) {
      await forgetMoveMarkers(db, {
        forget: [
          ...at.from.facilitatorUids.map((uid) => joinedMarkerId(ask.runId, at.from.id, uid, ask.subjectUid)),
          ...at.to.facilitatorUids.map((uid) => leftMarkerId(ask.runId, at.to.id, uid, ask.subjectUid)),
        ],
      });
    }
  } catch (err) {
    console.error("[group ask] could not record the move's email as told", ask.runId, err instanceof Error ? err.message : "unknown");
  }
  // From week 2 on Send groups names them to nobody (the told moment stays the first), so the group joined is told
  // here, once, in a People-tab move's own words, and so even when the person's own email did not go (above): the
  // group left is told nothing (they were never named there). Not once the seat has moved on from where this move
  // left it: they are not in that group now.
  if (!restamp && stillTheMoves) await tellGroupJoined(db, actor, ask, facts, at.to, weekNumber, first?.dateKey ?? "", now);
  return { ok: true, emailed: delivery };
}

/**
 * The new group's facilitators' email of a move that settled an ask, from week 2 on: each claimed first, once, as
 * Send groups' "Who has joined" claims it (`claimJoined`, the same marker), so neither a second press nor this sends
 * it twice; a failed send is marked so, and the next Send groups announces them. Never undoes the move.
 */
async function tellGroupJoined(
  db: Firestore,
  actor: SessionUser,
  ask: GroupAskDoc,
  facts: MoveFacts,
  to: CourseGroupDoc,
  weekNumber: number,
  firstSessionDateKey: string,
  now: Date,
): Promise<void> {
  const { recipients, words } = joinedGroupEmail({ facts, to, weekNumber, firstSessionDateKey, actorUid: actor.uid, now });
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  for (const recipient of recipients) {
    const person = { uid: ask.subjectUid, firstName: facts.person.firstName, markerId: joinedMarkerId(ask.runId, to.id, recipient.uid, ask.subjectUid), already: true, retry: false };
    try {
      const claimed = await claimJoined(db, ask.runId, { groupId: to.id, uid: recipient.uid }, [person], actor.uid);
      if (claimed.length === 0) continue;
      const outcome = await sendMoveEmail({ to: recipient.email, name: recipient.firstName, actorUid: actor.uid, runId: ask.runId, link: moveGroupUrl(appUrl, ask.runId, to.id), words });
      await settleJoined(db, claimed, outcome === "sent" || outcome === "suppressed" ? outcome : "failed");
    } catch (err) {
      console.error("[group ask] could not tell the group joined", ask.runId, err instanceof Error ? err.message : "unknown");
    }
  }
}

async function writeBack(db: Firestore, actor: SessionUser, intake: Intake, ask: GroupAskDoc, words: string, now: Date): Promise<GroupAskDone | Refused> {
  const askRef = db.collection(COURSE_REQUESTS_COLLECTION).doc(ask.id);
  const seatRef = db.collection("courseEnrolments").doc(courseEnrolmentId(ask.runId, ask.subjectUid));
  const settled = await db.runTransaction(async (tx): Promise<{ ok: true; groupId: string } | Refused> => {
    const seatSnap = await tx.get(seatRef);
    const seat = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
    const fresh = await stillOpen(tx, db, ask.id, seat);
    if (!fresh || !seat?.groupId) return refuse(409, A.DECIDE_REFUSAL.notOpen);
    tx.update(askRef, {
      status: "declined",
      decidedByUid: actor.uid,
      decidedAt: now,
      reply: words,
      history: withMemberEvent(fresh.history, "declined", actor.uid, now),
      updatedAt: now,
    });
    return { ok: true, groupId: seat.groupId };
  });
  if (!settled.ok) return settled;
  // ONE email, to the person, the approved words: their group is still the one they were given.
  const [userSnap, groupSnap] = await Promise.all([db.collection("users").doc(ask.subjectUid).get(), db.collection("courseGroups").doc(settled.groupId).get()]);
  const account = (userSnap.data() ?? {}) as Record<string, unknown>;
  const email = typeof account.email === "string" ? account.email.trim() : "";
  if (!email || !groupSnap.exists) return { ok: true, emailed: "no-address" };
  const group = normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {});
  const page = appUrl();
  try {
    const delivery = await sendCourseApplicationEmail({
      kind: "written-back",
      to: email,
      composed: composeWrittenBack({
        firstName: firstNameOfUser(account),
        courseName: intake.name,
        words,
        groupName: group.name,
        session: group.session,
        campus: group.campus,
        pageUrl: page ? `${page}${ownApplicationPath(intake.access.termId, intake.access.intakeId)}` : "",
      }),
      uid: ask.subjectUid,
      runId: ask.runId,
    });
    return { ok: true, emailed: delivery };
  } catch (err) {
    console.error("[group ask] write back's email failed", ask.runId, err instanceof Error ? err.message : "unknown");
    return { ok: true, emailed: "failed" };
  }
}

/** Both emails, drawn with the fixed samples, to the caller's own address; recorded once delivered. */
async function testGroupAskEmails(db: Firestore, actor: SessionUser, intake: Intake): Promise<GroupAskDone | Refused> {
  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(intake.access.termId, intake.access.intakeId));
  if (!(await settingsRef.get()).exists) return refuse(409, NO_SETTINGS_TO_TEST);
  const where = testAddressFor("me", actor.email, WHEN_FREE_REFUSAL.noOwnAddress);
  if (!where.ok) return refuse(where.status, where.error);
  const fingerprint = groupAskFingerprint();
  const runId = intake.runId ?? intake.access.intakeId;
  const sent: CourseEmailDelivery[] = [];
  // Each logged under its own kind, as the real one is.
  const both = [
    { kind: "moved-as-asked", composed: composeMovedAsAsked(MOVED_AS_ASKED_SAMPLES[0]) },
    { kind: "written-back", composed: composeWrittenBack(WRITTEN_BACK_SAMPLE) },
  ] as const;
  for (const { kind, composed } of both) {
    sent.push(await sendCourseApplicationEmail({ kind, to: where.address, composed, uid: actor.uid, runId, test: true }));
  }
  if (sent.some((each) => each !== "sent")) return refuse(409, NOT_DELIVERED_ME);
  const recorded = await db.runTransaction(async (tx): Promise<{ ok: true } | Refused> => {
    const again = await readIntake(db, intake.access.termId, intake.access.intakeId);
    if (!again || !(await decidesIntake(db, actor, intake.access.termId, intake.access.intakeId))) return refuse(404, NO_INTAKE_TO_TEST);
    if (again.closed) return refuse(409, again.closed);
    if (!(await tx.get(settingsRef)).exists) return refuse(409, NO_SETTINGS_TO_TEST);
    if (groupAskFingerprint() !== fingerprint) return refuse(409, WORDS_MOVED);
    tx.update(settingsRef, {
      [`emailTests.${GROUP_ASK_TEST_KIND}`]: { byUid: actor.uid, at: FieldValue.serverTimestamp(), wording: fingerprint, to: "me" },
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { ok: true };
  });
  if (!recorded.ok) return recorded;
  return { ok: true, emailed: "test" };
}

// ---------------------------------------------------------------------------
// The lines under Needs you, with the decision opened in place
// ---------------------------------------------------------------------------

/** One group they could make, as the decision draws it: its name, when and where, its places left. */
export type GroupAskChoiceView = { groupId: string; name: string; line: string; places: string; full: boolean };

/** One open ask, for the line under Needs you and the decision behind "Decide". Names, days and counts only. */
export type GroupAskView = {
  uid: string;
  requestId: string;
  firstName: string;
  title: string;
  asked: string;
  /** The closed line: what they were given, what they could make, how many have places. */
  closed: string;
  given: { name: string; line: string };
  /** Their own line, or "" with none. */
  words: string;
  /** The person's name under their line. */
  name: string;
  choices: GroupAskChoiceView[];
  /** Whether the test of the two emails counts: Move and Write back wait for it. */
  tested: boolean;
};

/** When a group meets and where, for a box: "{weekdays} {start} to {end}, {room}" ("Online" for an online group). */
function boxLine(group: CourseGroupDoc): string {
  const when = groupAnswerWhen(group.session)?.replace(", ", " ") ?? null;
  const where = placementWhere(group.session, null);
  const place = group.campus === "online" || where?.kind === "online" ? "Online" : where?.kind === "room" && !couldBeFollowed(where.room) ? where.room.trim() : "";
  return [when, place].filter(Boolean).join(", ");
}

const groupName = (group: CourseGroupDoc | null) => group?.name.trim() || "A group";
const campusWords = (group: CourseGroupDoc) => (group.campus ? CAMPUS_LABEL[group.campus] : null);

/**
 * Each open ask (`asks`, by uid, from `openGroupAsksOn`) as Needs you draws
 * it, the oldest first: the run's groups read once (counts only), the
 * intake's people in a group, and whether the emails' test counts.
 */
export async function groupAskViewsOf(
  db: Firestore,
  input: { asks: ReadonlyMap<string, GroupAskDoc>; names: ReadonlyMap<string, string>; runId: string | null; termId: string; intakeId: string; now: Date },
): Promise<GroupAskView[]> {
  const { asks, runId, now } = input;
  if (asks.size === 0 || !runId || !isId(runId)) return [];
  const [groupSnap, settingsSnap, runSnap, offers] = await Promise.all([
    db.collection("courseGroups").where("runId", "==", runId).get(),
    db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(input.termId, input.intakeId)).get(),
    db.collection("courseRuns").doc(runId).get(),
    // Offers that name a group and are not answered yet: each one of that group's places taken.
    openOffersOn(db, input.termId, input.intakeId, runId),
  ]);
  const run: CourseRunDoc | null = runSnap.exists ? normalizeCourseRun(runSnap.id, runSnap.data() ?? {}) : null;
  if (!run) return [];
  const groups = groupSnap.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})).filter((group) => group.runId === runId);
  const settings = normaliseIntakeSettings(settingsSnap.id, settingsSnap.exists ? settingsSnap.data() : {});
  const isTested = groupAskTestIsCurrent(settings);
  const today = londonDateKey(now);
  const views: GroupAskView[] = [];
  for (const ask of [...asks.values()].sort((a, b) => (a.askedAt?.getTime() ?? 0) - (b.askedAt?.getTime() ?? 0))) {
    const given = groups.find((group) => group.id === ask.groupId) ?? null;
    const ticked = ask.change.tickedGroupIds
      .map((id) => groups.find((group) => group.id === id && !group.archived) ?? null)
      .filter((group): group is CourseGroupDoc => group !== null)
      .sort(compareGroupsByMeeting);
    const choices = ticked.map((group) => {
      const left = groupPlacesLeft(group, settings.peoplePerGroup, offers.get(group.id) ?? 0);
      return { groupId: group.id, name: groupName(group), line: boxLine(group), places: A.placesLeftWords(left), full: left <= 0 };
    });
    const name = input.names.get(ask.subjectUid)?.trim() || "No name";
    const firstName = name.split(/\s+/)[0] ?? "";
    views.push({
      uid: ask.subjectUid,
      requestId: ask.id,
      firstName,
      title: A.askedTitle(name),
      asked: A.askedLine(ask.askedAt ? londonDayLabel(ask.askedAt) : null, ask.askedAt !== null && londonDateKey(ask.askedAt) === today),
      closed: A.givenCouldMake(
        A.groupAndCampus(groupName(given), given ? campusWords(given) : null),
        ticked.map((group) => A.groupAndCampus(groupName(group), campusWords(group))),
        choices.filter((each) => !each.full).length,
      ),
      given: { name: groupName(given), line: given ? boxLine(given) : "" },
      words: ask.reason,
      name,
      choices,
      tested: isTested,
    });
  }
  return views;
}
