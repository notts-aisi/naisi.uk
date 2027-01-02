import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import {
  courseApplicationId,
  normalizeCourseApplication,
  projectCourseApplicationForOwner,
  type OwnCourseApplication,
} from "@/lib/firestore/courseApplications";

/**
 * `GET /api/courses/runs/[runId]/applications/mine`: the caller's own
 * application to one run, for the apply form on the course's apply page
 * (`useMyApplication`).
 *
 * ONLY THE CALLER'S OWN ROW. It is read at the one id built from the
 * session's uid, and the row's stored `uid` has to be the caller's as well:
 * the id is construct-only and never parsed, so the stored field is the
 * check. There is no way to spell another person's application here, and no
 * run, group or list is read.
 *
 * WHAT IS SENT is `projectCourseApplicationForOwner`: what the person wrote
 * (their answers and the times they can make), where the application stands,
 * and when it was made and last written. The rest of the row stays on the
 * server, what staff write about the person above all (see
 * `OwnCourseApplication` in `src/lib/firestore/courseApplications.ts`).
 *
 * `{ application: null }` when the caller has no row on the run. The form is
 * then drawn, and the apply route's own 409 is the boundary for a row this
 * answer did not show.
 *
 * Any account with a session may ask, a pending or a refused one included:
 * what the apply page draws for each is the page's to decide. A view-as
 * session reads as the person viewed, as every other read does; this writes
 * nothing. `no-store` on every answer: it is one person's, and it changes
 * when they submit, edit or withdraw.
 *
 * Reads only. Nobody is emailed.
 */

type Ctx = { params: Promise<{ runId: string }> };

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(_req: Request, ctx: Ctx) {
  const { runId } = await ctx.params;

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401, headers: NO_STORE });
  }
  if (!runId || !isAddressableId(runId)) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Server not configured" }, { status: 500, headers: NO_STORE });
  }

  try {
    const snap = await db
      .collection("courseApplications")
      .doc(courseApplicationId(runId, user.uid))
      .get();
    const row = snap.exists ? normalizeCourseApplication(snap.id, snap.data() ?? {}) : null;
    const application: OwnCourseApplication | null =
      row !== null && row.uid === user.uid ? projectCourseApplicationForOwner(row) : null;
    return NextResponse.json({ application }, { headers: NO_STORE });
  } catch (err) {
    console.error("[courses own application] read failed", runId, user.uid, err);
    return NextResponse.json(
      { error: "Could not load your application." },
      { status: 500, headers: NO_STORE },
    );
  }
}
