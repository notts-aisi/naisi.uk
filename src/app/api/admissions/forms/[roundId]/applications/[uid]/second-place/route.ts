import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { canRunTerm } from "@/lib/applications/access";
import {
  ONLY_ADMINS_SECOND_PLACE,
  giveSecondPlace,
  loadSecondPlace,
  parseSecondPlace,
  takeSecondPlaceBack,
} from "@/lib/applications/intake/secondPlace";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser, type SessionUser } from "@/lib/firebase/session";

/**
 * A SECOND PLACE for one person, once decisions have gone out: the box beside
 * their application where the Placement box stood before decision day. The
 * rules are in `src/lib/applications/intake/secondPlace.ts`.
 *
 *   GET                              what they hold, and any second place
 *   PUT    { programmeId, reason, message }   give one on another programme, with the admin's own message to them
 *   DELETE { programmeId, reason }   take one back, while they have no row on its run
 *
 * PUT writes an Accept and the exception onto the decision document and one
 * line to the course log, in one transaction, and then emails the person the
 * admin's own message (required: a blank one is refused before anything is
 * read); DELETE takes both back and writes its own line and emails nobody. The
 * person's own application is never written.
 *
 * Only an admin, refused before anything is read; a view-as session is
 * refused before a PUT or a DELETE, and the body is checked before the form
 * is read. Not found for anybody with no sent application, and for the
 * admin's own.
 */
type Ctx = { params: Promise<{ roundId: string; uid: string }> };

const noStore = { "Cache-Control": "no-store" };

export async function GET(_req: Request, ctx: Ctx) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canRunTerm(user)) return NextResponse.json({ error: ONLY_ADMINS_SECOND_PLACE }, { status: 403 });
  const { roundId, uid } = await ctx.params;
  if (!isAddressableId(roundId) || !isAddressableId(uid)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const result = await loadSecondPlace(db, user, roundId, uid);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ secondPlace: result.secondPlace }, { headers: noStore });
}

/** A PUT or a DELETE, once its handler has refused a view-as session and anybody but an admin. */
async function write(req: Request, ctx: Ctx, user: SessionUser, takingBack: boolean) {
  const { roundId, uid } = await ctx.params;
  if (!isAddressableId(roundId) || !isAddressableId(uid)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = parseSecondPlace(body, takingBack);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });
  const input = { programmeId: parsed.programmeId, reason: parsed.reason };
  const result = takingBack
    ? await takeSecondPlaceBack(db, user, roundId, uid, input)
    : await giveSecondPlace(db, user, roundId, uid, { ...input, message: parsed.message });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ secondPlace: result.secondPlace, ...(result.mail ? { emailed: result.mail.sent, why: result.mail.why } : {}) }, { headers: noStore });
}

export async function PUT(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canRunTerm(user)) return NextResponse.json({ error: ONLY_ADMINS_SECOND_PLACE }, { status: 403 });
  return write(req, ctx, user, false);
}

export async function DELETE(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canRunTerm(user)) return NextResponse.json({ error: ONLY_ADMINS_SECOND_PLACE }, { status: 403 });
  return write(req, ctx, user, true);
}
