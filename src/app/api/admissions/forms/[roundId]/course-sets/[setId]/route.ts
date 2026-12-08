import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { mayEditSomeQuestions } from "@/lib/applications/intakes/formAccess";
import { loadSections } from "@/lib/applications/intakes/formLoad";
import { NOT_YOUR_COURSE } from "@/lib/applications/intakes/formModel";
import { parseFormSetChange } from "@/lib/applications/intakes/formParse";
import { changeFormSet, deleteFormSet } from "@/lib/applications/intakes/formWrite";

/**
 * Change or delete one section of a per-course term: its name, its intro,
 * its whole list of questions (which is also how they are reordered and
 * removed), whether it is the course's time question, its place among its own
 * scope's sections; or the section itself.
 *
 * Both handlers run in this order: a view-as session is refused; the session
 * (401); somebody who could not edit questions at all (403), before anything
 * is read; for a change the body (400); then one transaction, which asks who
 * may for the section's own scope (a shared section is an admin's alone, a
 * course's an admin's or its lead's), refuses a combined form, a term being
 * deleted or archived and a locked scope, and writes. Nobody is emailed.
 */
type Ctx = { params: Promise<{ roundId: string; setId: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, setId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!mayEditSomeQuestions(user)) return NextResponse.json({ error: NOT_YOUR_COURSE }, { status: 403 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const parsed = parseFormSetChange(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  let saved: Awaited<ReturnType<typeof changeFormSet>>;
  try {
    saved = await changeFormSet(db, user, roundId, setId, parsed.value);
  } catch (err) {
    console.error("[course-sets] could not save a section", roundId, setId, err);
    return NextResponse.json({ error: "That did not save. Try again." }, { status: 500 });
  }
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });
  const loaded = await loadSections(db, roundId, saved.value.intakeId);
  return NextResponse.json({ sections: loaded?.sections ?? [], hasGrid: loaded?.hasGrid ?? false });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, setId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!mayEditSomeQuestions(user)) return NextResponse.json({ error: NOT_YOUR_COURSE }, { status: 403 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  let removed: Awaited<ReturnType<typeof deleteFormSet>>;
  try {
    removed = await deleteFormSet(db, user, roundId, setId);
  } catch (err) {
    console.error("[course-sets] could not delete a section", roundId, setId, err);
    return NextResponse.json({ error: "That did not save. Try again." }, { status: 500 });
  }
  if (!removed.ok) return NextResponse.json({ error: removed.error }, { status: removed.status });
  const loaded = await loadSections(db, roundId, removed.value.intakeId);
  return NextResponse.json({ sections: loaded?.sections ?? [], hasGrid: loaded?.hasGrid ?? false });
}
