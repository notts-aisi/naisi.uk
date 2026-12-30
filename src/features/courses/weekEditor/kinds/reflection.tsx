"use client";

import ReflectStop from "@/features/courses/weekBlocks/ReflectStop";
import type { ReflectionBlock } from "@/lib/courses/weekBlocks/model";
import { NO_DUE, NO_MOMENT, NO_ROWS, PARTICIPANT_LINES, nothing } from "./participant";
import type { KindProps } from "./types";

/**
 * A REFLECTION ON THE EDITOR'S PAGE: the member's own stop (`ReflectStop`),
 * its boxes empty, as a participant with nothing written meets it. Inert, under
 * no write provider: nothing in it can be typed or sent.
 */
export default function ReflectionKind({ block, ctx }: KindProps<ReflectionBlock>) {
  return (
    <div inert>
      <ReflectStop
        block={block}
        runId={ctx.runId}
        weekId={ctx.weekId}
        rows={NO_ROWS}
        loaded
        loading={false}
        onRetry={nothing}
        ownBoxes
        canWrite
        readers={block.id === ctx.firstStopId ? PARTICIPANT_LINES.reflections : null}
        due={NO_DUE}
        now={NO_MOMENT}
        onSaved={nothing}
      />
    </div>
  );
}
