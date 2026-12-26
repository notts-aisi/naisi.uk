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
