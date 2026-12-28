import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { isId, own } from "../../keys";
import { loadPlacingBoard } from "../placing/load";
import { readAddGate } from "./add";
import { groupChoiceWords } from "./words";

/**
 * WHAT THE DIALOG "ADD SOMEBODY" IS HANDED with an intake's People tab: the
 * groups a place can be given in, each as the placing board says it (its
 * name, its day and time, and its places left by the board's own count and
 * size), and whether the groups have gone out (once they have, emailing
 * somebody needs their group). For an admin and the intake's lead alone
 * (`readAddGate`); null for everybody else. Counts and words only: never a
 * person.
 */
export type AddDialogView = {
  termId: string;
  intakeId: string;
  groups: { id: string; label: string }[];
  groupsOut: boolean;
};

export async function loadAddDialog(db: Firestore, actor: SessionUser, termId: string, intakeId: string, now: Date = new Date()): Promise<AddDialogView | null> {
  const gate = await readAddGate(db, actor, termId, intakeId);
  if (!gate) return null;
  const runId = gate.entry.runId;
  const [board, runSnap] = await Promise.all([
    loadPlacingBoard(db, actor, termId, intakeId, "all", now),
    runId && isId(runId) ? db.collection("courseRuns").doc(runId).get() : Promise.resolve(null),
  ]);
  const groups =
    board.status === "ok"
      ? board.view.groupOrder.flatMap((id) => {
          const group = own(board.view.groups, id);
          if (!group) return [];
          const when = [group.day, group.time].filter(Boolean).join(" ") || null;
          return [{ id, label: groupChoiceWords(group.name, when, group.left) }];
        })
      : [];
  return { termId, intakeId, groups, groupsOut: runSnap?.exists === true && (runSnap.data() ?? {}).allocationPublishedAt != null };
}
