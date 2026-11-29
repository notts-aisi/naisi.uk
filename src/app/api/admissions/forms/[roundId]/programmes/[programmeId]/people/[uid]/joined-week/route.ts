import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { canRunTerm } from "@/lib/applications/access";
import { loadProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { isId } from "@/lib/applications/normalise";
import { JOINED_WEEK_WORDS, parseJoinedWeek, setJoinedWeek } from "@/lib/courses/joinedWeek";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * "IN THE GROUP SINCE WEEK N", for one person, from their page under the
 * programme (`.../programmes/[programmeId]/people/[uid]/joined-week`).
 *
 *   POST { weekNumber, reason }
 *
 * Writes the seat's `joinedWeekNumber` (the register's roster floor) and one
 * row of the group's History, in one transaction
 * (`src/lib/courses/joinedWeek.ts`). Nobody is emailed.
 *
 * Only an admin: a view-as session is refused first, then anybody signed out,
 * then anybody but an admin, before the body is read. The body is checked
 * before the form is. Refused for a seat that is not active in a group of
 * the programme's run, and for a week the group's clock has not reached.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string; uid: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canRunTerm(user)) return NextResponse.json({ error: JOINED_WEEK_WORDS.onlyAdmins }, { status: 403 });

  const { roundId, programmeId, uid } = await ctx.params;
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = null;
  }
  const parsed = parseJoinedWeek(raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (!isId(roundId) || !isId(programmeId)) return NextResponse.json({ error: JOINED_WEEK_WORDS.noProgramme }, { status: 404 });
  if (!uid || !isAddressableId(uid)) return NextResponse.json({ error: JOINED_WEEK_WORDS.noSeat }, { status: 404 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const outcome = await loadProgrammeRun(db, user, roundId, programmeId);
  if (outcome.status !== "ok") return NextResponse.json({ error: JOINED_WEEK_WORDS.noProgramme }, { status: 404 });
  const { view } = outcome;
  if (!view.run) {
    return NextResponse.json({ error: view.blank === "run-gone" ? JOINED_WEEK_WORDS.runGone : JOINED_WEEK_WORDS.noRun }, { status: 409 });
  }

  const result = await setJoinedWeek(db, {
    runId: view.run.id,
    uid,
    weekNumber: parsed.value.weekNumber,
    reason: parsed.value.reason,
    actor: user,
    now: new Date(),
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
