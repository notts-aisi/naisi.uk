import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { isId } from "@/lib/applications/normalise";
import { holdsPlaceOnIntake, termIsPerCourse } from "@/lib/applications/people/hubLoad";
import { parseMoveBody } from "@/lib/courses/staffMove/parse";
import { planMove, previewOf, readMoveFacts } from "@/lib/courses/staffMove/plan";
import type { MovePreviewView } from "@/lib/courses/staffMove/view";
import { saveMove } from "@/lib/courses/staffMove/save";
import { boardSizesOf } from "@/lib/courses/staffMove/size";
import { MOVE_REFUSAL } from "@/lib/courses/staffMove/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * MOVING ONE PERSON TO ANOTHER GROUP FOR GOOD, MID-TERM, from their page
 * under the programme (`.../programmes/[programmeId]/people/[uid]/move`).
 *
 *   POST { toGroupId, preview: true }                                    what it would do
 *   POST { toGroupId, weekNumber, emailCount, reason?, warningsSeen? }   the press
 *
 * WHO MAY is the programme's lead or an admin, decided from the term once a
 * valid body has arrived and before the run is read (`loadHubProgrammeRun`,
 * the gate of the programme's Groups and People tabs). A reviewer of the
 * programme is told it is not theirs; anybody with no role on it is told the
 * programme is not there. A view-as session is turned away first. A lead who
 * facilitates one of the two groups may still move people.
 *
 * ON AN INTAKE OF A PER-COURSE TERM the person must also hold a place on it,
 * by the list of everybody on the course (`holdsPlaceOnIntake`), before their
 * seat is read; anybody else is told they hold no place on the course (a 404),
 * whatever their seat says. A course the caller has no role on is not in the
 * term, in a per-course term's words. Everything after is the run's, as for a
 * programme.
 *
 * WHAT IS REFUSED, one sentence each and nothing written
 * (`src/lib/courses/staffMove/plan.ts`): not an active learner's place in a
 * group on the run; a place not told its group yet (that is Arrange's move,
 * told at Publish); somebody who facilitates a group of the run; a group that
 * is missing, of another run, archived, theirs already, or full (hard, as
 * the allocation board is; never on a run an intake names, see below); a
 * run with one group (an incubator included), a run that is over or being
 * destroyed; and the week rule's three refusals
 * (`src/lib/courses/staffMove/week.ts`): the new group has met that week
 * already, the old group has no session left, the new group has no session
 * for that week. And a move past its limits (`src/lib/courses/staffMove/limits.ts`:
 * four moves of one person on the run in a day, forty by one presser), 429 in the
 * preview and the press alike, claimed in the move's own transaction.
 *
 * THE WEEK IS THE SERVER'S. The preview answers it and the lines the page
 * draws; the press sends back the week and the count of emails it was shown,
 * and the save works both out again inside its transaction: 409 with the new
 * facts when either differs. On save the person, the new group's
 * facilitators and the old group's are emailed after the move commits; a
 * failed send never fails the move, and the answer says what went.
 *
 * ON A RUN AN INTAKE OF A PER-COURSE TERM NAMES a group's places are no wall,
 * as on its placing board (`src/lib/courses/staffMove/size.ts`): a group at
 * or over its size is never refused. The preview carries the board's own
 * sentence for it (`sizeWarning`), and a press that does not name it
 * (`warningsSeen: ["size"]`) when it applies, worked out again from what is
 * stored then, writes nothing and is answered 409 `{ error, warnings }`,
 * the sentence being the question; the same press naming it goes through.
 * The page counts each group there as the board does, so the count beside
 * the sentence is the board's. `warningsSeen` is a field only a term of
 * separate courses takes: under any other term's address a body naming it
 * is refused (400) before anything else is asked, as every field this route
 * does not know is.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string; uid: string }> };

/** What a move would do, as the page draws it. Never an address. */
export type MovePreviewAnswer = { ok: true; preview: MovePreviewView };

