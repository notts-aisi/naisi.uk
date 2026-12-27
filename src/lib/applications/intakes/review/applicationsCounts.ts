import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { isId } from "../../keys";
import { canDecide } from "../access";
import { loadApplyContext, readerOf } from "../apply/context";
import { isReviewable } from "../apply/model";
import { isIdPart } from "../collections";
import { pendingOutcome } from "../decide/state";
import { reviewIsCounted, type IntakeStatus } from "../model";
import { keptIntakeWaiting, whoOf } from "../menuCounts";
import { loadWorld, readRoleOnIntake, type World } from "./world";

/**
 * THE NUMBERS OF AN INTAKE'S ONE APPLICATIONS TAB, for its deciders (an
 * admin, or the intake's lead): the number beside To review, and how many
 * decisions wait in Ready to send.
 *
 *  - TO REVIEW is the menu's "Review N" for this reader, and the number the
 *    intake's head draws beside Applications: ONE KEPT READING, the copy the
 *    menu keeps for a minute per reader and intake (`keptIntakeWaiting`,
 *    `../menuCounts.ts`), counted only while the intake takes applications
 *    (`reviewIsCounted`), as the menu counts it. The menu, the tab and the row
 *    of views say one number, and nothing that draws them reads the intake's
 *    applications for it outside that reading. Each says what it said when it
 *    was drawn until the page or the head is drawn again. Null when there is
 *    none to draw (nought, not counted at this stage, or not read).
 *  - READY TO SEND is the number of rows Ready to send lists as decided and
 *    waiting (`readyToSendCount`): asked of each application exactly as
 *    `readReadyToSend` asks it, so the view's number and the page's rows
 *    cannot disagree. Null for none.
 *
 * Asked of the term alone before anything of the intake is read; anybody who
 * is not one of its deciders is answered null, having read one document.
 * Hands on two numbers and nothing else.
 */

export type ApplicationsCounts = {
  /** The number beside To review, or null to draw none. */
  toReview: number | null;
  /** How many decisions wait in Ready to send, or null for none. */
  ready: number | null;
};

/**
 * How many rows Ready to send lists for this caller as decided and waiting to be sent: each sent application with a
 * readable decision whose chosen outcome is not what was last sent, never the caller's own (`canDecide`). On hold is
 * not waiting (`pendingOutcome` answers nothing for it). Pure.
 */
export function readyToSendCount(user: SessionUser, world: Pick<World, "termId" | "intakeId" | "access" | "applications" | "decisions">): number {
  let count = 0;
  for (const app of world.applications) {
    const decision = world.decisions.get(app.uid);
    if (!decision || !isReviewable(app) || decision.unreadable) continue;
    if (!canDecide(user, world.access, { termId: world.termId, intakeId: world.intakeId, uid: app.uid })) continue;
    if (pendingOutcome(decision) !== null) count += 1;
  }
  return count;
}

/**
 * The menu's "Review N" for this reader on this intake, while the intake's stage counts it: the menu's own kept copy
 * (`keptIntakeWaiting`), so the menu, the intake's head and its row of views say one number from one reading. Null for
 * none, and when the count could not be read (the tab is then drawn without it, as the menu is).
 */
export async function reviewCountFor(user: SessionUser, termId: string, intakeId: string, status: IntakeStatus): Promise<number | null> {
  if (!reviewIsCounted(status)) return null;
  const counted = await keptIntakeWaiting(whoOf(user), termId, intakeId).catch((err) => {
    console.error("[applications-tab] could not count an intake's applications", termId, intakeId, err instanceof Error ? err.name : "");
    return null;
  });
  return typeof counted === "number" && counted > 0 ? counted : null;
}

/**
 * Both numbers from an intake already read, for a decider of it the caller has gated: Ready to send over that read,
 * and To review from the one kept reading (`reviewCountFor`), never worked out again over this read, so it is the
 * number the menu and the head say.
 */
export async function countsOfWorld(user: SessionUser, world: World): Promise<ApplicationsCounts> {
  const ready = readyToSendCount(user, world);
  const toReview = await reviewCountFor(user, world.termId, world.intakeId, world.context.view.status);
  return { toReview, ready: ready > 0 ? ready : null };
}

/**
 * Both numbers for a page of the tab, or null for anybody who is not one of the intake's deciders. Each page reads
 * them once. A page that has already counted Ready to send (Ready to send itself) hands its number in, and then
 * nothing of the intake's applications is read here: only the term and its run, for the stage, and the kept reading.
 * Any other page (Review, Questions) reads the intake once, for Ready to send's number.
 */
export async function readApplicationsCounts(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  known: { ready?: number } = {},
  now: Date = new Date(),
): Promise<ApplicationsCounts | null> {
  if (!isId(termId) || !isIdPart(intakeId)) return null;
  // The role is asked of the term alone, BEFORE anything of the intake is read.
  const opened = await readRoleOnIntake(db, user, termId, intakeId);
  if (!opened || (opened.role !== "admin" && opened.role !== "lead")) return null;
  if (known.ready !== undefined) {
    const loaded = await loadApplyContext(db, readerOf(db), termId, intakeId, now, { withSets: false });
    if (!loaded.ok) return null;
    return { toReview: await reviewCountFor(user, termId, intakeId, loaded.context.view.status), ready: known.ready > 0 ? known.ready : null };
  }
  const world = await loadWorld(db, termId, intakeId, now);
  return world ? countsOfWorld(user, world) : null;
}
