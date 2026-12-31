import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "@/lib/applications/intakes/collections";
import { heldBackOf } from "@/lib/applications/intakes/placing/heldBack";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import type { PlacingWarningKind } from "@/lib/applications/intakes/placing/model";
import { parseWarningsSeen } from "@/lib/applications/intakes/placing/warningsAgain";
import { isId } from "@/lib/applications/normalise";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { doesTrackLeadWork, runStaffingOf } from "@/lib/courses/runStaffing";
import { firstWeekFor } from "@/lib/courses/joinedWeekOnIntake";
import { asUidList } from "@/lib/firestore/events";
import { courseApplicationId, normalizeCourseApplication, rowIsServedTo } from "@/lib/firestore/courseApplications";
import { GROUP_FIELD_LIMITS, normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { enrolmentRefsFor, facilitatorChange, onlineWordsGoWithPlacingIn, placementsFor, type SeatFacts, type SeatProblem, writeFacilitatorChange } from "@/lib/courses/groupFacilitators";
import { byHandElsewhereWords, byHandFullWords, byHandNotYoursWords } from "@/lib/courses/facilitatorAsks/words";
import { groupHistoryRow } from "@/lib/courses/groupChange/facts";
import { facilitatorAddedHeadline, facilitatorRemovedHeadline, historyDetail } from "@/lib/courses/groupChange/words";
import { COURSE_AUDIT_COLLECTION } from "@/lib/firestore/courseAudit";
import { SIZE_WARNING, appointmentSizeWords, boardForAppointment, stillAsAppointed, type AppointmentChecked } from "@/lib/courses/staffMove/size";
import { MOVE_REFUSAL } from "@/lib/courses/staffMove/words";
import { FACILITATORS_ARCHIVED } from "@/lib/courses/groupArchive/words";
import { isAddressableId } from "@/lib/addressableId";
import { accountNamesOf, nameForViewer, type NameViewer } from "@/lib/names/staffName";
import { firstNeedingAvailability, needsAvailabilityWords } from "@/lib/courses/facilitating/naming";
import type { Firestore } from "firebase-admin/firestore";

/**
 * Staff a group by hand: the route the run editor's group card and a
 * programme's Facilitators view ("Change") use. Every write is
 * `writeFacilitatorChange` in `src/lib/courses/groupFacilitators.ts`, the one
 * place a group's facilitators change, which says why `facilitatorUids` is
 * server-owned and what else moves with it.
 *
 * Gated to admins, the parent run's track leads and the lead of the programme
 * that names the run (`runStaffingOf`): the people who staff a run.
 * Facilitators cannot add each other. Everybody else is one 403 before the
 * body is read, whether or not the group and its run exist; an admin is told
 * what is missing. People are named to the caller by the names rule
 * (`nameForViewer`), and in the history by the name they go by.
 *
 * A FACILITATOR WHO HOLDS A PLACE SITS IN THE GROUP THEY FACILITATE. Somebody
 * added who holds a place on the run and sits in no group yet is placed in
 * this one, in the same transaction, and the answer names them (`placed`).
 * Somebody who sits in another group, or a group with no room for those it
 * would place, saves nothing and is answered with a sentence: the board
 * decides where people sit. A row on the run's list that the application form
 * wrote is the business of an admin and of the lead of the programme that
 * names the run (`rowIsServedTo`), so anybody else adding that person saves
 * nothing either.
 *
 * ON A RUN AN INTAKE OF A PER-COURSE TERM NAMES (`intakeNamingRun`) a
 * group's places are no wall, as on its placing board: nobody is refused for
 * them (`placementsFor` with `placesNoWall`), and the "no room" sentence,
 * which sends a lead to a tab an intake does not have, is never said there.
 * Instead, for the board's readers (an admin or the intake's lead), the
 * board's size warning is asked of the GROUP, as the board counts it: the
 * people who hold a place in it (`groupCountOf`). Facilitating is not a
 * place, so naming somebody who holds no place in the group, or one there
 * already, changes no count and asks nothing. Only an appointment that
 * PLACES somebody in the group (they hold a place on the run and sit in no
 * group) adds to it: when those placements take the group over its size, a
 * press that does not say it was shown it (`warningsSeen: ["size"]`) writes
 * nothing and is answered 409 `{ error, warnings: ["size"] }`, the board's
 * sentence being the question; the same press saying so goes through. The
 * board's count is read first (`boardForAppointment` in
 * `src/lib/courses/staffMove/size.ts`); the question is asked inside the
 * transaction, once it knows whom the appointment places, and the group the
 * count was read beside is read again there: changed, nothing is written and
 * the board is read again (three times at most, then "Something changed
 * while you were looking."). Anybody else who staffs the run (a track lead)
 * cannot read the board, so nothing is asked of them, as the allocate route
 * answers them. On any other run `warningsSeen` is a field this route does
 * not read, and everything is as before.
 *
 * A HOLD ENDS WITH THE APPOINTMENT. Somebody an intake held back from
 * placing (`intakeSettings.heldBack`, the intake whose form wrote their row
 * on the run's list) who is made a facilitator of this group, a group that
 * still meets, is in a group: they come off that list in the same
 * transaction, as the allocate route takes them off with a seat. Nothing of
 * anybody else's hold, or of another intake's, is touched.
 *
 * NOBODY WAITING ON THEIR AVAILABILITY IS GIVEN A GROUP ON AN INTAKE'S RUN.
 * Somebody added as a facilitator of the course by hand
 * (`src/lib/courses/facilitating/standing.ts`) whose availability is still
 * needed is refused in one sentence (409) and nothing is written, asked of
 * the people the press adds (`firstNeedingAvailability`). Somebody with no
 * standing is named exactly as before, and a run no intake names never asks.
 *
 * AN ARCHIVED GROUP'S FACILITATORS CHANGE FOR NOBODY, an admin included: one
 * sentence (409), read in the transaction, and nothing written. Restoring it
 * is the archive route's, which takes off anybody who now sits elsewhere.
 *
 * HISTORY: each person added or taken off writes one row of the group's
 * history (`facilitator-appointed`, `facilitator-removed`), in the same
 * transaction, naming them and the presser.
 */

const ELIGIBLE_ROLES = ["member", "committee", "admin"] as const;

/**
 * Approved members, committee and admins: the eligible facilitator pool.
 * Requested uids are intersected with this set so a forged or since-refused
 * uid can never be written. (Same shape as the run roles route's candidate
 * load; kept local because route handlers don't import from one another.)
 */
async function loadEligibleUids(db: Firestore): Promise<Set<string>> {
  const snap = await db
    .collection("users")
    .where("role", "in", [...ELIGIBLE_ROLES])
    .get();
  return new Set(snap.docs.map((d) => d.id));
}

/**
 * An account's name, for a sentence about them to the caller: the name the
 * caller may see (`nameForViewer`): the committee and admins the full name,
 * anybody else the name people go by.
 */
async function nameOf(db: Firestore, viewer: NameViewer, uid: string): Promise<string> {
  const account = await db.collection("users").doc(uid).get();
  return account.exists ? nameForViewer(viewer, accountNamesOf(account.data() ?? {}), "That person") : "That person";
}

/** A group's name, for a sentence about it. */
async function groupNameOf(db: Firestore, groupId: string): Promise<string> {
  const snap = await db.collection("courseGroups").doc(groupId).get();
  const name = snap.exists ? snap.data()?.name : null;
  return typeof name === "string" && name.trim() ? name.trim() : "another group";
}

type Outcome =
  | { kind: "gone" }
  | { kind: "archived" }
  | { kind: "not-yours" }
  | { kind: "seat"; problem: SeatProblem; groupName: string }
  | { kind: "saved"; placed: string[] }
  /** The placements take the group over its size and the press did not say it was shown: the board's sentence, nothing written. */
  | { kind: "ask"; sentence: string }
  /** The group the board's count was read beside has changed: nothing written, and the board is read again. */
  | { kind: "again" };

/** How many times the size question is asked again before the page is out of date. */
const ASKED_AT_MOST = 3;

export async function POST(
  req: Request,
  ctx: { params: Promise<{ groupId: string }> },
) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { groupId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  // AUTHORIZATION BEFORE EXISTENCE. The group and its run are read only to
  // ask who staffs them; anybody who is not an admin and does not staff the
  // run is one 403 whatever is missing, before the body is read. An admin is
  // told what is missing.
  const isAdmin = actor.role === "admin";
  const groupRef = isAddressableId(groupId) ? db.collection("courseGroups").doc(groupId) : null;
  const groupSnap = groupRef ? await groupRef.get() : null;
  const group = groupSnap?.exists ? (groupSnap.data() ?? {}) : null;
  const runId = group && typeof group.runId === "string" && isAddressableId(group.runId) ? group.runId : "";
  const courseId = group && typeof group.courseId === "string" ? group.courseId : "";
  const runSnap = runId ? await db.collection("courseRuns").doc(runId).get() : null;
  const run = runSnap?.exists ? (runSnap.data() ?? {}) : null;
  if (!groupRef || !group || !runSnap || !run) {
    if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (!groupRef || !group) return NextResponse.json({ error: "Group not found" }, { status: 404 });
    if (!runId) return NextResponse.json({ error: "Group is not attached to a run" }, { status: 400 });
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }
  // An admin, one of the run's track leads, or the lead of the programme that
  // names the run (`runStaffingOf`).
  const staffing = await runStaffingOf(db, actor, { id: runId, trackLeadUids: asUidList(run.trackLeadUids) });
  if (!doesTrackLeadWork(staffing)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: { uids?: unknown };
  try {
    body = (await req.json()) as { uids?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const eligible = await loadEligibleUids(db);
  const requested = asUidList(body.uids);
  if (requested.length > GROUP_FIELD_LIMITS.maxFacilitators) {
    return NextResponse.json(
      { error: `A group can have at most ${GROUP_FIELD_LIMITS.maxFacilitators} facilitators.` },
      { status: 400 },
    );
  }
  const next = requested
    .filter((uid) => eligible.has(uid))
    .slice(0, GROUP_FIELD_LIMITS.maxFacilitators);

  // On a run an intake names, the placing board's size warning the page showed (see the note at the top).
  const intake = await intakeNamingRun(db, runId);
  let seen: readonly PlacingWarningKind[] = [];
  if (intake) {
    const said = parseWarningsSeen(body);
    if (!said.ok) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    seen = said.seen ?? [];
  }

  // On a run an intake names, nobody added by hand is given a group until they have given their availability (see
  // the note at the top): asked of the people this press adds, before anything is written.
  if (intake) {
    const named = new Set(asUidList(group.facilitatorUids));
    const waiting = await firstNeedingAvailability(db, runId, next.filter((uid) => !named.has(uid)));
    if (waiting) return NextResponse.json({ error: await needsAvailabilityWords(db, actor, waiting) }, { status: 409 });
  }

  // One transaction: the group, the rows of everybody the change touches and
  // the run's list rows of everybody it adds are read, the places decided,
  // and every write made, so a placement cannot overfill the group while the
  // board fills it too. `checked` is the board's count and size of the group,
  // on a run an intake names, for its readers, or null when nothing is asked.
  const appoint = (checked: AppointmentChecked | null): Promise<Outcome> => db.runTransaction(async (tx): Promise<Outcome> => {
    const fresh = await tx.get(groupRef);
    if (!fresh.exists) return { kind: "gone" };
    const stored = normalizeCourseGroup(fresh.id, fresh.data() ?? {});
    // An archived group's facilitators change for nobody: restoring it is the
    // one change it takes, and a restore takes off anybody who now sits elsewhere.
    if (stored.archived) return { kind: "archived" };
    // The group the board's count was read beside, as this transaction read it: changed, read the board again.
    if (checked !== null && !stillAsAppointed(checked, stored)) return { kind: "again" };
    const current = asUidList(fresh.data()?.facilitatorUids);
    const { added, removed } = facilitatorChange(current, next);
    const touched = [...added, ...removed];
    const [enrolments, listed] = await Promise.all([
      touched.length ? tx.getAll(...enrolmentRefsFor(db, runId, touched)) : Promise.resolve([]),
      added.length
        ? tx.getAll(...added.map((uid) => db.collection("courseApplications").doc(courseApplicationId(runId, uid))))
        : Promise.resolve([]),
    ]);
    const enrolmentByUid = new Map(touched.map((uid, i) => [uid, enrolments[i]] as const));

    // Where each person added sits on the run, as this caller may see it.
    const seats = new Map<string, SeatFacts>();
    // The intake settings each added person's row names, for the hold that ends with the appointment.
    const settingsIdOf = new Map<string, string>();
    for (const [i, uid] of added.entries()) {
      const snap = listed[i];
      const row = snap?.exists ? normalizeCourseApplication(snap.id, snap.data() ?? {}) : null;
      if (row && !rowIsServedTo(row, staffing)) return { kind: "not-yours" };
      const from = row?.uid === uid ? row.fromForm : null;
      if (from && isId(from.roundId) && isIdPart(from.programmeId)) settingsIdOf.set(uid, intakeSettingsId(from.roundId, from.programmeId));
      const enrolment = enrolmentByUid.get(uid);
      seats.set(uid, {
        row: enrolment?.exists ? (enrolment.data() ?? {}) : null,
        accepted: row !== null && row.uid === uid && row.status === "accepted",
      });
    }
    // A seat this makes starts as the board's first placement's would: on a run an intake names, the first week
    // whose session in the group had not started now (`firstWeekFor`, the intake read above).
    const firstWeek = await firstWeekFor(normalizeCourseRun(runSnap.id, run), stored, new Date(), async () => intake !== null);
    const places = placementsFor({
      group: stored,
      added,
      seats,
      joinedWeekNumber: firstWeek,
      // On a run an intake names a group's places are no wall (see the note at the top).
      placesNoWall: intake !== null,
    });
    if (!places.ok) return { kind: "seat", problem: places.problem, groupName: stored.name.trim() || "This group" };
    // The board's size warning, asked of the places this appointment makes in the group, before anything is written (see the note at the top).
    if (checked !== null && !seen.includes(SIZE_WARNING)) {
      const sentence = appointmentSizeWords(checked, places.placing.size);
      if (sentence !== null) return { kind: "ask", sentence };
    }
    // The names the history rows give, read before anything is written: the
    // name each goes by, which anybody who reads the group's history may be
    // shown (`nameForViewer` with no committee role).
    const accounts = touched.length ? await tx.getAll(...touched.map((uid) => db.collection("users").doc(uid))) : [];
    // Still before any write: who the intakes their rows name hold back (see the note at the top).
    const settingsIds = [...new Set(settingsIdOf.values())];
    const settingsSnaps = settingsIds.length > 0 ? await tx.getAll(...settingsIds.map((id) => db.collection(INTAKE_SETTINGS_COLLECTION).doc(id))) : [];
    const heldIn = new Map(settingsIds.map((id, at) => [id, heldBackOf(settingsSnaps[at]?.exists ? (settingsSnaps[at].data() ?? {}).heldBack : undefined)] as const));
    const holdsEnding = new Map<string, string[]>();
    for (const [uid, id] of settingsIdOf) {
      if (heldIn.get(id)?.has(uid)) holdsEnding.set(id, [...(holdsEnding.get(id) ?? []), uid]);
    }
    const nameOfTouched = new Map(
      accounts.map((account) => [account.id, account.exists ? nameForViewer(null, accountNamesOf(account.data() ?? {}), "That person") : "That person"] as const),
    );

    // A placement here ends any visit on the place, and its word that they are joining online goes with it.
    const wordsGo = await onlineWordsGoWithPlacingIn(tx, db, { run: normalizeCourseRun(runSnap.id, run), placing: places.placing, enrolments: enrolmentByUid, now: new Date() });

    writeFacilitatorChange(tx, db, {
      groupRef,
      runId,
      courseId,
      current,
      next,
      enrolments: enrolmentByUid,
      recorded: new Set(Object.keys(stored.facilitatorAppointments)),
      placing: places.placing,
    });
    wordsGo();
    // And each hold on somebody made a facilitator here ends, in the same transaction (see the note at the top).
    for (const [id, uids] of holdsEnding) {
      tx.update(db.collection(INTAKE_SETTINGS_COLLECTION).doc(id), {
        ...Object.fromEntries(uids.map((uid) => [`heldBack.${uid}`, FieldValue.delete()])),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    for (const [uid, kind] of [
      ...added.map((each) => [each, "facilitator-appointed"] as const),
      ...removed.map((each) => [each, "facilitator-removed"] as const),
    ]) {
      const name = nameOfTouched.get(uid) ?? "That person";
      tx.set(
        db.collection(COURSE_AUDIT_COLLECTION).doc(),
        groupHistoryRow({
          kind,
          run: { id: runId },
          group: stored,
          actor,
          subjectUid: uid,
          detail: historyDetail({
            headline: kind === "facilitator-appointed" ? facilitatorAddedHeadline(name) : facilitatorRemovedHeadline(name),
          }),
        }),
      );
    }
    return { kind: "saved", placed: [...places.placing.keys()] };
  });

  // The board's count of the group, from what is stored now, for its readers, then the appointment,
  // which asks the size; the board read again when the group changed in between (see the note at the top).
  const settle = async (): Promise<Exclude<Outcome, { kind: "again" }> | { kind: "answer"; response: NextResponse }> => {
    for (let round = 1; ; round += 1) {
      let checked: AppointmentChecked | null = null;
      if (intake) {
        if (round > ASKED_AT_MOST) return { kind: "answer", response: NextResponse.json({ error: MOVE_REFUSAL.changed }, { status: 409 }) };
        const board = await boardForAppointment(db, actor, intake, runId, groupId, new Date());
        if (board.kind === "board") checked = board.checked;
      }
      const tried = await appoint(checked);
      if (tried.kind !== "again") return tried;
    }
  };
  const outcome = await settle();
  if (outcome.kind === "answer") return outcome.response;
  if (outcome.kind === "ask") return NextResponse.json({ error: outcome.sentence, warnings: [SIZE_WARNING] }, { status: 409 });

  if (outcome.kind === "gone") return NextResponse.json({ error: "Group not found" }, { status: 404 });
  if (outcome.kind === "archived") return NextResponse.json({ error: FACILITATORS_ARCHIVED }, { status: 409 });
  if (outcome.kind === "not-yours") {
    // Names nobody: such a row is named to an admin or the programme's lead only.
    return NextResponse.json({ error: byHandNotYoursWords() }, { status: 409 });
  }
  if (outcome.kind === "seat") {
    const { problem, groupName } = outcome;
    const name = await nameOf(db, actor, problem.uid);
    const error =
      problem.kind === "elsewhere"
        ? byHandElsewhereWords(name, await groupNameOf(db, problem.groupId), groupName)
        : byHandFullWords(name, groupName);
    return NextResponse.json({ error }, { status: 409 });
  }
  if (outcome.placed.length === 0) return NextResponse.json({ ok: true, facilitatorUids: next });
  const placed = await Promise.all(outcome.placed.map((uid) => nameOf(db, actor, uid)));
  return NextResponse.json({ ok: true, facilitatorUids: next, placed });
}
