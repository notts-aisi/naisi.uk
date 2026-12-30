import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { WeekEditorData } from "@/lib/courses/weekEditor/pageData";

/** What each of the top bar's tools is handed: the page's data, the week as typed, and whether anything can be typed. */
export type ToolProps = {
  data: WeekEditorData;
  title: string;
  blocks: readonly WeekBlock[];
  unsaved: boolean;
  readOnly: boolean;
};
