import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { canRunTerm } from "@/lib/applications/access";
import { ONLY_ADMINS_START, startIntakeFrom } from "@/lib/applications/intakes/setUp/startFrom";
import { guideWeeksOf } from "@/lib/courses/weekPlanEdit/guide";

/**
 * START AN INTAKE FROM ITS COURSE'S INTAKE ON AN EARLIER TERM: its dates
 * (moved on to this term, each on the same weekday), places and group size,
 * where sessions are held, how people join and its plan of weeks, into an
 * intake that is a draft never started from another term with nothing of
 * those set (`startIntakeFrom`). Nothing about a person is copied. The dates
 * are left to be checked; the questions' mark is left as it was.
 *
 * An admin's alone: it sets how people join. In order: a view-as session is
 * refused; the session (401); an admin (403), decided before anything is
 * read; then the writer, which refuses an intake that is not there (404), a
 * course with no intake on an earlier per-course term (409), and, asked of
 * what its own transaction reads, an intake already opened, already started
 * from another term, or with anything set it would fill (409, nothing
 * changed), and saves through the intake's own writer with every refusal it
 * makes. There is no body. Nobody is emailed.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

export async function POST(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { roundId, programmeId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canRunTerm(user)) return NextResponse.json({ error: ONLY_ADMINS_START }, { status: 403 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  let answer: Awaited<ReturnType<typeof startIntakeFrom>>;
  try {
    answer = await startIntakeFrom(db, user, roundId, programmeId, {
      guideWeeksOf: (courseId, tx) => guideWeeksOf(db, courseId, tx),
    });
  } catch (err) {
    console.error("[intake] could not start from another term", roundId, programmeId, err);
    return NextResponse.json({ error: "Could not start the intake from another term. Try again." }, { status: 500 });
  }
  if (!answer.ok) return NextResponse.json({ error: answer.error }, { status: answer.status });
  return NextResponse.json(answer.value);
}
