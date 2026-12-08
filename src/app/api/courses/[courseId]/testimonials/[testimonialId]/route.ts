import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { canManageTestimonials } from "@/lib/applications/intakes/access";
import { openDatabase } from "@/lib/testimonials/gate";
import { REFUSALS } from "@/lib/testimonials/words";
import { changeTestimonial, deleteTestimonial, listForAdmin } from "@/lib/testimonials/store";
import { readChange, readDeleteConfirmation } from "@/lib/testimonials/validate";

type Ctx = { params: Promise<{ courseId: string; testimonialId: string }> };

/**
 * One testimonial. Admin only.
 *
 * PATCH changes the quote, the term, the lines that show, the consent or
 * whether it is published. Switching a line off is refused without a reason;
 * the value stays stored. Every change appends a history line saying who,
 * when, which lines (by name, never by value) and why.
 *
 * DELETE removes the whole document, history included, for somebody who
 * wants it gone. It is refused without the typed confirmation.
 */
export async function PATCH(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { courseId, testimonialId } = await ctx.params;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: REFUSALS.notSignedIn }, { status: 401 });
  if (!canManageTestimonials(actor)) return NextResponse.json({ error: REFUSALS.onlyAdmins }, { status: 403 });
  const gate = openDatabase({ courseId, testimonialId });
  if (!gate.ok) return gate.response;
  const patch = readChange(await req.json().catch(() => null));
  if (!patch.ok) return NextResponse.json({ error: patch.error }, { status: 400 });
  const done = await changeTestimonial(gate.db, actor, courseId, testimonialId, patch.value);
  if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status });
  return NextResponse.json({ testimonials: await listForAdmin(gate.db, courseId) });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { courseId, testimonialId } = await ctx.params;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: REFUSALS.notSignedIn }, { status: 401 });
  if (!canManageTestimonials(actor)) return NextResponse.json({ error: REFUSALS.onlyAdmins }, { status: 403 });
  const gate = openDatabase({ courseId, testimonialId });
  if (!gate.ok) return gate.response;
  const confirmed = readDeleteConfirmation(await req.json().catch(() => null));
  if (!confirmed.ok) return NextResponse.json({ error: confirmed.error }, { status: 400 });
  const done = await deleteTestimonial(gate.db, actor, courseId, testimonialId);
  if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status });
  return NextResponse.json({ testimonials: await listForAdmin(gate.db, courseId) });
}
