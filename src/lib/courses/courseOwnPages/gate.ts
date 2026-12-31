import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { RUNS_COLLECTION, listTermsForHub } from "@/lib/applications/handover/run";
import { isPerCourseReading } from "@/lib/applications/intakes/normalise";
import { own } from "@/lib/applications/keys";
import { termStageFor, type TermStage } from "@/lib/applications/lifecycle/status";
import type { ProgrammeSettings } from "@/lib/applications/model";
import type { ApplicationForm } from "@/lib/applications/normalise";
import { programmeIsOver, type RunRead } from "@/lib/applications/programmes/list";
import { readRunEnd } from "@/lib/courses/finishing/record";
import { leadsNamingProgramme, meetsLeadBar, namingProgrammeIn } from "@/lib/courses/programmeLead";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeCourseRun } from "@/lib/firestore/courses";

/**
 * WHO MAY CHANGE A COURSE'S OWN PAGES (its details, and its public page): the
 * one gate, keyed by the COURSE, that every route and page of those pages asks.
 *
 * WHO: an admin, or THE LEAD OF AN INTAKE OF THIS COURSE THAT IS NOT OVER,
 * while they stand as a lead. An intake is a programme of a per-course term
 * (`isPerCourseReading`); its run is of this course when the run's own record
 * says so (`courseId`); and it is over when `programmeIsOver` says (the
 * Programmes list's rule: closed on its term, its run gone, being destroyed,
 * archived, marked completed or cancelled, or past its last session), with the
 * run read as that function needs it (its document, then its live groups), OR
 * when its TERM is cancelled or archived (the term's stage, as `termStageFor`
 * names it: nothing closes a cancelled or archived term's intakes or marks
 * their runs, so without this its lead would keep the gate).
 * Standing is asked of the live session (`leadsNamingProgramme`, the bar a lead
 * is appointed behind), and a run two programmes name is led through neither
 * (`namingProgrammeIn`), as for every other lead.
 *
 * NEVER a facilitator, a reviewer, the lead of another course, or the lead of a
 * programme on a combined form (which is no intake): those courses' details
 * change only when an admin, or the lead of an intake of the same course,
 * changes them.
 *
 * Somebody below the lead's bar who is not an admin costs no read at all; for
 * anybody else the terms are read (two equalities, one field each), then each
 * run they lead in one `getAll`, then the live groups of each that is of this
 * course. Nothing is written.
 */

/** An intake the caller leads, while they stand: its term and the term's stage, its id, its run, and what `programmeIsOver` reads of it. */
export type LedIntake = {
  roundId: string;
  termStage: TermStage;
  programmeId: string;
  runId: string;
  programme: Pick<ProgrammeSettings, "closed" | "runId">;
};

/** A term at either of these stages is over at once, whatever its intakes and runs say. */
function termEndsIntakes(stage: TermStage): boolean {
  return stage === "cancelled" || stage === "archived";
}

/** What the gate admits: an admin, or the lead of the intake of this course that admitted them. */
export type CourseOwnPagesAccess = { who: "admin" } | { who: "lead"; intake: LedIntake };

/**
 * Every intake of a per-course term the caller leads while they stand, and
 * which is the one programme naming its run, with its term's stage at `now`.
 * Pure.
 */
export function intakesLedBy(actor: SessionUser, terms: readonly ApplicationForm[], now: Date = new Date()): LedIntake[] {
  if (!meetsLeadBar(actor)) return [];
  const led: LedIntake[] = [];
  for (const term of terms) {
    if (!isPerCourseReading(term)) continue;
    const termStage = termStageFor({ ...term.round, decisionsSentAt: term.decisionsSentAt }, now);
    for (const programmeId of term.programmeIds) {
      const programme = own(term.programmes, programmeId);
      if (!programme || !programme.runId) continue;
      const naming = namingProgrammeIn(terms, programme.runId);
      // One programme, or nobody: a run two programmes name is led through neither.
      if (!naming || naming.roundId !== term.round.id || naming.programmeId !== programmeId) continue;
      if (!leadsNamingProgramme(actor, naming)) continue;
      led.push({ roundId: term.round.id, termStage, programmeId, runId: programme.runId, programme: { closed: programme.closed, runId: programme.runId } });
    }
  }
  return led;
}

/**
 * The first of these intakes whose run is of this course and which is not
 * over, or null: not over by `programmeIsOver`, and its term neither
 * cancelled nor archived. A run not read says nothing of its course, so it
 * admits nobody; a run that is gone is over. Pure.
 */
export function intakeOfCourseNotOver(courseId: string, led: readonly LedIntake[], runs: ReadonlyMap<string, RunRead>): LedIntake | null {
  if (!courseId) return null;
  for (const intake of led) {
    if (termEndsIntakes(intake.termStage)) continue;
    const read = runs.get(intake.runId);
    if (read === undefined || read === "gone") continue;
    if (read.run.courseId !== courseId) continue;
    if (programmeIsOver(intake.programme, read)) continue;
    return intake;
  }
  return null;
}

/**
 * The runs of these intakes, read as `programmeIsOver` needs them: gone when
 * not there or being destroyed; otherwise the run, and for a run of this
 * course its live groups and its end. A run of another course is not read past
 * its document.
 */
async function readLedRuns(db: Firestore, courseId: string, led: readonly LedIntake[], now: Date): Promise<Map<string, RunRead>> {
  const out = new Map<string, RunRead>();
  const ids = [...new Set(led.map((intake) => intake.runId))].filter((id) => id !== "" && !id.includes("/"));
  if (ids.length === 0) return out;
  const snaps = await db.getAll(...ids.map((id) => db.collection(RUNS_COLLECTION).doc(id)));
  await Promise.all(
    snaps.map(async (snap) => {
      if (!snap.exists || snap.data()?.destroying === true) {
        out.set(snap.id, "gone");
        return;
      }
      const run = normalizeCourseRun(snap.id, snap.data() ?? {});
      if (run.courseId !== courseId) {
        out.set(snap.id, { run, groups: [], end: null });
        return;
      }
      const { groups, end } = await readRunEnd(db, run, now);
      out.set(snap.id, { run, groups, end });
    }),
  );
  return out;
}

/**
 * THE GATE: an admin, or the lead of an intake of this course that is not
 * over, while they stand. Null for anybody else, and for no course.
 */
export async function courseOwnPagesGate(db: Firestore, actor: SessionUser, courseId: string, now: Date = new Date()): Promise<CourseOwnPagesAccess | null> {
  if (actor.role === "admin") return { who: "admin" };
  // Nobody below the bar can stand as a lead, so nothing is read for them.
  if (!courseId || !meetsLeadBar(actor)) return null;
  const led = intakesLedBy(actor, await listTermsForHub(db), now);
  if (led.length === 0) return null;
  const intake = intakeOfCourseNotOver(courseId, led, await readLedRuns(db, courseId, led, now));
  return intake ? { who: "lead", intake } : null;
}
