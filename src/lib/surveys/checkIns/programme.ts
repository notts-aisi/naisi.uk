import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { own } from "@/lib/applications/keys";
import type { ProgrammeSettings } from "@/lib/applications/model";
import { loadForm } from "@/lib/applications/repo";
import { readNamingProgramme, type NamingProgramme } from "@/lib/courses/programmeLead";

/**
 * THE PROGRAMME A CHECK-IN IS OPENED FOR, asked by the one opener
 * (`./open.ts`) and by the register's card (`./facilitatorView.ts`), so the
 * card is never offered where the press would be refused for this reason.
 *
 *  - `programme`: a programme on a combined form names the run. Its name
 *    goes on the check-in, its form's day names come off, and the check-in
 *    is opened.
 *  - `intake`: an intake of a per-course term names the run
 *    (`readNamingProgramme` reads both kinds of term, and the combined
 *    form's own loader does not find it). Check-ins are not made for an
 *    intake yet: the lead's weekly read of them, the job that fixes their
 *    weeks and the Check-ins view read the combined forms alone. So the
 *    opener refuses it, and the card offers nothing to open.
 *  - `none`: no programme or intake names the run. The opener refuses it in
 *    a sentence that sends the facilitator to an admin, who can name the run
 *    on a programme; the card is offered as it always has been.
 */
export type CheckInProgramme =
  | { state: "programme"; naming: NamingProgramme; programme: ProgrammeSettings }
  | { state: "intake" }
  | { state: "none" };

export async function checkInProgrammeOf(db: Firestore, runId: string): Promise<CheckInProgramme> {
  const naming = await readNamingProgramme(db, runId);
  if (!naming) return { state: "none" };
  const form = await loadForm(db, naming.roundId);
  const programme = form ? own(form.programmes, naming.programmeId) : undefined;
  return programme ? { state: "programme", naming, programme } : { state: "intake" };
}
