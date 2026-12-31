import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { readRunLeads } from "../programmeLead";

/**
 * EVERY LEAD OF THE COURSE AS A PERSON ASKED FOR A PIECE AGAIN IS TOLD OF
 * THEM, by first name, the lead first: the one place the person's card
 * (`./own.ts`), the ask's email (`./email.ts`) and Ask the team opened from
 * the card (`src/lib/courses/teamAsk/course.ts`, "Goes to NAISI’s admins and
 * {lead}, who leads {course}.") name the course's leads.
 *
 * It reads every lead who stands (`readRunLeads`: the lead of the programme
 * or intake that names the run, then an intake's co-leads), each of whom
 * reads the piece; empty when nobody named stands. It reads them HERE, in
 * `courseLeadsForThePerson`'s one line, and nowhere else.
 */

/** A standing lead of the course, by first name ("" when their account has none). */
export type CourseLeadForThePerson = { firstName: string };

/** Every standing lead of the course, as the person is told of them, the lead first: none, one or several. A failed read throws. */
export async function courseLeadsForThePerson(db: Firestore, runId: string): Promise<CourseLeadForThePerson[]> {
  const leads = await readRunLeads(db, runId);
  return leads.map((lead) => ({ firstName: lead.firstName }));
}

/** Every lead's first name for the card and the email, those with one, the lead first; empty with none (and when the read fails). */
export async function leadNameForThePerson(db: Firestore, runId: string): Promise<string[]> {
  const leads = await courseLeadsForThePerson(db, runId).catch((): CourseLeadForThePerson[] => []);
  return leads.map((lead) => lead.firstName).filter((name) => name !== "");
}
