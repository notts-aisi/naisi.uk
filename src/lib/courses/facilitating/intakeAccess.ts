import type { IntakeAccess } from "@/lib/applications/intakes/access";
import type { IntakeEntry } from "@/lib/applications/intakes/model";

/**
 * WHO LEADS AN INTAKE, AND WHO REVIEWS IT, as reading and deciding an
 * application to facilitate asks it: THE ONE PLACE. The staff reader's gate
 * (`./applicationRead.ts`), the decision's writer through it, and the record
 * of a test of a decision's email
 * (`src/lib/applications/intakes/decide/facilitatorDecisionTest.ts`) all build
 * the `IntakeAccess` they ask `roleOnIntake` or `isDecider` of here: the
 * lead and the co-leads, each of whom leads the intake as the lead does while
 * they meet the bar a lead is held to, and the reviewers. Pure: no reads.
 */
export function intakeAccessOf(termId: string, intakeId: string, entry: Pick<IntakeEntry, "leadUid" | "coLeadUids" | "reviewerUids">): IntakeAccess {
  return { termId, intakeId, leadUid: entry.leadUid, coLeadUids: [...entry.coLeadUids], reviewerUids: [...entry.reviewerUids] };
}
