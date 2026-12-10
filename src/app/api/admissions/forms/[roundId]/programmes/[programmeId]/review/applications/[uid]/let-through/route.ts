import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { sendIntakeConfirmation } from "@/lib/email/intakeConfirmation";
import { letKeptBackThrough } from "@/lib/applications/intakes/review/letThrough";
import { COULD_NOT_SAVE_REVIEW } from "@/lib/applications/intakes/review/model";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { idsOk, NOT_KEPT, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";

/**
 * Let one application through from "Sent, waiting for a check". An admin's
 * alone: a lead of the intake is told so, anybody else is told "Not found".
 *
 *   POST - an optional body, `{ anyway: true }`: the admin's second press, after being told the questions changed
 *          so that some answers no longer match. It takes nothing else from the request but the ids in the address.
 *
 * In order: a view-as session is refused; the session (401); the ids; then ONE
 * transaction (`letKeptBackThrough`) that asks again who the caller is, whether
 * the term takes writes and whether the application is still kept back. The
 * one receipt email, which was held back at the send, goes after it commits,
 * once: a second press finds nothing kept back and is refused first.
 */
export async function POST(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string; uid: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId, uid } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const db = getAdminDb();
  if (!db) return notConfigured();
  // Only a strict `true` is the second press; no body, or any other, is the first.
  const anyway = (await readJsonBody(req))?.anyway === true;
  let through: Awaited<ReturnType<typeof letKeptBackThrough>>;
  try {
    through = await letKeptBackThrough(db, user, roundId, programmeId, uid, new Date(), anyway);
  } catch (err) {
    console.error("[intake-review] could not let an application through", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SAVE_REVIEW }, { status: 500, headers: NOT_KEPT });
  }
  if (!through.ok) return NextResponse.json({ error: through.error, ...(through.noLongerFits ? { noLongerFits: true } : {}) }, { status: through.status, headers: NOT_KEPT });
  const { to, course, term, wording } = through.value;
  if (to) {
    try {
      await sendIntakeConfirmation({ to, termId: roundId, intakeId: programmeId, course, term, wording, actorUid: uid });
    } catch (err) {
      console.error("[intake-review] the receipt email did not go", roundId, programmeId, mailFailureCodes(err));
    }
  }
  return NextResponse.json({ ok: true }, { headers: NOT_KEPT });
}
