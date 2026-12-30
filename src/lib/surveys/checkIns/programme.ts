import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { own } from "@/lib/applications/keys";
import type { ProgrammeSettings } from "@/lib/applications/model";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { loadTermForHub } from "@/lib/applications/repo";
import { readNamingProgramme, type NamingProgramme } from "@/lib/courses/programmeLead";

/**
 * THE PROGRAMME A CHECK-IN IS OPENED FOR, asked by the one opener
 * (`./open.ts`) and by the register's card (`./facilitatorView.ts`), so the
 * card is never offered where the press would be refused for this reason.
 *
 *  - `programme`: a programme on a combined form, or an intake of a
 *    per-course term, names the run (`readNamingProgramme` reads both kinds
 *    of term, and the term is read by the hub's one door for either kind,
 *    `loadTermForHub`). Its name goes on the check-in (an intake's own course
 *    name, from its entry), the run's day names come off, the box's lead is
 *    whoever leads it (`readRunLead`, the same one door), and the check-in is
 *    opened. Its audience is keyed by the term's id and the programme's or
 *    intake's id, as every survey of either is; `termKind` says which kind
 *    named it, for nothing but a reader that has to tell the two apart.
 *  - `none`: no programme or intake names the run. The opener refuses it in
 *    a sentence that sends the facilitator to an admin, who can name the run
 *    on a programme; the card is offered as it always has been.
 */
export type CheckInProgramme =
  | { state: "programme"; naming: NamingProgramme; programme: ProgrammeSettings; termKind: "combined" | "per-course" }
  | { state: "none" };

export async function checkInProgrammeOf(db: Firestore, runId: string): Promise<CheckInProgramme> {
  const naming = await readNamingProgramme(db, runId);
  if (!naming) return { state: "none" };
  const term = await loadTermForHub(db, naming.roundId);
  const programme = term ? own(term.programmes, naming.programmeId) : undefined;
  if (!term || !programme) return { state: "none" };
  return { state: "programme", naming, programme, termKind: isPerCourseReading(term) ? "per-course" : "combined" };
}
