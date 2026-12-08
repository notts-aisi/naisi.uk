import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { canManageTestimonials } from "@/lib/applications/intakes/access";
import { openDatabase } from "@/lib/testimonials/gate";
import { REFUSALS } from "@/lib/testimonials/words";
import { listForAdmin, reorderTestimonials } from "@/lib/testimonials/store";
import { readOrder } from "@/lib/testimonials/validate";

/**
 * Set the order a course's testimonials drift past in. Admin only. The body
 * names every testimonial of the course once; a list that has gone stale is
 * refused rather than guessed at.
 */
export async function PUT(req: Request, ctx: { params: Promise<{ courseId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { courseId } = await ctx.params;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: REFUSALS.notSignedIn }, { status: 401 });
  if (!canManageTestimonials(actor)) return NextResponse.json({ error: REFUSALS.onlyAdmins }, { status: 403 });
  const gate = openDatabase({ courseId });
  if (!gate.ok) return gate.response;
  const order = readOrder(await req.json().catch(() => null));
  if (!order.ok) return NextResponse.json({ error: order.error }, { status: 400 });
  const done = await reorderTestimonials(gate.db, actor, courseId, order.value);
  if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status });
  return NextResponse.json({ testimonials: await listForAdmin(gate.db, courseId) });
}
