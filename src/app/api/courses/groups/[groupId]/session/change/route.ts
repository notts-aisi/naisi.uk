import { NextResponse } from "next/server";
import { FieldValue, type DocumentReference, type DocumentSnapshot, type Firestore } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import {
  groupHistoryRow,
  iso,
  lateFromOf,
  momentOf,
  momentValues,
  readJobSwitches,
  reminderFacts,
  saidFacts,
  startOf,
  toldFacts,
} from "@/lib/courses/groupChange/facts";
import { programmeLedBy, readNamingProgramme } from "@/lib/courses/programmeLead";
import { doesTrackLeadWork, runStaffingOf } from "@/lib/courses/runStaffing";
import { resolveSessions, sessionInstants, type ResolvedSession } from "@/lib/courses/sessions";
import { CHANGE_FIELDS, ChangeRefusal, checkPress, putBackSetsChangeFields, type CheckedPress } from "@/lib/courses/sessionChange/check";
import {
  callsOffDraft,
  clearedNames,
  closeCalledOffFollowUp,
  didNotHappenFacts,
  sessionHasCheckInOrReport,
  writeDidNotHappen,
} from "@/lib/courses/sessionChange/didNotHappen";
import { pushHasRecordsWords } from "@/lib/courses/registerCover/words";
import { startMoves, takenStartMoves } from "@/lib/courses/sessionChange/metSessions";
import { coverHolderNames, coversEndLines, coversOffOf, coversOffWords, startMovedRegisters, writeCoversOff } from "@/lib/courses/registerCover/moves";
import { sessionOfWeek } from "@/lib/courses/sessionChange/model";
import { oneWeekHistoryDetail, oneWeekNoticeFor, weekSessionAfter } from "@/lib/courses/sessionChange/notice";
import { parseChangePress, type ChangePress } from "@/lib/courses/sessionChange/parse";
import { isRoomPressBody, parseRoomPress } from "@/lib/courses/sessionChange/room";
import { answerRoomPress } from "@/lib/courses/sessionChange/roomWrite";
import { ROOM_REFUSAL } from "@/lib/courses/sessionChange/roomWords";
import { REFUSAL, countChangedWords, movesMetWords } from "@/lib/courses/sessionChange/words";
import { updateEmailAudience } from "@/lib/courses/updates/audience";
import { getAdminDb } from "@/lib/firebase/admin";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { attendanceDocId, registerIsTaken } from "@/lib/firestore/courseAttendance";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import {
  GROUP_FIELD_LIMITS,
  normalizeCourseGroup,
  sessionChangeForWeek,
  type CourseGroupDoc,
} from "@/lib/firestore/courseGroups";
import { normalizeCourseRun, type CourseRunDoc } from "@/lib/firestore/courses";
import { endVisitsIn, sendVisitsOff, visitsEndingWith, visitsOffPreview, type EndingVisit } from "@/lib/courses/visit/hostOff";
import { VISITS_CHANGED_WORDS, visitsOffFailedWords } from "@/lib/courses/visit/words";
import { loadRegisterMembers } from "@/lib/courses/registerAccess";

