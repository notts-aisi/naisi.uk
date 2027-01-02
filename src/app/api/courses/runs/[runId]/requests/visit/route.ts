import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { KIND_UNKNOWN, ownPlaceIsOnIntake, readCourse } from "@/lib/courses/fourChoices/intake";
import { COURSE_NOT_CHECKED, NO_MORE_REQUESTS } from "@/lib/courses/fourChoices/words";
import { askForVisit } from "@/lib/courses/visitRequest/ask";
import { parseVisitAsk } from "@/lib/courses/visitRequest/model";
import { ASK_REFUSAL } from "@/lib/courses/visitRequest/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * ASK TO GO TO ANOTHER GROUP'S SESSION FOR ONE WEEK, from the person's own
 * form (`/learn/[runId]/another-session`): `POST { hostGroupId, reason?,
 * online? }`, `online` being the tick "I’d join online".
 * The week is never sent: it is the week of their next session
 * (`src/lib/courses/visitRequest/ask.ts`).
 *
 * ONLY THEIR OWN: the place read is the caller's own on this run (`uid` is
 * the session's), held to the live bar. ORDER: a view-as session is refused
 * first, then somebody signed out, then the body is checked before anything
 * is read (an empty one is the same 400 for everybody), then the caller's
 * place and the run. Everybody who can ask nothing is answered the one
 * sentence "There's no session this week you can ask to swap now.", never a
 * word about the run. Every refusal writes nothing. On success one request
 * is written, and the admins are emailed after the commit, under the daily
 * cap and their own switch. Nobody else is emailed.
 *
 * ON AN INTAKE'S COURSE nobody asks: somebody whose own place is on one is
 * answered 409 and one sentence (`NO_MORE_REQUESTS`), before anything is
 * written, and goes to another session from their session card instead
 * (`../../swap`). Requests stored before keep their states.
 *
 * The course's kind is read ONCE, before anything else of the press
 * (`readCourse`, which never throws), and handed to the ask, whose
 * transaction reads no term: a combined form's course is answered as it
 * always was with the per-course terms unread too. When the kind cannot be
 * known the press is answered 500 and one sentence (`COURSE_NOT_CHECKED`)
 * before anything is written, counted or emailed (only the terms are read
 * first).
 */

type Ctx = { params: Promise<{ runId: string }> };

export type VisitAskAnswer = { ok: true; request: { id: string; askedAt: string; weekNumber: number; hostGroupId: string } };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { runId } = await ctx.params;
  const raw: unknown = await req.json().catch(() => null);
  const parsed = parseVisitAsk(raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (!isAddressableId(runId) || !isNamedWithStanding(user, "courseEnrolments.uid", user.uid)) {
    return NextResponse.json({ error: ASK_REFUSAL.nothingToAsk }, { status: 404 });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const course = await readCourse(db, runId);
  if (course.kind === KIND_UNKNOWN) return NextResponse.json({ error: COURSE_NOT_CHECKED }, { status: 500 });
  if (await ownPlaceIsOnIntake(db, runId, user.uid, course.kind)) return NextResponse.json({ error: NO_MORE_REQUESTS }, { status: 409 });

  const outcome = await askForVisit(db, user, runId, parsed.value, new Date(), course);
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  const answer: VisitAskAnswer = { ok: true, request: outcome.request };
  return NextResponse.json(answer);
}
