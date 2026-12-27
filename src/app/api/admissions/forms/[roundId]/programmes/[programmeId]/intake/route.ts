import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { loadIntakePanel } from "@/lib/applications/intakes/adminLoad";
import { parseIntakeChange } from "@/lib/applications/intakes/parse";
import { ONLY_DECIDERS_CONFIGURE, mayConfigureIntake, updateIntake } from "@/lib/applications/intakes/write";
import { guideWeeksOf } from "@/lib/courses/weekPlanEdit/guide";

/**
 * Configure one intake of a term whose courses each take their own
 * applications: its dates, the day groups go out and the day rolling
 * applications end, its places and the people in a group, where sessions are
 * held, its weeks (and the run's week plan they make), the two steps somebody
 * has said are right, its lead, how people join, whether it takes
 * applications, and taking the course off its term.
 *
 * WHO. An admin, or the intake's lead while they stand as one. The lead
 * changes everything but who leads, how people join, the applications switch
 * and taking the course off its term, which are an admin's alone; a lead who
 * sends one of those is refused whole by the writer.
 *
 * In order: a view-as session is refused; the session (401); an admin or the
 * intake's lead (403, `mayConfigureIntake`), decided before the body is
 * read, so everybody else meets one answer whether or not the intake exists;
 * the body (400); then one transaction (`updateIntake`), which asks who may
 * again and which fields they may send, refuses a combined form (409), a lead
 * who is not an admin or SU-recognised committee (400), opening applications
 * without a current test of the confirmation email, for an invitation-only
 * intake or without an apply-by date (409), dates out of order (400), a new
 * first day once the run's groups have gone out (409), a week plan the Weeks
 * tab would refuse (409), and taking a course off while anybody holds a place
 * (409). It answers with the intake as the course's page shows it. Nobody is
 * emailed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

export async function PUT(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { roundId, programmeId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  if (!(await mayConfigureIntake(db, user, roundId, programmeId))) {
    return NextResponse.json({ error: ONLY_DECIDERS_CONFIGURE }, { status: 403 });
  }

  const parsed = parseIntakeChange(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  let saved: Awaited<ReturnType<typeof updateIntake>>;
  try {
    saved = await updateIntake(db, user, roundId, programmeId, parsed.value, {
      guideWeeksOf: (courseId, tx) => guideWeeksOf(db, courseId, tx),
    });
  } catch (err) {
    console.error("[intake] could not save", roundId, programmeId, err);
    return NextResponse.json({ error: "Could not save the intake. Try again." }, { status: 500 });
  }
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });

  const intake = await loadIntakePanel(db, roundId, programmeId);
  return NextResponse.json({ intake });
}
