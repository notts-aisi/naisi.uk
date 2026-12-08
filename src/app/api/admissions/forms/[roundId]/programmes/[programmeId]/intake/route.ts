import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { canRunTerm } from "@/lib/applications/access";
import { loadIntakePanel } from "@/lib/applications/intakes/adminLoad";
import { parseIntakeChange } from "@/lib/applications/intakes/parse";
import { ONLY_ADMINS_CONFIGURE, updateIntake } from "@/lib/applications/intakes/write";

/**
 * Configure one intake of a term whose courses each take their own
 * applications: its dates, places, lead, how people join, the page's
 * timeline, and whether it takes applications. Admin only: an intake's lead
 * does not configure it here.
 *
 * In order: a view-as session is refused; the session (401); an admin (403),
 * decided before the body is read; the body (400); then one transaction
 * (`updateIntake`), which asks who may again, refuses a combined form (409),
 * a lead who is not an admin or SU-recognised committee (400), opening
 * applications without a current test of the confirmation email, for an
 * invitation-only intake or without an apply-by date (409), and a new first
 * day once the run's groups have gone out (409). It answers with the intake
 * as the course's page shows it. Nobody is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

export async function PUT(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { roundId, programmeId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canRunTerm(user)) return NextResponse.json({ error: ONLY_ADMINS_CONFIGURE }, { status: 403 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const parsed = parseIntakeChange(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  let saved: Awaited<ReturnType<typeof updateIntake>>;
  try {
    saved = await updateIntake(db, user, roundId, programmeId, parsed.value);
  } catch (err) {
    console.error("[intake] could not save", roundId, programmeId, err);
    return NextResponse.json({ error: "Could not save the intake. Try again." }, { status: 500 });
  }
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });

  const intake = await loadIntakePanel(db, roundId, programmeId);
  return NextResponse.json({ intake });
}
