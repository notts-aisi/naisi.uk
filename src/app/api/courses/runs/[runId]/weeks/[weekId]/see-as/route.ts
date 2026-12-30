import { NextResponse } from "next/server";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { seeTypedWeek, readSeeTypedBody, typedWeekOf } from "@/lib/courses/seeItAs/typed";
import { loadEditWeek, weekEditGate } from "@/lib/courses/weekEdit/gate";
import { SEE_TYPED_REFUSAL } from "@/lib/courses/weekEditor/words/seeItAs";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * "SEE IT AS" ON A WEEK AS TYPED, FOR THE WEEK EDITOR.
 *
 *   POST ...  { role, groupId, title, blocks }: the reader ("participant",
 *             "facilitator", "co-facilitator", "no-group"), the group to read
 *             as (or none: the first to start), and the week as the editor's
 *             page holds it, saved or not.
 *
 * READS AND ANSWERS, AND WRITES NOTHING: no week, no history, no lock, no
 * record of the asking. The answer is what the "See it as" week page draws
 * for that reader and group, with the week as typed in the place of the week
 * as stored (`src/lib/courses/seeItAs/typed.ts`): the choices of group, the
 * staff lines, whether the reader can open the week and whether anybody
 * taking part can yet, the week as typed, the payload the member's week page
 * is drawn from for a reader who is nobody, the course's Start here and
 * Glossary, its routes and the sealed predictions card. Nothing of any
 * person's is read: no seat, no answer, no tick, no register.
 *
 * WHO: an admin, or the lead of the programme or intake that names the run
 * while they stand (`weekEditGate`, the gate of every route the editor
 * calls), after a view-as session and a missing session are refused, decided
 * before the body or anything of the run is read. ON WHAT: only a course an
 * intake of a per-course term names (`intakeNamingRun`, which the editor's
 * page asks before it opens), also before the body is read: a course of the
 * older combined form is refused, as its editor's page forwards elsewhere.
 *
 * THE BODY is read as the Save reads a week (`readSeeTypedBody`,
 * `typedWeekOf`): under the Save's size limit, its title by the Save's check,
 * its blocks by the Save's own reader, so a week the Save would refuse for
 * what it holds is refused here in the same sentence (400).
 */

type Params = { params: Promise<{ runId: string; weekId: string }> };

export async function POST(req: Request, ctx: Params) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const { runId, weekId } = await ctx.params;
  const gated = await weekEditGate(db, actor, { runId, weekId });
  if (!gated.ok) return NextResponse.json({ error: gated.error }, { status: gated.status });
  // Only on a course an intake names, as the editor's page asks (`openWeekEditor`), which opens nowhere else: refused
  // in the gate's own word, since no other route the editor calls refuses such a run in words of its own.
  if (!(await intakeNamingRun(db, runId))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  // The body, before anything of the run is read.
  let text: string;
  try {
    text = await req.text();
  } catch {
    return NextResponse.json({ error: SEE_TYPED_REFUSAL.body }, { status: 400 });
  }
  const read = readSeeTypedBody(text);
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 });

  // The run and the week, then the week as typed, read as the Save reads it.
  const loaded = await loadEditWeek(db, runId, weekId);
  if ("status" in loaded) return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  const typed = await typedWeekOf(db, loaded, read.body);
  if (!typed.ok) return NextResponse.json({ error: typed.error }, { status: 400 });

  const answer = await seeTypedWeek(db, { loaded, typed: typed.week, role: read.body.role, askedGroup: read.body.groupId });
  if (!answer) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  return NextResponse.json(answer);
}
