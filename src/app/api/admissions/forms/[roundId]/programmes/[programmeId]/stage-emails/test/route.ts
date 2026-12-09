import { NextResponse } from "next/server";
import { mailFailureCodes } from "@/lib/logging/mailFailureCodes";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { idsOk, notConfigured, notFound, notSignedIn, NOT_KEPT } from "@/lib/applications/intakes/review/routeKit";
import { COULD_NOT_TEST_STAGE } from "@/lib/applications/intakes/stageEmail/model";
import { pressStageTest } from "@/lib/applications/intakes/stageEmail/press";
import { parseTestRequest } from "@/lib/applications/intakes/stageEmail/request";
import { rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * "Send me a test" of an email by stage.
 *
 *   POST - `{ group, subject, body, draftId? }`. The message goes to the
 *          address on the CALLER'S session and nowhere else, as the first
 *          person of the group would get it (their name, their own link),
 *          its subject marked as a test. When it was delivered, the stage
 *          email's record gets the words and a fingerprint of them, and
 *          `recordId` comes back for the send to name.
 *
 * In order: a view-as session is refused (the address would be the member's);
 * the session (401); the body, so an unknown `{...}` or an empty subject is a
 * 400 for every session before anything is read; the rate limit; who may
 * (404, asked again inside the transaction that records the test).
 * Answers `{ ok, recordId, sentTo }`: the caller's own address, and no one else's.
 */

type Ctx = { params: Promise<{ roundId: string; programmeId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const { roundId, programmeId } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const db = getAdminDb();
  if (!db) return notConfigured();

  const parsed = parseTestRequest(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  if (!idsOk(roundId, programmeId)) return notFound();

  const hit = rateLimit(`intake-stage-test:${user.uid}`, 20, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });

  try {
    const done = await pressStageTest(db, user, roundId, programmeId, parsed.value);
    if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status, headers: NOT_KEPT });
    return NextResponse.json({ ok: true, recordId: done.value.recordId, sentTo: done.value.sentTo }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-stage-email] the test did not go", roundId, programmeId, mailFailureCodes(err));
    return NextResponse.json({ error: COULD_NOT_TEST_STAGE }, { status: 500, headers: NOT_KEPT });
  }
}