/**
 * CHANGE ONE WEEK'S SESSION OF ONE GROUP: hold it online,
 * move it for that week only, cancel it and keep pace, or cancel it and push
 * the rest back a week; or put a changed session back as usual.
 *
 * ── WHO ─────────────────────────────────────────────────────────────────────
 * The group's live facilitators (held to the bar they were appointed behind),
 * the lead of the programme that names the run, the run's track leads and
 * admins: "Rahul, Sofia, Claudia and admins can change a session." Nobody
 * else. A missing group, an archived one and somebody else's are one 403 for
 * everybody but an admin, so a group id says nothing.
 *
 * ── ORDER ───────────────────────────────────────────────────────────────────
 * View-as is refused first, then the session, then the body is checked
 * before anything is read (`parseChangePress`). Then the group and its run
 * are read for the gate, and only then the group's other facts: its sessions,
 * and who an update to it would email.
 *
 * ── WHOLE OR NOT AT ALL ─────────────────────────────────────────────────────
 * Every refusal comes before the write: the session must be the one the
 * dialog showed (its week and date), must not have started, and must be
 * changeable the way asked (a link to hold it online, a day in its own week to
 * move it to, a plan to push it back in). Whatever the kind, it must not move
 * the start of any session whose register was taken (`takenStartMoves`: a
 * push back moves every later week, ones that met included), and the preview
 * is refused in the same words. When the press will tell the group
 * with an email, the number on its button is checked here first, so a count
 * that no longer holds refuses the whole press (409, with the new count) and
 * nothing changes. The write is one transaction that reads the group again.
 *
 * ── TELLING THE GROUP ───────────────────────────────────────────────────────
 * This route never sends anything. With "Tell the group" on it answers with
 * the update's words, and the dialog posts them to the group through the
 * updates route (`/api/courses/runs/[runId]/updates`): the one lane an update
 * and its email go through, with its own gate, caps, count and receipts.
 * Nothing here can put a meeting link in a message: the reason and a room are
 * refused when they hold one, and the online update says where the link is.
 *
 * ── A ROOM AND NOTHING ELSE (`kind: "room"`) ────────────────────────────────
 * One week's room, or several weeks' of the group in one transaction, set,
 * changed or taken off, its day and time untouched and the week not marked
 * moved (`src/lib/courses/sessionChange/room.ts`). Behind the same gate, in
 * its own body (`parseRoomPress`), and then for an admin or the programme's
 * own lead alone: a facilitator or a track lead is refused in one sentence
 * that sends them to the group's page. Unlike every other kind, it tells the group
 * itself, after the commit, in the same request, through the same lane, limits
 * and people as a move's update (`src/lib/courses/sessionChange/roomWrite.ts`).
 */

/** What the press changed, for the dialog's sentence. */
type Answer = {
  ok: true;
  /** Visits that ended with a session called off, and what became of their emails (`visit/hostOff.ts`); absent with none. */
  visitsOff?: { people: number; sent: number; failed: number; words: string | null };
  change: { kind: ChangePress["kind"]; weekNumber: number; dateKey: string; newDateKey: string | null };
  update: {
    groupId: string;
    title: string;
    message: string;
    emailCount: number;
    /** Post it with the group's facilitators in its email too. */
    withFacilitators: true;
    /** Its week: the update reaches the people in the group that week (`updateEmailAudience`), as the count above did. */
    weekNumber: number;
  } | null;
};

async function readRun(db: Firestore, runId: string): Promise<CourseRunDoc | null> {
  if (!runId || !isAddressableId(runId)) return null;
  const snap = await db.collection("courseRuns").doc(runId).get();
  if (!snap.exists) return null;
  const raw = snap.data() ?? {};
  if (raw.destroying === true) return null;
  return normalizeCourseRun(snap.id, raw);
}

/** The week's one-week changes, counted against the cap the normaliser reads them under. */
function fitsTheCap(map: Record<string, unknown>, weekId: string): boolean {
  return Object.hasOwn(map, weekId) || Object.keys(map).length < GROUP_FIELD_LIMITS.maxSessionOverrides;
}

/** The register of one week's first session: where its `sessionAt` lives. */
function registerRefOf(db: Firestore, run: CourseRunDoc, groupId: string, weekNumber: number): DocumentReference {
  return db.collection("courseAttendance").doc(attendanceDocId(run.id, groupId, weekNumber, 1));
}

/** The weeks whose first session starts at another instant after the press: their registers' `sessionAt` follows. */
function movedSessions(before: readonly ResolvedSession[], after: readonly ResolvedSession[]): ResolvedSession[] {
  const out: ResolvedSession[] = [];
  for (const now of after) {
    if (now.occurrence !== 1) continue;
    const was = before.find((each) => each.weekNumber === now.weekNumber && each.occurrence === 1);
    const from = startOf(was);
    const to = startOf(now);
    if (to && (!from || from.getTime() !== to.getTime())) out.push(now);
  }
  return out;
}

