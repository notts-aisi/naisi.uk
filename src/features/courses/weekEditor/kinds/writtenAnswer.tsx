"use client";

import WrittenAnswerCard from "@/features/courses/weekBlocks/WrittenAnswerCard";
import type { WrittenAnswerBlock } from "@/lib/courses/weekBlocks/model";
import { NO_DUE, nothing } from "./participant";
import type { KindProps } from "./types";

/**
 * THE WRITTEN ANSWER ON THE EDITOR'S PAGE: the member's own card
 * (`WrittenAnswerCard`), its box empty and nothing sent, as a participant
 * whose group's facilitators are not named yet meets it. Inert, under no
 * write provider: nothing in it can be typed, saved or sent.
 */
export default function WrittenAnswerKind({ block, ctx }: KindProps<WrittenAnswerBlock>) {
  return (
    <div inert>
      <WrittenAnswerCard
        block={block}
        runId={ctx.runId}
        weekId={ctx.weekId}
        weekNumber={ctx.weekNumber}
        row={null}
        loaded
        loading={false}
        onRetry={nothing}
        ownBox
        canWrite
        readers={{ kind: "facilitators", names: [] }}
        leadName={null}
        feedback={null}
        dueDay={null}
        dayBeforeTime={null}
        first={false}
        todayKey=""
        due={NO_DUE}
        rest={null}
        askedThen={null}
        onSaved={nothing}
      />
    </div>
  );
}
