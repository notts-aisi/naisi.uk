import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { needsAnAdminFirst } from "@/lib/firestore/conductFlagMarker";
import { recordConductFlagMarkerShown, type ConductFlagMarkerWhere } from "@/lib/firestore/recordOpenings";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { rateLimit } from "@/lib/rateLimit";
import { roleOnIntake, type IntakeAccess } from "../access";
import { adminFirstRefusal } from "./adminFirstWords";

/**
 * A DECISION THAT WAITS FOR AN ADMIN. When the person an application is from
 * holds a Deprioritise flag, nobody but an admin decides it: the intake's lead
 * (each standing lead and co-lead) is refused every decision on it (an
 * outcome, on hold, clear, met, an interview, a send, "Offer and send now"),
 * and is shown "Talk to an admin first" with the admins' names, and nothing
 * else of the flag (`src/lib/firestore/conductFlagMarker.ts`). An admin is
 * never refused, whatever the flag. A reviewer is never told it: who is, is
 * the one answer `markerShownAs` gives (`../access.ts`), which the marker
 * asks before it reads anything.
 *
 * ONLY ON AN APPLICATION THE CALLER MAY ALREADY READ AND DECIDE: one of THAT
 * intake, sent and not kept back, which is somebody else's. For any other id
 * (an account with no application, or one only on another intake, a draft,
 * an application kept back, the caller's own) the press answers exactly what
 * it answers for an account with no flag, and nothing is recorded.
 *
 * THE ORDER, inside each deciding transaction (`./store.ts`, `./sendOne.ts`,
 * `./interview.ts`): who may decide at all is asked FIRST (`canDecide`), so a
 * reviewer, the lead of another intake and anybody else are still told "Not
 * found"; then whether the term takes writes, which says nothing of a person;
 * then that the application is there and sent ("That application has not
 * been sent" otherwise); and only then `waitsForAnAdmin`, which reads the
 * flags by id through the transaction's own `get`, so a flag set while the
 * page was open holds for a press made from it. The transaction then returns
 * `WAITS_FOR_AN_ADMIN` and writes nothing; once it has finished, the caller
 * answers `refuseForAnAdmin`, which records the showing first and only then
 * builds the refusal, whose words are the marker's and which carries the
 * marker itself (`marker: { admins }`), so the screen turns to it at once.
 *
 * NOTHING IS WRITTEN, NOBODY IS EMAILED AND NOTHING IS AUDITED by a refused
 * press, except the record of the showing (`recordOpenings`, kind
 * `conduct-flag-marker`, `where: "refused"`). When that cannot be recorded, or
 * the admins it names cannot be read, the refusal is not given:
 * `refuseForAnAdmin` throws `MarkerNotAnswered`, and the route answers its own
 * failure ("We could not save that. Try again in a moment."); "Send n now"
 * counts that one row as skipped and goes on.
 *
 * A REFUSED PRESS IS THROTTLED with the limiter the other staff write routes
 * use, counted for ONE PERSON AT A TIME: the caller and the person the press
 * is about, together. Past the limit a press on that person answers the
 * limiter's own refusal and records nothing, so repeated presses cannot grow
 * the record without bound; it is reached only after that many showings
 * about that person were recorded for that caller in the window. A press
 * about anybody else always takes the ordinary path: refused with its
 * showing recorded first, or answered as it always is.
 *
 * The marker on a screen is `./adminFirstMarkers.ts`, through a POST that
 * records the showing in the same way.
 */

type Waits = { ok: false; status: 403; error: string };

/** What a deciding transaction returns when the decision waits for an admin. Never answered as it is. */
export const WAITS_FOR_AN_ADMIN: Readonly<Waits> = Object.freeze({ ok: false, status: 403, error: "" });

/** A press refused because an admin decides it: the marker's words and the marker; or the limiter's own refusal. */
export type RefusedForAnAdmin = { ok: false; status: 403; error: string; marker: { admins: string[] } } | { ok: false; status: 429; error: string };

/**
 * Thrown when the refusal that carries the marker cannot be given: its showing
 * could not be recorded, or the admins it names could not be read. Nothing of
 * the marker is answered.
 */
export class MarkerNotAnswered extends Error {
  constructor() {
    super("the refusal that carries the marker could not be given");
    this.name = "MarkerNotAnswered";
  }
}

/** How many refused presses one caller makes about one person in a window before the limiter refuses the next. */
const REFUSED_PRESSES = 30;
const REFUSED_WINDOW_MS = 10 * 60 * 1000;
/** The limiter's refusal, worded as every staff route in this tree words it. */
const TOO_MANY_ATTEMPTS = "Too many attempts. Please wait a few minutes and try again.";

/**
 * Whether this caller's decision on `uid`'s application waits for an admin:
 * never for an admin, and for the intake's standing lead when the person
 * holds a Deprioritise flag, read by id through `tx` (the marker asks who is
 * told before it reads). Asked only after `canDecide` and after the
 * application is found to be there and sent, so only an admin or a lead
 * reaches it.
 */
export async function waitsForAnAdmin(db: Firestore, tx: Transaction, actor: SessionUser, access: IntakeAccess, uid: string): Promise<boolean> {
  if (roleOnIntake(actor, access) === "admin") return false;
  return needsAnAdminFirst(db, roleOnIntake(actor, access), uid, tx);
}

/**
 * The refusal of a press that waits for an admin, 403 with the marker's words
 * and the marker. Throttled first, for this caller and this person together:
 * past the limit, the limiter's own refusal, with nothing recorded. Then the
 * showing is recorded, naming the person and the caller; when it cannot be,
 * or the admins cannot be read, this throws and nothing of the marker is
 * answered.
 */
export async function refuseForAnAdmin(db: Firestore, actor: SessionUser, uid: string): Promise<RefusedForAnAdmin> {
  const hit = rateLimit(`intake-admin-first-refused:${actor.uid}:${uid}`, REFUSED_PRESSES, REFUSED_WINDOW_MS);
  if (!hit.ok) return { ok: false, status: 429, error: TOO_MANY_ATTEMPTS };
  const shown = await showMarker(db, actor, [uid], "refused");
  if (!shown) throw new MarkerNotAnswered();
  return { ok: false, status: 403, error: adminFirstRefusal(shown.admins), marker: { admins: shown.admins } };
}

/**
 * Record that the marker was shown to `viewer` about `subjectUids`, THEN read
 * the admins it names. Null when the showing could not be recorded, or the
 * admins could not be read: the caller then answers nothing of the marker
 * (the screen's usual failure, or a refusal not given).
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
  try {
    return { admins: await adminsNamedFor(db, viewer, subjectUids) };
  } catch (err) {
    console.error("[admin first] the admins the marker names could not be read, so it was not answered", where, err);
    return null;
  }
}

/**
 * Every account whose role is admin, by the name this viewer is shown
 * (`nameForViewer`: the viewer is the intake's lead, who is committee or an
 * admin, so the full name), in alphabetical order. Never the people the marker is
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
