import "server-only";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";

/**
 * WHO LEADS A PROGRAMME OR AN INTAKE: the one answer, and the one question of
 * whether somebody stands as one of them.
 *
 * A programme names its lead in `leadUid`. An intake of a per-course term
 * (`formVersion: 3`) may name up to three more beside it (`INTAKE_LIMITS.maxCoLeads`), in
 * `coLeadUids` on its entry. `leadUid` keeps its meaning (the lead, named
 * first wherever every lead is named); the co-leads lead the intake with
 * everything the lead can do there, and an email a lead sends is signed by
 * whichever of them pressed (`readSigningLead`). When the lead is taken off
 * and co-leads remain, the first of them who still meets the lead's bar moves
 * into `leadUid` in the same write (`updateIntake`); with none who does,
 * `leadUid` is null and the co-leads stay listed, so an intake can have
 * co-leads and no `leadUid` (a reader then falls to the first co-lead who
 * stands, `readRunLead`).
 *
 * A combined form's programme never carries `coLeadUids`: its normaliser never
 * reads it and its writers never write it, so every answer here for Autumn's
 * form is the one `leadUid` gave before.
 *
 * Every gate and reader of an intake's lead asks {@link leadsOf} or
 * {@link leadsWithStanding}; `tests/intake-leads.test.mjs` walks `src/` for a
 * read of `leadUid` outside the files it lists, each with its reason.
 */

/** What either kind of entry carries about its leads. */
export type Leads = { leadUid: string | null; coLeadUids?: readonly string[] | null };

/** Every uid named as a lead: the lead first, then each co-lead, once each. Names only: no bar is asked. */
export function leadsOf(entry: Leads | null | undefined): string[] {
  if (!entry) return [];
  const out: string[] = [];
  for (const uid of [entry.leadUid, ...(entry.coLeadUids ?? [])]) {
    if (typeof uid === "string" && uid !== "" && !out.includes(uid)) out.push(uid);
  }
  return out;
}

/**
 * Whether this person is named as a lead AND still meets the bar a lead is
 * appointed behind: the lead's bar for `leadUid`, the co-leads' (the same
 * bar, its own entry in `AUTHORITY`) for `coLeadUids`.
 */
export function leadsWithStanding(person: SessionUser, entry: Leads | null | undefined): boolean {
  if (!entry) return false;
  return (
    isNamedWithStanding(person, "admissionRounds.leadUid", entry.leadUid) ||
    isNamedWithStanding(person, "admissionRounds.coLeadUids", entry.coLeadUids ?? [])
  );
}
