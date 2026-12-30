import { NextResponse } from "next/server";
import { isAddressableId } from "@/lib/addressableId";
import { cannotGoForGoodWords } from "@/lib/applications/intakes/placing/sendWords";
import { programmeLedBy } from "@/lib/courses/programmeLead";
import { intakeOfRun } from "@/lib/courses/sendGroups/intake";
import { deleteEmptyGroup, removalOf } from "@/lib/courses/sendGroups/remove";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * REMOVING A GROUP OF AN INTAKE THAT NOBODY IS IN, from its placing board.
 *
 *   GET     whether removing it now would delete it: `{ deletes }`
 *   DELETE  delete it, when nothing names it (`deleteEmptyGroup`)
 *
 * THE ONE DELETE OF A GROUP OUTSIDE THE RUN'S DESTROY. A group nobody is in
 * that has never held a session (no register; no seat that names it now, nor
 * any week, visit or group a person was last told about; no facilitator told
 * about it; and nothing else on the run naming it, read strictly in one
 * transaction: `src/lib/courses/sendGroups/remove.ts`, which says what it
 * cannot see) is deleted, its own document and nothing else. Any other is
 * closed and kept through the archive route beside this one, which the board
 * presses itself; this route never archives, and refuses (409) a delete when
 * anything names the group by the time it reads, writing nothing.
 *
 * WHO: only an ADMIN deletes. The intake's lead removes a group too, but
 * always by archiving it (the board presses the archive route for them,
 * whatever the group's history), so this route asks them nothing: GET says
 * `deletes: false` to the lead of the intake naming the group's run, and the
 * DELETE refuses them as anybody else. View-as is refused first on the
 * DELETE. Who is decided before the group is said to be there or not.
 *
 * ONLY ON A RUN AN INTAKE NAMES (`intakeOfRun`): a group of any other run is
 * archived from its own page as before, and this route answers it as not
 * there. Nobody is emailed.
 */

type Ctx = { params: Promise<{ groupId: string }> };

export type RemovalAnswer = { deletes: boolean };

export async function GET(_req: Request, ctx: Ctx) {
  const { groupId } = await ctx.params;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const groupRef = isAddressableId(groupId) ? db.collection("courseGroups").doc(groupId) : null;
  const groupSnap = groupRef ? await groupRef.get() : null;
  const runId = groupSnap?.exists ? groupSnap.data()?.runId : null;
  const run = typeof runId === "string" && isAddressableId(runId) ? runId : null;
  // Who, before the group is said to be there: an admin, or the lead of the programme naming its run.
  const admin = actor.role === "admin";
  if (!admin && !(run !== null && (await programmeLedBy(db, actor, run)) !== null)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!groupSnap?.exists || run === null || !(await intakeOfRun(db, run))) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }
  // The lead always archives: nothing about what names the group is read for them.
  if (!admin) {
    const answer: RemovalAnswer = { deletes: false };
    return NextResponse.json(answer);
  }
  const outcome = await removalOf(db, groupId);
  if (outcome.kind === "gone") return NextResponse.json({ error: "Group not found" }, { status: 404 });
  const answer: RemovalAnswer = { deletes: outcome.kind === "deleted" };
  return NextResponse.json(answer);
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { groupId } = await ctx.params;
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  // Only an admin deletes a group; decided on the session alone, before anything is read.
  if (actor.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const groupRef = isAddressableId(groupId) ? db.collection("courseGroups").doc(groupId) : null;
  const groupSnap = groupRef ? await groupRef.get() : null;
  const runId = groupSnap?.exists ? groupSnap.data()?.runId : null;
  if (!groupSnap?.exists || typeof runId !== "string" || !isAddressableId(runId) || !(await intakeOfRun(db, runId))) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }

  const outcome = await deleteEmptyGroup(db, groupId);
  if (outcome.kind === "gone") return NextResponse.json({ error: "Group not found" }, { status: 404 });
  if (outcome.kind !== "deleted") {
    // Something names it now, or it was archived meanwhile: nothing is written.
    return NextResponse.json({ error: cannotGoForGoodWords(outcome.name.trim() || "This group"), deleted: false }, { status: 409 });
  }
  return NextResponse.json({ ok: true, deleted: true });
}
