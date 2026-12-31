/**
 * EVERY LEAD OF A COURSE, IN WORDS: the one place a sentence a member or a
 * facilitator reads gets its names from when it says who leads, reads, sees
 * or decides something of theirs. An intake of a per-course term may have
 * co-leads beside its lead, and each reads what the lead reads, so a sentence
 * that names the lead names every one of them, and a verb that follows agrees
 * ("who leads the course", "who lead the course").
 *
 * A caller hands one lead's first name (what a sentence was always handed) or
 * every lead's, the lead first, as `readRunLeads` gives them
 * (`src/lib/courses/programmeLead.ts`). Pure: nothing is read.
 */

/** One lead's first name, or every lead's in order (the lead first), or nothing. */
export type LeadNames = string | readonly string[] | null | undefined;

/**
 * The names, trimmed, in order, with empty ones left out. Each name is one
 * lead (the caller hands one per account), so two leads who go by the same
 * first name are both kept: they are two people. The names rule has no fuller
 * form for the members and facilitators these sentences are said to (they read
 * first names), so both first names are said.
 */
export function leadNamesOf(leads: LeadNames): string[] {
  const list = typeof leads === "string" ? [leads] : (leads ?? []);
  const out: string[] = [];
  for (const each of list) {
    const name = typeof each === "string" ? each.trim() : "";
    if (name) out.push(name);
  }
  return out;
}

/** One lead, as a sentence said to a particular reader takes them: their account, and the first name they go by. */
export type NamedLead = { uid: string; firstName: string };

/**
 * Every lead's first name for a sentence said to `readerUid` about who reads
 * or decides: "you" first when the reader is one of the leads, then every
 * other lead in order (the lead first); empty names left out. A reader who is
 * no lead (an admin, or nobody: `null`) reads every lead's name. With one lead
 * this is what a sentence always said: ["you"] to that lead, [their name] to
 * anybody else.
 */
export function leadsSaidTo(leads: readonly NamedLead[], readerUid: string | null | undefined): string[] {
  const reads = typeof readerUid === "string" && leads.some((lead) => lead.uid === readerUid);
  const others = leads.filter((lead) => !reads || lead.uid !== readerUid).map((lead) => lead.firstName.trim()).filter(Boolean);
  return reads ? ["you", ...others] : others;
}

/** "Claudia", "Claudia and Tess", "Claudia, Tess and Yusuf"; "" when there is nobody. */
export function leadsInWords(leads: LeadNames): string {
  const names = leadNamesOf(leads);
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The verb that follows the names: `one` for one lead ("sees"), `many` for more ("see"). */
export function leadsVerb(leads: LeadNames, one: string, many: string): string {
  return leadNamesOf(leads).length > 1 ? many : one;
}

/** "Claudia and admins", "Claudia, Tess and admins"; "admins" with no lead. */
export function leadsAndAdminsWords(leads: LeadNames): string {
  const names = leadNamesOf(leads);
  return names.length === 0 ? "admins" : `${names.join(", ")} and admins`;
}

/** "Claudia or an admin", "Claudia, Tess or an admin"; "an admin" with no lead. */
export function leadsOrAnAdminWords(leads: LeadNames): string {
  const names = leadNamesOf(leads);
  return names.length === 0 ? "an admin" : `${names.join(", ")} or an admin`;
}

/** "Claudia or the admins", "Claudia, Tess or the admins"; "the admins" with no lead. */
export function leadsOrTheAdminsWords(leads: LeadNames): string {
  const names = leadNamesOf(leads);
  return names.length === 0 ? "the admins" : `${names.join(", ")} or the admins`;
}
