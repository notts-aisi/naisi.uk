import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { readReadyToSend } from "@/lib/applications/intakes/decide/read";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn, throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";

/**
 * Ready to send, On hold and Interviews for one intake, for its deciders alone
 * (an admin, or this intake's lead): each decided, unsent application with its
 * outcome, who decided it, whether its email's test is current, and the tests
 * of every kind; the day places sent from now ask to be answered by, and why
 * no place can go now, when none can, with whether offers are held by the
 * hosting config (`offersHeld`, `src/lib/applications/intakes/offerHold.ts`). A reviewer, the lead of another intake, a member and the
 * applicant are told "Not found". Reads only; a view-as session is refused
 * first.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const slow = throttleStaffRead(user.uid);
  if (slow) return slow;
  const db = getAdminDb();
  if (!db) return notConfigured();
  const view = await readReadyToSend(db, user, roundId, programmeId);
  if (!view.ok) return NextResponse.json({ error: view.error }, { status: view.status, headers: NOT_KEPT });
  const { role, course, term, ready, onHold, interviews, tests, emailNotSent, sendable, sharedInbox, replyBy, placesBlocked, offersHeld, groups, groupRequired } = view.value;
  return NextResponse.json(
    { role, course, term, ready, onHold, interviews, tests, emailNotSent, sendable, sharedInbox, replyBy, placesBlocked, offersHeld, groups, groupRequired },
    { headers: NOT_KEPT },
  );
}
