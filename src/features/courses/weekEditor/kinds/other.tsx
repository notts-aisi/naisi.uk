"use client";

import WeekBlockView from "@/features/applications/weeks/edit/WeekBlockView";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { KindProps } from "./types";

/**
 * EVERY OTHER KIND ON THE EDITOR'S PAGE (Choose one, Cases, Fill-in boxes,
 * Checklist, Table, Outcomes, Content note, In the session, Go further,
 * Hands-on route, an author's own This week): drawn read only, as the Weeks
 * tab draws them (`WeekBlockView`), inert. Each gains a file of its own when a
 * step gives it a form.
 */
export default function OtherKind({ block, ctx }: KindProps<WeekBlock>) {
  return (
    <div inert>
      <WeekBlockView block={block} runId={ctx.runId} weekId={ctx.weekId} weekNumber={ctx.weekNumber} dayBeforeTime={ctx.dayBeforeTime} />
    </div>
  );
}
