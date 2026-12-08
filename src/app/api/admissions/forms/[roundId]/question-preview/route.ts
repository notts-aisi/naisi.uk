import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { questionSegments } from "@/lib/answers/questionMaths";
import { mayEditOnTerm, mayEditSomeQuestions } from "@/lib/applications/intakes/formAccess";
import { NOT_YOUR_COURSE } from "@/lib/applications/intakes/formModel";
import { parsePreview } from "@/lib/applications/intakes/formParse";
import { isId, isPerCourseTerm } from "@/lib/applications/normalise";
import { normalisePerCourseTerm } from "@/lib/applications/intakes/normalise";
import { formRef } from "@/lib/applications/repo";

/**
 * What an applicant will see of a question's text: the segments of it, made
 * here on the server with the maths drawn by KaTeX, so a browser never draws
 * maths itself. A decider's route (an admin, or the lead of an intake on
 * this term). It writes nothing and sends nothing.
 *
 * In order: a view-as session is refused; the session (401); somebody who
 * could not edit questions at all (403); the body (400); the term, which has
 * to be a per-course term this caller edits something on (403, whether or
 * not it exists).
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

  const parsed = parsePreview(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const snap = isId(roundId) ? await formRef(db, roundId).get() : null;
  const term = snap?.exists && isPerCourseTerm(snap.data()) ? normalisePerCourseTerm(snap.id, snap.data()) : null;
  if (!mayEditOnTerm(user, roundId, term)) return NextResponse.json({ error: NOT_YOUR_COURSE }, { status: 403 });

  return NextResponse.json({ segments: questionSegments(parsed.value.text) });
}
