import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { redirect } from "next/navigation";
import { seeItAsGate, type SeeAsStaff } from "@/lib/courses/seeItAs/gate";
import { opensWeek, seeAsDoor } from "@/lib/courses/seeItAs/reader";
import { isSeeAsRole, memberPagePath, readsAsAGroup, seeAsPath, type SeeAsPage, type SeeAsRole } from "@/lib/courses/seeItAs/roles";
import { chosenGroup, groupChoiceWords, readSeeAsRun, type SeeAsRun } from "@/lib/courses/seeItAs/run";
import { CO_FACILITATOR_LINE, FACILITATOR_HOME_LINE, NO_GROUPS_YET_LINE, NO_GROUP_YET_LINE } from "@/lib/courses/seeItAs/words";
import { weeksPath } from "@/lib/courses/weeksTab/paths";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { weekDocId } from "@/lib/firestore/courses";
import { getRunAccess, getSessionUser } from "../runAccess";
import type { SeeAsBarProps } from "./SeeAsBar";

/**
 * THE GATE EVERY "SEE IT AS" PAGE ASKS FIRST, and what each draws its bar
 * from.
 *
 * WHO: an admin, or the lead of the programme or intake that names the run
 * while they stand (`seeItAsGate`, exactly whom the week editor admits).
 * Never in a view-as session: the admin there IS the member, so they are sent
 * to the member's own page. Everybody else is sent where the learning space
 * sends them: My programmes, or sign in. Redirects, never a 403: a guessed
 * run id learns nothing.
 *
 * NOTHING ABOUT THE SESSION CHANGES: no token, no cookie, no view-as marker.
 * The staff member stays signed in as themselves, and the page is drawn for a
 * reader who is nobody (`src/lib/courses/seeItAs/reader.ts`).
 *
 * "Back to my view" is the same page as the staff member reads it: the
 * member's own page when it opens to them (an admin always), else the
 * Weeks tab of the programme or intake they lead (a lead who holds no place
 * and runs no group, until the member's pages open to a course's lead). The
 * course home opens to them by the learning space's own answer (`canLearn`),
 * as the home itself asks it.
 */
export type SeeAsOpen = {
  db: Firestore;
  staff: SeeAsStaff;
  role: SeeAsRole;
  seeAs: SeeAsRun;
  /** The group the page reads as: null for somebody with a place and no group yet, and on a course with none. */
  group: CourseGroupDoc | null;
  bar: SeeAsBarProps;
};

/** The page as the staff member reads it, for "Back to my view". */
async function backHrefOf(runId: string, staff: SeeAsStaff, page: SeeAsPage): Promise<string> {
  const member = memberPagePath(runId, page);
  if (staff.kind === "admin") return member;
  const own = await getRunAccess(runId);
  const door = own ? seeAsDoor(own) : null;
  const opens = page.kind === "home" ? own?.canLearn === true : page.kind === "week" ? opensWeek(door, page.weekNumber) : door !== null;
  if (opens) return member;
  return weeksPath(staff.led.roundId, staff.led.programmeId, page.kind === "week" ? weekDocId(page.weekNumber) : undefined);
}

/**
 * The gate itself, which the tree's layout asks and every page asks again
 * (through `openSeeAsPage`): signed in (else to sign in, coming back to
 * `here`), not a view-as session (else to `memberHref`), and an admin or the
 * run's lead (else to My programmes).
 */
export async function requireSeeAsStaff(runId: string, here: string, memberHref: string): Promise<{ db: Firestore; staff: SeeAsStaff }> {
  const actor = await getSessionUser();
  if (!actor) redirect(`/login?next=${encodeURIComponent(here)}`);
  // In a view-as session the admin is the member: the member's own page, never this one.
  if (markerIsLive(await getImpersonator(), actor.uid)) redirect(memberHref);
  const db = getAdminDb();
  if (!db) redirect("/learn");
  const staff = await seeItAsGate(db, actor, runId);
  if (!staff) redirect("/learn");
  return { db, staff };
}

export async function openSeeAsPage(runId: string, roleParam: string, page: SeeAsPage, askedGroup: string | null): Promise<SeeAsOpen> {
  const here = seeAsPath(runId, isSeeAsRole(roleParam) ? roleParam : "participant", page, askedGroup);
  const { db, staff } = await requireSeeAsStaff(runId, here, memberPagePath(runId, page));
  // A run that is not there reads as one nobody may see, whoever asks.
  const seeAs = await readSeeAsRun(db, runId);
  if (!seeAs) redirect("/learn");
  if (!isSeeAsRole(roleParam)) redirect(here);
  const role = roleParam;

  const group = readsAsAGroup(role) ? chosenGroup(seeAs, askedGroup) : null;
  const staffLines = [
    ...(role === "co-facilitator" ? [CO_FACILITATOR_LINE] : []),
    // The course home draws a facilitator's group with nobody in it.
    ...(role === "facilitator" && page.kind === "home" ? [FACILITATOR_HOME_LINE] : []),
    ...(role === "no-group" ? [NO_GROUP_YET_LINE] : []),
    ...(readsAsAGroup(role) && seeAs.groups.length === 0 ? [NO_GROUPS_YET_LINE] : []),
  ];
  const weeks = seeAs.run.weekPlan.flatMap((entry) => (entry.kind === "week" ? [entry.weekNumber] : []));
  const bar: SeeAsBarProps = {
    runId,
    role,
    page,
    groupId: group?.id ?? null,
    backHref: await backHrefOf(runId, staff, page),
    groups: seeAs.groups.map((each) => ({ id: each.id, label: groupChoiceWords(seeAs, each) })),
    weeks,
    guide: { startHere: seeAs.guide?.startHere === true, glossary: seeAs.guide !== null && seeAs.guide.glossaryTerms !== null },
    staffLines,
  };
  return { db, staff, role, seeAs, group, bar };
}
