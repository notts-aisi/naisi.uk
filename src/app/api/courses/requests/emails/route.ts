import { NextResponse } from "next/server";
import { requestEmailSwitchOf } from "@/lib/courses/excused/alert";
import { REQUEST_EMAILS_REFUSAL } from "@/lib/courses/excused/words";
import { meetsLeadBar } from "@/lib/courses/programmeLead";
import { leadsACourseACardCarries } from "@/lib/courses/requests/load";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * "EMAIL ME ABOUT NEW REQUESTS", an admin's own switch on the Requests page:
 * whether they are emailed when somebody asks to be excused or to go to
 * another session (`src/lib/courses/excused/alert.ts`). On unless they switch
 * it off.
 *
 * The body is `{ on, which? }`: `on` true or false, and `which` the switch
 * (`REQUEST_EMAIL_SWITCHES`), the existing `excused` when left out, so a body
 * of `{ on }` does what it always did. `which: "team"` is the second switch,
 * "Email me about messages to the team" (off for an admin unless switched on, on for a standing lead of a
 * course a card can carry unless switched off: `wantsRequestEmails`). It writes one field on the caller's own
 * user document, `requestEmails.<which>`, and nothing else; there is no
 * way to spell another person here.
 *
 * WHO HAS WHICH: an admin has both. Somebody who stands as the lead of a
 * course a message from an "asked again" card can carry
 * (`leadsACourseACardCarries`, the Requests page's own test for drawing it)
 * has the second alone, because such a message emails them under it as it
 * emails an admin. A lead of a combined form's course alone, or of a run
 * being destroyed alone, is refused exactly as before: no message can email
 * them. Nobody else is emailed about a request, so nobody else has either.
 *
 * ORDER: a view-as session is refused first, then somebody signed out. An
 * admin: a body that is not a switch is refused. Anybody else: one 403 for
 * somebody below the lead's bar (`meetsLeadBar`, on the session), then one
 * for every body but a well-formed second switch, both before anything is
 * read; then one 403 for somebody who stands as the lead of no such course.
 * Nobody is emailed.
 */

export async function POST(req: Request) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const admin = user.role === "admin";
  // Anybody who could lead nothing is refused before anything is read, as the leads' own check is.
  if (!admin && !meetsLeadBar(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = null;
  }
  const body = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  const wellFormed = body !== null && !Object.keys(body).some((key) => key !== "on" && key !== "which") && typeof body.on === "boolean";
  const which = wellFormed ? requestEmailSwitchOf(body.which) : null;
  // Anybody but an admin: the second switch alone, asked before anything is read.
  if (!admin && which !== "team") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!body || !wellFormed || !which) return NextResponse.json({ error: REQUEST_EMAILS_REFUSAL.body }, { status: 400 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  if (!admin && !(await leadsACourseACardCarries(db, user))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  await db.collection("users").doc(user.uid).set({ requestEmails: { [which]: body.on } }, { merge: true });
  return NextResponse.json({ ok: true, on: body.on });
}
