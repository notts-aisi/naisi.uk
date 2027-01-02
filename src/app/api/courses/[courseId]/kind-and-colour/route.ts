import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { readKindAndColour } from "@/lib/courses/kindAndColour";

const ONLY_ADMINS = "Only an admin can say what kind of course this is and its colour.";
const NO_COURSE = "There is no course here.";
const BEING_DESTROYED = "This course is being deleted, so it can’t be changed.";

/**
 * Set what kind of course a course is (a fellowship or an incubator) and the
 * programme colour it is drawn in, or clear either. Admin only. Either may be
 * sent alone (the other is left as the course has it), or both; it writes,
 * and answers, what was sent.
 *
 * The only writer of `courses/{id}.kind` and `courses/{id}.colour`: the course
 * editor's own save is client-direct, and the rules keep both as they were on
 * every write that is not an admin's, as they keep the crest
 * (`/api/courses/[courseId]/crest`). Adding a course to a term whose courses
 * each take their own applications reads the kind, and refuses a course that
 * says none.
 *
 * Order: the view-as guard, then who is asking, then the body (read before
 * any document, so a malformed one gets the same answer whether or not the
 * course exists), then the course.
 */
export async function PUT(req: Request, ctx: { params: Promise<{ courseId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { courseId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (actor.role !== "admin") return NextResponse.json({ error: ONLY_ADMINS }, { status: 403 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const choice = readKindAndColour(await req.json().catch(() => null));
  if (!choice.ok) return NextResponse.json({ error: choice.error }, { status: 400 });

  // A course id is one path segment. Anything else names no course.
  if (!courseId || courseId.includes("/")) {
    return NextResponse.json({ error: NO_COURSE }, { status: 404 });
  }
  const ref = db.collection("courses").doc(courseId);
  const snap = await ref.get();
  if (!snap.exists) return NextResponse.json({ error: NO_COURSE }, { status: 404 });
  // The destroy cascade deletes the course last; a write landing meanwhile is
  // lost, or recreates a course that is meant to be gone.
  if ((snap.data() ?? {}).destroying === true) {
    return NextResponse.json({ error: BEING_DESTROYED }, { status: 409 });
  }

  const sent = { ...("kind" in choice ? { kind: choice.kind } : {}), ...("colour" in choice ? { colour: choice.colour } : {}) };
  await ref.update({ ...sent, updatedAt: FieldValue.serverTimestamp() });
  return NextResponse.json(sent);
}
