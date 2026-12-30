import { seeAsPath, seeAsTwinOf, type SeeAsRole } from "@/lib/courses/seeItAs/roles";
import type { PageLinks } from "../pageLinks";

/**
 * WHERE A PAGE'S LINKS GO IN "SEE IT AS", for one run, reader and group: to
 * the same pages drawn for them (the course home, a week, Start here, the
 * Glossary), so following a link never leaves the view; null for every page
 * with no "See it as" of its own (progress, My programmes, a group's page,
 * leaving, Messages, another run), which the page draws as words that lead
 * nowhere. Somebody with a place and no group yet is sent back to My
 * programmes from a week on their own page, so here that way back leads
 * nowhere too.
 */
export function seeAsPageLinks(runId: string, role: SeeAsRole, groupId: string | null): PageLinks {
  return {
    week: (run, weekNumber) => seeAsPath(run, role, { kind: "week", weekNumber }, groupId),
    guide: (run, page) => seeAsPath(run, role, { kind: page }, groupId),
    home: (run, beforeGroups) => (beforeGroups ? null : seeAsPath(run, role, { kind: "home" }, groupId)),
    progress: () => null,
    page: (href) => seeAsTwinOf(href, runId, role, groupId),
  };
}
