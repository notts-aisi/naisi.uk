import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { canManageTestimonials } from "@/lib/applications/intakes/access";
import { openDatabase } from "@/lib/testimonials/gate";
import { REFUSALS } from "@/lib/testimonials/words";
import { addTestimonial, listForAdmin } from "@/lib/testimonials/store";
import { readNewTestimonial } from "@/lib/testimonials/validate";

/**
 * A course's testimonials. Admin only, and the collection is shut to every
 * browser, so this is the only way in.
 *
 * GET lists them, every value shown or not. POST adds one: consent (a date
 * and how it was given) is required, and nothing is saved without it.
 *
 * Order: the view-as guard, the session, the admin check, and only then the
 * body; the write is one transaction that asks again who may.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ courseId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { courseId } = await ctx.params;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: REFUSALS.notSignedIn }, { status: 401 });
  if (!canManageTestimonials(actor)) return NextResponse.json({ error: REFUSALS.onlyAdmins }, { status: 403 });
  const gate = openDatabase({ courseId });
  if (!gate.ok) return gate.response;
  return NextResponse.json({ testimonials: await listForAdmin(gate.db, courseId) });
}

export async function POST(req: Request, ctx: { params: Promise<{ courseId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { courseId } = await ctx.params;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: REFUSALS.notSignedIn }, { status: 401 });
  if (!canManageTestimonials(actor)) return NextResponse.json({ error: REFUSALS.onlyAdmins }, { status: 403 });
  const gate = openDatabase({ courseId });
  if (!gate.ok) return gate.response;
  const input = readNewTestimonial(await req.json().catch(() => null));
  if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });
  const done = await addTestimonial(gate.db, actor, courseId, input.value);
  if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status });
  return NextResponse.json({ testimonials: await listForAdmin(gate.db, courseId), id: done.testimonial.id }, { status: 201 });
}
