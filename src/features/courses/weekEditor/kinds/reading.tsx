"use client";

import SourceCard from "@/features/courses/weekBlocks/SourceCard";
import type { SourceBlock } from "@/lib/courses/weekBlocks/model";
import { NO_DUE, NO_MOMENT, NO_TICKS, PARTICIPANT_LINES, notDone, nothing } from "./participant";
import type { KindProps } from "./types";

/**
 * A READING ON THE EDITOR'S PAGE: the member's own card (`SourceCard`), as a
 * participant with nothing ticked meets it, its tick shown. Inert: nothing in
 * it can be focused, ticked or opened, and no write provider is mounted, so
 * nothing it holds can be sent. The block's frame is the one thing pressed.
 */
export default function ReadingKind({ block, ctx }: KindProps<SourceBlock>) {
  return (
    <div inert>
      <SourceCard
        sources={[block]}
        runId={ctx.runId}
        uid=""
        weekNumber={ctx.weekNumber}
        showTicks
        canWrite
        canNote
        due={NO_DUE}
        now={NO_MOMENT}
        isDone={notDone}
        rows={NO_TICKS}
        onTick={nothing}
        ticksLine={block.id === ctx.firstSourceId ? PARTICIPANT_LINES.ticks : null}
        privateNoteHint={PARTICIPANT_LINES.privateNote}
        canRate
      />
    </div>
  );
}
