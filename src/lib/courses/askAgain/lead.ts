import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { leadsSaidTo } from "../leadNames";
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
 *
 * Each lead keeps their account's id beside their first name, for the server
 * alone: `leadNameForThePerson` needs it to know the reader among several
 * leads. What the card, the email and the form are handed is first names; no
 * id of a lead is in what any of them draws or answers.
 */

/** A standing lead of the course: their account (server only), and their first name ("" when their account has none). */
export type CourseLeadForThePerson = { uid: string; firstName: string };

/** Every standing lead of the course, as the person is told of them, the lead first: none, one or several. A failed read throws. */
export async function courseLeadsForThePerson(db: Firestore, runId: string): Promise<CourseLeadForThePerson[]> {
  const leads = await readRunLeads(db, runId);
  return leads.map((lead) => ({ uid: lead.uid, firstName: lead.firstName }));
}

/**
 * Every lead's first name for the card and the email, those with one, the
 * lead first; empty with none (and when the read fails).
 *
 * `readerUid` is the person the card or the email is for. To one of several
 * leads (a co-lead who facilitates, asked for their own work) the line's own
 * "you" stands for them, so they are left out of the names after it, as every
 * staff line says it to one of several leads (`leadsSaidTo`); one lead reads
 * their own name after "you", as the line has always said it.
 */
export async function leadNameForThePerson(db: Firestore, runId: string, readerUid: string | null = null): Promise<string[]> {
  const leads = await courseLeadsForThePerson(db, runId).catch((): CourseLeadForThePerson[] => []);
  if (leads.length > 1 && leads.some((lead) => lead.uid === readerUid)) return leadsSaidTo(leads, readerUid).slice(1);
  return leads.map((lead) => lead.firstName).filter((name) => name !== "");
}
