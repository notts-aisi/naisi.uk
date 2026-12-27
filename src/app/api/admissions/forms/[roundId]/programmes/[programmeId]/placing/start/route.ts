import { NextResponse } from "next/server";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { isId } from "@/lib/applications/normalise";
import { parseStartGroup, startGroup, type GroupStarted } from "@/lib/courses/groupTimes/start";
import { startDoorsFor } from "@/lib/courses/groupTimes/startDoors";
import { REFUSAL } from "@/lib/courses/groupTimes/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * "START THE GROUP" on an intake's placing board: one press makes a group at
 * a day, time and campus, with its room, sets its facilitator, and puts the
 * people ticked in it (`startGroup` in `src/lib/courses/groupTimes/start.ts`):
 *
 *   POST { name, weekday, start, minutes, places, campus, room, facilitatorUid, place }
 *
 * WHO MAY is the intake's lead or an admin, decided from the term once a valid
 * body has arrived and before the run is read (`loadHubProgrammeRun`, the gate
 * of the Groups tab and of "Add a group"). A reviewer is refused; anybody with
 * no role on it, and a combined form's programme, is told the programme is
 * not there. A view-as session is turned away first. The facilitator and the
 * people go through their own routes with this request's session, so each
 * asks its own gate again.
 *
 * A refusal of the group itself (`addGroup`'s: a name taken, as many groups as
 * a run holds, a length no new group may last, places a group may not have)
 * makes nothing. Once the group is made it stays made: the answer says what
 * was done of the rest and what was not, field by field. NOBODY IS EMAILED.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

export type GroupStartedAnswer = GroupStarted;

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { roundId, programmeId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = null;
  }
  const parsed = parseStartGroup(raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (!isId(roundId) || !isId(programmeId)) {
    return NextResponse.json({ error: REFUSAL.noProgramme }, { status: 404 });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const outcome = await loadHubProgrammeRun(db, user, roundId, programmeId);
  if (outcome.status === "none") return NextResponse.json({ error: REFUSAL.noProgramme }, { status: 404 });
  if (outcome.status === "not-yours") return NextResponse.json({ error: REFUSAL.notYoursAdd }, { status: 403 });
  // The placing board is an intake's: a combined form's programme adds groups from its Times view.
  if (!isPerCourseReading(outcome.form)) return NextResponse.json({ error: REFUSAL.noProgramme }, { status: 404 });
  const { view } = outcome;
  if (!view.run) {
    return NextResponse.json({ error: view.blank === "run-gone" ? REFUSAL.runGone : REFUSAL.noRun }, { status: 409 });
  }

  const result = await startGroup(db, view.run.id, parsed.value, startDoorsFor(req));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  const answer: GroupStartedAnswer = {
    ok: true,
    groupId: result.groupId,
    groupName: result.groupName,
    meets: result.meets,
    message: result.message,
    facilitator: result.facilitator ? { uid: result.facilitator.uid, set: result.facilitator.set, error: result.facilitator.error } : null,
    placing: result.placing
      ? {
          placed: [...result.placing.placed],
          refused: result.placing.refused.map((each) => (each.words ? { uid: each.uid, reason: each.reason, words: each.words } : { uid: each.uid, reason: each.reason })),
          error: result.placing.error,
        }
      : null,
  };
  return NextResponse.json(answer);
}
