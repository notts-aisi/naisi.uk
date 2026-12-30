import { NextResponse } from "next/server";
import { fillFromSource, readStartFrom, readStartFromBody, startFromGate, whatWouldHappen } from "@/lib/courses/weekEdit/startFrom";
import { START_FROM_REFUSAL } from "@/lib/courses/weeksTab/startFromWords";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * "START FROM ANOTHER TERM" ON AN INTAKE'S WEEKS TAB: the empty weeks of the
 * run filled from an earlier term of the same course, or from a saved set of
 * it. What it fills, keeps and leaves is `src/lib/courses/weekEdit/startFrom.ts`.
 *
 *   POST ...  { source? }: what would happen, and nothing written: the
 *             course's other terms with weeks and its saved sets; for the
 *             source chosen (`{ kind: "term" | "saved", id }`), or the first
 *             offered when none is, which weeks of this run's plan are empty
 *             and will be filled, which have something in them and stay as
 *             they are, which source weeks are not copied (written the older
 *             way; past this run's weeks), which empty weeks the source's
 *             week could not be stored in as it is and why, and whether Start
 *             here and the Glossary come (only where this run has none).
 *   PUT ...   { source }: the same read again, then the fill: each empty week
 *             a save of its own with one history record (kind `copied`), and
 *             Start here and the Glossary where the run still has none. The
 *             answer says which weeks were filled, why any was not, which of
 *             the two came, and every id given a new one.
 *
 * WHO: an admin, or the lead of the intake that names the run while they
 * stand (`startFromGate`), after a view-as session and a missing session are
 * refused, decided before the body or anything of the run is read. A run no
 * intake of a per-course term names (a combined form's) is refused for
 * everybody in the gate's own word, as the week editor's See it as refuses
 * it. Everybody else meets the same 403.
 *
 * Nobody is emailed.
 */

type Params = { params: Promise<{ runId: string }> };

async function bodyText(req: Request): Promise<string | null> {
  try {
    return await req.text();
  } catch {
    return null;
  }
}

export async function POST(req: Request, ctx: Params) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const { runId } = await ctx.params;
  const gated = await startFromGate(db, actor, runId);
  if (!gated.ok) return NextResponse.json({ error: gated.error }, { status: gated.status });

  // The body, before anything of the run is read.
  const text = await bodyText(req);
  const body = text === null ? { ok: false as const, error: START_FROM_REFUSAL.body } : readStartFromBody(text, false);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: 400 });

  const read = await readStartFrom(db, actor, runId, body.source);
  if ("status" in read) return NextResponse.json({ error: read.error }, { status: read.status });
  return NextResponse.json(await whatWouldHappen(db, gated.termLabel, read));
}

export async function PUT(req: Request, ctx: Params) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const { runId } = await ctx.params;
  const gated = await startFromGate(db, actor, runId);
  if (!gated.ok) return NextResponse.json({ error: gated.error }, { status: gated.status });

  // The body, before anything of the run is read: a fill always names its source.
  const text = await bodyText(req);
  const body = text === null ? { ok: false as const, error: START_FROM_REFUSAL.body } : readStartFromBody(text, true);
  if (!body.ok) return NextResponse.json({ error: body.error }, { status: 400 });

  const read = await readStartFrom(db, actor, runId, body.source);
  if ("status" in read) return NextResponse.json({ error: read.error }, { status: read.status });
  return NextResponse.json(await fillFromSource(db, actor, read, new Date()));
}
