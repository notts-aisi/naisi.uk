import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { doesTrackLeadWork, runStaffingOf } from "@/lib/courses/runStaffing";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import {
  courseEnrolmentId,
  normalizeCourseEnrolment,
  type CourseEnrolmentStatus,
} from "@/lib/firestore/courseEnrolments";
import {
  groupFullError,
  normalizeCourseGroup,
} from "@/lib/firestore/courseGroups";
import { courseApplicationId, normalizeCourseApplication, rowIsServedTo } from "@/lib/firestore/courseApplications";
import { courseRunChannel, normalizeCourseRun } from "@/lib/firestore/courses";
import { subscribe } from "@/lib/firestore/subscriptions";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import type { PlacingWarningKind } from "@/lib/applications/intakes/placing/model";
import { parseWarningsSeen } from "@/lib/applications/intakes/placing/warningsAgain";
import { SIZE_WARNING, appointmentSizeWords, boardForAppointment, stillAsAppointed, type AppointmentChecked } from "@/lib/courses/staffMove/size";
import { MOVE_REFUSAL } from "@/lib/courses/staffMove/words";

/**
 * Put a member who left an open-enrolment run back on it: their `withdrawn`
 * row flips to `active` and the two counters it was holding go back up, in
 * one transaction.
 *
 * WHO MAY REINSTATE: admins, the run's `trackLeadUids` and the lead of the
 * programme that names the run (`runStaffingOf`), the same gate the remove
 * route uses. Reinstating is the exact inverse of removing, so it belongs to
 * the same people. And, as Remove, only for somebody whose row on the run's
 * list the board serves the caller (`rowIsServedTo`): a row the application
 * form placed is an admin's and the programme lead's, so a run's track lead
 * is answered about such a person as about a uid with no place, before
 * anything about them is read. Somebody with no row on the list (an open
 * run's own sign-up) is anybody's on the gate, as before.
 *
 * ## Why this route had to exist
 *
 * The drop-out copy tells a member "the team can put you back on", and the
 * enrol route's own comment used to say staff do that through the allocation
 * board. They cannot: `allocate` refuses any uid whose `courseApplications`
 * row is not `accepted` (the `not-accepted` rejection), and a self-enrolled
 * member never had an application at all. So the one repair the member was
 * pointed at was the one repair the codebase could not perform.
 *
 * ## What it will not do
 *
 * SELF-ENROLLED, WITHDRAWN ROWS ONLY, and their own group.
 *
 *  - A `removed` row is staff's own decision, made on the board, and undone
 *    there: for an admissions learner that is the allocate route, which knows
 *    how to re-place them against their accepted application.
 *  - An allocated learner's row (`selfEnrolled` false) is not this route's
 *    business either, for the same reason and because `enrolledCount` never
 *    counted them, so re-incrementing it here would inflate a number the
 *    enrol-mode route reads.
 *  - The seat comes back in the session they left, which the withdrawn row
 *    still names (the drop keeps `groupId` precisely so a facilitator can see
 *    who left their session). Moving them somewhere else afterwards is the
 *    member's own "change session", or the allocation board's job.
 *
 * CAPACITY IS HARD on a run no intake names. Somebody else may well have
 * taken the seat in the meantime, and quietly putting a 13th person in a room
 * of 12 is how a register hits `ATTENDANCE_LIMITS.maxRecords` and fails a bulk
 * mark for the whole group. The refusal names the group and is a sentence.
 *
 * ON A RUN AN INTAKE OF A PER-COURSE TERM NAMES (`intakeNamingRun`) a group's
 * places are no wall, as on its placing board: putting somebody back is never
 * refused for them. Instead, for the board's readers (an admin or the
 * intake's lead), the board's size warning is asked of the group, as the
 * board counts it (the people who hold a place in it, `groupCountOf`), when
 * putting them back takes it over its size: a press that does not say it was
 * shown (`warningsSeen: ["size"]` in the body) writes nothing and is answered
 * 409 `{ error, warnings: ["size"] }`, the sentence being the question, and
 * the same press saying so goes through. The board's count is read first
 * (`boardForAppointment`, `src/lib/courses/staffMove/size.ts`), and the
 * transaction finds the group unchanged since (`stillAsAppointed`) or reads
 * the board again, three times at most, then "Something changed while you
 * were looking.". A run's track lead, who cannot read the board, is asked
 * nothing, as the allocate route answers them. On any other run the body is
 * not read, and everything is as before.
 *
 * NO AUDIT ROW, deliberately, and for the reason the enrol route gives for
 * joining: `CourseAuditKind` has no member for reinstatement, and inventing a
 * string would land in the log as "Unrecognised action". The enrolment
 * document carries the change (status, cleared drop-out stamp, `updatedAt`),
 * and the `enrolment-dropout` row it reverses is still in the log.
 */

type Ctx = { params: Promise<{ runId: string; uid: string }> };

