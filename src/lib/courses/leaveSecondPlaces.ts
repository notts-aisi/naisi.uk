import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { ApplicationForm } from "@/lib/applications/normalise";
import type { SessionUser } from "@/lib/firebase/session";
import { leaveRun } from "./leaveRun";
import { readPlaceOnRun } from "./placeOnRun";

/**
 * THE OTHER SEATS A FORM GAVE SOMEBODY, LEFT WHEN THEY LEAVE THE TERM.
 *
 * One place a term is the rule, and an admin's second place (an exception)
 * gives somebody a seat in a group of a second programme's run as well. A
 * reply that takes them out of the term (giving their place back, by either
 * of the reply's doors) leaves the application withdrawn, and somebody
 * withdrawn holds no place on any programme of the form. So the reply route
 * then asks this for every OTHER programme of the form: where they are in a
 * group that programme's run has told them about, with a way out that is
 * that programme's place (`readPlaceOnRun`, the reply's own reader), they
 * leave it through the one leave (`leaveRun`) exactly as the reply leaves
 * the first: the same writes, the same one email to them, the same log line,
 * with the reason they gave.
 *
 * Reads no decision: the seat and its row on the run's list are what say the
 * form placed them there. A seat leaving refuses (after the run's last
 * session, a seat that is not theirs to leave) is left as it is, and so is a
 * placement nobody has told them about, which every reader already answers as
 * no seat. Answers how many seats this call left.
 */
export async function leaveSecondPlaces(
  db: Firestore,
  input: { form: ApplicationForm; user: SessionUser; leftProgrammeId: string | null; reason: string | null; now: Date },
): Promise<number> {
  const { form, user, leftProgrammeId, reason, now } = input;
  let left = 0;
  for (const programmeId of form.programmeIds) {
    if (programmeId === leftProgrammeId) continue;
    const onRun = await readPlaceOnRun(db, form, programmeId, user.uid, now);
    if (onRun.kind !== "in-a-group" || "closed" in onRun.leave) continue;
    const result = await leaveRun(db, { run: onRun.run, path: onRun.leave.path, user, reason, now });
    if (result.kind === "left" && result.dropped) left += 1;
  }
  return left;
}