/** The register of every session whose start the change moves, any occurrence: what the one rule is asked of. */
function moveRegisterRefs(
  db: Firestore,
  run: CourseRunDoc,
  groupId: string,
  before: readonly ResolvedSession[],
  after: readonly ResolvedSession[],
): DocumentReference[] {
  return startMoves(before, after).map((move) =>
    db.collection("courseAttendance").doc(attendanceDocId(run.id, groupId, move.before.weekNumber, move.before.occurrence)),
  );
}

/**
 * NOTHING MAY MOVE THE START OF A SESSION WHOSE REGISTER IS TAKEN, for every
 * kind of change (a push back moves every later week): refused, in one
 * sentence naming the week that met, before anything is written. `snaps` are
 * the registers of `moveRegisterRefs`, in its order.
 *
 * ONE SESSION IS LEFT OUT: the pressed session itself when this press calls
 * it off as a session that did not happen (`calledOffKey`, from
 * `callsOffDraft` on a session that has started). Its draft's lines are
 * cleared in the same transaction, so its register is not taken once the
 * press is done, and it moves as a register nobody took. Every OTHER session
 * the press moves is still asked: a push back is refused when a later week
 * has met.
 */
function refuseMovingMet(
  before: readonly ResolvedSession[],
  after: readonly ResolvedSession[],
  snaps: ReadonlyArray<DocumentSnapshot | undefined>,
  calledOffKey: string | null = null,
): void {
  const registers = new Map<string, Record<string, unknown>>();
  startMoves(before, after).forEach((move, index) => {
    const snap = snaps[index];
    if (snap?.exists && move.before.sessionKey !== calledOffKey) registers.set(move.before.sessionKey, snap.data() ?? {});
  });
  const [met] = takenStartMoves(before, after, registers);
  if (met) throw new ChangeRefusal(movesMetWords(met.before.weekNumber, met.before.occurrence), 409);
}