class ReinstateError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** How many times the size question is asked again before the press is out of date. */
const ASKED_AT_MOST = 3;

/** What one transaction did: put them back (or found them back already), found the group changed, or asks the size. */
type Tried = { kind: "done" } | { kind: "again" } | { kind: "ask"; sentence: string };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { runId, uid } = await ctx.params;
  if (!runId || !uid) {
    return NextResponse.json({ error: "Enrolment not found" }, { status: 404 });
  }

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const runSnap = await db.collection("courseRuns").doc(runId).get();
  if (!runSnap.exists) {
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});

  const staffing = await runStaffingOf(db, actor, run);
  const isAdmin = staffing.isAdmin;
  if (!doesTrackLeadWork(staffing)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // A person whose row the board does not serve this caller is answered as a uid with no place, before
  // anything about them is read, as Remove answers them.
  const rowSnap = await db.collection("courseApplications").doc(courseApplicationId(runId, uid)).get();
  const listed = rowSnap.exists ? normalizeCourseApplication(rowSnap.id, rowSnap.data() ?? {}) : null;
  if (listed && !rowIsServedTo(listed, staffing)) {
    return NextResponse.json({ error: "Enrolment not found" }, { status: 404 });
  }

  // A run being taken apart owns its own document until it is gone, and an
  // archived run is a withdrawn one. Adding somebody back to either is a seat
  // on a course that is not running.
  if ((runSnap.data() ?? {}).destroying === true) {
    return NextResponse.json(
      { error: "This run is being destroyed, so nobody can be put back on it." },
      { status: 409 },
    );
  }
  if (run.archived) {
    return NextResponse.json(
      { error: "This run is archived. Unarchive it before putting anybody back on." },
      { status: 409 },
    );
  }

  // On a run an intake names, the size warning the press says it was shown (see the note at the top).
  // Whether one does is read from every term: a read that fails is answered as the put-back's own failure.
  let intake: Awaited<ReturnType<typeof intakeNamingRun>>;
  try {
    intake = await intakeNamingRun(db, runId);
  } catch (err) {
    console.error("[courses reinstate] reading which intake names the run failed", runId, uid, err);
    return NextResponse.json({ error: "Couldn't put them back on the course." }, { status: 500 });
  }
  let seen: readonly PlacingWarningKind[] = [];
  if (intake) {
    let body: unknown = null;
    try {
      body = await req.json();
    } catch {
      body = null;
    }
    const said = parseWarningsSeen(body);
    if (!said.ok) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    seen = said.seen ?? [];
  }

  const enrolmentRef = db
    .collection("courseEnrolments")
    .doc(courseEnrolmentId(runId, uid));

  let groupId: string | null = null;

  // `checked` is the board's count and size of the group the place goes back to, on a run an
  // intake names, for the board's readers; null when nothing is asked.
  const putBack = (checked: AppointmentChecked | null): Promise<Tried> =>
    db.runTransaction(async (tx): Promise<Tried> => {
      const snap = await tx.get(enrolmentRef);
      if (!snap.exists) throw new ReinstateError("Enrolment not found", 404);
      const row = normalizeCourseEnrolment(snap.id, snap.data() ?? {});

      // The doc id is built from (runId, uid); a mismatch means a hand-made
      // doc. Fail closed rather than reinstate the wrong person.
      if (row.uid !== uid || row.runId !== runId) {
        throw new ReinstateError("Enrolment not found", 404);
      }

      // Idempotent: a double-clicked button is not an error, and must not
      // spend a second seat.
      if (row.status === "active") return { kind: "done" };

      if (row.status !== "withdrawn") {
        throw new ReinstateError(
          "This place wasn't given up by the member, so it isn't this button's to give back. Use the allocation board.",
          409,
        );
      }
      if (!row.selfEnrolled) {
        throw new ReinstateError(
          "This member was placed by admissions rather than signing themselves up. Re-place them on the allocation board.",
          409,
        );
      }
      if (row.role !== "learner") {
        throw new ReinstateError(
          "That's a facilitator enrolment. Reassign them in the group editor instead.",
          409,
        );
      }
      if (!row.groupId) {
        throw new ReinstateError(
          "This enrolment has no session to go back to. Place them on the allocation board instead.",
          409,
        );
      }

      const groupRef = db.collection("courseGroups").doc(row.groupId);
      const groupSnap = await tx.get(groupRef);
      if (!groupSnap.exists) {
        throw new ReinstateError(
          "The session they were in has gone. Place them on the allocation board instead.",
          409,
        );
      }
      const group = normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {});
      if (group.runId !== runId || group.archived) {
        throw new ReinstateError(
          "The session they were in isn't running any more. Place them on the allocation board instead.",
          409,
        );
      }

      if (intake === null) {
        // Read INSIDE the transaction, like the enrol route's own capacity
        // check, so two people being put back into the last seat at once cannot
        // both get it.
        const full = groupFullError({
          name: group.name,
          capacity: group.capacity,
          memberCount: group.memberCount,
        });
        if (full) throw new ReinstateError(full, 409);
      } else if (checked !== null) {
        // An intake's run: never refused for size. The group the board's count was read beside,
        // as this transaction reads it: changed, read the board again; else the board's size
        // warning for one more place, unless the press said it was shown (see the note at the top).
        if (checked.groupId !== group.id || !stillAsAppointed(checked, group)) return { kind: "again" };
        if (!seen.includes(SIZE_WARNING)) {
          const sentence = appointmentSizeWords(checked, 1);
          if (sentence !== null) return { kind: "ask", sentence };
        }
      }

      groupId = row.groupId;

      tx.update(enrolmentRef, {
        status: "active" satisfies CourseEnrolmentStatus,
        // Cleared, both of them: a drop-out stamp on an active row reads as
        // current state to every later reader. The leaving is still in the
        // `courseAudit` log, where history belongs.
        droppedOutAt: null,
        dropOutReason: null,
        // The stamp certifies "emailed about their current group"; they have
        // not been emailed about this placement since it came back, so the
        // next publish earns it again.
        allocatedEmailAt: FieldValue.delete(),
        // And the group it was about, beside it, as every writer that
        // clears the stamp clears it.
        toldGroupId: FieldValue.delete(),
        // Asked afresh, with the placement email the next publish sends.
        timeAnswer: FieldValue.delete(),
        // And any day to answer their group by, and any answer to it: they
        // were about a telling this placement no longer stands on. But the
        // day of somebody asked who never accepted, as taking them off keeps
        // it: it keeps them unnamed to the group (`placementIsNamedTo`) until
        // they accept or the next Publish asks again.
        ...(row.groupReplyBy !== undefined && row.groupAcceptedAt === undefined ? {} : { groupReplyBy: FieldValue.delete() }),
        groupAcceptedAt: FieldValue.delete(),
        groupAcceptedGroupId: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(groupRef, {
        memberCount: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      // Safe to move unconditionally here in a way the drop-out's decrement is
      // not: this route reinstates `selfEnrolled` rows and nothing else, which
      // is exactly what `enrolledCount` counts.
      tx.update(db.collection("courseRuns").doc(runId), {
        enrolledCount: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { kind: "done" };
    });

  try {
    for (let round = 1; ; round += 1) {
      let checked: AppointmentChecked | null = null;
      if (intake) {
        if (round > ASKED_AT_MOST) return NextResponse.json({ error: MOVE_REFUSAL.changed }, { status: 409 });
        // The group the place goes back to, read first so the board's count of it can be.
        const before = await enrolmentRef.get();
        const back = before.exists ? normalizeCourseEnrolment(before.id, before.data() ?? {}).groupId : null;
        if (back) {
          const board = await boardForAppointment(db, actor, intake, runId, back, new Date());
          if (board.kind === "board") checked = board.checked;
        }
      }
      const tried = await putBack(checked);
      if (tried.kind === "ask") return NextResponse.json({ error: tried.sentence, warnings: [SIZE_WARNING] }, { status: 409 });
      if (tried.kind === "done") break;
    }
  } catch (err) {
    if (err instanceof ReinstateError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[courses reinstate] transaction failed", runId, uid, err);
    return NextResponse.json(
      { error: "Couldn't put them back on the course." },
      { status: 500 },
    );
  }

  // Post-commit and best effort, the enrol route's pattern: the place is
  // theirs either way, and the cohort channel is a row the member can fix
  // from their own profile. The drop-out unsubscribed them, so without this
  // a reinstated member would sit on the run hearing nothing.
  //
  // `inboxProven` on a staff-made call, the allocation publish route's
  // precedent and its reasoning: the address is the account's own sign-in
  // address, which is the "signed-in user's verified email" case subscribe()
  // documents, so this does not put a confirmation click between a member and
  // the cohort mail somebody has just put them back in.
  try {
    const userSnap = await db.collection("users").doc(uid).get();
    const email = userSnap.exists ? userSnap.data()?.email : null;
    const name = userSnap.exists ? userSnap.data()?.displayName : null;
    if (typeof email === "string" && email) {
      await subscribe(db, {
        email,
        channel: courseRunChannel(runId),
        audience: "user",
        audienceId: uid,
        source: "course-reinstated",
        actor: {
          kind: isAdmin ? "admin" : "member",
          uid: actor.uid,
          label: actor.displayName?.trim() || (isAdmin ? "Admin" : staffing.leadOf ? "Programme lead" : "Track lead"),
        },
        inboxProven: true,
        name: typeof name === "string" && name ? name : undefined,
      });
    }
  } catch (err) {
    console.warn("[courses reinstate] cohort subscribe failed", runId, uid, err);
  }

  return NextResponse.json({ ok: true, groupId });
}
