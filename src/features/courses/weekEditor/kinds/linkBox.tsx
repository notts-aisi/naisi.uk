"use client";

import LinkBoxCard from "@/features/courses/weekBlocks/LinkBoxCard";
import type { LinkBoxBlock } from "@/lib/courses/weekBlocks/model";
import { NO_DUE, NO_MOMENT, PARTICIPANT_LINES, nothing } from "./participant";
import type { KindProps } from "./types";

/**
 * A LINK BOX ON THE EDITOR'S PAGE: the member's own card (`LinkBoxCard`), its
 * box empty, as a participant who has left nothing meets it. Inert, under no
 * write provider: nothing in it can be typed or sent.
 */
export default function LinkBoxKind({ block, ctx }: KindProps<LinkBoxBlock>) {
  return (
    <div inert>
      <LinkBoxCard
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
