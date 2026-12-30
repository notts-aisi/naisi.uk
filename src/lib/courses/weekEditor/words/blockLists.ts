import type { EditorListWords } from "@/components/ui/EditorList";
import { DRAG_WORDS, MOVE_WORDS } from "./moves";

/**
 * THE WEEK EDITOR'S WORDS FOR A LIST OF THINGS INSIDE A BLOCK (an outcome's
 * lines, Go further's pieces), drawn by the kit's list part
 * (`EditorList.tsx`), staff only (admins and the course's lead). The presses
 * and the way to drag without a pointer are the block menu's and the drag's
 * own words (`moves.ts`), so a row reads as a block does.
 *
 * Pure: words and nothing else.
 */
export function listWords({
  title,
  add,
  one,
  many,
  full,
}: {
  /** The list's name over its rows ("Lines"). */
  title: string;
  /** Its add button ("Add a line"). */
  add: string;
  /** One row, and several, as a count names them ("line", "lines"). */
  one: string;
  many: string;
  /** Why Add is off at the most ("Up to 8 lines"). */
  full: string;
}): EditorListWords {
  const Noun = one.charAt(0).toUpperCase() + one.slice(1);
  return {
    title,
    add,
    moveUp: MOVE_WORDS.moveUp,
    moveDown: MOVE_WORDS.moveDown,
    remove: MOVE_WORDS.remove,
    more: (name) => `More for ${name}`,
    drag: (name) => `Drag ${name}`,
    howTo: DRAG_WORDS.howTo,
    pickedUp: DRAG_WORDS.pickedUp,
    willGo: (name, place, count) => `${name} will go to ${one} ${place} of ${count}.`,
    wentTo: (name, place, count) => `${name} is now ${one} ${place} of ${count}.`,
    putBack: DRAG_WORDS.putBack,
    moved: (place, count) => `Moved. Now ${one} ${place} of ${count}.`,
    added: (place) => `${Noun} ${place} added.`,
    removed: (place, left) => `${Noun} ${place} removed. ${left === 1 ? `1 ${one}` : `${left} ${many}`} left.`,
    near: (count, max) => `${count} of ${max} ${many}`,
    full,
  };
}
