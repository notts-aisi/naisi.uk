import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { readRunLead } from "../programmeLead";

/**
 * THE COURSE'S LEAD AS THE PERSON ASKED FOR A PIECE AGAIN IS TOLD WHO CAN SEE
 * IT, by first name: the one place the person's card (`./own.ts`) and the
 * ask's email (`./email.ts`) name the lead. It reads the one lead the tree
 * knows (`readRunLead`, the lead of the programme or intake that names the
 * run); a course with several leads names them here, and nowhere else.
 */
export async function leadNameForThePerson(db: Firestore, runId: string): Promise<string | null> {
  const lead = await readRunLead(db, runId).catch(() => null);
  return lead?.firstName || null;
}
