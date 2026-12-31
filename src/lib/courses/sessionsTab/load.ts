import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { loadHubProgrammeRun, type ProgrammeRunView } from "@/lib/applications/handover/programmeRun";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import type { ApplicationForm } from "@/lib/applications/normalise";
import { facilitatorsOf, listGroups, readRunRecords, runThisWeek, weeksOf, type RunRecords } from "@/lib/courses/programmeAttendance";
import { requestsWaitingOnRunOnce } from "@/lib/courses/requests/home";
import type { SessionUser } from "@/lib/firebase/session";
import { buildSessionsTab, type SessionsTabModel } from "./build";

/**
 * AN INTAKE'S SESSIONS TAB, READ, under the tab's gate: `loadHubProgrammeRun`
 * admits an admin and the intake's lead, decided from the term before the
 * run is read. A reviewer is told the tab is theirs (`not-yours`), and
 * anybody with no role on the intake, or an address that names nothing, is
 * told there is no programme here (`none`). A programme on a combined form
 * keeps its Attendance tab (`combined`), and nothing of its run is read here.
 *
 * Then the run's records, once (`readRunRecords`: its groups, the archived
 * groups a place's record names, places, registers and the accounts they
 * name), who the register lists for this
 * reader (`listGroups`, the register's own rule where the places are read:
 * told their group unless an admin, and named to the intake's staff) and
 * which groups it leaves somebody placed out of because they have not been
 * told (`notYetTold`, its own answer), each
 * group's facilitators by the names rule for the reader (`facilitatorsOf`),
 * and the tab worked out from them by the one rule (`./build.ts`). The number of requests waiting is the
 * head's own, read once for the page (`requestsWaitingOnRunOnce`): a lead is
 * never counted a request to be excused, which is an admin's to decide.
 *
 * Reads only; writes nothing and sends nothing.
 */
export type SessionsTabOutcome =
  | { status: "none" }
  | { status: "not-yours"; perCourse: boolean }
  | { status: "combined"; view: ProgrammeRunView }
  | { status: "blank"; view: ProgrammeRunView }
  | { status: "ok"; view: ProgrammeRunView; form: ApplicationForm; records: RunRecords; model: SessionsTabModel; waiting: number };

/** The intake's own address, with no trailing slash: what the tab's links are built under. */
export function intakePath(view: Pick<ProgrammeRunView, "roundId" | "programmeId">): string {
  return `/admin/admissions/forms/${encodeURIComponent(view.roundId)}/programmes/${encodeURIComponent(view.programmeId)}`;
}

export async function loadSessionsTab(
  db: Firestore,
  user: SessionUser,
  roundId: string,
  programmeId: string,
  now: Date,
): Promise<SessionsTabOutcome> {
  const outcome = await loadHubProgrammeRun(db, user, roundId, programmeId);
  if (outcome.status === "none") return { status: "none" };
  if (outcome.status === "not-yours") return { status: "not-yours", perCourse: outcome.perCourse === true };
  const { view, form } = outcome;
  if (!isPerCourseReading(form)) return { status: "combined", view };
  if (!view.run) return { status: "blank", view };
  const records = await readRunRecords(db, view.run.id);
  if (!records) return { status: "blank", view: { ...view, blank: "run-gone" } };
  // The names rule for the reader: the lead and admins are staff of the intake, named everybody placed.
  const reader = { role: user.role };
  const listed = listGroups(records, { isAdmin: view.viewer === "admin", role: user.role, staff: true }, now, weeksOf(records));
  const shown = new Set(listed.flatMap((entry) => entry.people.map((person) => person.enrolment.uid)));
  // The groups somebody placed in is left out of for this reader, not told their group yet (never for an admin).
  const notTold = new Set(listed.filter((entry) => entry.notYetTold).map((entry) => entry.group.id));
  const facilitators = new Map(records.groups.map((group) => [group.id, facilitatorsOf(records, group, reader).map((person) => person.name)]));
  const model = buildSessionsTab(
    {
      run: records.run,
      groups: records.groups,
      // A week spent in a group archived since counts as its finished register says, as on the person page.
      archivedGroups: records.archivedGroups ?? [],
      enrolments: records.enrolments,
      shown,
      notTold,
      registers: records.registers,
      accounts: records.accounts,
      facilitators,
      base: intakePath(view),
      viewer: reader,
      // The run's own week, as the Attendance tab and the head say it.
      thisWeek: runThisWeek(records.run, now),
    },
    now,
  );
  const waiting = await requestsWaitingOnRunOnce(db, user, records.run.id, { excused: user.role === "admin" });
  return { status: "ok", view, form, records, model, waiting };
}
