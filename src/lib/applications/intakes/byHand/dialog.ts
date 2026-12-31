import "server-only";
import type { Firestore, QuerySnapshot } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { isEligibleAdmissionsReviewer, normalizeUser } from "@/lib/firestore/users";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { leadsOf } from "../../leads";
import { INTAKE_LIMITS } from "../model";
import { isId, own } from "../../keys";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId } from "../collections";
import { normaliseIntakeSettings } from "../normalise";
import { loadPlacingBoard } from "../placing/load";
import { readAddGate, type AddGate } from "./add";
import { byHandTestIsCurrent } from "./emailTest";
import { groupChoiceWords } from "./words";

/**
 * WHAT THE DIALOG "ADD SOMEBODY" IS HANDED with an intake's People tab: the
 * groups a place can be given in, each as the placing board says it (its
 * name, its day and time, and its places left by the board's own count and
 * size), and whether the groups have gone out (once they have, emailing
 * somebody needs their group), and whether each of its two emails has been
 * tested for this intake as it is worded now (until it has, the dialog offers
 * the test and its send waits). For an admin and the intake's lead alone
 * (`readAddGate`); null for everybody else. Counts and words only: never a
 * person.
 */
export type AddDialogView = {
  termId: string;
  intakeId: string;
  groups: { id: string; label: string }[];
  groupsOut: boolean;
  /** "You have a place on …" and "Join NAISI" each tested for this intake as worded now. */
  tested: { added: boolean; joinLink: boolean };
  /**
   * What giving a role from the dialog needs: who is reading (only an admin makes a lead), who may hold a role
   * (an admin or SU-recognised committee, `admin` saying which), who leads and reviews now, and the words for the
   * lead's card. The bar is asked again by the writer each role goes through.
   */
  roles: AddRoles;
};

export type AddRoles = {
  reader: "admin" | "lead";
  eligible: { uid: string; admin: boolean }[];
  leadUid: string | null;
  coLeadUids: string[];
  reviewerUids: string[];
  /** The leads now, by name, the lead first. */
  leadNames: string[];
  roomForALead: boolean;
  courseName: string;
  termLabel: string;
  /** Where the reviewers' own route is: `${reviewApi}/setup/reviewers`. */
  reviewApi: string;
};

export async function loadAddDialog(db: Firestore, actor: SessionUser, termId: string, intakeId: string, now: Date = new Date()): Promise<AddDialogView | null> {
  const gate = await readAddGate(db, actor, termId, intakeId);
  if (!gate) return null;
  const runId = gate.entry.runId;
  const [board, runSnap, settingsSnap, staff] = await Promise.all([
    loadPlacingBoard(db, actor, termId, intakeId, "all", now),
    runId && isId(runId) ? db.collection("courseRuns").doc(runId).get() : Promise.resolve(null),
    db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get(),
    readRoleHolders(db),
  ]);
  const settings = settingsSnap.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null;
  const groups =
    board.status === "ok"
      ? board.view.groupOrder.flatMap((id) => {
          const group = own(board.view.groups, id);
          if (!group) return [];
          const when = [group.day, group.time].filter(Boolean).join(" ") || null;
          return [{ id, label: groupChoiceWords(group.name, when, group.left) }];
        })
      : [];
  return {
    termId,
    intakeId,
    groups,
    groupsOut: runSnap?.exists === true && (runSnap.data() ?? {}).allocationPublishedAt != null,
    tested: {
      added: settings !== null && byHandTestIsCurrent("added", settings),
      joinLink: settings !== null && byHandTestIsCurrent("join-link", settings),
    },
    roles: addRolesOf(gate, staff, actor, termId, intakeId),
  };
}

/** Everybody who could hold a role: the query the reviewer picker asks (`eligibleReviewers`), with who is an admin. */
export function readRoleHolders(db: Firestore): Promise<QuerySnapshot> {
  return db.collection("users").where("role", "in", ["admin", "committee"]).get();
}

/**
 * WHAT GIVING A ROLE NEEDS, decided in this one place for Add somebody, People's row menus and a person's panel and
 * page: who is reading (only an admin makes a lead), who may hold a role (the uids of admins and SU-recognised
 * committee among `staff`, `readRoleHolders`' answer, with which is an admin), who leads and reviews now, every lead by
 * the name this reader is shown, whether there is room for another lead, and the words for making one. The bar is
 * asked again by the writer each role goes through. Pure.
 */
export function addRolesOf(gate: AddGate, staff: QuerySnapshot, actor: Pick<SessionUser, "role">, termId: string, intakeId: string): AddRoles {
  const leads = leadsOf(gate.entry);
  const eligible: AddRoles["eligible"] = [];
  const named = new Map<string, string>();
  for (const doc of staff.docs) {
    const user = normalizeUser(doc.id, doc.data() ?? {});
    if (!isEligibleAdmissionsReviewer(user)) continue;
    eligible.push({ uid: doc.id, admin: user.role === "admin" });
    if (leads.includes(doc.id)) named.set(doc.id, nameForViewer({ role: actor.role }, accountNamesOf(doc.data()), "Somebody with no name set"));
  }
  return {
    reader: gate.role,
    eligible,
    leadUid: gate.entry.leadUid,
    coLeadUids: [...gate.entry.coLeadUids],
    reviewerUids: [...gate.entry.reviewerUids],
    leadNames: leads.flatMap((uid) => named.get(uid) ?? []),
    roomForALead: leads.length < INTAKE_LIMITS.maxCoLeads + 1,
    courseName: gate.entry.shortName.trim() || gate.entry.name.trim(),
    termLabel: gate.termLabel,
    reviewApi: `/api/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}/review`,
  };
}
