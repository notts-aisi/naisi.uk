import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { courseOwnPagesGate } from "@/lib/courses/courseOwnPages/gate";
import { MAX_PUBLIC_PAGE_SAVE_CHARS, publicPageMark, readSentPublicPage } from "@/lib/courses/courseOwnPages/publicPage";
import { COURSE_DETAILS_WORDS } from "@/lib/courses/weekEditor/words/courseDetails";
import { COURSE_PAGE_WORDS } from "@/lib/courses/weekEditor/words/coursePages";
import { PUBLIC_PAGE_WORDS as W } from "@/lib/courses/weekEditor/words/publicPage";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { COURSE_PAGES_COLLECTION, normalizeCoursePage } from "@/lib/firestore/coursePages";
import { provenanceAfterSave, readCoursePageSave } from "@/lib/firestore/coursePageSave";

/**
 * SAVING A COURSE'S PUBLIC PAGE FROM THE EDITOR, IN PLACE.
 *
 *   PUT ...  { mark, headline, whoItIsFor, ..., faq, journey }: every field
 *            of the page the editor holds (`PUBLIC_PAGE_FIELDS`, always all
 *            of them, never a patch of some), and the mark of those fields as
 *            the page opened on them (`publicPageMark`).
 *
 * Every field but four of `coursePages/{courseId}`, which is the course's and
 * read by its public page: the pitch, the cover picture, its description and
 * the artwork's seed stay with the older public page editor and are left
 * exactly as stored, and so is the provenance of the weekly themes, but that
 * it is cleared when the themes go empty, as the older Save clears it
 * (`provenanceAfterSave`). No draft, no earlier version, no lock: two people
 * saving, on this page or the older one, meet the mark's refusal here (the
 * older Save has no mark). Nobody is emailed.
 *
 * WHO: an admin, or the lead of an intake of this course that is not over,
 * while they stand (`courseOwnPagesGate`, the gate Course details asks); never
 * a facilitator, a reviewer, the lead of another course or of a programme on a
 * combined form. A view-as session and a missing session are refused first,
 * then the gate, before the body or the course is read; everybody else meets
 * the same 403.
 *
 * EVERY FIELD IS HELD TO THE PAGE'S ONE CHECK (`readCoursePageSave`), the one
 * the older Save calls, so a field is refused here in the same sentence it is
 * refused there.
 *
 * REFUSED, and nothing written:
 *  - a request that is not every field and the mark (400);
 *  - a field the check refuses (400, its own sentence), before the course is
 *    read;
 *  - a course that is not there (404), or being deleted (409: the destroy
 *    deletes this page in its last batch, so a save landing after it would
 *    make the page of a course that no longer exists);
 *  - fields that changed since the page opened them (409), checked here and
 *    again inside the write. The refusal names nobody.
 *
 * WRITES the fields as the check read them, never the request, through the
 * Admin SDK, with `updatedAt` and `updatedByUid` as the older Save writes
 * them: the page's own fields are updated and the rest left as they are, or,
 * for a course with no page yet, the page made with them. A Save that changes
 * nothing writes nothing.
 *
 * ANSWERS `{ saved, mark }`: whether it wrote, and the mark of the fields as
 * stored now, for the page's next Save.
 */

type Params = { params: Promise<{ courseId: string }> };

const FORBIDDEN = () => NextResponse.json({ error: "Forbidden" }, { status: 403 });
const NO_COURSE = () => NextResponse.json({ error: COURSE_DETAILS_WORDS.noCourse }, { status: 404 });
const BEING_DELETED = () => NextResponse.json({ error: COURSE_DETAILS_WORDS.beingDeleted }, { status: 409 });
const CHANGED = () => NextResponse.json({ error: COURSE_PAGE_WORDS.changed(W.pageName) }, { status: 409 });
const NOT_THE_PAGE = () => NextResponse.json({ error: W.body }, { status: 400 });

export async function PUT(req: Request, ctx: Params) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const { courseId } = await ctx.params;

  // The gate: an admin, or the lead of an intake of this course that is not over.
  const access = await courseOwnPagesGate(db, actor, courseId);
  if (!access) return FORBIDDEN();

  // The body, and every field held to the page's one check, before anything of the course is read.
  let text: string;
  try {
    text = await req.text();
  } catch {
    return NOT_THE_PAGE();
  }
  if (text.length > MAX_PUBLIC_PAGE_SAVE_CHARS) return NextResponse.json({ error: W.tooBig(MAX_PUBLIC_PAGE_SAVE_CHARS) }, { status: 400 });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return NOT_THE_PAGE();
  }
  const sent = readSentPublicPage(raw);
  if (!sent) return NOT_THE_PAGE();
  const checked = await readCoursePageSave(db, courseId, sent.body, { sent: false });
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });

  // The course, and the page as stored.
  if (!isAddressableId(courseId)) return NO_COURSE();
  const courseRef = db.collection("courses").doc(courseId);
  const courseSnap = await courseRef.get();
  if (!courseSnap.exists) return NO_COURSE();
  if (courseSnap.data()?.destroying === true) return BEING_DELETED();
  const pageRef = db.collection(COURSE_PAGES_COLLECTION).doc(courseId);
  const pageSnap = await pageRef.get();
  if (publicPageMark(normalizeCoursePage(courseId, pageSnap.data() ?? {})) !== sent.mark) return CHANGED();

  const mark = publicPageMark(checked.page);
  if (mark === sent.mark) return NextResponse.json({ saved: false, mark });

  // Written once more against the course and the page as they are inside the write: a change landing meanwhile is refused, not lost.
  const outcome = await db.runTransaction(async (tx) => {
    const course = await tx.get(courseRef);
    if (!course.exists) return "gone" as const;
    if (course.data()?.destroying === true) return "deleting" as const;
    const inside = await tx.get(pageRef);
    const stored = normalizeCoursePage(courseId, inside.data() ?? {});
    if (publicPageMark(stored) !== sent.mark) return "changed" as const;
    const fields = {
      ...checked.page,
      ...provenanceAfterSave(checked.page.weeklyThemes, stored),
      updatedAt: FieldValue.serverTimestamp(),
      updatedByUid: actor.uid,
    };
    if (inside.exists) tx.update(pageRef, fields);
    else tx.set(pageRef, fields);
    return "saved" as const;
  });
  if (outcome === "gone") return NO_COURSE();
  if (outcome === "deleting") return BEING_DELETED();
  if (outcome === "changed") return CHANGED();
  return NextResponse.json({ saved: true, mark });
}
