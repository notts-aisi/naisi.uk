/**
 * "SEE IT AS": THE FOUR READERS AND WHERE EACH PAGE IS.
 *
 * An admin or a course's lead sees a course's week pages, Start here and the
 * Glossary as one of four readers would: a participant placed in a group, a
 * facilitator of a group, a co-facilitator (drawn as a participant, with a
 * line for staff), or somebody with a place and no group yet. The pages live
 * at `/see-as/[runId]/[role]/...`, never under `/learn/[runId]`, and
 * `?group=<groupId>` chooses the group a role reads as.
 *
 * Pure, so the pages, the bar that moves between them and the tests reach the
 * same addresses.
 */

export const SEE_AS_ROLES = ["participant", "facilitator", "co-facilitator", "no-group"] as const;

export type SeeAsRole = (typeof SEE_AS_ROLES)[number];

export function isSeeAsRole(value: string): value is SeeAsRole {
  return (SEE_AS_ROLES as readonly string[]).includes(value);
}

/** A role that reads as one group's: every one but somebody with a place and no group yet. */
export function readsAsAGroup(role: SeeAsRole): boolean {
  return role !== "no-group";
}

/** One of the pages "See it as" draws: the course home, a week, Start here or the Glossary. */
export type SeeAsPage = { kind: "home" } | { kind: "week"; weekNumber: number } | { kind: "start-here" } | { kind: "glossary" };

/** `/see-as/<run>/<role>/weeks/3?group=<id>`, the same for Start here and the Glossary, and `/see-as/<run>/<role>` for the course home. */
export function seeAsPath(runId: string, role: SeeAsRole, page: SeeAsPage, groupId: string | null = null): string {
  const base = `/see-as/${encodeURIComponent(runId)}/${role}`;
  const tail = page.kind === "home" ? "" : page.kind === "week" ? `/weeks/${page.weekNumber}` : `/${page.kind}`;
  return `${base}${tail}${groupId ? `?group=${encodeURIComponent(groupId)}` : ""}`;
}

/** The member's own address of the same page, under `/learn`. */
export function memberPagePath(runId: string, page: SeeAsPage): string {
  const base = `/learn/${encodeURIComponent(runId)}`;
  if (page.kind === "home") return base;
  return page.kind === "week" ? `${base}/weeks/${page.weekNumber}` : `${base}/${page.kind}`;
}

/**
 * A member's own address on the run (`memberPagePath`) as "See it as" leads
 * to it, for the same reader and group: the course home, a week, Start here
 * and the Glossary, each a page "See it as" draws, with any `#part` kept.
 * Null for every other address (My programmes, progress, a group's page,
 * leaving, Messages, another site), which has no "See it as" of its own.
 */
export function seeAsTwinOf(href: string, runId: string, role: SeeAsRole, groupId: string | null): string | null {
  const at = href.indexOf("#");
  const path = at === -1 ? href : href.slice(0, at);
  const part = at === -1 ? "" : href.slice(at);
  const base = memberPagePath(runId, { kind: "home" });
  const twin = (page: SeeAsPage) => `${seeAsPath(runId, role, page, groupId)}${part}`;
  if (path === base) return twin({ kind: "home" });
  if (path === `${base}/start-here`) return twin({ kind: "start-here" });
  if (path === `${base}/glossary`) return twin({ kind: "glossary" });
  const weekNumber = path.startsWith(`${base}/weeks/`) ? weekNumberOfParam(path.slice(`${base}/weeks/`.length)) : null;
  return weekNumber === null ? null : twin({ kind: "week", weekNumber });
}

/** A week number as an address carries it: 1 to 60, one spelling ("3", never "03"). */
export function weekNumberOfParam(param: string): number | null {
  if (!/^[1-9]\d?$/.test(param)) return null;
  const n = Number(param);
  return n >= 1 && n <= 60 ? n : null;
}
