import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import type { ApplicationForm } from "@/lib/applications/normalise";
import { loadForm } from "@/lib/applications/repo";
import { isId } from "@/lib/applications/normalise";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "@/lib/applications/intakes/collections";
import { closeOwnAsk, openAskBeforeStaffMove, waitingAsksIn } from "@/lib/applications/intakes/apply/groupAskStore";
import { heldBackOf } from "@/lib/applications/intakes/placing/heldBack";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { askWarningsAgain, parseWarningsSeen, stillAsChecked, type WarningsChecked } from "@/lib/applications/intakes/placing/warningsAgain";
import { readPlaceToRestore, restorePlaces, type PlaceToRestore } from "@/lib/applications/status/restore";
import { SECOND_PLACE_ADMIN_ONLY, clearEndedPlace, readEndedPlace } from "@/lib/courses/takeOff/placeEnded";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { firstWeekFor } from "@/lib/courses/joinedWeekOnIntake";
import { weekWhenMovedIn } from "@/lib/courses/toldWeek";
import { doesTrackLeadWork, movesForGoodMidTerm, readsTimeAnswers, runStaffingOf } from "@/lib/courses/runStaffing";
import {
  courseApplicationId,
  normalizeCourseApplication,
  rowIsServedTo,
  type CourseApplicationDoc,
} from "@/lib/firestore/courseApplications";
import {
  courseEnrolmentId,
  enrolmentHasLeft,
  normalizeCourseEnrolment,
  placementIsTold,
} from "@/lib/firestore/courseEnrolments";
import { visitsAfterGroupChange } from "@/lib/courses/groupsByWeek";
import {
  CHANGED_SINCE_CHECKED,
  mayBeMidTerm,
  midTermLeadOnlyRefusal,
  midTermToPoolRefusal,
  readIsMidTerm,
  planBoardMove,
  saveBoardMove,
  type BoardRefusal,
} from "@/lib/courses/staffMove/board";
import { normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { GroupAskDoc } from "@/lib/firestore/courseMemberRequests";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { writeFirstPlacement } from "@/lib/courses/firstPlacement";

/**
 * Place accepted applicants into groups — the write half of the allocation
 * board, and the writer of learner placements. The one other place a learner
 * is placed is an appointment of a facilitator who holds a place and sits in
 * no group yet: `src/lib/courses/groupFacilitators.ts` places them in the
 * group they facilitate, with the row this route's first placement writes,
 * counted the same way, and never moves anybody from one group to another.
 *
 * WHO MAY ALLOCATE: admins ∪ the run's `trackLeadUids` ∪ the lead of the
 * programme that names the run (`runStaffingOf`): the people who staff the
 * run. Admissions reviewers decided WHO gets in; this route decides WHERE
 * they sit, and the two powers are deliberately separate.
 *
 * SOMEBODY THE APPLICATION FORM PLACED ON THIS RUN IS PLACED BY AN ADMIN OR
 * BY THE LEAD OF THE PROGRAMME THAT NAMES IT. A row an admin's hand-over
 * wrote (`fromForm`) is served to those two on every staff route
 * (`rowIsServedTo`), so a track lead who sends that person's uid is answered
 * exactly as for somebody with no accepted application at all, and learns
 * nothing from the answer.
 *
 * PUTTING SOMEBODY BACK GIVES THEM THEIR PLACE ON THE FORM AGAIN. Leaving the
 * run and Remove each give the place on the application form back, so
 * placing a seat that has left (`withdrawn` or `removed`) back on the run
 * gives that place to its person again, in the same transaction
 * (`readPlaceToRestore` and `restorePlaces` in
 * `src/lib/applications/status/restore.ts`), for a row the form wrote on the
 * run's list: their own page, the programme's lists of its people and every
 * count of places then say they hold a place, each through the reading it
 * already makes. Where the form has no such place to give (it was not given
 * back on that programme, or the round is not a form any more), the seat
 * records when it was put back instead (`putBackAt`), as it always has. On
 * an intake's run the place staff ended on the person's own application
 * (`placeEnded`) is cleared in the same transaction, so it counts again,
 * unless that would make a second place this term: then only an admin puts
 * them back, and the place is marked as a second place
 * (`src/lib/courses/takeOff/placeEnded.ts`).
 *
 * ── WHY THERE IS NO UNIQUENESS SEARCH ───────────────────────────────────────
 * Double-placement is structurally impossible, so nothing here queries for
 * "is this person already in a group". The enrolment doc id is the invariant:
 * `courseEnrolments/{courseEnrolmentId(runId, uid)}` means AT MOST one
 * enrolment can exist per (run, uid) — `tx.create` throws ALREADY_EXISTS on a
 * race rather than duplicating — and the placement itself is `groupId`, a
 * SINGLE SCALAR on that one doc. There is nowhere to store a second
 * placement. Group membership is ALWAYS a query over enrolments
 * (`where("groupId","==",g)`), NEVER a `memberUids` array on the group doc —
 * an array would be a second copy of the truth that could disagree with the
 * scalar. Moving someone is one scalar update plus two counter deltas, atomic
 * in the same transaction, so "everyone placed, no one twice" is true by
 * construction, not by audit.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Placements are processed in chunks of ≤100, each chunk one transaction, so
 * a board-wide "auto-place all" stays inside Firestore's transaction limits
 * while a single drag is still one tiny atomic commit.
 *
 * ── A MOVE MADE MID-TERM KEEPS THE WEEKS ALREADY MET ────────────────────────
 * A seat told its group, moved to another group once it has met (a session
 * of the group it belongs to has started, and was neither called off nor
 * marked as not held), or one that already has a record of groups by week,
 * is not written by the chunk: a move here would be for every week,
 * and the weeks met with the old group would turn into blanks and absences.
 * Each such move is made on its own, after its chunk, through the one writer
 * of the record (`saveBoardMove` in `src/lib/courses/staffMove/board.ts`,
 * which calls `moveFromWeek`), from the week the move page's rule gives:
 * earlier weeks stay with the old group, a History row goes on each group,
 * and nobody is emailed (the next Publish tells them, as it tells any move
 * here). One person's refusal never loses another's move. A placement may
 * carry the week the board showed (`fromWeek`): a move whose week is now
 * another is refused, and the board says so.
 *
 * `preview: true` writes nothing and answers, for each placement the caller
 * may place, the week such a move would be from and the board's question,
 * or the rule's refusal in its sentence; anybody else, and every move made
 * before the term, is answered with no week, exactly as a move with nothing
 * to say. A move before the term is written exactly as it always was.
 *
 * A SEAT SUCH A MOVE FREES IS FREE BEFORE IT IS TAKEN, as the boards send
 * their placements (`placementOrder` in
 * `src/lib/applications/arrange/changes.ts`). Every capacity check reads the
 * count its own transaction read, so on a run no intake names no group is
 * ever over its capacity at any commit (on an intake's run a group's places
 * are no wall: see below), and a move made mid-term frees its seat only when
 * it is written. So the press goes in rounds: the placements in their chunks, then
 * the moves made mid-term one by one; then every placement of the press
 * still refused because its group was full (in that round or an earlier
 * one), into a group a move made mid-term has just left, is tried again, in
 * the same way, until a round makes no such move: at most one round more
 * than there are moves made mid-term, since nobody's move is written twice. A move made
 * mid-term that is refused frees nothing, so nobody is ever placed into a
 * seat it did not free. A press with no move made mid-term is one round,
 * exactly as it always was. Two people swapped between two full groups are
 * still refused, as they always were: neither can go first.
 *
 * A MOVE MADE MID-TERM IS AN ADMIN'S OR THE PROGRAMME LEAD'S
 * (`movesForGoodMidTerm`), as on the person's move page: a run's track lead,
 * who passes the board's gate and places people before the term, is refused
 * it in the preview and at the press (`mid-term-lead-only`, in a sentence
 * that says who to ask), before anything is written.
 *
 * NEVER INTO NO GROUP MID-TERM. A told seat that has met (a session of its
 * own started, neither called off nor marked as not held), or one with a
 * record, taken out of every group would keep no record of the weeks it
 * met, so it is refused (`mid-term-to-pool`), in the board's sentence: move
 * the person straight to the new group, or take them off the run. Before the
 * term, and a seat nobody has told, as always. A told seat already in no
 * group is placed by the plain move, as always.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * ── A TOLD SEAT STAYS TOLD, WHEREVER IT IS MOVED ────────────────────────────
 * A move of a seat whose owner Publish has told about a group (a learner's
 * seat still on the run, `placementIsTold`) never clears Publish's stamp: to
 * another group, to no group, or back. Its owner is never hidden by a move:
 * they, their new group's facilitators, its register and its next check-in
 * see them in the group they are in now at once. The seat remembers which
 * group they were told about (`toldGroupId`): a seat told before that was
 * kept gets the group it leaves written there by its first move, in the same
 * write. Whether they are owed an email is worked out, never stored
 * (`movedSinceTold`): in a group other than the one they were told about,
 * the next Publish emails them "You’ve moved"; moved back, nothing is owed.
 * Their answer to "can you make this time?" stays too, and is shown only
 * while they are in the group it is about. Nothing here emails anybody. An
 * ask of theirs for a different group that is open is closed in the same
 * write, withdrawn by whoever moved them: the move decides their group, so a
 * move away and back never brings the ask back.
 *
 * A move of a seat nobody has told is the board's working copy, as always:
 * nothing to clear, and Publish tells them their group.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * ── SEVERAL PEOPLE MOVED TOGETHER, OR NOBODY ────────────────────────────────
 * `together: true` (People in groups' Select several, before the groups go
 * out) moves everybody in the request in ONE transaction, of at most
 * `TOGETHER_LIMIT` people, or nobody. The transaction reads the run itself
 * with everything it reads for a chunk, and decides every placement exactly
 * as a chunk does, writing nothing until all have been decided. If any one
 * of them cannot be moved, NOTHING IS WRITTEN and the answer is a 409 naming
 * the first who stopped it and why (`stopped`, which the board puts in one
 * sentence): the groups have gone out since the board was loaded
 * (`published`), somebody no longer holds a place the caller may place
 * (`not-accepted`), a group that is gone or archived, a group without room
 * for everybody chosen (`group-full`, counted over the whole request, with
 * the room it had and how many of the people the caller may place wanted
 * it: a uid with no row served to the caller is answered as one with no
 * accepted row, in every field), a facilitator who sits in the
 * group they facilitate, or a move this way cannot make (`changed`: one that
 * would be made mid-term, or taken out of every group mid-term). Firestore
 * runs a contended transaction again, so two such requests at once are
 * decided one after the other, each over what the other wrote. Without
 * `together` nothing here changes.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * ── A FACILITATOR WHO HOLDS A PLACE SITS IN THE GROUP THEY FACILITATE ───────
 * A facilitator can be one of the run's fellows too. So a placement asks
 * which of the run's live groups the person facilitates (the run's groups,
 * one equality, read in the transaction):
 *  · somebody who facilitates a group is placed in THAT group and no other,
 *    and is never moved out of it to another (`facilitates-another-group`):
 *    who facilitates a group changes on its Facilitators view, and only then
 *    does the board move them;
 *  · somebody whose row on the run is a FACILITATOR'S (they were made a
 *    facilitator before anybody placed them) is placed by turning that row
 *    into a learner's: their place, on the group's own clock, counted like
 *    any first placement. The row keeps its id, so it is still the one row
 *    the person has on the run. Their facilitating is unchanged, because it
 *    lives on the group (`facilitatorUids`), not on the row.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * ── ON A RUN AN INTAKE NAMES ────────────────────────────────────────────────
 * A run an intake of a per-course term names (`intakeNamingRun`) is placed
 * from that intake's placing board, which warns and never blocks:
 *  · A GROUP'S PLACES ARE NO WALL. No first placement, move, move together
 *    or move made mid-term there is refused `group-full`; the board warns at
 *    a group's size instead. Every other refusal is as on any run.
 *  · THE WARNINGS ARE ASKED AGAIN. A press of one placement that says which
 *    of the board's warnings the person pressing was shown and said yes to
 *    (`warningsSeen`: a list of their kinds, empty when none was shown) has
 *    them worked out again from what is stored then (`askWarningsAgain` in
 *    `src/lib/applications/intakes/placing/warningsAgain.ts`: the board's own
 *    reader and model, behind the board's own gate, an admin or the
 *    intake's lead; a list from anybody else is not read). A warning that
 *    applies and is not on the list writes nothing: the answer is a 409
 *    whose sentence is the question and whose `warnings` carries each
 *    warning's kind and words, and the same press naming them goes through.
 *    A warning never refuses. The group moved into and the person's seat,
 *    which the warnings were worked out from, are read again inside the
 *    write's own transaction (the chunk's, or a move made mid-term's); if
 *    either has changed, nothing is written and the warnings are asked
 *    again. A press with no list is answered exactly as always.
 *  · A SEAT'S FIRST WEEK IS ONE STILL TO COME. A first placement, and a
 *    facilitator's row turned into a place, start at the first week whose
 *    session in the group had not started at the press (`firstWeekFor` in
 *    `src/lib/courses/joinedWeekOnIntake.ts`), so somebody placed on the
 *    evening of their group's session, after it met, is never counted absent
 *    for it. On every other run it is the week the group's calendar is in,
 *    as always; the intake is asked only when the two differ. And on a run
 *    an intake names, a TOLD place this board's own move puts in a group (its
 *    own group not met, or it was in no group) starts there from the first
 *    week whose session had not started at the press, when that is later
 *    than its week (`weekWhenMovedIn` in `src/lib/courses/toldWeek.ts`, read
 *    in the transaction before any write), unless a register already marks
 *    them as having come or been excused, or an admin set their week. On
 *    every other run its week stays as it was.
 *  · A HOLD ENDS WHEN THE PERSON IS PLACED. Somebody their intake held back
 *    from placing (`intakeSettings.heldBack`, the intake whose form wrote
 *    their row) who is placed into a group here comes off that list in the
 *    same transaction as their seat, whichever board placed them.
 * ────────────────────────────────────────────────────────────────────────────
 */

type Ctx = { params: Promise<{ runId: string }> };

type Placement = { uid: string; groupId: string | null; fromWeek?: number };

/** Placements per transaction. Reads ~3n docs and writes ≤2n — well inside
 * Firestore's 500-writes-per-transaction limit with room for counter docs. */
const CHUNK_SIZE = 100;

/** Sanity ceiling on one request — matches the board's 500-applicant read cap. */
const MAX_PLACEMENTS = 500;

/**
 * At most this many people moved together: one transaction, the size of a
 * chunk, so the whole move is decided and written at once inside
 * Firestore's limits (about three reads and at most two writes a person).
 */
export const TOGETHER_LIMIT = CHUNK_SIZE;

/**
 * Who stopped a move together, and why (see the note at the top): the first
 * placement in the request that could not be made, or `published` with no
 * person. `group-full` carries the room the group had and how many of the
 * request wanted it.
 */
type Stopped = {
  uid: string | null;
  reason: string;
  groupId: string | null;
  room?: number;
  wanting?: number;
};

/**
 * Machine-readable rejection reasons (the board maps them to copy):
 *  - "not-accepted":   no application, or its status isn't "accepted"
 *  - "group-not-found": target group missing or belongs to another run
 *  - "group-archived": target group is archived
 *  - "group-full":     placing would exceed the group's capacity (never on
 *                      a run an intake of a per-course term names, where
 *                      the placing board warns at a group's size instead)
 *  - "facilitates-another-group": they facilitate one of the run's other
 *    live groups, and somebody who holds a place sits in the group they
 *    facilitate
 *  - a move made mid-term (see the note at the top) refused by its own
 *    save: "no-week" (the move page's rule offers no week), "week-changed"
 *    (not the week the board showed), "old-no-longer-meets" (the group they
 *    are in is archived) and "changed" (the board is out of date), each with
 *    the sentence the board shows (`words`); and the codes above
 *  - "mid-term-to-pool": a told seat whose group has met, taken out of every
 *    group (see the note at the top), with its sentence (`words`)
 *  - "mid-term-lead-only": a move made mid-term pressed by somebody who is
 *    neither an admin nor the programme's lead, with its sentence (`words`)
 */
type Rejection = { uid: string; reason: string; words?: string };

function parsePlacements(body: unknown): Placement[] | null {
  if (!body || typeof body !== "object") return null;
  const raw = (body as { placements?: unknown }).placements;
  if (!Array.isArray(raw)) return null;
  const out: Placement[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return null;
    const { uid, groupId, fromWeek } = entry as { uid?: unknown; groupId?: unknown; fromWeek?: unknown };
    if (typeof uid !== "string" || !uid) return null;
    if (groupId !== null && (typeof groupId !== "string" || !groupId)) return null;
    // The week the board showed for a move made mid-term, when it showed one.
    if (fromWeek !== undefined && fromWeek !== null && !(typeof fromWeek === "number" && Number.isInteger(fromWeek) && fromWeek >= 1 && fromWeek <= 60)) return null;
    out.push({ uid, groupId: groupId ?? null, ...(typeof fromWeek === "number" ? { fromWeek } : {}) });
  }
  return out;
}

/** What the board is told before a press, for one placement. */
type PreviewEntry = { uid: string; groupId: string | null; fromWeek: number | null; words: string | null; refusal: BoardRefusal | null };

/** Last write wins for a uid listed twice — the board sends latest intent. */
function dedupeByUid(placements: Placement[]): Placement[] {
  const byUid = new Map<string, Placement>();
  for (const p of placements) byUid.set(p.uid, p);
  return [...byUid.values()];
}

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { runId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = parsePlacements(body);
  if (!parsed) {
    return NextResponse.json({ error: "Malformed placements" }, { status: 400 });
  }
  if (parsed.length > MAX_PLACEMENTS) {
    return NextResponse.json(
      { error: `At most ${MAX_PLACEMENTS} placements per request.` },
      { status: 400 },
    );
  }
  const preview = (body as { preview?: unknown }).preview === true;
  // Several people moved together, or nobody (see the note at the top).
  const together = (body as { together?: unknown }).together === true;
  if (together && preview) {
    return NextResponse.json({ error: "A move together can’t be previewed." }, { status: 400 });
  }
  if (together && parsed.length > TOGETHER_LIMIT) {
    return NextResponse.json({ error: `At most ${TOGETHER_LIMIT} people can be moved together.` }, { status: 400 });
  }
  // The warnings the person pressing was shown, on a press of one placement (see the note at the top), or null.
  const seenRead = parseWarningsSeen(body);
  if (!seenRead.ok || (seenRead.seen !== null && (preview || parsed.length !== 1))) {
    return NextResponse.json({ error: "Malformed placements" }, { status: 400 });
  }
  const warningsSeen = seenRead.seen;
  const placements = dedupeByUid(parsed);
  if (placements.length === 0) {
    return NextResponse.json(preview ? { ok: true, preview: [] } : { ok: true, placed: 0, rejected: [] });
  }

  const runSnap = await db.collection("courseRuns").doc(runId).get();
  const found = runSnap.exists ? normalizeCourseRun(runSnap.id, runSnap.data() ?? {}) : null;
  // The gate, before the run is answered for: its staff decide
  // (`runStaffingOf`, on the run's own track leads when it is there), so a
  // caller who is not gets the one 403 whether or not the run exists.
  const staffing = await runStaffingOf(db, actor, found ?? { id: runId, trackLeadUids: [] });
  if (!doesTrackLeadWork(staffing)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!found) {
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }
  const run = found;

  const now = new Date();

  // Which intake names this run, if any, read once and only when it is asked.
  let intakeRead: Promise<{ termId: string; intakeId: string } | null> | null = null;
  const intakeOfRun = () => (intakeRead ??= intakeNamingRun(db, runId));
  const namedByIntake = async () => (await intakeOfRun()) !== null;

  /**
   * The refusal of taking this person out of every group, when that would be
   * mid-term (see the note at the top), read outside any transaction for the
   * preview; null when the pool takes them as it always has.
   */
  const poolRefusalOf = async (uid: string): Promise<BoardRefusal | null> => {
    const seatSnap = await db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)).get();
    if (!seatSnap.exists) return null;
    const seat = normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {});
    if (seat.runId !== runId || seat.uid !== uid || !seat.groupId) return null;
    const groupsSnap = await db.collection("courseGroups").where("runId", "==", runId).get();
    const groups = groupsSnap.docs.map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {})).filter((group) => group.runId === runId);
    if (!(await readIsMidTerm((refs) => db.getAll(...refs), db, run, seat, groups, now))) return null;
    return midTermToPoolRefusal(db, uid, groups.find((group) => group.id === seat.groupId)?.name ?? "");
  };

  // A move made mid-term is an admin's or the programme lead's (see the note at the top).
  const movesMidTerm = movesForGoodMidTerm(staffing);
  /** The refusal of a move made mid-term to somebody who does not make one, naming the group the person is in. */
  const leadOnlyRefusalOf = async (uid: string): Promise<BoardRefusal> => {
    const seatSnap = await db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)).get();
    const fromId = seatSnap.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}).groupId : null;
    const fromSnap = fromId && !fromId.includes("/") ? await db.collection("courseGroups").doc(fromId).get() : null;
    const fromName = fromSnap?.exists ? normalizeCourseGroup(fromSnap.id, fromSnap.data() ?? {}).name : "";
    return midTermLeadOnlyRefusal(db, uid, fromName);
  };

  if (preview) {
    // Writes nothing. Only a person this caller may place, to one of the run's
    // groups that still meets, is answered with a week; anybody else as a move
    // with nothing to say, so the answer tells a caller nothing it may not see.
    const out: PreviewEntry[] = [];
    for (const { uid, groupId } of placements) {
      const blank: PreviewEntry = { uid, groupId, fromWeek: null, words: null, refusal: null };
      const appSnap = await db.collection("courseApplications").doc(courseApplicationId(runId, uid)).get();
      const application = appSnap.exists ? normalizeCourseApplication(appSnap.id, appSnap.data() ?? {}) : null;
      if (!application || application.status !== "accepted" || !rowIsServedTo(application, staffing)) {
        out.push(blank);
        continue;
      }
      if (!groupId) {
        // Out of every group: refused mid-term (see the note at the top), else nothing to say.
        out.push({ ...blank, refusal: await poolRefusalOf(uid) });
        continue;
      }
      // The question names a "most weeks" tick only to a reader of time answers.
      const planned = await planBoardMove(db, run, uid, groupId, now, movesMidTerm, readsTimeAnswers(staffing));
      // Somebody who does not make a move mid-term is told who does, and nothing of the move.
      if (planned.kind !== "plain" && !movesMidTerm) out.push({ ...blank, refusal: await leadOnlyRefusalOf(uid) });
      else if (planned.kind === "mid-term") out.push({ ...blank, fromWeek: planned.weekNumber, words: planned.words });
      else if (planned.kind === "refused") out.push({ ...blank, refusal: planned.refusal });
      else out.push(blank);
    }
    return NextResponse.json({ ok: true, preview: out });
  }

  // THE WARNINGS, ASKED AGAIN (see the note at the top): for a press that
  // says which it was shown, on a run an intake names. `warned.checked` is
  // what the write's own transaction must find unchanged; null asks nothing.
  const warned: { checked: WarningsChecked | null; rounds: number } = { checked: null, rounds: 0 };
  const askAgain = async (): Promise<NextResponse | null> => {
    warned.checked = null;
    const only = placements[0];
    const intake = warningsSeen !== null && only?.groupId ? await intakeOfRun() : null;
    if (!intake || !only?.groupId) return null;
    // Asked again each time the transaction finds things changed, a few times at most.
    warned.rounds += 1;
    if (warned.rounds > 3) return NextResponse.json({ ok: true, placed: 0, rejected: [{ uid: only.uid, reason: "changed" }] });
    const again = await askWarningsAgain(db, actor, intake, runId, { uid: only.uid, groupId: only.groupId }, warningsSeen ?? [], now);
    if (again.kind === "ask") return NextResponse.json({ error: again.question, warnings: again.warnings }, { status: 409 });
    if (again.kind === "clear") warned.checked = again.checked;
    return null;
  };
  const question = await askAgain();
  if (question) return question;

  let placed = 0;
  // Each person's refusal, by uid: one tried again in a later round loses its earlier refusal.
  const rejectedByUid = new Map<string, Rejection>();
  const rejectedNow = () => [...rejectedByUid.values()];

  // Each form a seat that has left may get its place back on, read once for
  // the request and outside its transactions, as leaving and Remove read it.
  const forms = new Map<string, Promise<ApplicationForm | null>>();
  const formOf = (roundId: string): Promise<ApplicationForm | null> => {
    const known = forms.get(roundId);
    if (known) return known;
    const loading = loadForm(db, roundId);
    forms.set(roundId, loading);
    return loading;
  };

  // The rounds (see the note at the top): the first takes every placement,
  // and the groups a move made mid-term left in a round have a seat free.
  let pending: Placement[] = placements;
  let freed = new Set<string>();
  for (let i = 0; i < pending.length; i += CHUNK_SIZE) {
    const chunk = pending.slice(i, i + CHUNK_SIZE);
    let outcome: {
      placed: number;
      rejected: Rejection[];
      midTerm: Placement[];
      toPool: { uid: string; fromName: string }[];
      leadOnly: { uid: string; fromName: string }[];
      /** A move together that stopped, with nothing written. */
      stopped: Stopped | null;
      /** What the warnings were worked out from has changed: nothing written, and they are asked again. */
      again?: boolean;
    };
    try {
      // Accumulators live INSIDE the callback (returned, not captured):
      // Firestore retries a contended transaction, and outer accumulators
      // would double-count the retried attempt.
      outcome = await db.runTransaction(async (tx) => {
        const chunkRejected: Rejection[] = [];
        let chunkPlaced = 0;
        // Moves made mid-term, made one by one after this chunk commits.
        const chunkMidTerm: Placement[] = [];
        // Told seats whose group has met, refused the pool: worded after the commit.
        const chunkToPool: { uid: string; fromName: string }[] = [];
        // Moves made mid-term by somebody who does not make one: refused, worded after the commit.
        const chunkLeadOnly: { uid: string; fromName: string }[] = [];

        // ── Reads first, ALL of them ──────────────────────────────────────
        // Firestore transactions forbid reads after the first write, so the
        // whole chunk's inputs are gathered up front: enrolments and
        // applications for every uid, plus every distinct TARGET group. The
        // SOURCE groups (where movers currently sit) are only discoverable
        // from the enrolments just read, so they are a second read phase —
        // still strictly before any write.
        const enrolmentRefs = chunk.map((p) =>
          db.collection("courseEnrolments").doc(courseEnrolmentId(runId, p.uid)),
        );
        const applicationRefs = chunk.map((p) =>
          db.collection("courseApplications").doc(courseApplicationId(runId, p.uid)),
        );
        const targetGroupIds = [
          ...new Set(chunk.flatMap((p) => (p.groupId ? [p.groupId] : []))),
        ];
        const targetGroupRefs = targetGroupIds.map((id) =>
          db.collection("courseGroups").doc(id),
        );

        const [enrolmentSnaps, applicationSnaps, targetGroupSnaps, runGroupsSnap, runNow] =
          await Promise.all([
            tx.getAll(...enrolmentRefs),
            tx.getAll(...applicationRefs),
            targetGroupRefs.length
              ? tx.getAll(...targetGroupRefs)
              : Promise.resolve([]),
            // Who facilitates which of the run's live groups: one equality on
            // one field, read in the transaction so an appointment made while
            // this runs makes it run again.
            tx.get(db.collection("courseGroups").where("runId", "==", runId)),
            // A move together: whether the groups have gone out, read in the
            // transaction so a Publish while it runs makes it run again.
            together ? tx.get(db.collection("courseRuns").doc(runId)) : Promise.resolve(null),
          ]);
        const facilitatedBy = new Map<string, string[]>();
        // The run's groups, archived ones included: whether a move is made mid-term.
        const runGroups: CourseGroupDoc[] = [];
        for (const doc of runGroupsSnap.docs) {
          const group = normalizeCourseGroup(doc.id, doc.data() ?? {});
          if (group.runId === runId) runGroups.push(group);
          if (group.runId !== runId || group.archived) continue;
          for (const uid of group.facilitatorUids) {
            facilitatedBy.set(uid, [...(facilitatedBy.get(uid) ?? []), group.id]);
          }
        }

        const enrolmentByUid = new Map(
          chunk.map((p, idx) => [p.uid, enrolmentSnaps[idx]] as const),
        );
        const applicationByUid = new Map(
          chunk.map((p, idx) => [p.uid, applicationSnaps[idx]] as const),
        );
        const groupById = new Map(
          targetGroupIds.map((id, idx) => [id, targetGroupSnaps[idx]] as const),
        );

        // Second read phase: source groups not already fetched as targets.
        const sourceGroupIds = new Set<string>();
        for (const snap of enrolmentSnaps) {
          if (!snap.exists) continue;
          const gid = (snap.data() ?? {}).groupId;
          if (typeof gid === "string" && gid && !groupById.has(gid)) {
            sourceGroupIds.add(gid);
          }
        }
        if (sourceGroupIds.size > 0) {
          const refs = [...sourceGroupIds].map((id) =>
            db.collection("courseGroups").doc(id),
          );
          const snaps = await tx.getAll(...refs);
          [...sourceGroupIds].forEach((id, idx) => groupById.set(id, snaps[idx]));
        }

        // The warnings asked again just before (see the note at the top) were
        // worked out from the group and the seat this transaction has just
        // read: changed since, nothing is written and they are asked again.
        const checked = warned.checked;
        if (checked) {
          const groupSnap = groupById.get(checked.groupId);
          const seatSnap = enrolmentByUid.get(chunk[0]?.uid ?? "");
          const group = groupSnap?.exists ? normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {}) : null;
          const seat = seatSnap?.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
          if (!stillAsChecked(checked, group, seat)) {
            return { placed: 0, rejected: [], midTerm: [], toPool: [], leadOnly: [], stopped: null, again: true };
          }
        }

        // Each person's row on the run's list, when it is one this caller may
        // place: accepted, and served to them. Only ACCEPTED applicants may be
        // placed, so allocation follows admissions and never sidesteps it. (Direct
        // enrolment without an application is a different, future path.) A row
        // the application form put here is placed by an admin or by the lead of
        // the programme whose hand-over wrote it, and anybody else is told what
        // they would be told about a uid with no accepted row.
        const servedRowByUid = new Map<string, CourseApplicationDoc>();
        for (const { uid } of chunk) {
          const appSnap = applicationByUid.get(uid);
          const application = appSnap?.exists
            ? normalizeCourseApplication(appSnap.id, appSnap.data() ?? {})
            : null;
          if (application && application.status === "accepted" && rowIsServedTo(application, staffing)) {
            servedRowByUid.set(uid, application);
          }
        }

        // Third read phase, still before any write: the place on the form each
        // seat that has left gets back when it is put back (see the note at the
        // top), for a served row the form wrote. Null where there is none to give.
        const placeToRestoreByUid = new Map<string, PlaceToRestore>();
        // On an intake (no combined form behind the row), the place staff ended on their own application is
        // theirs again: the mark is cleared with the seat (`src/lib/courses/takeOff/placeEnded.ts`).
        const endedPlaceByUid = new Map<string, Awaited<ReturnType<typeof readEndedPlace>>>();
        for (const { uid } of chunk) {
          const row = servedRowByUid.get(uid);
          const seatSnap = enrolmentByUid.get(uid);
          if (!row?.fromForm || !seatSnap?.exists) continue;
          if (!enrolmentHasLeft(normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}).status)) continue;
          const form = await formOf(row.fromForm.roundId);
          const place = form ? await readPlaceToRestore(tx, db, form, uid, row.fromForm.programmeId) : null;
          if (place) placeToRestoreByUid.set(uid, place);
          if (!form) endedPlaceByUid.set(uid, await readEndedPlace(tx, db, { termId: row.fromForm.roundId, intakeId: row.fromForm.programmeId }, uid));
        }
        const restoring: PlaceToRestore[] = [];

        // Fourth read phase, still before any write: whether each told place
        // moved out of its group has MET (`readIsMidTerm`: a session of its
        // own started, neither called off nor marked as not held on its
        // register), read in this transaction for every place that may be.
        const midTermByUid = new Map<string, boolean>();
        for (const { uid, groupId } of chunk) {
          const seatSnap = enrolmentByUid.get(uid);
          if (!servedRowByUid.has(uid) || !seatSnap?.exists) continue;
          const seat = normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {});
          if (!mayBeMidTerm(seat) || seat.groupId === groupId) continue;
          midTermByUid.set(uid, await readIsMidTerm((refs) => tx.getAll(...refs), db, run, seat, runGroups, now));
        }

        // Fifth read phase, still before any write: who the intake whose form
        // wrote each row placed into a group holds back (see the note at the
        // top). Somebody held back and placed here comes off that list in
        // this transaction, with their seat.
        const settingsIdOf = (uid: string): string | null => {
          const from = servedRowByUid.get(uid)?.fromForm;
          return from && isId(from.roundId) && isIdPart(from.programmeId) ? intakeSettingsId(from.roundId, from.programmeId) : null;
        };
        const settingsIds = [...new Set(chunk.flatMap(({ uid, groupId }) => (groupId && settingsIdOf(uid) ? [settingsIdOf(uid) as string] : [])))];
        const settingsSnaps = settingsIds.length > 0 ? await tx.getAll(...settingsIds.map((id) => db.collection(INTAKE_SETTINGS_COLLECTION).doc(id))) : [];
        const heldIn = new Map(settingsIds.map((id, at) => [id, heldBackOf(settingsSnaps[at]?.exists ? (settingsSnaps[at].data() ?? {}).heldBack : undefined)] as const));
        // Sixth read phase, still before any write: an ask for a different group open now for a told seat this chunk
        // moves to another group (only a seat asked to accept its group can have one, so any other costs no read).
        // A move here decides their group, so it closes the ask in its own write, withdrawn by whoever moved them.
        // And every ask still waiting of somebody who left and is put back here (`waitingAsksIn`): closed in the put
        // back's own write, by whoever put them back, so no ask from before comes back with their next telling.
        const openAskByUid = new Map<string, GroupAskDoc>();
        const waitingAsksByUid = new Map<string, GroupAskDoc[]>();
        for (const { uid, groupId } of chunk) {
          const seatSnap = enrolmentByUid.get(uid);
          if (!servedRowByUid.has(uid) || !seatSnap?.exists) continue;
          const seat = normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {});
          if (seat.role === "learner" && enrolmentHasLeft(seat.status)) {
            const waiting = await waitingAsksIn(tx, db, seat);
            if (waiting.length > 0) waitingAsksByUid.set(uid, waiting);
            continue;
          }
          if (seat.groupId === groupId || seat.role !== "learner") continue;
          const open = await openAskBeforeStaffMove(tx, db, uid, runId, seat);
          if (open) openAskByUid.set(uid, open);
        }
        // Seventh read phase, still before any write: on a run an intake names, a told seat the board's own move
        // places in a group (its own group not met, or it is in no group) starts at the first week whose session
        // there had not started now, when that is later (`weekWhenMovedIn`, see the note at the top). A move made
        // mid-term is the writer's, from a week, and asks nothing here.
        const movedInWeekByUid = new Map<string, number>();
        for (const { uid, groupId } of chunk) {
          const seatSnap = enrolmentByUid.get(uid);
          const targetSnap = groupId ? groupById.get(groupId) : undefined;
          if (!servedRowByUid.has(uid) || !seatSnap?.exists || !targetSnap?.exists || midTermByUid.get(uid) === true) continue;
          const target = normalizeCourseGroup(targetSnap.id, targetSnap.data() ?? {});
          if (target.archived) continue;
          const seat = normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {});
          const week = await weekWhenMovedIn({ readAll: (refs) => tx.getAll(...refs), readQuery: (query) => tx.get(query) }, db, run, seat, target, now, namedByIntake);
          if (week !== null) movedInWeekByUid.set(uid, week);
        }
        const holdsEnding = new Map<string, string[]>();
        const endHold = (uid: string) => {
          const id = settingsIdOf(uid);
          if (id && heldIn.get(id)?.has(uid)) holdsEnding.set(id, [...(holdsEnding.get(id) ?? []), uid]);
        };

        // ── Decide, then write ────────────────────────────────────────────
        // Counter deltas accumulate per group and are written ONCE per group
        // at the end. `memberCount` counts enrolments that are BOTH active
        // AND grouped — the same definition the remove route decrements by —
        // so a move inside this chunk frees its old seat for a later
        // placement in the same array (capacity checks read the running
        // effective count, not the stored one).
        const deltaByGroup = new Map<string, number>();
        const effectiveCount = (groupId: string): number => {
          const snap = groupById.get(groupId);
          const stored = snap?.exists
            ? normalizeCourseGroup(snap.id, snap.data() ?? {}).memberCount
            : 0;
          return stored + (deltaByGroup.get(groupId) ?? 0);
        };
        const bumpDelta = (groupId: string, by: number) => {
          deltaByGroup.set(groupId, (deltaByGroup.get(groupId) ?? 0) + by);
        };
        // A move together writes nothing until every placement is decided
        // (see the note at the top); otherwise each write is made at once, as always.
        const queued: (() => void)[] = [];
        const write = (op: () => void) => {
          if (together) queued.push(op);
          else op();
        };

        for (const placement of chunk) {
          const { uid, groupId } = placement;

          // A row this caller may place, accepted and served to them (read
          // above), or the answer for a uid with no accepted row.
          if (!servedRowByUid.has(uid)) {
            chunkRejected.push({ uid, reason: "not-accepted" });
            continue;
          }

          // Normalised ONCE per placement and reused by every decision below
          // that needs the group — existence, archived, capacity, and the
          // member's own joining week. It used to be normalised twice and the
          // joining week not at all, which is how the run's clock ended up
          // stamped on a member of a group that runs on its own.
          const targetGroupSnap = groupId ? groupById.get(groupId) : undefined;
          const targetGroup =
            targetGroupSnap && targetGroupSnap.exists
              ? normalizeCourseGroup(targetGroupSnap.id, targetGroupSnap.data() ?? {})
              : null;

          if (groupId) {
            if (!targetGroup || targetGroup.runId !== runId) {
              chunkRejected.push({ uid, reason: "group-not-found" });
              continue;
            }
            if (targetGroup.archived) {
              chunkRejected.push({ uid, reason: "group-archived" });
              continue;
            }
          }

          const enrolmentSnap = enrolmentByUid.get(uid);
          const enrolment = enrolmentSnap?.exists
            ? normalizeCourseEnrolment(enrolmentSnap.id, enrolmentSnap.data() ?? {})
            : null;
          const enrolmentRef = db
            .collection("courseEnrolments")
            .doc(courseEnrolmentId(runId, uid));

          // A facilitator who holds a place sits in the group they
          // facilitate: placed there, or nowhere yet, and never in another.
          const facilitates = facilitatedBy.get(uid) ?? [];
          if (groupId && facilitates.length > 0 && !facilitates.includes(groupId)) {
            chunkRejected.push({ uid, reason: "facilitates-another-group" });
            continue;
          }
          // A facilitator's row is the row of somebody nobody has placed yet:
          // taking them out of a group is nothing to do, and putting them in
          // one turns the row into their place (below).
          const facilitatorRow = enrolment !== null && enrolment.role === "facilitator";
          if (facilitatorRow && !groupId) continue;

          // Whether this enrolment currently holds a counted seat.
          const wasCounted =
            enrolment !== null &&
            enrolment.status === "active" &&
            enrolment.groupId !== null;

          // Already exactly where they're being placed — nothing to do. (An
          // inactive enrolment "in" the same group still falls through to be
          // reactivated below, and so does a facilitator's row, which is
          // nobody's place yet.)
          if (
            enrolment &&
            !facilitatorRow &&
            enrolment.groupId === groupId &&
            enrolment.status === "active"
          ) {
            continue;
          }

          // A MOVE MADE MID-TERM keeps the weeks already met (see the note at
          // the top): not written here, but on its own once this chunk has
          // committed, from the week the rule gives. Taking a place out of
          // every group, and every move before the term, are as always.
          if (
            enrolment &&
            !facilitatorRow &&
            groupId !== null &&
            groupId !== enrolment.groupId &&
            midTermByUid.get(uid) === true
          ) {
            if (movesMidTerm) chunkMidTerm.push(placement);
            else chunkLeadOnly.push({ uid, fromName: runGroups.find((group) => group.id === enrolment.groupId)?.name ?? "" });
            continue;
          }
          // NEVER INTO NO GROUP MID-TERM (see the note at the top): refused,
          // and the seat, its record and its group's count stay as they are.
          if (
            enrolment &&
            !facilitatorRow &&
            groupId === null &&
            enrolment.groupId !== null &&
            midTermByUid.get(uid) === true
          ) {
            chunkToPool.push({ uid, fromName: runGroups.find((group) => group.id === enrolment.groupId)?.name ?? "" });
            continue;
          }

          // CAPACITY IS HARD here: the in-transaction effective count (stored
          // memberCount adjusted by this chunk's earlier placements) must stay
          // within capacity. The board surfaces a "group-full" rejection;
          // the programme's lead or an admin raises the group's places on
          // its page (Places, under How the group meets) if the group really
          // should take more; on a run no programme names, an admin raises
          // it on the older group card. NOT ON A RUN AN INTAKE NAMES: there
          // a group's places are never a wall (the placing board warns at
          // the group's size), asked only once a group is at its places.
          if (groupId && targetGroup) {
            // A same-group reactivation adds a seat too, so it is checked the
            // same as any other placement.
            if (
              targetGroup.capacity !== null &&
              effectiveCount(groupId) >= targetGroup.capacity &&
              !(await namedByIntake())
            ) {
              chunkRejected.push({ uid, reason: "group-full" });
              continue;
            }
          }

          if (!enrolment) {
            // Un-placing someone who was never enrolled: nothing to create.
            // (A null placement is only meaningful once an enrolment exists.)
            if (!groupId || !targetGroup) continue;

            // First placement = the enrolment's birth, by the one writer of a
            // first placement (`writeFirstPlacement`): `tx.create` (not set)
            // so a concurrent allocator racing on the same person loses with
            // ALREADY_EXISTS instead of silently overwriting — the doc id is
            // the invariant (see module comment).
            // Its first week: on a run an intake names, the first week whose
            // session in the group had not started (see the note at the top).
            const firstWeek = await firstWeekFor(run, targetGroup, now, namedByIntake);
            write(() => writeFirstPlacement(tx, enrolmentRef, run, uid, targetGroup, {}, firstWeek));
            bumpDelta(groupId, 1);
            endHold(uid);
            chunkPlaced += 1;
            continue;
          }

          // Existing enrolment → MOVE (or un-place, or reactivate): ONE
          // scalar update plus the counter deltas. A "removed" or "withdrawn"
          // enrolment being re-placed flips back to "active" here — the row
          // is the person's whole history on this run (the deterministic id
          // means there can never be a second row), so re-admission is a
          // status flip, not a new doc. Its old seat was already released
          // when it left "active", so only the +1 side applies.
          // An intake's place that staff ended, given back: a second place this term is an admin's alone (see the note at the top).
          const ended = !facilitatorRow && enrolmentHasLeft(enrolment.status) ? endedPlaceByUid.get(uid) : null;
          if (ended?.secondPlace && !staffing.isAdmin) {
            chunkRejected.push({ uid, reason: "second-place", words: SECOND_PLACE_ADMIN_ONLY });
            continue;
          }
          const patch: Record<string, unknown> = {
            groupId,
            status: "active",
            updatedAt: FieldValue.serverTimestamp(),
          };
          if (facilitatorRow && targetGroup) {
            // THEIR FIRST PLACE, on the row they already have: a learner's,
            // from their row on the run's list, on THEIR group's clock, as a
            // first placement writes it. A retired facilitator's row
            // ("removed") is no leaver, so nothing of leaving is touched.
            patch.role = "learner";
            patch.applicationId = courseApplicationId(runId, uid);
            patch.joinedWeekNumber = await firstWeekFor(run, targetGroup, now, namedByIntake);
          }
          // Told about a group by Publish, and still on the run: a learner's
          // seat (a facilitator's row is nobody's place yet), not one that
          // left, which the branch below puts back afresh.
          const told =
            enrolment.role === "learner" && !enrolmentHasLeft(enrolment.status) && placementIsTold(enrolment);
          // Somebody asked to accept their group who never did keeps the day they were asked by, through a move or a put
          // back here, as taking them off keeps it: until they accept or the next Publish asks again, it keeps them
          // unnamed to the group's facilitators and members (`placementIsNamedTo`). With no told stamp nothing asks it.
          const keepsAskedDay = enrolment.groupReplyBy !== undefined && enrolment.groupAcceptedAt === undefined;
          if (enrolment.groupId !== groupId) {
            // A move here is for every week: the record of which group they
            // were in from which week (`groupsByWeek`, written only by a move
            // from a week) goes, so it can never disagree with the group, and
            // they read the group they are in now for every week, as every
            // move here always has.
            patch.groupsByWeek = FieldValue.delete();
            // A one-week visit stands across a move here, but one to the
            // group they now belong to would be no visit at all, and goes.
            if (enrolment.visits) {
              const kept = groupId ? visitsAfterGroupChange(enrolment, { groupId }) : null;
              patch.visits = kept ?? FieldValue.delete();
            }
            if (told) {
              // An open ask for a different group is over: this move decides their group (read above).
              const openAsk = openAskByUid.get(uid);
              if (openAsk) write(() => closeOwnAsk(tx, db, openAsk, actor.uid, now));
              // THEY STAY TOLD (see the note at the top). A seat told before
              // the group it was told about was kept was told about the group
              // it leaves: written now, in the move's own write, so the next
              // Publish knows what changed and a move back owes nothing.
              if (enrolment.toldGroupId === null && enrolment.groupId !== null) {
                patch.toldGroupId = enrolment.groupId;
              }
              // From the first week whose session in the new group had not started, when that is later (read above).
              const movedInWeek = movedInWeekByUid.get(uid);
              if (movedInWeek !== undefined) patch.joinedWeekNumber = movedInWeek;
            } else {
              // Nobody has told them, so there is no stamp to keep, and the
              // next Publish tells them their group. An answer about a group
              // they were never told goes with it.
              patch.allocatedEmailAt = FieldValue.delete();
              patch.toldGroupId = FieldValue.delete();
              patch.timeAnswer = FieldValue.delete();
              // And any day to answer their group by (but the day kept above), and any answer to it, with the stamp they stood on.
              if (!keepsAskedDay) patch.groupReplyBy = FieldValue.delete();
              patch.groupAcceptedAt = FieldValue.delete();
              patch.groupAcceptedGroupId = FieldValue.delete();
            }
          }
          if (!facilitatorRow && enrolmentHasLeft(enrolment.status)) {
            // SOMEBODY WHO LEFT, PUT BACK. Leaving keeps the group and
            // Publish's stamp (they were told about it, and it shows them
            // the page that says they left), so a re-placement in that same
            // group would otherwise read as told at once. Coming back earns
            // a fresh placement email from the next Publish, as it always
            // has, and the day they left and why go with the leaving: on an
            // active row they would read as current to every later reader.
            patch.allocatedEmailAt = FieldValue.delete();
            patch.toldGroupId = FieldValue.delete();
            // A fresh placement is asked afresh whether its time works.
            patch.timeAnswer = FieldValue.delete();
            // And afresh, if at all, to accept its group: any day and answer from before go, but the day kept above.
            if (!keepsAskedDay) patch.groupReplyBy = FieldValue.delete();
            patch.groupAcceptedAt = FieldValue.delete();
            patch.groupAcceptedGroupId = FieldValue.delete();
            patch.droppedOutAt = null;
            patch.dropOutReason = null;
            // Any ask of theirs for a different group still waiting from before they left is over (read above).
            for (const ask of waitingAsksByUid.get(uid) ?? []) write(() => closeOwnAsk(tx, db, ask, actor.uid, now));
            // Who recorded the leaving on an intake's course goes with it.
            patch.leaveRecordedByUid = FieldValue.delete();
            // THEIR PLACE ON THE FORM IS THEIRS AGAIN (`restorePlaces`, after
            // this loop), so the form says they hold it and the seat keeps no
            // record that it was put back: a later "I can’t make it" then
            // reads as it does for anybody placed. Where the form has no place
            // to give them, the seat records when they were put back instead,
            // a deliberate act on a card that says they left, so their card
            // stops saying they gave their place back and the next Publish
            // tells them (`putBackAt` on the enrolment's type says who reads it).
            const place = placeToRestoreByUid.get(uid);
            if (place) {
              restoring.push(place);
              patch.putBackAt = FieldValue.delete();
            } else {
              patch.putBackAt = FieldValue.serverTimestamp();
            }
          }
          write(() => tx.update(enrolmentRef, patch));
          if (ended) write(() => clearEndedPlace(tx, ended, actor.uid));
          if (wasCounted && enrolment.groupId) bumpDelta(enrolment.groupId, -1);
          if (groupId) bumpDelta(groupId, 1);
          if (groupId) endHold(uid);
          chunkPlaced += 1;
        }

        /**
         * Why a move together cannot be made, or null when every placement
         * can: in the request's order, the first refusal of any kind.
         */
        const stoppedTogether = (): Stopped | null => {
          if (runNow && (!runNow.exists || runNow.data()?.allocationPublishedAt)) {
            return { uid: null, reason: "published", groupId: null };
          }
          const refusedUids = new Set([
            ...chunkRejected.map((refusal) => refusal.uid),
            ...chunkMidTerm.map((move) => move.uid),
            ...chunkToPool.map((move) => move.uid),
            ...chunkLeadOnly.map((move) => move.uid),
          ]);
          const first = chunk.find((placement) => refusedUids.has(placement.uid));
          if (!first) return null;
          const refusal = chunkRejected.find((each) => each.uid === first.uid);
          if (!refusal) return { uid: first.uid, reason: "changed", groupId: first.groupId };
          if (refusal.reason !== "group-full" || !first.groupId) {
            return { uid: first.uid, reason: refusal.reason, groupId: first.groupId };
          }
          // The room the group had before this request, and how many of it
          // wanted a seat there: only people this caller may place (a row
          // accepted and served to them), each counted the same wherever they
          // sit. Anybody else is not counted, exactly as a uid with no
          // accepted row is not.
          const snap = groupById.get(first.groupId);
          const group = snap?.exists ? normalizeCourseGroup(snap.id, snap.data() ?? {}) : null;
          const room = Math.max(0, (group?.capacity ?? 0) - (group?.memberCount ?? 0));
          const wanting = chunk.filter((placement) => {
            if (placement.groupId !== first.groupId) return false;
            if (!servedRowByUid.has(placement.uid)) return false;
            const seatSnap = enrolmentByUid.get(placement.uid);
            const seat = seatSnap?.exists ? normalizeCourseEnrolment(seatSnap.id, seatSnap.data() ?? {}) : null;
            return !(seat && seat.role === "learner" && seat.status === "active" && seat.groupId === placement.groupId);
          }).length;
          return { uid: first.uid, reason: "group-full", groupId: first.groupId, room, wanting };
        };

        // A MOVE TOGETHER, OR NOBODY: the first placement that could not be
        // made stops the lot, and nothing queued is written. The groups having
        // gone out stops it before anybody.
        if (together) {
          const stopped = stoppedTogether();
          if (stopped) {
            return { placed: 0, rejected: [], midTerm: [], toPool: [], leadOnly: [], stopped };
          }
          for (const op of queued) op();
        }

        // All deltas land once per group per transaction.
        for (const [groupId, delta] of deltaByGroup) {
          if (delta === 0) continue;
          tx.update(db.collection("courseGroups").doc(groupId), {
            memberCount: FieldValue.increment(delta),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        // And each hold on somebody placed into a group ends, in the same
        // transaction as their seat (see the note at the top).
        for (const [id, uids] of holdsEnding) {
          tx.update(db.collection(INTAKE_SETTINGS_COLLECTION).doc(id), {
            ...Object.fromEntries(uids.map((uid) => [`heldBack.${uid}`, FieldValue.delete()])),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        // And each place on the form a seat put back gets again, with its
        // form's counters, in the same transaction as the seat.
        if (restoring.length > 0) restorePlaces(tx, restoring);

        return { placed: chunkPlaced, rejected: chunkRejected, midTerm: chunkMidTerm, toPool: chunkToPool, leadOnly: chunkLeadOnly, stopped: null };
      });
    } catch (err) {
      // Chunks are independent transactions, so earlier chunks are already
      // committed — say so honestly rather than pretending nothing happened.
      console.error("[courses allocate] transaction failed", runId, err);
      return NextResponse.json(
        {
          error:
            placed > 0
              ? `Some placements failed to save — ${placed} were applied before the error. Reload the board to see the current state.`
              : "Couldn't save those placements.",
          placed,
          rejected: rejectedNow(),
        },
        { status: 500 },
      );
    }
    // What the warnings were worked out from changed: nothing was written; ask again, then this chunk again.
    if (outcome.again) {
      const asked = await askAgain();
      if (asked) return asked;
      i -= CHUNK_SIZE;
      continue;
    }
    // A move together is one transaction: everybody, or nobody and who stopped it.
    if (together) {
      if (outcome.stopped) {
        return NextResponse.json(
          {
            error:
              outcome.stopped.reason === "published"
                ? "Nobody was moved: the groups have gone out since the board was loaded."
                : "Nobody was moved: one of them can’t be moved there.",
            stopped: outcome.stopped,
          },
          { status: 409 },
        );
      }
      return NextResponse.json({ ok: true, placed: outcome.placed, rejected: [] });
    }
    placed += outcome.placed;
    for (const refusal of outcome.rejected) rejectedByUid.set(refusal.uid, refusal);
    for (const { uid, fromName } of outcome.toPool) rejectedByUid.set(uid, { uid, ...(await midTermToPoolRefusal(db, uid, fromName)) });
    for (const { uid, fromName } of outcome.leadOnly) rejectedByUid.set(uid, { uid, ...(await midTermLeadOnlyRefusal(db, uid, fromName)) });
    // Each move made mid-term on its own: one person's refusal never loses another's move.
    // On an intake's run a group's places are no wall, and the warnings' group and seat are read again in the move's own transaction.
    let askedAgain = false;
    for (const move of outcome.midTerm) {
      if (!move.groupId) continue;
      try {
        const checked = warned.checked;
        const saved = await saveBoardMove(db, {
          run,
          uid: move.uid,
          toGroupId: move.groupId,
          fromWeek: move.fromWeek ?? null,
          actor,
          now,
          placesNoWall: await namedByIntake(),
          stillAsChecked: checked ? (to, seat) => stillAsChecked(checked, to, seat) : undefined,
        });
        if (saved.ok) {
          placed += 1;
          freed.add(saved.leftGroupId);
        } else if (saved.refusal.reason === CHANGED_SINCE_CHECKED) {
          askedAgain = true;
        } else {
          rejectedByUid.set(move.uid, { uid: move.uid, ...saved.refusal });
        }
      } catch (err) {
        console.error("[courses allocate] move made mid-term failed", runId, err);
        rejectedByUid.set(move.uid, { uid: move.uid, reason: "failed" });
      }
    }
    // A press with a list is one placement, so nothing has been written: ask again, then this chunk again.
    if (askedAgain) {
      const asked = await askAgain();
      if (asked) return asked;
      i -= CHUNK_SIZE;
      continue;
    }
    // The round's last chunk: the next round tries again EVERY placement of
    // the press still refused because its group was full, from this round or
    // an earlier one, into a group a move made mid-term left in this round.
    // None when no such move was made in this round, and the press is over.
    // So it always ends: a round follows only one in which a move made
    // mid-term was written, and nobody's move is written twice (once written
    // they sit where they were sent, and are refused no more), so there are
    // at most as many rounds as such moves, plus one.
    if (i + CHUNK_SIZE >= pending.length) {
      const again = placements.filter((each) => each.groupId !== null && freed.has(each.groupId) && rejectedByUid.get(each.uid)?.reason === "group-full");
      for (const each of again) rejectedByUid.delete(each.uid);
      pending = again;
      freed = new Set<string>();
      i = -CHUNK_SIZE; // the loop's step makes it 0: the next round's first chunk
    }
  }

  return NextResponse.json({ ok: true, placed, rejected: rejectedNow() });
}
