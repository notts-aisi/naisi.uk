import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { isId } from "@/lib/applications/normalise";
import { markHandDone } from "@/lib/courses/facilitatorNotes/leadLines";
import { LEAD_LINE_REFUSALS, LEAD_LINE_WORDS } from "@/lib/courses/facilitatorNotes/leadWords";
import { forLeadOrAdmin } from "@/lib/courses/facilitatorNotes/reader";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * "DONE" ON A HAND A FACILITATOR ASKED FOR IN A SESSION REPORT, on an intake's
 * course (`.../programmes/[programmeId]/reports/[reportId]/follow-up`):
 *
 *   POST     the reader and the time, as having followed it up
 *
 * WHO MAY: an admin or a lead of the course (every co-lead who stands),
 * decided from the term (`loadHubProgrammeRun`) and then by the notes' own
 * gate (`forLeadOrAdmin`), before the report is read. A view-as session is
 * refused first. A reviewer is told it is not theirs; anybody with no role on
 * the course, that the course is not in the term. A course of a term whose
 * courses share one form asks for no hand this way, so it is refused for
 * everybody admitted. A report that is not one of this course's sent reports
 * asking for a hand is not here (404).
 *
 * Written only through the store's patch (`followUpPatch`, in
 * `src/lib/courses/facilitatorNotes/leadLines.ts`). Answers `{ ok: true }`
 * once it is followed up, by this press or one before it. Nobody is emailed,
 * and the facilitator who asked is not told.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string; reportId: string }> };

export async function POST(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { roundId, programmeId, reportId } = await ctx.params;
  if (!isId(roundId) || !isId(programmeId)) return NextResponse.json({ error: LEAD_LINE_REFUSALS.noCourse }, { status: 404 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const outcome = await loadHubProgrammeRun(db, user, roundId, programmeId);
  if (outcome.status === "none") return NextResponse.json({ error: LEAD_LINE_REFUSALS.noCourse }, { status: 404 });
  if (outcome.status === "not-yours") return NextResponse.json({ error: LEAD_LINE_REFUSALS.notYours }, { status: 403 });
  if (!isPerCourseReading(outcome.form)) return NextResponse.json({ error: LEAD_LINE_REFUSALS.noNotesHere }, { status: 404 });
  const run = outcome.view.run;
  if (!run) return NextResponse.json({ error: LEAD_LINE_REFUSALS.noRun }, { status: 409 });
  const reader = await forLeadOrAdmin(db, user, run.id);
  if (!reader) return NextResponse.json({ error: LEAD_LINE_REFUSALS.notYours }, { status: 403 });
  if (!reportId || !isAddressableId(reportId)) return NextResponse.json({ error: LEAD_LINE_REFUSALS.noReport }, { status: 404 });
  try {
    const done = await markHandDone(reader, reportId);
    if (done === "not-here") return NextResponse.json({ error: LEAD_LINE_REFUSALS.noReport }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[follow-up] could not mark:", run.id, err);
    return NextResponse.json({ error: LEAD_LINE_WORDS.failed }, { status: 500 });
  }
}
