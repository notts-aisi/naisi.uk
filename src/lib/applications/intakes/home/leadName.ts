import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { FALLBACK_NAME } from "../everybody/model";

/**
 * AN INTAKE'S LEAD, BY NAME, as staff see that person everywhere else on the
 * hub: through `nameForViewer` for the reader's role, the rule the list of
 * everybody on a course names each person by (`nameSeenBy`), so the head
 * over an intake's pages, its card on the Courses page and its People card
 * name the lead alike. Everybody these are drawn for (an admin, the intake's
 * lead, its reviewer) is held to the committee or an admin by the gate in
 * front of them, so it is the whole name. Null when the account is gone, and
 * the page says there is no lead yet; an account that holds no name at all
 * is named as the list names one.
 *
 * One read: the lead's account.
 */
export async function leadNameFor(db: Firestore, viewer: Pick<SessionUser, "role">, leadUid: string | null): Promise<string | null> {
  if (typeof leadUid !== "string" || leadUid === "" || leadUid.includes("/")) return null;
  const snap = await db.collection("users").doc(leadUid).get();
  return snap.exists ? nameForViewer({ role: viewer.role }, accountNamesOf(snap.data()), FALLBACK_NAME) : null;
}

/**
 * EVERY LEAD OF AN INTAKE, BY NAME, in the order `leadsOf` gives them (the lead
 * first), each named as {@link leadNameFor} names one; an account that is gone
 * is left out. One read for each lead.
 */
export async function leadNamesFor(db: Firestore, viewer: Pick<SessionUser, "role">, leads: readonly string[]): Promise<{ uid: string; name: string }[]> {
  const named = await Promise.all(leads.map(async (uid) => ({ uid, name: await leadNameFor(db, viewer, uid) })));
  return named.filter((each): each is { uid: string; name: string } => each.name !== null);
}

/** The head's words for an intake's leads: "Lead: {name}", "Leads: {a} and {b}", "Leads: {a}, {b} and {c}", or none. */
export function leadsWords(names: readonly string[]): string {
  if (names.length === 0) return "No lead yet";
  if (names.length === 1) return `Lead: ${names[0]}`;
  return `Leads: ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
