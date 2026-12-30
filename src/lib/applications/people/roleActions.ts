import type { AddRoles } from "@/lib/applications/intakes/byHand/dialog";

/**
 * THE ROLES GIVEN AND TAKEN FROM PEOPLE: which of the four a person's row menu
 * and their panel offer, and what each sends. Pure, so the menu, the panel and
 * the tests read one rule. The server decides: each goes through the writer
 * that already exists and asks again (`PUT …/intake` for a lead, an admin's
 * alone; `PUT …/review/setup/reviewers` for a reviewer, an admin's or a
 * lead's), and nobody is emailed by any of them.
 *
 *  - Make a lead: an admin, for somebody who meets the lead's bar (an admin
 *    or SU-recognised committee, `roles.eligible`), leads nothing here yet,
 *    while there is room for a lead.
 *  - Add as a reviewer: an admin or a lead, for somebody who meets the bar
 *    and reviews nothing here yet.
 *  - Take off as a lead: an admin, for anybody named a lead here.
 *  - Take off as a reviewer: an admin or a lead, for anybody named a reviewer.
 *
 * Somebody below the bar is offered neither role here: Add somebody's cards
 * say why ("Not on the SU’s committee list").
 */

export type RoleAction = "make-lead" | "add-reviewer" | "take-off-lead" | "take-off-reviewer";

export function leadsHere(roles: Pick<AddRoles, "leadUid" | "coLeadUids">, uid: string): boolean {
  return roles.leadUid === uid || roles.coLeadUids.includes(uid);
}

export function roleActionsFor(roles: AddRoles, uid: string): RoleAction[] {
  const meets = roles.eligible.some((each) => each.uid === uid);
  const leads = leadsHere(roles, uid);
  const reviews = roles.reviewerUids.includes(uid);
  const admin = roles.reader === "admin";
  const out: RoleAction[] = [];
  if (admin && meets && !leads && roles.roomForALead) out.push("make-lead");
  if (meets && !reviews) out.push("add-reviewer");
  if (admin && leads) out.push("take-off-lead");
  if (reviews) out.push("take-off-reviewer");
  return out;
}

/**
 * WHAT MAKING OR UNMAKING A LEAD SENDS to `PUT …/intake`, today's writer
 * (`updateIntake`): the lead when there is none, else the co-leads as a list
 * with them added; taking off the lead sends no lead (the writer moves the
 * first co-lead up), and a co-lead the list without them. The one place the
 * People list and the panel build a lead's change.
 */
export function leadChangeBody(
  roles: Pick<AddRoles, "leadUid" | "coLeadUids">,
  uid: string,
  change: "add" | "remove",
): { leadUid: string | null } | { coLeadUids: string[] } {
  if (change === "add") return roles.leadUid === null ? { leadUid: uid } : { coLeadUids: [...roles.coLeadUids, uid] };
  return roles.leadUid === uid ? { leadUid: null } : { coLeadUids: roles.coLeadUids.filter((each) => each !== uid) };
}
