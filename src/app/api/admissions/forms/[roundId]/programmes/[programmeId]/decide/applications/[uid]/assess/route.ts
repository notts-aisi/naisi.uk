import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { runIntakeAssessment } from "@/lib/applications/intakes/decide/assess";
import { parseAssessPart } from "@/lib/applications/intakes/decide/parse";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/** The outside services can take minutes; the platform allows 300 seconds, as the combined form's equivalent routes ask for 290. */
export const maxDuration = 290;

/**
 * Run Pangram's check or Claude's read on ONE application: `{ part }`, an
 * admin's press and nothing else. Neither ever runs by itself, and neither
 * runs for every application.
 *
 * In order: a view-as session is refused first; the session (401); the ids;
 * the body (400); a throttle per account; then three steps that each ask
 * again: a transaction that asks who may (an admin alone: the intake's lead,
 * a reviewer, a member and the applicant are told "Not found"), whether the
 * term takes writes, and whether this part was run lately or is running
 * (429 or 409), and claims the part; the call to the service, which is the
 * combined form's own client; and a transaction that asks who may again and
 * writes what came back, with who ran it and when. What goes to either
 * service is the application's answers and nothing that names the person.
 */
export async function POST(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string; uid: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId, uid } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseAssessPart(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const hit = rateLimit(`intake-assess:${user.uid}:${clientIp(req)}`, 20, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  const done = await runIntakeAssessment(db, user, roundId, programmeId, uid, parsed.value.part);
  if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status, headers: NOT_KEPT });
  return NextResponse.json({ assessment: done.value }, { headers: NOT_KEPT });
}
