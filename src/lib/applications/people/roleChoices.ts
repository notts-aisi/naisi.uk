import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { addRolesOf, readRoleHolders, type AddRoles } from "@/lib/applications/intakes/byHand/dialog";
import { readAddGate } from "@/lib/applications/intakes/byHand/add";
import type { SessionUser } from "@/lib/firebase/session";

/**
 * WHAT GIVING A ROLE NEEDS, on a person's page for an intake, where the People
 * tab's "Add somebody" (which hands the same, `loadAddDialog`) is not drawn:
 * the one answer Add somebody's dialog gives (`addRolesOf`). For an admin and
 * the intake's lead alone (`readAddGate`, the add's own gate); null for
 * everybody else. The bar is asked again by the writer each role goes through.
 *
 * WHAT IS READ: the term (one document), and every account whose role is
 * admin or committee (one query on one field, the reviewer picker's own).
 */
export async function loadRoleChoices(db: Firestore, actor: SessionUser, termId: string, intakeId: string): Promise<AddRoles | null> {
  const gate = await readAddGate(db, actor, termId, intakeId);
  if (!gate) return null;
  return addRolesOf(gate, await readRoleHolders(db), actor, termId, intakeId);
}
