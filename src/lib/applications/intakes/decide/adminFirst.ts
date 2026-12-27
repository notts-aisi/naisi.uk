import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { needsAnAdminFirst } from "@/lib/firestore/conductFlagMarker";
import { recordConductFlagMarkerShown, type ConductFlagMarkerWhere } from "@/lib/firestore/recordOpenings";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { roleOnIntake, type IntakeAccess } from "../access";
import { adminFirstRefusal } from "./adminFirstWords";

/**
 * A DECISION THAT WAITS FOR AN ADMIN. When the person an application is from
 * holds a Deprioritise flag, nobody but an admin decides it: the intake's lead
 * is refused every decision on it (an outcome, on hold, clear, met, an
 * interview, a send, "Offer and send now"), and a lead or a reviewer is shown
 * "Talk to an admin first" with the admins' names, and nothing else of the
 * flag (`src/lib/firestore/conductFlagMarker.ts`). An admin is never refused,
 * whatever the flag.
 *
 * THE ORDER, inside each deciding transaction (`./store.ts`, `./sendOne.ts`,
 * `./interview.ts`): who may decide at all is asked FIRST (`canDecide`), so a
 * reviewer, the lead of another intake and anybody else are still told "Not
 * found" and learn nothing; then `waitsForAnAdmin`, which reads the flags by
 * id through the transaction's own `get`, so a flag set while the page was
 * open holds for a press made from it. The transaction then returns
 * `WAITS_FOR_AN_ADMIN` and writes nothing; once it has finished, the caller
 * answers `refuseForAnAdmin`, which records the showing first and only then
 * builds the refusal, whose words are the marker's.
 *
 * NOTHING IS WRITTEN, NOBODY IS EMAILED AND NOTHING IS AUDITED by a refused
 * press, except the record of the showing (`recordOpenings`, kind
 * `conduct-flag-marker`, `where: "refused"`). When that cannot be recorded the
 * refusal is not given: `refuseForAnAdmin` throws, and the route answers its
 * own failure ("We could not save that. Try again in a moment.").
 *
 * The marker on a screen is `./adminFirstMarkers.ts`, through a POST that
 * records the showing in the same way.
 */

type Refused = { ok: false; status: 403; error: string };

/** What a deciding transaction returns when the decision waits for an admin. Never answered as it is. */
export const WAITS_FOR_AN_ADMIN: Readonly<Refused> = Object.freeze({ ok: false, status: 403, error: "" });

/**
 * Whether this caller's decision on `uid`'s application waits for an admin:
 * never for an admin, and for anybody else when the person holds a
 * Deprioritise flag, read by id through `tx`. Asked only after `canDecide`.
 */
export async function waitsForAnAdmin(db: Firestore, tx: Transaction, actor: SessionUser, access: IntakeAccess, uid: string): Promise<boolean> {
  if (roleOnIntake(actor, access) === "admin") return false;
  return needsAnAdminFirst(db, uid, tx);
}

/**
 * The refusal of a press that waits for an admin, 403 with the marker's words.
 * The showing is recorded FIRST, naming the person and the caller; when it
 * cannot be, this throws and nothing of the marker is answered.
 */
export async function refuseForAnAdmin(db: Firestore, actor: SessionUser, uid: string): Promise<Refused> {
  const shown = await showMarker(db, actor, [uid], "refused");
  if (!shown) throw new Error("the showing of the marker could not be recorded, so the refusal was not given");
  return { ok: false, status: 403, error: adminFirstRefusal(shown.admins) };
}

/**
 * Record that the marker was shown to `viewer` about `subjectUids`, THEN read
 * the admins it names. Null when the showing could not be recorded: the
 * caller then answers nothing of the marker.
 */
export async function showMarker(
  db: Firestore,
  viewer: SessionUser,
  subjectUids: readonly string[],
  where: ConductFlagMarkerWhere,
): Promise<{ admins: string[] } | null> {
  const recorded = await recordConductFlagMarkerShown(db, {
    actorUid: viewer.uid,
    actorName: viewer.displayName ?? "",
    subjectUids,
    where,
  });
  if (!recorded) return null;
  return { admins: await adminsNamedFor(db, viewer, subjectUids) };
}

/**
 * Every account whose role is admin, by the name this viewer is shown
 * (`nameForViewer`: a lead and a reviewer are the committee or an admin, so
 * the full name), in alphabetical order. Never the people the marker is
 * about: nobody is told to ask the person their own decision waits on.
 * One equality on one field, so no declared index.
 */
async function adminsNamedFor(db: Firestore, viewer: SessionUser, about: readonly string[]): Promise<string[]> {
  const snap = await db.collection("users").where("role", "==", "admin").get();
  const names = new Set<string>();
  for (const doc of snap.docs) {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    if (data.role !== "admin" || about.includes(doc.id)) continue;
    const name = nameForViewer(viewer, accountNamesOf(data), "");
    if (name) names.add(name);
  }
  return [...names].sort((a, b) => a.localeCompare(b, "en-GB"));
}
