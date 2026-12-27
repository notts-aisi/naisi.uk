import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { readPreview, readSentOffer } from "@/lib/applications/intakes/decide/read";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn, throttleStaffRead } from "@/lib/applications/intakes/review/routeKit";

/**
 * "Preview email": the email one waiting decision would send, exactly as that
 * person would get it, with no address in the answer. `?uid=` names the
 * application. A place that could not go now (no day for groups to go out, or
 * the day to reply by gone) is answered with the sentence its send would be
 * refused with (409).
 *
 * "Read the email" (`?uid=…&sent=1`): a place's email as that person was sent
 * it, the subject and plain-text part its send kept, or for a place sent
 * before copies were kept, the email drawn from today's words under the line
 * that says so (`readSentOffer`).
 *
 * A decider's alone; everybody else is told "Not found". Reads only; a view-as
 * session is refused first.
 */
export async function GET(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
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
  const query = new URL(req.url).searchParams;
  const uid = query.get("uid") ?? "";
  try {
    if (query.get("sent") === "1") {
      const sent = await readSentOffer(db, user, roundId, programmeId, uid);
      if (!sent.ok) return NextResponse.json({ error: sent.error }, { status: sent.status, headers: NOT_KEPT });
      const shown = sent.value;
      return NextResponse.json(
        shown.kept ? { kept: true, subject: shown.subject, text: shown.text } : { kept: false, note: shown.note, email: shown.email },
        { headers: NOT_KEPT },
      );
    }
    const view = await readPreview(db, user, roundId, programmeId, uid);
    if (!view.ok) return NextResponse.json({ error: view.error }, { status: view.status, headers: NOT_KEPT });
    const { subject, greeting, first, paragraphs, button, signOff, link, offer } = view.value;
    return NextResponse.json({ subject, greeting, first, paragraphs, button, signOff, link, offer }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-decide] preview failed", roundId, programmeId, err);
    return notFound();
  }
}
