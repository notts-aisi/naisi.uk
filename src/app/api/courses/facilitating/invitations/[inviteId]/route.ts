import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { whyIn } from "@/lib/courses/facilitating/invitation";
import { answerInvitation } from "@/lib/courses/facilitating/invitationAnswer";
import { readInvitation } from "@/lib/courses/facilitating/invitationStore";
import * as I from "@/lib/courses/facilitating/invitationWords";
import * as W from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { rateLimit } from "@/lib/rateLimit";

/**
 * THE ANSWER TO AN INVITATION TO FACILITATE, from the person invited:
 * "Send" (yes, with why they would like to) or "I can’t this term" (no) on
 * their own page, `/learn/facilitate/invited/[inviteId]`.
 *
 *   POST - `{ answer: "yes" | "no", why? }`
 *
 * In order: a view-as session is refused first (the answer would be the
 * member's own); signed in (401); the invitation, which must be the caller's
 * own and must have gone: anything else, an id that names nothing included,
 * is "There is no invitation here" (404), so a guessed address learns
 * nothing; the body (400); a limit (429); then `answerInvitation`, which
 * writes the answer, and with a yes the standing that makes them one of the
 * course's facilitators, in one transaction, or refuses writing nothing (a
 * second answer, a yes before their main campus and a week confirmed since
 * the invitation, a yes without why: 409 or 400). Nobody is emailed.
 */

type Ctx = { params: Promise<{ inviteId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { inviteId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const invitation = isAddressableId(inviteId) ? await readInvitation(db, inviteId) : null;
  if (!invitation || invitation.uid !== user.uid || invitation.delivery === "not-sent") {
    return NextResponse.json({ error: I.NOT_AN_INVITATION }, { status: 404 });
  }

  const body = await readJsonBody(req);
  const answer = body?.answer;
  if (answer !== "yes" && answer !== "no") return NextResponse.json({ error: I.SAY_YES_OR_NO }, { status: 400 });
  const why = whyIn(body?.why);
  if (why === null) return NextResponse.json({ error: I.WHY_TOO_LONG }, { status: 400 });

  const hit = rateLimit(`facilitator-invitation-answer:${user.uid}`, 30, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: W.TOO_MANY }, { status: 429 });

  try {
    const outcome = await answerInvitation(db, user, inviteId, { answer, why }, new Date());
    if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    return NextResponse.json({ ok: true, answer: outcome.answer });
  } catch (err) {
    console.error("[facilitator invitation] could not record the answer", inviteId, err);
    return NextResponse.json({ error: I.COULD_NOT_ANSWER }, { status: 500 });
  }
}
