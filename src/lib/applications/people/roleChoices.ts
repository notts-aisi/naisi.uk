import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { AddRoles } from "@/lib/applications/intakes/byHand/dialog";
import { readAddGate } from "@/lib/applications/intakes/byHand/add";
import { INTAKE_LIMITS } from "@/lib/applications/intakes/model";
import { leadsOf } from "@/lib/applications/leads";
import type { SessionUser } from "@/lib/firebase/session";
import { isEligibleAdmissionsReviewer, normalizeUser } from "@/lib/firestore/users";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";

/**
 * WHAT GIVING A ROLE NEEDS, on a person's page for an intake, where the People
 * tab's "Add somebody" (which hands the same, `loadAddDialog`) is not drawn:
 * who is reading (only an admin makes a lead), who may hold a role (uids of
 * admins and SU-recognised committee, whom both readers may already read, with
 * which is an admin), who leads and reviews now, and the words for making a
 * lead. For an admin and the intake's lead alone (`readAddGate`, the add's own
 * gate); null for everybody else. The bar is asked again by the writer each
 * role goes through.
 *
 * WHAT IS READ: the term (one document), and every account whose role is
 * admin or committee (one query on one field, the reviewer picker's own).
 */
export async function loadRoleChoices(db: Firestore, actor: SessionUser, termId: string, intakeId: string): Promise<AddRoles | null> {
  const gate = await readAddGate(db, actor, termId, intakeId);
  if (!gate) return null;
  const leads = leadsOf(gate.entry);
  const staff = await db.collection("users").where("role", "in", ["admin", "committee"]).get();
  const eligible: AddRoles["eligible"] = [];
  const named = new Map<string, string>();
  for (const doc of staff.docs) {
    const user = normalizeUser(doc.id, doc.data() ?? {});
    if (!isEligibleAdmissionsReviewer(user)) continue;
    eligible.push({ uid: doc.id, admin: user.role === "admin" });
    if (leads.includes(doc.id)) named.set(doc.id, nameForViewer({ role: actor.role }, accountNamesOf(doc.data()), "Somebody with no name set"));
  }
  return {
    reader: gate.role,
    eligible,
    leadUid: gate.entry.leadUid,
    coLeadUids: [...gate.entry.coLeadUids],
    reviewerUids: [...gate.entry.reviewerUids],
    leadNames: leads.flatMap((uid) => named.get(uid) ?? []),
    roomForALead: leads.length < INTAKE_LIMITS.maxCoLeads + 1,
    courseName: gate.entry.shortName.trim() || gate.entry.name.trim(),
    termLabel: gate.termLabel,
    reviewApi: `/api/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}/review`,
  };
}
