import type { WorksheetItem, WorksheetQuestion, WorksheetSection } from "@/lib/firestore/worksheets";
import { richTextSaveRefusal } from "@/lib/html/richTextSave";

/** What the worksheet editor's row shows for a question with no title, and a section with no heading. */
export const UNTITLED_QUESTION = "Untitled question";
export const UNTITLED_SECTION = "Untitled section";

/**
 * A WORKSHEET HOLDING A PART LONGER THAN THE RESPOND PAGE DRAWS IS NOT SAVED,
 * COPIED OR SENT.
 *
 * The library's autosave, "Make a copy", a circulation's own copy and the
 * route that sends a worksheet ask this of the items they are about to write,
 * before anything is written. A question's or a section's body is drawn on
 * pages only.
 *
 * The part is named by its item, as the worksheet editor names the item's
 * row: "Text block 2 of Why do you want to join?", the block counted among
 * that item's rich text blocks from 1. A question with no title and a section
 * with no heading are named as the editor shows them, "Untitled question" and
 * "Untitled section".
 *
 * Its own module, so that a page that only reads worksheets never loads the
 * rich text cleaner for it.
 */
export function worksheetBodiesRefusal(items: readonly WorksheetItem[]): string | null {
  for (const item of items) {
    if (item.kind === "pageBreak") continue;
    const name = worksheetItemName(item);
    const refused = richTextSaveRefusal(item.body, "web", (found) => `Text block ${found.textBlock} of ${name}`);
    if (refused) return refused;
  }
  return null;
}

/** An item as the worksheet editor's row names it. */
export function worksheetItemName(item: WorksheetQuestion | WorksheetSection): string {
  if (item.kind === "question") return item.title.trim() || UNTITLED_QUESTION;
  return item.heading.trim() || UNTITLED_SECTION;
}
