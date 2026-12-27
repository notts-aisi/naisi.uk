import type { Block } from "@/lib/firestore/newsletterBlocks";
import { richTextSaveRefusal } from "@/lib/html/richTextSave";

/**
 * A COPY OF WEEKS HOLDING A PART LONGER THAN THE WEEK PAGE DRAWS IS NOT MADE.
 *
 * The routes that copy weeks into a course, a template or a group (a copy
 * from another course of the same subject, a template saved or used, a
 * group's own copy) ask this of every week they are about to write, before
 * anything is written, and answer 400 with the line when it fails. A week's
 * guide is drawn on pages only. The part is named by the week it is in,
 * because a copy carries many: "Text block 2 of week 3".
 *
 * Its own module, beside the routes that use it, so that a page that only
 * reads weeks never loads the rich text cleaner for it.
 */
export function weekGuidesRefusal(
  weeks: readonly { weekNumber: number; guideBlocks: readonly Block[] }[],
): string | null {
  for (const week of weeks) {
    const refused = richTextSaveRefusal(
      week.guideBlocks,
      "web",
      (found) => `Text block ${found.textBlock} of week ${week.weekNumber}`,
    );
    if (refused) return refused;
  }
  return null;
}
