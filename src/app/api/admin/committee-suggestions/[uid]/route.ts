import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { COMMITTEE_SETTLE_HOWS, settleCommittee, type CommitteeSettleHow } from "@/lib/courses/facilitatorNotes/committee";
import { forAdmin } from "@/lib/courses/facilitatorNotes/reader";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * SETTLE ONE PERSON ON "SUGGESTED FOR THE COMMITTEE": `POST
 * /api/admin/committee-suggestions/[uid]` with `{ how }`.
 *
 *  - `"not-now"`: Not now. Takes them off the list and sets nothing else.
 *  - `"flag"`: sent by the Flags page once the admin's Prioritise flag has
 *    been saved through the flag routes, so the list catches up. This route
 *    sets no flag and reads none.
 *
 * Either is stamped, with the admin and the time, on every report holding an
 * open suggestion about the person (`settleCommittee`, through the store's
 * own patch). A suggestion in a report written later is open again.
 *
 * Admins only: view-as first, then the session and the admin bar, then the
 * body, before anything is read. Never about the admin themselves, whose own
 * suggestions the list never shows. Answers `{ ok: true }` whether or not
 * anything was still open (another admin may have settled it first: the end
 * is the same), and nothing about the person. Nobody is emailed.
 */

type Ctx = { params: Promise<{ uid: string }> };

const NO_HOW = "Say how it was settled: not now, or the Prioritise flag.";

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (user.role !== "admin") {
    return NextResponse.json({ error: "Only an admin can decide who was suggested for the committee." }, { status: 403 });
  }

  const { uid } = await ctx.params;
  if (!uid || !isAddressableId(uid)) return NextResponse.json({ error: "No member with that id." }, { status: 404 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const how = body && typeof body === "object" && !Array.isArray(body) ? (body as { how?: unknown }).how : undefined;
  if (!COMMITTEE_SETTLE_HOWS.includes(how as CommitteeSettleHow)) return NextResponse.json({ error: NO_HOW }, { status: 400 });

  if (uid === user.uid) {
    return NextResponse.json({ error: "A suggestion about you is for another admin to decide." }, { status: 400 });
  }

  const db = getAdminDb();
  const reader = forAdmin(user, db);
  if (!db || !reader) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  try {
    await settleCommittee(reader, uid, how as CommitteeSettleHow);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[committee-suggestions] could not settle:", uid, err);
    return NextResponse.json({ error: "That didn’t save. Try again." }, { status: 500 });
  }
}
