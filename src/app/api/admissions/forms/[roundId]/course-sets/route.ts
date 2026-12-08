import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { mayEditSomeQuestions } from "@/lib/applications/intakes/formAccess";
import { loadSections } from "@/lib/applications/intakes/formLoad";
import { NOT_YOUR_COURSE } from "@/lib/applications/intakes/formModel";
import { parseNewFormSet } from "@/lib/applications/intakes/formParse";
import { createFormSet } from "@/lib/applications/intakes/formWrite";

/**
 * Make an empty section on a per-course term: shared (`intakeId: null`, an
 * admin's alone) or one course's own (an admin, or that intake's lead).
 *
 * This is the per-course term's own door beside `/sets`, which refuses a
 * per-course term and goes on refusing it: the combined form's writers are
 * never reached from here and these writers are never reached from there.
 *
 * In order: a view-as session is refused; the session (401); somebody who
 * could not edit questions at all (403), before the body is read; the body
 * (400); then one transaction (`createFormSet`), which asks who may again for
 * THIS term and THIS intake, refuses a combined form, a term being deleted or
 * archived, a locked scope and a full one. Nobody is emailed.
 */
export async function POST(req: Request, ctx: { params: Promise<{ roundId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!mayEditSomeQuestions(user)) return NextResponse.json({ error: NOT_YOUR_COURSE }, { status: 403 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const parsed = parseNewFormSet(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  let created: Awaited<ReturnType<typeof createFormSet>>;
  try {
    created = await createFormSet(db, user, roundId, parsed.value);
  } catch (err) {
    console.error("[course-sets] could not make a section", roundId, err);
    return NextResponse.json({ error: "That did not save. Try again." }, { status: 500 });
  }
  if (!created.ok) return NextResponse.json({ error: created.error }, { status: created.status });
  const loaded = await loadSections(db, roundId, created.value.intakeId);
  return NextResponse.json({ id: created.value.id, sections: loaded?.sections ?? [], hasGrid: loaded?.hasGrid ?? false }, { status: 201 });
}
