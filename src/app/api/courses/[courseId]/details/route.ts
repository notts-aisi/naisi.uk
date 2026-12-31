import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { MAX_DETAILS_SAVE_CHARS, detailsMark, detailsOfCourse, readSentDetails, type CourseDetails } from "@/lib/courses/courseOwnPages/details";
import { courseOwnPagesGate } from "@/lib/courses/courseOwnPages/gate";
import { COURSE_PAGE_WORDS } from "@/lib/courses/weekEditor/words/coursePages";
import { COURSE_DETAILS_WORDS as W } from "@/lib/courses/weekEditor/words/courseDetails";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { normalizeCourse } from "@/lib/firestore/courses";

/**
 * SAVING A COURSE'S DETAILS FROM THE EDITOR, IN PLACE.
 *
 *   PUT ...  { mark, title?, tagline, estimatedWeeklyHours, crest, colour, credit }:
 *            the six as Course details holds them, and the mark of the six as
 *            the page opened on them (`detailsMark`).
 *
 * Six fields the course document already has, and nothing new, stored on the
 * course and read wherever the course is (the public pages keep a read for at
 * most a minute; a term's own pitch or crest, and the public page's own
 * headline, are drawn in their place where set). No draft, no earlier
 * version, no lock: two people saving meet the mark's refusal. Nobody is
 * emailed.
 *
 * WHO: an admin, or the lead of an intake of this course that is not over,
 * while they stand (`courseOwnPagesGate`); never a facilitator, a reviewer,
 * the lead of another course or of a programme on a combined form. A view-as
 * session and a missing session are refused first, then the gate, before the
 * body or the course is read; everybody else meets the same 403.
 *
 * THE NAME IS AN ADMIN'S: a request from anybody who is not an admin (decided
 * from the session, never from what was sent) that carries a name other than
 * the stored one, a blank one or one over the name's limit among them, is
 * refused whole (403, in its own words) before the name's own checks, and
 * none of the other five is saved either. One that carries the stored name,
 * or none, saves the other five and leaves the name. An admin's blank or
 * over-long name is refused by the name's own checks (400).
 *
 * REFUSED, and nothing written:
 *  - a field over its cap, or not a crest or a colour the site knows (400, the
 *    check's own sentence), before the course is read;
 *  - a course that is not there (404), or being deleted (409: the destroy
 *    confirms by the name, so nothing may change under it);
 *  - details that changed since the page opened them (409), checked here and
 *    again inside the write. The course keeps no record of who changed its
 *    details, so the refusal names nobody.
 *
 * WRITES the fields as read by the check, never the request, through the
 * Admin SDK, with `updatedAt`. A Save that changes nothing writes nothing.
 * The older course page's own writers of the same fields stay as they are.
 *
 * ANSWERS `{ saved, mark }`: whether it wrote, and the mark of the details as
 * stored now, for the page's next Save.
 */

type Params = { params: Promise<{ courseId: string }> };

const FORBIDDEN = () => NextResponse.json({ error: "Forbidden" }, { status: 403 });
const NO_COURSE = () => NextResponse.json({ error: W.noCourse }, { status: 404 });
const BEING_DELETED = () => NextResponse.json({ error: W.beingDeleted }, { status: 409 });
const CHANGED = () => NextResponse.json({ error: COURSE_PAGE_WORDS.changed(W.pageName) }, { status: 409 });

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
  const admin = access.who === "admin";

  // The body, before anything of the course is read.
  let text: string;
  try {
    text = await req.text();
  } catch {
    return NextResponse.json({ error: W.body }, { status: 400 });
  }
  if (text.length > MAX_DETAILS_SAVE_CHARS) return NextResponse.json({ error: W.tooBig(MAX_DETAILS_SAVE_CHARS) }, { status: 400 });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: W.body }, { status: 400 });
  }
  const sent = readSentDetails(raw, admin);
  if ("error" in sent) return NextResponse.json({ error: sent.error }, { status: 400 });

  // The course, and its details as stored.
  if (!isAddressableId(courseId)) return NO_COURSE();
  const ref = db.collection("courses").doc(courseId);
  const snap = await ref.get();
  if (!snap.exists) return NO_COURSE();
  const data = snap.data() ?? {};
  if (data.destroying === true) return BEING_DELETED();
  const stored = detailsOfCourse(normalizeCourse(courseId, data));

  // The name is an admin's: anybody else's request naming another is refused whole.
  if (!admin && sent.details.title !== null && sent.details.title !== stored.title.trim()) {
    return NextResponse.json({ error: W.nameByAdmin }, { status: 403 });
  }
  if (detailsMark(stored) !== sent.mark) return CHANGED();

  const next: CourseDetails = { ...sent.details, title: admin && sent.details.title !== null ? sent.details.title : stored.title };
  const mark = detailsMark(next);
  if (mark === sent.mark) return NextResponse.json({ saved: false, mark });

  // Written once more against the course as it is inside the write: a change landing meanwhile is refused, not lost.
  const outcome = await db.runTransaction(async (tx) => {
    const inside = await tx.get(ref);
    if (!inside.exists) return "gone" as const;
    const latest = inside.data() ?? {};
    if (latest.destroying === true) return "deleting" as const;
    if (detailsMark(detailsOfCourse(normalizeCourse(courseId, latest))) !== sent.mark) return "changed" as const;
    const { title, ...five } = next;
    tx.update(ref, { ...five, ...(admin ? { title } : {}), updatedAt: FieldValue.serverTimestamp() });
    return "saved" as const;
  });
  if (outcome === "gone") return NO_COURSE();
  if (outcome === "deleting") return BEING_DELETED();
  if (outcome === "changed") return CHANGED();
  return NextResponse.json({ saved: true, mark });
}
