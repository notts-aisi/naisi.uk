import { NextResponse } from "next/server";
import { committeeRows } from "@/lib/courses/facilitatorNotes/committee";
import { forAdmin } from "@/lib/courses/facilitatorNotes/reader";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * SUGGESTED FOR THE COMMITTEE, FOR AN ADMIN: `GET
 * /api/admin/committee-suggestions`. The people facilitators picked out as
 * "One for the committee" after a session, on every course, one row a
 * person: their latest open suggestion, who wrote it and when, its note, how
 * many more there are, and the sessions they came to on that course. The
 * Flags page's second view draws it (`?view=suggested`).
 *
 * Admins only, decided on the session before anything is read: a view-as
 * session is the member's, and no member is an admin. The rows are read
 * through the notes' own reader for an admin (`forAdmin`), which never lists
 * the admin's own suggestions. It reads no flag, so it records no opening,
 * and it writes nothing. A press on a row is `./[uid]/route.ts`.
 */

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (user.role !== "admin") {
    return NextResponse.json({ error: "Only an admin can read who was suggested for the committee." }, { status: 403 });
  }
  const db = getAdminDb();
  const reader = forAdmin(user, db);
  if (!db || !reader) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  try {
    const people = await committeeRows(reader);
    return NextResponse.json({ people }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[committee-suggestions] the list could not be read:", err);
    return NextResponse.json({ error: "Could not read who was suggested for the committee." }, { status: 500 });
  }
}
