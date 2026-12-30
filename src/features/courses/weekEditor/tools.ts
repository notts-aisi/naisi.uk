import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { WeekEditorData } from "@/lib/courses/weekEditor/pageData";
import type { WeekFacts } from "@/lib/courses/weekEditor/store";
import type { WeekOwner } from "@/lib/courses/weeksTab/owners";

/**
 * WHAT EACH OF THE TOP BAR'S TOOLS ("See it as", the week's menu, "Mark as
 * ready") AND THE PANEL AT REST ARE HANDED: the page's data, the week as
 * typed, whether anything can be typed, where the week stands now (the
 * store's, so a press that changes it says so at once), who owns it and who
 * can, the store's ways to say what a route answered and to go to a block,
 * the block chosen now, and its way to put blocks into the page (bringing a
 * document in).
 */
export type ToolProps = {
  data: WeekEditorData;
  title: string;
  blocks: readonly WeekBlock[];
  unsaved: boolean;
  readOnly: boolean;
  /** Published, ready, and the stored owner, as the store holds them now. */
  facts: WeekFacts;
  /** Ready, Draft or Empty, worked out from `facts` and the week as stored (`weekStateOf`). */
  state: "ready" | "draft" | "empty";
  /** Who the week is shown as owned by (`shownOwner`), or nobody yet. */
  owner: WeekOwner | null;
  /** Who it can be owned by: the course's lead first, then each helper. */
  owners: readonly WeekOwner[];
  /** Tell the store what a route answered about the week (marked ready, published, a new owner). */
  setFacts: (facts: Partial<WeekFacts>) => void;
  /** The block chosen now (the store's), read only: bringing a document in puts it back on Undo. */
  selected: string | null;
  /** Choose a block, or This week (`THIS_WEEK`), and bring it into view: "Go to it". */
  select: (id: string) => void;
  /**
   * The week's title or summary saved by another route, with the mark the
   * Save now expects (the store's `storedElsewhere`): what is typed is kept.
   */
  setStored: (week: { title: string; summary: string; mark: string }) => void;
  /** Read the week again from the site ("Open it as it is now"), asking first when something is unsaved. */
  reopen: () => void;
  /**
   * Leave the page by `go` (History, another page of the site), asking the
   * page's own "Leave without saving?" first when something is unsaved, and
   * with the browser's close-tab warning off once the person chose to go.
   */
  leave: (go: () => void) => void;
  /**
   * The week's blocks replaced as typed (the store's `replaceBlocks`), the
   * block `select` names chosen with them, and the title as typed set to
   * `title` when one is given: bringing a document in adds what it made,
   * and its Undo puts the page back. Nothing is stored until Save; nothing
   * happens while the page reads only.
   */
  replaceBlocks: (next: WeekBlock[], select?: string | null, title?: string) => void;
};
