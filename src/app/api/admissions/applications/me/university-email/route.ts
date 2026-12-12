import { NextResponse } from "next/server";
import { requireIntakeApplicant } from "@/lib/applications/intakes/applicantGate";
import { NOT_KEPT, throttle } from "@/lib/applications/intakes/apply/routeKit";
import { readJsonBody } from "@/lib/applications/applicant/requests";
import { setWaitingAccountUniversityEmail } from "@/lib/applications/applicant/uniEmailChange";
import { safeFunnelReturn } from "@/lib/authReturn";
import { POST as sendConfirmation } from "@/app/api/verify-email/send/route";

/**
 * A WAITING ACCOUNT ADDS OR CORRECTS ITS UNIVERSITY ADDRESS, and the confirmation goes.
 *
 *   POST { email, next? } - store the address on the caller's own account, unconfirmed, then send the confirmation
 *
 * It is the one request "Confirm it now" makes with a typed address, on the two pages that say an application is kept
 * back. It sits beside the application routes and not in `/api/verify-email/send` because that route is the site's
 * one SEND and answers an address without owning it (it sends the same reply whoever holds the address), while this
 * one CHANGES an account: it needs the applicant's gate (a view-as session is refused first, a signed-out caller
 * is a 401) and a transaction on the account's own record.
 *
 * What it does, in order: the gate, a throttle, the address (`setWaitingAccountUniversityEmail`: the validator, one
 * address per account is held where it matters, at the confirmation link and in the send route, not by refusing
 * here; the lock after a bounce; only a waiting account whose address is not confirmed), and then the
 * send, by calling the send route itself with this request's own session and address (its limits on how often a
 * confirmation may be sent apply, and the email and the way back are exactly what the plain button sends). The
 * address is stored before the send, so a send that fails leaves it where the plain button can send again. A taken
 * address is stored too, unconfirmed, and answered exactly as a free one: the confirmation link refuses an address
 * another account has confirmed, and the send route tells that inbox, not this caller.
 *
 * Nothing but the caller's own account is read or written: the uid is the session's, never the request's.
 */
export async function POST(req: Request) {
  const caller = await requireIntakeApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;

  const slowed = throttle(req, user.uid, "send");
  if (slowed) return slowed;

  const body = await readJsonBody(req);
  if (!body || typeof body.email !== "string") return NextResponse.json({ error: "Type your university email." }, { status: 400, headers: NOT_KEPT });
  // A way back, held to the funnel's own list here and again by the send route; anything else is left out.
  const next = typeof body.next === "string" ? (safeFunnelReturn(body.next) ?? undefined) : undefined;

  let stored;
  try {
    stored = await setWaitingAccountUniversityEmail(db, user.uid, body.email);
  } catch (err) {
    console.error("[intake-apply] could not store a waiting account's university email", err);
    return NextResponse.json({ error: "We could not save that address. Try again in a moment." }, { status: 500, headers: NOT_KEPT });
  }
  if (!stored.ok) return NextResponse.json({ error: stored.error }, { status: stored.status, headers: NOT_KEPT });

  // The site's one send, called as the plain button calls it: the same session, the same address, the same way back.
  // Only what the send route reads: the session cookie and the caller's address for its own throttles.
  const headers = new Headers({ "content-type": "application/json" });
  for (const name of ["cookie", "x-forwarded-for", "x-real-ip"]) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  const forwarded = await sendConfirmation(
    new Request(new URL("/api/verify-email/send", req.url), {
      method: "POST",
      headers,
      body: JSON.stringify({ email: stored.address.toLowerCase(), preferredName: stored.preferredName, ...(next ? { next } : {}) }),
    }),
  );
  const told = (await forwarded.json().catch(() => ({}))) as { sent?: unknown; error?: unknown };
  if (forwarded.status < 200 || forwarded.status >= 300) {
    // The address is stored; only the email did not go, and the plain button can send it again.
    const error = typeof told.error === "string" ? told.error : "We could not send the link. Try again in a moment.";
    return NextResponse.json({ error }, { status: forwarded.status, headers: NOT_KEPT });
  }
  // The same body whether the address was free or held by another account: nothing here says which.
  return NextResponse.json({ ok: true, sent: told.sent !== false }, { headers: NOT_KEPT });
}
