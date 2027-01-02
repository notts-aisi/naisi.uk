import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { NO_SWAP, swapSession, type SwapAnswer } from "@/lib/courses/fourChoices/swap";
import { SWAP_REFUSAL } from "@/lib/courses/fourChoices/words";
import { isMoveWeek } from "@/lib/courses/groupsByWeek";
import { getAdminDb } from "@/lib/firebase/admin";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * GO TO ANOTHER GROUP'S SESSION THIS WEEK, from the person's own session
 * card, on an intake's course: `POST { weekNumber, groupId }`, the week and
 * the group whose session they go to. It happens at once: nobody approves it.
 * Going back is the person's own cancel (`../visit/cancel`), until the
 * earlier of the two sessions starts.
 *
 * ONLY THEIR OWN: the place read is the caller's own on this run (`uid` is
 * the session's, never sent, and no body field names a person), held to the
 * live bar. ORDER: a view-as session is refused first, then somebody signed
 * out, then the body (the week and the group, and nothing else) before
 * anything is read, then the caller's place and the run. Everything that is
 * not a place of theirs on an intake's course that can go to another session
 * is the one 404, never a word about the run; what the save checks and
 * writes is `src/lib/courses/fourChoices/swap.ts`'s.
 *
 * Answers `{ ok: true, visit: { weekNumber, groupId, until, told }, emailed }`.
 * After the write the host group's facilitators and the home group's are
 * emailed in the visit's own emails; never the person. `told` names them as
 * the person is shown names, and `emailed` says whether every one of those
 * emails went, so the page says "have been told" only when it is true.
 */

type Ctx = { params: Promise<{ runId: string }> };

export type SwapReply = SwapAnswer;

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { runId } = await ctx.params;
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = null;
  }
  const body = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!body || Object.keys(body).some((key) => key !== "weekNumber" && key !== "groupId")) {
    return NextResponse.json({ error: SWAP_REFUSAL.body }, { status: 400 });
  }
  if (!isMoveWeek(body.weekNumber)) return NextResponse.json({ error: SWAP_REFUSAL.week }, { status: 400 });
  if (typeof body.groupId !== "string" || !isAddressableId(body.groupId)) return NextResponse.json({ error: SWAP_REFUSAL.group }, { status: 400 });
  if (!isAddressableId(runId) || !isNamedWithStanding(user, "courseEnrolments.uid", user.uid)) {
    return NextResponse.json({ error: NO_SWAP.error }, { status: NO_SWAP.status });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const outcome = await swapSession(db, { runId, uid: user.uid, weekNumber: body.weekNumber, groupId: body.groupId, actor: user, now: new Date() });
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  const reply: SwapReply = { ok: true, visit: outcome.visit, emailed: outcome.emailed };
  return NextResponse.json(reply);
}
