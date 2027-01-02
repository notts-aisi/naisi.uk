import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { normalizeCourse } from "@/lib/firestore/courses";
import { COURSE_PAGES_COLLECTION, canAuthorCoursePage, normalizeCoursePage } from "@/lib/firestore/coursePages";
import { provenanceAfterSave, readCoursePageSave } from "@/lib/firestore/coursePageSave";
import { sanitizeBlocks } from "@/lib/firestore/newsletterBlocks";
import { richTextSaveRefusal } from "@/lib/html/richTextSave";

/**
 * `PUT /api/courses/[courseId]/page`: the older public page editor's Save of
 * `coursePages`, the whole page.
 *
 * `coursePages` is `allow write: if false`. See the collection's module
 * comment (`src/lib/firestore/coursePages.ts`) and the rules block for the
 * reason it is routes-only rather than client-direct like `courses`: the
 * pitch blocks are shown on a logged-out page, and two write paths cannot
 * enforce one sanitisation. So every field is held to ONE check,
 * `readCoursePageSave` (`src/lib/firestore/coursePageSave.ts`), which the
 * editor's public page (`PUT /api/courses/[courseId]/public-page`, every field
 * but the pitch, the cover picture, its description and the artwork's seed)
 * calls too. The only other writer is the route that generates the weekly
 * themes, which writes them and their provenance.
 *
 * FULL REPLACE, not a patch. The editor holds the whole page and sends the
 * whole page back, so a partial write here would mean a field the editor
 * failed to send silently keeping an old value the author thought they had
 * cleared.
 *
 * THE EDITOR MUST ALWAYS SEND `weeklyThemes`, including when the list is
 * empty. There is no "leave the themes alone" body: an omitted key is an empty
 * list, exactly as an omitted `headline` is an empty headline. A save that
 * drops the key because the themes section was not open is a save that clears
 * the themes.
 *
 * The two exceptions to the full replace are the provenance pair, which is
 * carried forward from the stored document whatever the body says: they are
 * written only by the generate-themes route, on the same argument that makes
 * `courseRuns.templateId` server-owned. Provenance the editor can also type is
 * not provenance. The one thing that CAN clear them from here is the themes
 * list going empty, because provenance for a list that no longer exists is a
 * claim about nothing.
 */

export async function PUT(
  req: Request,
  ctx: { params: Promise<{ courseId: string }> },
) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { courseId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const courseSnap = await db.collection("courses").doc(courseId).get();
  if (!courseSnap.exists) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }
  const courseRaw = courseSnap.data() ?? {};
  const course = normalizeCourse(courseSnap.id, courseRaw);

  if (!canAuthorCoursePage(actor, course)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // A course mid-DESTROY refuses the write, the way the run archive route
  // does. The cascade deletes this page in its final batch, so a save landing
  // now is either lost seconds later or, if it lands after that batch,
  // recreates the public page of a course that no longer exists.
  if (courseRaw.destroying === true) {
    return NextResponse.json(
      { error: "This course is being destroyed and its page can't be edited." },
      { status: 409 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  // A part of the pitch longer than the page draws is refused with the
  // editor's own line, rather than stored cleaned to nothing. Asked here, of
  // what was sent; the shared check says it in its place among the rest.
  const pitchTooLong = richTextSaveRefusal(sanitizeBlocks(body.pitchBlocks), "web");

  // Every field held to the page's one check (`readCoursePageSave`), the same
  // the editor's public page calls, in its order.
  const checked = await readCoursePageSave(db, courseId, body, { sent: true, pitchTooLong });
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
  const { page, older } = checked;

  // --- Provenance carried forward, never taken from the body ---
  const pageRef = db.collection(COURSE_PAGES_COLLECTION).doc(courseId);
  const existingSnap = await pageRef.get();
  const existing = normalizeCoursePage(courseId, existingSnap.data() ?? {});

  // Built once, written once, echoed once: the response is the same object
  // the next read will normalise, so the editor never has to guess what the
  // sanitisers did to what it sent.
  const stored = {
    ...page,
    ...older,
    // Provenance survives an edit to the themes, and does NOT survive their
    // deletion (`provenanceAfterSave`).
    ...provenanceAfterSave(page.weeklyThemes, existing),
  };

  await pageRef.set({
    ...stored,
    updatedAt: FieldValue.serverTimestamp(),
    updatedByUid: actor.uid,
  });

  return NextResponse.json({
    ok: true,
    page: normalizeCoursePage(courseId, { ...stored, updatedByUid: actor.uid }),
  });
}
