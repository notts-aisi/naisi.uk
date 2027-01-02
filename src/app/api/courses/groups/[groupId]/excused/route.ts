import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { askToBeExcused } from "@/lib/courses/excused/ask";
import { KIND_UNKNOWN, ownPlaceIsOnIntake, readCourseOfGroup } from "@/lib/courses/fourChoices/intake";
import { COURSE_NOT_CHECKED, NO_MORE_REQUESTS } from "@/lib/courses/fourChoices/words";
import { parseAsk } from "@/lib/courses/excused/model";
import { EXCUSED_REFUSAL } from "@/lib/courses/excused/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * ASK TO BE EXCUSED from one session of your group, or several: somebody
 * holding a told place in the group, about sessions of it they are due at,
 * before a session or after it while its finished register says Absent,
 * until the programme closes (`src/lib/courses/excused/ask.ts`). Not
 * somebody who facilitates the group, who keeps the instant "Can't make it".
 *
 * The body is `{ sessionKeys, reason }`: the sessions by their registers'
 * keys ("w03"), and one short line of why, which admins read and nobody
 * else, and which is deleted when the programme closes (privacy v17). It
 * writes one request and NOTHING ON A REGISTER: an admin decides each week.
 * Once it is written, the admins who decide these are emailed that it has
 * arrived, never the reason (`src/lib/courses/excused/alert.ts`); no
 * facilitator, no lead and never the person.
 *
 * ORDER: a view-as session is refused first, then somebody signed out, then
 * an address that names no group and a body that is not an ask, before any
 * document is read; then the caller's own place, read by their own uid inside
 * the transaction that writes the request. Nobody can ask for anybody else:
 * there is no way to spell another person here. A group that is not there,
 * and one they are not in, are the same 404.
 *
 * ON AN INTAKE'S COURSE nobody asks: somebody whose own place is on one is
 * answered 409 and one sentence (`NO_MORE_REQUESTS`), before anything is
 * written, at the address of the group they are in now (here) and of any
 * other group of theirs (the ask, after its seat checks: the host of a week
 * they swapped into, a group they were in before a move), and says they will
 * miss a week with "Can't make it" instead,
 * which stores no reason. Requests stored before keep their states, and the
 * job that takes their reasons off when the programme closes keeps running.
 *
 * The course's kind is read ONCE, before anything else of the press
 * (`readCourseOfGroup`, which never throws), and handed to the ask: a
 * combined form's course is answered as it always was with the per-course
 * terms unread too. When the kind cannot be known the press is answered 500
 * and one sentence (`COURSE_NOT_CHECKED`) before anything is written, counted
 * or emailed (what is read first is the group and the terms, and, when the
 * group could not be read a moment before, the group and the run again in the
 * ask): no reason is ever stored on a course that may not offer the request.
 */

type Ctx = { params: Promise<{ groupId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { groupId } = await ctx.params;
  if (!isAddressableId(groupId)) return NextResponse.json({ error: EXCUSED_REFUSAL.notYours }, { status: 404 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = null;
  }
  const parsed = parseAsk(raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const course = await readCourseOfGroup(db, groupId);
  if (course?.kind === KIND_UNKNOWN) return NextResponse.json({ error: COURSE_NOT_CHECKED }, { status: 500 });
  if (course && (await ownPlaceIsOnIntake(db, course.runId, user.uid, course.kind, groupId))) return NextResponse.json({ error: NO_MORE_REQUESTS }, { status: 409 });

  const outcome = await askToBeExcused(db, user, groupId, parsed.value, new Date(), course);
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json({ ok: true, request: outcome.request });
}
