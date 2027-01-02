import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { needsAnAdminFirst } from "@/lib/firestore/conductFlagMarker";
import { readIntakeApplication } from "../review/read";
import { showMarker } from "./adminFirst";
import { MARKER_NOT_LOADED } from "./adminFirstWords";
import { readReadyToSend } from "./read";

/**
 * "TALK TO AN ADMIN FIRST" ON A SCREEN, for the intake's standing lead: the
 * only way the marker reaches a page, and only through a POST. Showing it is
 * a write (the record of the showing), so no GET and no page drawn on the
 * server ever carries it, or differs in any way for a person whose decision
 * waits for an admin.
 *
 *  - ONE APPLICATION (`markerOnApplication`): who may read it is asked exactly
 *    as the application's own GET asks it (`readIntakeApplication`), so
 *    anybody it refuses is refused here with the same "Not found". The
 *    intake's lead then gets the marker when the application is SENT and the
 *    person holds a Deprioritise flag. A draft, which the lead may open,
 *    answers as for nobody flagged. A REVIEWER, who may read the
 *    application, is answered `{ marker: null }` whatever the flags say, with
 *    nothing read and nothing recorded: the marker asks who is told
 *    (`markerShownAs`, `../access.ts`) before it reads anything.
 *  - THE LEAD'S READY TO SEND (`markersOnReadyToSend`): which of the caller's
 *    own rows on that page carry it (Ready to send, and the Interviews list
 *    below it, where Met is ticked), worked out from the page as its own GET
 *    builds it for them (`readReadyToSend`, which lists only sent
 *    applications the caller may decide), never from ids a browser sends.
 *
 * An admin is never shown it (an admin reads the flags beside the decision
 * instead), and the answer for an admin, for a reviewer, for a person with no
 * flag, and for one with only Prioritise or For the record is the same
 * `{ marker: null }`, with nothing recorded. Otherwise the showing is
 * recorded FIRST, naming the person or people and the caller (`showMarker`),
 * and when it cannot be, nothing of the marker is answered: the screen's
 * usual failure of a read (`MARKER_NOT_LOADED`).
 */

type Refused = { ok: false; status: 403 | 404 | 500; error: string };

/** What one application's marker answers: nothing, or the admins to ask. Never why. */
export type ApplicationMarker = { marker: null | { admins: string[] } };

/** Which of the caller's own Ready to send and Interviews rows wait for an admin, and the admins to ask. Never why. */
export type ReadyMarkers = { marker: null | { uids: string[]; admins: string[] } };

const NOT_SHOWN: Refused = { ok: false, status: 500, error: MARKER_NOT_LOADED };

export async function markerOnApplication(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
): Promise<{ ok: true; value: ApplicationMarker } | Refused> {
  // Who may read it, as the GET beside this asks: anybody it refuses is refused the same way here.
  const read = await readIntakeApplication(db, user, termId, intakeId, uid);
  if (!read.ok) return read;
  // Only a sent application: a draft the lead may open answers as for nobody flagged, and records nothing.
  if (read.value.application.sent !== true) return { ok: true, value: { marker: null } };
  // Who is told, then the flag: an admin and a reviewer are answered as for nobody flagged, with nothing read.
  if (!(await needsAnAdminFirst(db, read.value.role, uid))) return { ok: true, value: { marker: null } };
  const shown = await showMarker(db, user, [uid], "application");
  if (!shown) return NOT_SHOWN;
  return { ok: true, value: { marker: { admins: shown.admins } } };
}

export async function markersOnReadyToSend(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
): Promise<{ ok: true; value: ReadyMarkers } | Refused> {
  // The caller's own list, as its GET builds it: a reviewer and anybody else are told "Not found" there.
  const view = await readReadyToSend(db, user, termId, intakeId);
  if (!view.ok) return view;
  // The rows the page draws a send or a Met on: Ready to send, and the Interviews list below it.
  const uids = [...new Set([...view.value.ready, ...view.value.interviews].map((row) => row.uid))];
  // Who is told, then each flag: an admin is answered as for nobody flagged, with nothing read.
  const waits = await Promise.all(uids.map((each) => needsAnAdminFirst(db, view.value.role, each)));
  const marked = uids.filter((_, at) => waits[at]);
  if (marked.length === 0) return { ok: true, value: { marker: null } };
  const shown = await showMarker(db, user, marked, "ready-to-send");
  if (!shown) return NOT_SHOWN;
  return { ok: true, value: { marker: { uids: marked, admins: shown.admins } } };
}