export type MoveSavedAnswer = {
  ok: true;
  toGroupId: string;
  fromGroupId: string;
  weekNumber: number;
  message: string;
  emails: { sent: number; suppressed: number; failed: number };
};

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { roundId, programmeId, uid } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = null;
  }
  // The placing board's warnings are said back under a per-course term alone: under any other, a body naming
  // them is refused whole, first, as a body with any field this route does not know always was.
  if (raw && typeof raw === "object" && !Array.isArray(raw) && Object.hasOwn(raw, "warningsSeen")) {
    const termDb = getAdminDb();
    if (!termDb || !(await termIsPerCourse(termDb, roundId))) return NextResponse.json({ error: MOVE_REFUSAL.body }, { status: 400 });
  }
  const parsed = parseMoveBody(raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (!isId(roundId) || !isId(programmeId)) return NextResponse.json({ error: MOVE_REFUSAL.noProgramme }, { status: 404 });
  if (!uid || !isAddressableId(uid)) return NextResponse.json({ error: MOVE_REFUSAL.noPlace }, { status: 404 });
  if (!isAddressableId(parsed.value.toGroupId)) return NextResponse.json({ error: MOVE_REFUSAL.noGroup }, { status: 404 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const outcome = await loadHubProgrammeRun(db, user, roundId, programmeId);
  if (outcome.status === "none") {
    // The same refusal for every kind of term, in its own words: a per-course term's courses are on no form.
    const words = (await termIsPerCourse(db, roundId)) ? MOVE_REFUSAL.noCourse : MOVE_REFUSAL.noProgramme;
    return NextResponse.json({ error: words }, { status: 404 });
  }
  if (outcome.status === "not-yours") return NextResponse.json({ error: MOVE_REFUSAL.notYours }, { status: 403 });
  const { view } = outcome;
  if (!view.run) {
    return NextResponse.json({ error: view.blank === "run-gone" ? MOVE_REFUSAL.runGone : MOVE_REFUSAL.noRun }, { status: 409 });
  }
  const runId = view.run.id;
  // On an intake, only somebody holding a place on it, by the list of everybody on the course.
  if (isPerCourseReading(outcome.form) && !(await holdsPlaceOnIntake(db, user, outcome.form, view.programmeId, uid))) {
    return NextResponse.json({ error: MOVE_REFUSAL.notOnCourse }, { status: 404 });
  }
  const now = new Date();

  if (parsed.value.preview) {
    const read = await readMoveFacts(db, runId, uid);
    if (!read.ok) return NextResponse.json({ error: read.error }, { status: read.status });
    // On a run an intake names, each group as the placing board counts it, with its sentence at or over its size.
    const sizes = await boardSizesOf(db, user, read.facts, now);
    const planned = await planMove(db, read.facts, parsed.value.toGroupId, user.uid, now, sizes);
    if (!planned.ok) return NextResponse.json({ error: planned.error }, { status: planned.status });
    const answer: MovePreviewAnswer = { ok: true, preview: previewOf(planned.plan, sizes.get(parsed.value.toGroupId)?.sentence ?? null) };
    return NextResponse.json(answer);
  }

  const saved = await saveMove(db, {
    runId,
    uid,
    toGroupId: parsed.value.toGroupId,
    weekNumber: parsed.value.weekNumber,
    emailCount: parsed.value.emailCount,
    reason: parsed.value.reason,
    actor: user,
    now,
    warningsSeen: parsed.value.warningsSeen,
  });
  if (!saved.ok) {
    const body: Record<string, unknown> = { error: saved.error };
    if ("weekNumber" in saved) {
      body.weekNumber = saved.weekNumber;
      body.emails = saved.emails;
    }
    // The placing board's warning, asked: the same press naming it goes through.
    if ("warnings" in saved) body.warnings = saved.warnings;
    return NextResponse.json(body, { status: saved.status });
  }
  const answer: MoveSavedAnswer = {
    ok: true,
    toGroupId: saved.toGroupId,
    fromGroupId: saved.fromGroupId,
    weekNumber: saved.weekNumber,
    message: saved.message,
    emails: { sent: saved.emails.sent, suppressed: saved.emails.suppressed, failed: saved.emails.failed },
  };
  return NextResponse.json(answer);
}
