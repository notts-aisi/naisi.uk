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
 * Somebody below the bar is shown each role they would otherwise be offered,
 * off, with the reason Add somebody's cards give ("Not on the SU’s committee
 * list", `roleActionsOffFor`).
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

/** The roles somebody below the bar would be offered if they met it: drawn off, with the reason. */
export function roleActionsOffFor(roles: AddRoles, uid: string): RoleAction[] {
  if (roles.eligible.some((each) => each.uid === uid)) return [];
  const out: RoleAction[] = [];
  if (roles.reader === "admin" && !leadsHere(roles, uid) && roles.roomForALead) out.push("make-lead");
  if (!roles.reviewerUids.includes(uid)) out.push("add-reviewer");
  return out;
}

/**
 * Whether a person's menu or panel has a role line to draw: one to give or take, or one off with its reason. Here,
 * not in the client module that draws the lines, because the panel (a server component) asks it while it draws: a
 * function a `"use client"` module exports cannot be called on the server.
 */
export function hasRoleLines(roles: AddRoles, uid: string): boolean {
  return roleActionsFor(roles, uid).length > 0 || roleActionsOffFor(roles, uid).length > 0;
}

/** Whether taking `uid` off as a lead leaves the intake with no lead: no other lead who meets the lead's bar. */
export function leavesNoLead(roles: Pick<AddRoles, "leadUid" | "coLeadUids" | "eligible">, uid: string): boolean {
  const others = [roles.leadUid, ...roles.coLeadUids].filter((each): each is string => each !== null && each !== uid);
  return !others.some((each) => roles.eligible.some((one) => one.uid === each));
}

/**
 * WHAT MAKING OR UNMAKING A LEAD SENDS to `PUT …/intake` (`updateIntake`):
 * ONE change, the person added as a lead or taken off as one, never a list
 * and never the lead replaced. The writer applies it to the leads its own
 * transaction reads, so a page out of date, or two admins at once, never
 * drop or replace a lead the page did not mean: adding somebody already a
 * lead, or taking off somebody already not one, changes nothing. Taking off
 * the lead moves the first co-lead who still meets the lead's bar up. The one
 * place the People list and the panel build a lead's change.
 */
export function leadChangeBody(uid: string, change: "add" | "remove"): { addLead: string } | { takeOffLead: string } {
  return change === "add" ? { addLead: uid } : { takeOffLead: uid };
}
