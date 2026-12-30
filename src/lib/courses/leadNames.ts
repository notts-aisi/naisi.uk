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

/** The names, trimmed, in order, with empty ones and repeats left out. */
export function leadNamesOf(leads: LeadNames): string[] {
  const list = typeof leads === "string" ? [leads] : (leads ?? []);
  const out: string[] = [];
  for (const each of list) {
    const name = typeof each === "string" ? each.trim() : "";
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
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

/** "Claudia or the admins", "Claudia, Tess or the admins"; "the admins" with no lead. */
export function leadsOrTheAdminsWords(leads: LeadNames): string {
  const names = leadNamesOf(leads);
  return names.length === 0 ? "the admins" : `${names.join(", ")} or the admins`;
}
