import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isAddressableId } from "@/lib/addressableId";
import { programmeLedBy, type LedProgramme } from "@/lib/courses/programmeLead";
import type { SessionUser } from "@/lib/firebase/session";

/**
 * WHO MAY SEE A RUN'S PAGES AS SOMEBODY ELSE: an admin, or the lead of the
 * programme or intake that names the run while they stand
 * (`programmeLedBy`). Exactly whom the week editor admits
 * (`src/lib/courses/weekEdit/gate.ts`, `weekEditGate`), asked the same two
 * ways in the same order, so the two never disagree about who leads a run.
 *
 * Asked by every "See it as" page and its layout, after a missing session
 * and a view-as session have been sent on their way. Everybody else is sent
 * where the learning space sends them, never told why.
 */
export type SeeAsStaff = { kind: "admin"; led: null } | { kind: "lead"; led: LedProgramme };

export async function seeItAsGate(db: Firestore, actor: SessionUser, runId: string): Promise<SeeAsStaff | null> {
  if (!isAddressableId(runId)) return null;
  if (actor.role === "admin") return { kind: "admin", led: null };
  const led = await programmeLedBy(db, actor, runId);
  return led ? { kind: "lead", led } : null;
}
