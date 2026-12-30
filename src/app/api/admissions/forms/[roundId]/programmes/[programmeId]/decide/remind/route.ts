import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { CHASE_BODY_NOT_READ } from "@/lib/applications/intakes/decide/chaseWords";
import { COULD_NOT_SEND_DECISION } from "@/lib/applications/intakes/decide/model";
import { parseRemind } from "@/lib/applications/intakes/decide/parse";
import { remindOffer } from "@/lib/applications/intakes/decide/remind";
import { remindGroupAnswer, testGroupReminder } from "@/lib/applications/intakes/decide/groupRemind";
import { remindAbout } from "@/lib/applications/intakes/decide/groupWaiting";
import { NOT_KEPT, idsOk, notConfigured, notFound, notSignedIn } from "@/lib/applications/intakes/review/routeKit";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { readJsonBody } from "@/lib/applications/applicant/requests";

/**
 * Remind one person of the offer they have not answered: `{ uid }`. It sends
 * them the offer again with its days unchanged and one line above it, at most
 * three times for one offer, through a claim on the offer's chase record, so
 * two presses send one email (`remindOffer` says how).
 *
 * What it writes: the chase record (`courseNudges/offerremind__…`: the claim,
 * then the count, who and when once the email went). Nothing of the decision
 * or the application.
 *
 * In order: a view-as session is refused; the session (401); the ids; the body
 * (400); a throttle; then a transaction that asks again who may (an admin or
 * the intake's lead, never on their own application: "Not found" for anybody
 * else), whether the term takes writes, whether the offer still waits for
 * their answer, the Accepted email's test, the day their group was promised
 * by, and the cap.
 *
 * `{ uid, about: "group" }` reminds them of their GROUP answer instead: the
 * group email Send groups asked them with, sent again with the same line
 * above it, at most three times for one group email, through a claim on its
 * own record (`courseNudges/groupremind__…`; `remindGroupAnswer` says how).
 * The same press on the same person, so the same route: who may, the order
 * of the gates and the answer's fields are the offer's. Its transaction asks
 * who may, the term, whether they wait for their group answer with no ask
 * for a different group open, whether they were moved since they were told,
 * week 1, the group email's test and the cap.
 *
 * `{ uid, about: "group", test: true }` is "Send me a test" in that Remind's
 * dialog: the same reminder, asked the same way less its test and its claim,
 * sent to the address on the presser's own session alone, and recorded as a
 * test of the group email's words (`testGroupReminder`). It answers the same
 * fields: `emailed` says whether the test reached the presser, `reminders`
 * how many they have had, unchanged. A `test` without `about: "group"`, or
 * one that is not `true`, is the body's 400.
 */
export async function POST(req: Request, ctx: { params: Promise<{ roundId: string; programmeId: string }> }) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return notSignedIn();
  const { roundId, programmeId } = await ctx.params;
  if (!idsOk(roundId, programmeId)) return notFound();
  const body = await readJsonBody(req);
  const parsed = parseRemind(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NOT_KEPT });
  const about = remindAbout(body);
  if (about === null) return NextResponse.json({ error: CHASE_BODY_NOT_READ }, { status: 400, headers: NOT_KEPT });
  const hit = rateLimit(`intake-chase-remind:${user.uid}:${clientIp(req)}`, 60, 10 * 60 * 1000);
  if (!hit.ok) return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429, headers: NOT_KEPT });
  const db = getAdminDb();
  if (!db) return notConfigured();
  try {
    const done =
      about === "group-test"
        ? await testGroupReminder(db, user, roundId, programmeId, parsed.value.uid)
        : about === "group"
          ? await remindGroupAnswer(db, user, roundId, programmeId, parsed.value.uid)
          : await remindOffer(db, user, roundId, programmeId, parsed.value.uid);
    if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status, headers: NOT_KEPT });
    return NextResponse.json({ ok: true, emailed: done.value.emailed, why: done.value.why, reminders: done.value.reminders }, { headers: NOT_KEPT });
  } catch (err) {
    console.error("[intake-chase] a reminder failed", roundId, programmeId, err);
    return NextResponse.json({ error: COULD_NOT_SEND_DECISION }, { status: 500, headers: NOT_KEPT });
  }
}
