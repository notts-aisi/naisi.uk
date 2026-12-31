import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { leadFirstNamesOf, readRunLeads } from "../programmeLead";

/**
 * EVERY LEAD OF THE COURSE AS THE PERSON ASKED FOR A PIECE AGAIN IS TOLD WHO
 * CAN SEE IT, by first name, the lead first: the one place the person's card
 * (`./own.ts`) and the ask's email (`./email.ts`) name the course's leads. It
 * reads every lead who stands (`readRunLeads`: the lead of the programme or
 * intake that names the run, then an intake's co-leads), each of whom reads
 * the piece; empty when nobody named stands.
 */
export async function leadNameForThePerson(db: Firestore, runId: string): Promise<string[]> {
  const leads = await readRunLeads(db, runId).catch(() => []);
  return leadFirstNamesOf(leads);
}
