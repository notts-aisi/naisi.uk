import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { COULD_NOT_SEND_DECISION } from "@/lib/applications/intakes/decide/model";
import { parseRemindEveryone } from "@/lib/applications/intakes/decide/parse";
import { remindEveryone } from "@/lib/applications/intakes/decide/remind";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Remind everyone who hasn't answered: `{ hours, emails }`, the hours chosen
 * (24, 48 or 72) and how many people the dialog said it emails. Everything is
 * read again (the intake, the offers' chase records and the email log, for
 * counts only); a number that is not the one shown is refused, so nobody is
 * emailed by a count they did not see. Each person then gets exactly what
 * Remind sends them, through its claim and its cap (`remindEveryone`).
 *
 * What it writes: each person's chase record, as Remind writes it. The answer
 * is counts: how many were emailed, how many failed, how many were skipped.
 *
 * In order: a view-as session is refused; the session (401); the ids; the body
 * (400); a throttle; then who may (an admin or the intake's lead, asked of the
 * term before anything of the intake is read: "Not found" for anybody else),
 * whether the term takes writes and the Accepted email's test.
 */
export async function POST(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const parsed = parseRemindEveryone(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const hit = rateLimit(`intake-chase-remind-everyone:${user.uid}:${clientIp(req)}`, 10, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const done = await remindEveryone(db, user, roundId, programmeId, parsed.value);
    if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status, headers: NOT_KEPT });
    return NextResponse.json({ ok: true, emailed: done.value.emailed, failed: done.value.failed, skipped: done.value.skipped }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-chase] remind everyone failed", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_DECISION }, { status: 500, headers: NOT_KEPT });
  }
}
