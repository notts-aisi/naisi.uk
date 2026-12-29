import "server-only";
import { seeItAsGate } from "@/lib/courses/seeItAs/gate";
import { seeAsPath, type SeeAsPage } from "@/lib/courses/seeItAs/roles";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { RunAccess } from "../runAccess";

/**
 * "SEE IT AS" ON A MEMBER'S OWN PAGE: the address of the same page for a
 * participant, for whoever "See it as" admits (an admin, or the lead of the
 * programme or intake that names the run while they stand, `seeItAsGate`),
 * and null for everybody else and in any view-as session (the admin there is
 * the member). Asked by the member's week page, Start here and the Glossary
 * after their own gate, of the caller the gate read.
 */
export async function seeItAsLinkFor(access: RunAccess, page: SeeAsPage): Promise<string | null> {
  if (markerIsLive(await getImpersonator(), access.user.uid)) return null;
  const db = getAdminDb();
  if (!db) return null;
  const staff = await seeItAsGate(db, access.user, access.run.id);
  return staff ? seeAsPath(access.run.id, "participant", page) : null;
}
