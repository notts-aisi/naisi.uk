import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { listTermsForHub } from "@/lib/applications/handover/run";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import type { ApplicationForm } from "@/lib/applications/normalise";
import type { SessionUser } from "@/lib/firebase/session";
import { leadsNamingProgramme, meetsLeadBar, namingProgrammeIn, type LedProgramme } from "./programmeLead";

/**
 * IS THIS CALLER THE LEAD OF THE INTAKE THAT NAMES THE RUN, on a term whose
 * courses each take their own applications, while they still meet the bar a
 * lead is appointed behind? The intake and its term when they are, else null.
 *
 * The same answer `programmeLedBy` gives (`./programmeLead.ts`: the one
 * programme on any term that names the run, its lead asked of
 * `isNamedWithStanding`), narrowed to an intake: a course's lead opens every
 * week of their own course, both sides, admin or not, place or not, group or
 * not, and that is a per-course term's rule alone. The lead of a programme on
 * a combined form reads its run exactly as before.
 *
 * Nobody below the bar can stand as a lead, so the terms are not read for
 * them at all. `terms` is every term of either kind, when the caller has read
 * them already.
 */
export async function intakeLedBy(
  db: Firestore,
  actor: SessionUser,
  runId: string,
  options: { terms?: readonly ApplicationForm[] } = {},
): Promise<LedProgramme | null> {
  if (!runId || !meetsLeadBar(actor)) return null;
  const terms = options.terms ?? (await listTermsForHub(db));
  const naming = namingProgrammeIn(terms, runId);
  if (!naming || !leadsNamingProgramme(actor, naming)) return null;
  const term = terms.find((each) => each.round.id === naming.roundId);
  if (!term || !isPerCourseReading(term)) return null;
  return { roundId: naming.roundId, programmeId: naming.programmeId };
}
