import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { loadHubProgrammeRun } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { isId } from "@/lib/applications/normalise";
import { markSpokenTo, undoSpokenTo } from "@/lib/courses/facilitatorNotes/leadLines";
import { LEAD_LINE_REFUSALS, LEAD_LINE_WORDS } from "@/lib/courses/facilitatorNotes/leadWords";
import { forLeadOrAdmin, type NotesReader } from "@/lib/courses/facilitatorNotes/reader";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser, type SessionUser } from "@/lib/firebase/session";

/**
 * "MARK AS SPOKEN TO" ABOUT ONE PERSON ON AN INTAKE'S COURSE, after a second
 * "Hadn’t done the reading" note, and "Undo"
 * (`.../programmes/[programmeId]/people/[uid]/spoken-to`):
 *
 *   POST                  the reader and the time, on every report holding
 *                         such a note about them with no stamp
 *   DELETE { at }         takes off the stamps of the press made at `at`
 *
 * WHO MAY: an admin or a lead of the course (every co-lead who stands),
 * decided from the term (`loadHubProgrammeRun`) and then by the notes' own
 * gate (`forLeadOrAdmin`), before anything about the person is read. A view-as
 * session is refused first. A reviewer is told it is not theirs; anybody with
 * no role on the course, that the course is not in the term. A course of a
 * term whose courses share one form keeps no such notes, so it is refused
 * for everybody admitted. Never about the reader themselves.
 *
 * Written only through the store's patch (`./leadLines.ts`). Answers
 * `{ ok: true }` whether or not anything was still to mark or undo (another
 * lead or an admin may have got there first: the end is the same), and
 * nothing about the person. Nobody is emailed, and nobody is told: not the
 * person, not the facilitator who wrote the note.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string; uid: string }> };

/** The reader minted for the course, and the person, or the refusal, for a signed-in caller. */
async function readerFor(user: SessionUser, ctx: Ctx): Promise<{ reader: NotesReader; uid: string } | { refused: Response }> {
  const refuse = (error: string, status: number) => ({ refused: NextResponse.json({ error }, { status }) });
  const { roundId, programmeId, uid } = await ctx.params;
  if (!isId(roundId) || !isId(programmeId) || !uid || !isAddressableId(uid)) return refuse(LEAD_LINE_REFUSALS.noCourse, 404);
  const db = getAdminDb();
  if (!db) return refuse("Server not configured", 500);
  const outcome = await loadHubProgrammeRun(db, user, roundId, programmeId);
  if (outcome.status === "none") return refuse(LEAD_LINE_REFUSALS.noCourse, 404);
  if (outcome.status === "not-yours") return refuse(LEAD_LINE_REFUSALS.notYours, 403);
  if (!isPerCourseReading(outcome.form)) return refuse(LEAD_LINE_REFUSALS.noNotesHere, 404);
  const run = outcome.view.run;
  if (!run) return refuse(LEAD_LINE_REFUSALS.noRun, 409);
  const reader = await forLeadOrAdmin(db, user, run.id);
  if (!reader) return refuse(LEAD_LINE_REFUSALS.notYours, 403);
  if (uid === user.uid) return refuse(LEAD_LINE_REFUSALS.aboutYou, 400);
  return { reader, uid };
}

export async function POST(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const gated = await readerFor(user, ctx);
  if ("refused" in gated) return gated.refused;
  try {
    await markSpokenTo(gated.reader, gated.uid);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[spoken-to] could not mark:", gated.reader.runId, err);
    return NextResponse.json({ error: LEAD_LINE_WORDS.failed }, { status: 500 });
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const gated = await readerFor(user, ctx);
  if ("refused" in gated) return gated.refused;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const raw = body && typeof body === "object" && !Array.isArray(body) ? (body as { at?: unknown }).at : undefined;
  const at = typeof raw === "string" && raw.length <= 40 ? new Date(raw) : null;
  if (!at || Number.isNaN(at.getTime())) return NextResponse.json({ error: LEAD_LINE_REFUSALS.undoWhich }, { status: 400 });
  try {
    await undoSpokenTo(gated.reader, gated.uid, at);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[spoken-to] could not undo:", gated.reader.runId, err);
    return NextResponse.json({ error: LEAD_LINE_WORDS.failed }, { status: 500 });
  }
}
