import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { canRunTerm } from "@/lib/applications/access";
import { parseNewTerm } from "@/lib/applications/intakes/parse";
import { ONLY_ADMINS_MAKE_TERMS, createPerCourseTerm } from "@/lib/applications/intakes/write";

/**
 * Make a term whose courses each take their own applications. Admin only.
 *
 * In order: a view-as session is refused; the session (401); an admin (403),
 * decided before the body is read; the body (400: a name, and a first and a
 * last day that are real calendar dates in that order); then the term is
 * made (`createPerCourseTerm`): a draft admission round carrying
 * `formVersion: 3`, with no courses and no shared sections on it yet. It
 * answers with the new term's id. Nobody is emailed.
 */
export async function POST(req: Request) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canRunTerm(user)) return NextResponse.json({ error: ONLY_ADMINS_MAKE_TERMS }, { status: 403 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const parsed = parseNewTerm(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const created = await createPerCourseTerm(db, user, parsed.value);
  if (!created.ok) return NextResponse.json({ error: created.error }, { status: created.status });
  return NextResponse.json({ id: created.value.id }, { status: 201 });
}