export async function POST(req: Request, ctx: { params: Promise<{ groupId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { groupId } = await ctx.params;
  if (!isAddressableId(groupId)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  // The body is checked before any document is read.
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: REFUSAL.body }, { status: 400 });
  }
  // A room and nothing else has a body of its own; every other kind, the press's.
  const roomParsed = isRoomPressBody(raw) ? parseRoomPress(raw) : null;
  if (roomParsed && !roomParsed.ok) return NextResponse.json({ error: roomParsed.error }, { status: 400 });
  const parsed = roomParsed ? null : parseChangePress(raw);
  if (parsed && !parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  // ── The gate ──────────────────────────────────────────────────────────────
  const groupRef = db.collection("courseGroups").doc(groupId);
  const groupSnap = await groupRef.get();
  const found = groupSnap.exists ? normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {}) : null;
  const isAdmin = actor.role === "admin";
  const facilitates = Boolean(
    found && !found.archived && isNamedWithStanding(actor, "courseGroups.facilitatorUids", found.facilitatorUids),
  );
  const run = found ? await readRun(db, found.runId) : null;
  const staffing = !isAdmin && !facilitates && run ? await runStaffingOf(db, actor, run) : null;
  const staffsRun = staffing ? doesTrackLeadWork(staffing) : false;
  // The programme's lead who does not facilitate the group: staff of the intake, named everybody placed in it.
  const leadsProgramme = staffing !== null && staffing.leadOf !== null;
  if (!isAdmin && !facilitates && !staffsRun) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!found || !run) return NextResponse.json({ error: "Group not found" }, { status: 404 });
  if (found.archived) return NextResponse.json({ error: REFUSAL.gone }, { status: 400 });

  if (roomParsed?.ok) {
    // A room and nothing else, for one week or sixty: the people the week's
    // rooms and the term's rooms are for, an admin and the programme's own
    // lead. A facilitator and a track lead change a week's room on the group's
    // page, as a move, as before.
    if (!isAdmin && (await programmeLedBy(db, actor, run.id)) === null) {
      return NextResponse.json({ error: ROOM_REFUSAL.notYours }, { status: 403 });
    }
    const answer = await answerRoomPress(db, { actor, run, group: found, groupRef, press: roomParsed.value, now: new Date() });
    return NextResponse.json(answer.body, { status: answer.status, headers: answer.headers });
  }
  if (!parsed?.ok) return NextResponse.json({ error: REFUSAL.body }, { status: 400 });
  const press = parsed.value;

  // ── The session, as the dialog showed it ─────────────────────────────────
  const now = new Date();
  const registerRef = registerRefOf(db, run, found.id, press.weekNumber);
  let outcome: { change: Answer["change"]; checked: CheckedPress; ending: EndingVisit[] };
  try {
    const registerSnap = await registerRef.get();
    const register = registerSnap.exists ? (registerSnap.data() ?? {}) : undefined;
    const first = checkPress(run, found, press, now, register);
    // A check-in and a session report are keyed by the week: pushed back, the
    // session a week later would open with this one's. Keep pace stays.
    if (press.kind === "push" && (await sessionHasCheckInOrReport(db, run.id, found.id, first.session.sessionKey))) {
      throw new ChangeRefusal(pushHasRecordsWords(press.weekNumber), 409);
    }
    // Calling it off: the visits to it that end with it (`visit/hostOff.ts`),
    // left out of the group's notice and told by their own emails instead.
    const callsOff = press.kind === "cancel" || press.kind === "push";
    const ending = callsOff ? await visitsEndingWith(db, { run, host: found, weekNumber: press.weekNumber, actorUid: actor.uid, now }) : [];
    const except = new Set(ending.map((visit) => visit.uid));
    const naming = await readNamingProgramme(db, run.id);
    const incubator = naming?.kind === "incubator";
    const groupName = found.name.trim() || "Untitled group";

    if (press.preview) {
      // The gate's answer and the session's week, as the register's loader takes them.
      const gated = { isAdmin, leadsProgramme };
      const { weekNumber } = press;
      const before = resolveSessions(run, found);
      const after = resolveSessions(run, first.after);
      // The press would be refused for moving a session that met: so is its preview, in the same words.
      const metRefs = moveRegisterRefs(db, run, found.id, before, after);
      const metSnaps = metRefs.length ? await db.getAll(...metRefs) : [];
      refuseMovingMet(
        before,
        after,
        metSnaps,
        first.started && callsOffDraft(press, register, first.session) ? first.session.sessionKey : null,
      );
      const switches = await readJobSwitches(db);
      const [reminders, said, told, coversEnd] = await Promise.all([
        reminderFacts(db, { run, group: found, before: first.session, after: weekSessionAfter(run, first, press.weekNumber), switches }),
        // Counted from the session's own rows alone, as this caller is shown
        // the register: nobody whose visit ended, or who left, is named.
        loadRegisterMembers(db, run.id, found.id, { isAdmin: gated.isAdmin, staff: gated.isAdmin || gated.leadsProgramme, role: actor.role }, weekNumber).then((roster) =>
          saidFacts(db, register, new Set(roster.members.map((member) => member.uid))),
        ),
        // A change to one session tells that week's people (`updateEmailAudience`'s week).
        toldFacts(db, run, found, actor.uid, press.weekNumber, except),
        // Whose cover the press would take off, by the press's own rule (`../registerCover/moves`).
        coversEndLines(db, startMovedRegisters(before, after, metRefs, metSnaps)),
      ]);
      const afterSession = sessionOfWeek(after, press.weekNumber);
      const lastOf = (sessions: readonly ResolvedSession[]) =>
        sessions.filter((s) => !s.cancelled && s.dateKey).reduce((last, s) => (s.dateKey > last ? s.dateKey : last), "");
      return NextResponse.json({
        ok: true,
        preview: {
          kind: press.kind,
          weekNumber: press.weekNumber,
          started: first.started,
          before: momentOf(found, first.session),
          after: momentOf(first.after, afterSession),
          lastSession: { before: lastOf(before), after: lastOf(after) },
          lateFrom: { before: lateFromOf(before, press.weekNumber), after: lateFromOf(after, press.weekNumber) },
          reminders,
          said,
          told,
          register: { exists: register !== undefined, taken: registerIsTaken(register) },
          coversEnd,
          // Called off after it passed: what else follows (`./didNotHappen`).
          didNotHappen:
            first.started && (press.kind === "cancel" || press.kind === "push")
              ? await didNotHappenFacts(db, { run, group: found, session: first.session, register })
              : null,
          notice: oneWeekNoticeFor(run, first, press, { groupName, incubator }),
          // Visits that end with it, and their emails, whatever the tick says: present only where one does.
          ...(ending.length ? { visitsOff: visitsOffPreview(ending) } : {}),
          at: iso(now),
        },
      });
    }

    if (press.tell && press.emailCount > 0) {
      // The number on the button is a promise: checked before anything changes,
      // by the function the update's own press counts with.
      const groups: CourseGroupDoc[] = [found];
      const audience = await updateEmailAudience(db, run, groups, "group", found.id, actor.uid, {
        withFacilitators: true,
        // The people of the changed session's week: somebody moved mid-term is told about their own week's session.
        weekNumber: press.weekNumber,
        except,
      });
      if (audience.refused) throw new ChangeRefusal(REFUSAL.overCap, 400);
      if (audience.recipients.length === 0) throw new ChangeRefusal(REFUSAL.nobodyToEmail, 400);
      if (audience.recipients.length !== press.emailCount) {
        throw new ChangeRefusal(countChangedWords(audience.recipients.length), 409, {
          emails: audience.recipients.length,
        });
      }
    }

    // ── The write, on the group as it stands now ───────────────────────────
    // Who the lines of a draft called off after the fact belonged to, for the
    // history's sentence: read before the transaction.
    const names = callsOffDraft(press, register, first.session) ? await clearedNames(db, register) : new Map<string, string>();
    outcome = await db.runTransaction(async (tx) => {
      const freshSnap = await tx.get(groupRef);
      if (!freshSnap.exists) throw new ChangeRefusal(REFUSAL.gone, 400);
      const group = normalizeCourseGroup(freshSnap.id, freshSnap.data() ?? {});
      if (group.archived || group.runId !== run.id) throw new ChangeRefusal(REFUSAL.gone, 400);
      const freshRegister = await tx.get(registerRef);
      const freshData = freshRegister.exists ? (freshRegister.data() ?? {}) : undefined;
      const checked = checkPress(run, group, press, now, freshData);
      // The visits that end with it, as they stand now, and the limits on their emails: read before any write.
      const endingNow = callsOff ? await visitsEndingWith(db, { run, host: group, weekNumber: press.weekNumber, actorUid: actor.uid, now, tx }) : [];
      // Who is visiting, and the number of their emails the press was shown, as they are now.
      const visitEmailsNow = endingNow.reduce((sum, visit) => sum + visit.recipients.length, 0);
      if (endingNow.map((visit) => visit.uid).sort().join() !== [...except].sort().join() || visitEmailsNow !== press.visitEmails) {
        throw new ChangeRefusal(VISITS_CHANGED_WORDS, 409, { visitEmails: visitEmailsNow });
      }
      const visitsOff = endingNow.length ? await endVisitsIn(tx, db, { run, host: group, weekNumber: press.weekNumber, ending: endingNow, actor }) : null;
      if (visitsOff?.refusal) throw new ChangeRefusal(visitsOff.refusal, 429);

      // Every session whose start moves, and its register: read before anything is written.
      const before = resolveSessions(run, group);
      const after = resolveSessions(run, checked.after);
      const metRefs = moveRegisterRefs(db, run, group.id, before, after);
      const metSnaps = metRefs.length ? await tx.getAll(...metRefs) : [];
      refuseMovingMet(
        before,
        after,
        metSnaps,
        checked.started && callsOffDraft(press, freshData, checked.session) ? checked.session.sessionKey : null,
      );
      const moved = movedSessions(before, after);
      const movedRefs = moved.map((session) => registerRefOf(db, run, group.id, session.weekNumber));
      const movedSnaps = movedRefs.length ? await tx.getAll(...movedRefs) : [];
      // A cover does not ride along to another evening: a register nobody has
      // taken loses the cover it holds when its session's start moves, and the
      // history row says who had been covering (`../registerCover/moves`).
      const coversOff = coversOffOf(startMovedRegisters(before, after, metRefs, metSnaps));
      const holderNames = await coverHolderNames(tx, db, coversOff);

      const update: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
      const weekId = checked.weekId;
      const record = {
        reason: press.reason,
        dateKey: checked.dateKey,
        byUid: actor.uid,
        at: FieldValue.serverTimestamp(),
        // What the week held before its first change, so putting it back puts back exactly that.
        ...(checked.was ? { was: checked.was } : {}),
      };
      const rawGroup = freshSnap.data() ?? {};
      const changes = (rawGroup.sessionChanges ?? {}) as Record<string, unknown>;
      if (press.kind !== "restore" && !fitsTheCap(changes, weekId)) throw new ChangeRefusal(REFUSAL.full, 400);

      switch (press.kind) {
        case "online": {
          const modes = (rawGroup.sessionModes ?? {}) as Record<string, unknown>;
          if (!fitsTheCap(modes, weekId)) throw new ChangeRefusal(REFUSAL.full, 400);
          update[`sessionModes.${weekId}`] = "virtual";
          update[`sessionChanges.${weekId}`] = { kind: "online", ...record };
          break;
        }
        case "move": {
          const move = checked.move;
          if (!move) throw new ChangeRefusal(REFUSAL.move, 400);
          const overrides = (rawGroup.sessionOverrides ?? {}) as Record<string, unknown>;
          if (!fitsTheCap(overrides, weekId)) throw new ChangeRefusal(REFUSAL.full, 400);
          update[`sessionOverrides.${weekId}.weekday`] = move.weekday;
          update[`sessionOverrides.${weekId}.startTimeLocal`] = move.startTimeLocal;
          update[`sessionOverrides.${weekId}.location`] = move.location;
          if (press.move?.durationMinutes !== null && press.move?.durationMinutes !== undefined) {
            update[`sessionOverrides.${weekId}.durationMinutes`] = press.move.durationMinutes;
          }
          if (move.campus) update[`sessionOverrides.${weekId}.campus`] = move.campus;
          // A moved session meets in its room: whatever the week said before
          // about meeting online goes with the old arrangement.
          update[`sessionModes.${weekId}`] = FieldValue.delete();
          update[`sessionChanges.${weekId}`] = { kind: "moved", ...record };
          break;
        }
        case "cancel":
          update[`sessionChanges.${weekId}`] = { kind: "cancelled", ...record };
          break;
        case "push": {
          if (!checked.pushed) throw new ChangeRefusal(REFUSAL.noPlan, 400);
          update.paceWeekPlan = checked.pushed.plan;
          update[`sessionChanges.${weekId}`] = { kind: "pushed", ...record };
          break;
        }
        case "restore": {
          // Only what the change set goes back: the week's own link and notes
          // stay, and the day, time, length, room and campus become what the
          // week held before the change, or are left where nobody knows that
          // and they were never the change's (`overrideAfterPutBack`).
          const left = checked.restoredOverride;
          if (!left) {
            update[`sessionOverrides.${weekId}`] = FieldValue.delete();
          } else if (putBackSetsChangeFields(sessionChangeForWeek(group, weekId))) {
            for (const field of CHANGE_FIELDS) {
              const value = left[field];
              update[`sessionOverrides.${weekId}.${field}`] = value !== undefined ? value : FieldValue.delete();
            }
          }
          update[`sessionModes.${weekId}`] = FieldValue.delete();
          update[`sessionChanges.${weekId}`] = FieldValue.delete();
          break;
        }
      }
      tx.update(groupRef, update);

      // A register nobody has taken keeps the session's start with it.
      moved.forEach((session, index) => {
        const snap = movedSnaps[index];
        const startsAt = sessionInstants(session).startsAt;
        if (!snap?.exists || !startsAt || registerIsTaken(snap.data() ?? {})) return;
        tx.update(movedRefs[index], { sessionAt: startsAt });
      });
      writeCoversOff(tx, coversOff);
      visitsOff?.write();

      const emailed = press.tell ? press.emailCount : 0;
      const afterSession = weekSessionAfter(run, checked, press.weekNumber);
      // It didn't happen, on a draft somebody marked: its lines go, in this write.
      if (checked.started && freshData && callsOffDraft(press, freshData, checked.session)) {
        writeDidNotHappen(tx, db, {
          ref: registerRef,
          register: freshData,
          kind: press.kind as "cancel" | "push",
          run,
          group,
          actor,
          weekNumber: press.weekNumber,
          weekId,
          after: afterSession,
          reason: press.reason,
          emailed,
          names,
        });
      }
      tx.set(
        db.collection(COURSE_AUDIT_COLLECTION).doc(),
        groupHistoryRow({
          kind: checked.auditKind,
          run,
          group,
          actor,
          detail: [oneWeekHistoryDetail(run, checked, press, emailed), coversOffWords(coversOff, holderNames)].filter(Boolean).join(" "),
          weekId,
          before: momentValues(momentOf(group, checked.session)),
          after: momentValues(momentOf(checked.after, afterSession)),
          reason: press.reason,
          emailed,
        }),
      );
      return {
        checked,
        ending: endingNow,
        change: {
          kind: press.kind,
          weekNumber: press.weekNumber,
          dateKey: checked.dateKey,
          newDateKey:
            press.kind === "move"
              ? (checked.move?.dateKey ?? null)
              : press.kind === "push"
                ? (checked.pushed?.newDateKey ?? null)
                : press.kind === "restore"
                  ? (afterSession?.dateKey ?? null)
                  : null,
        },
      };
    });

    // A session called off after it passed has no register left to finish.
    if (outcome.checked.started && (press.kind === "cancel" || press.kind === "push")) {
      await closeCalledOffFollowUp(db, { runId: run.id, groupId: found.id, sessionKey: outcome.checked.session.sessionKey });
    }

    // The visits ended: their emails, after the commit; a send that fails is said.
    // To the recipients read in the transaction, whose number the press was shown.
    const endedNow = outcome.ending;
    const visitsSent = endedNow.length ? await sendVisitsOff({ run, host: found, weekNumber: press.weekNumber, ending: endedNow, actorUid: actor.uid }) : null;
    const answer: Answer = {
      ok: true,
      change: outcome.change,
      ...(visitsSent ? { visitsOff: { people: endedNow.length, sent: visitsSent.sent, failed: visitsSent.failed, words: visitsSent.failed > 0 ? visitsOffFailedWords(visitsSent.failed) : null } } : {}),
      update: press.tell
        ? {
            groupId: found.id,
            ...oneWeekNoticeFor(run, outcome.checked, press, { groupName, incubator }),
            emailCount: press.emailCount,
            withFacilitators: true,
            weekNumber: press.weekNumber,
          }
        : null,
    };
    return NextResponse.json(answer);
  } catch (err) {
    if (err instanceof ChangeRefusal) {
      return NextResponse.json({ error: err.message, ...err.detail }, { status: err.status });
    }
    console.error("[courses session change] failed", groupId, err);
    return NextResponse.json({ error: "That change didn’t go through, so nothing was changed." }, { status: 500 });
  }
}
