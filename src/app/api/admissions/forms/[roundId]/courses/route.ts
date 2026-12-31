import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { canRunTerm } from "@/lib/applications/access";
import { parseAddCourse } from "@/lib/applications/intakes/parse";
import { ONLY_ADMINS_ADD_COURSES, addCourseToTerm } from "@/lib/applications/intakes/write";
import { ensureCourseLeavingSurveySafely } from "@/lib/surveys/courseLeaving";

/**
 * Add a course to a term whose courses each take their own applications,
 * making the course's intake for the term. Admin only: a programme's lead
 * does not add courses.
 *
 * In order: a view-as session is refused; the session (401); an admin (403),
 * decided before the body is read; the body (400: the course's id, and
 * whether to start from the last intake's questions); then one transaction
 * (`addCourseToTerm`): the term (404 for none or a round of the older kind,
 * 409 for a combined form), the term's limit and the course not on it
 * already (409), the course on the site (404), not archived and saying which
 * kind it is (409), and no run of the course already named for the term
 * (409). It writes the intake, its draft run, its side document and, when
 * asked, a copy of the last intake's question sets, and answers with the
 * intake's id, its run's and how many sets were copied from where. Once that
 * has committed, the course's own leaving survey is made with it
 * (`ensureCourseLeavingSurvey`). Nobody is emailed.
 */

type Ctx = { params: Promise<{ roundId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { roundId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canRunTerm(user)) return NextResponse.json({ error: ONLY_ADMINS_ADD_COURSES }, { status: 403 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const parsed = parseAddCourse(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  let added: Awaited<ReturnType<typeof addCourseToTerm>>;
  try {
    added = await addCourseToTerm(db, user, roundId, parsed.value);
  } catch (err) {
    console.error("[term] could not add a course", roundId, err);
    return NextResponse.json({ error: "Could not add the course. Try again." }, { status: 500 });
  }
  if (!added.ok) return NextResponse.json({ error: added.error }, { status: added.status });
  const { intakeId, runId, copiedSets, copiedFrom, notCopied } = added.value;
  // The course's own leaving survey, made with it and opened the first time it is needed (a leaving by somebody's own
  // press, or the take-off dialog's question, once the course's sessions are dated): after the commit, best effort, so
  // a failure here never undoes the course; the next leaving or take-off makes it.
  await ensureCourseLeavingSurveySafely(db, { termId: roundId, intakeId }, new Date());
  return NextResponse.json({ intakeId, runId, copiedSets, copiedFrom, notCopied }, { status: 201 });
}
