"use client";

import TaskCard from "@/features/courses/weekBlocks/TaskCard";
import type { TaskBlock } from "@/lib/courses/weekBlocks/model";
import { NO_DUE, NO_MOMENT, PARTICIPANT_LINES, nothing } from "./participant";
import type { KindProps } from "./types";

/**
 * A TASK ON THE EDITOR'S PAGE: the member's own card (`TaskCard`) with its
 * link box, its short answer and its "Finish the task", empty, as a
 * participant who has done nothing meets it. Inert, under no write provider:
 * nothing in it can be typed, pressed or sent.
 */
export default function TaskKind({ block, ctx }: KindProps<TaskBlock>) {
  return (
    <div inert>
      <TaskCard
        block={block}
        runId={ctx.runId}
        weekId={ctx.weekId}
        row={null}
        loaded
        ownBox
        canWrite
        openFor={PARTICIPANT_LINES.handIn.openFor}
        readers={PARTICIPANT_LINES.handIn.readers}
        due={NO_DUE}
        now={NO_MOMENT}
        onSaved={nothing}
      />
    </div>
  );
}
