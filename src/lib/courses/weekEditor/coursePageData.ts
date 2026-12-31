import type { ShownCrest } from "@/lib/crests/resolve";
import type { GlossaryTerm, GuideSection } from "@/lib/courses/guide/model";
import type { StartHereFacts } from "@/lib/courses/guide/slots";
import type { Prose, Run } from "@/lib/courses/weekBlocks/prose";

/**
 * WHAT A COURSE PAGE IN THE EDITOR IS DRAWN FROM, handed by its server page
 * to the page in the browser. Nothing about any person but the reader's own
 * right to open it: the course, the term, where the way back goes, the page
 * as stored and its mark.
 */

/** What every editor page that is not a week draws in its frame (`PageFrame`). */
export type CoursePageFrameData = {
  runId: string;
  courseName: string;
  termLabel: string;
  shownCrest: ShownCrest;
  /** The intake's Weeks tab: the way back. */
  weeksHref: string;
};

/** Start here, in the editor. */
export type StartHereEditorData = CoursePageFrameData & {
  /** "Fellowship: Lighthouse Studies", over the page, as the member's Start here draws it. */
  eyebrow: string;
  /** "See it as" a participant, on the saved Start here. */
  seeItAsHref: string;
  /** Start here as stored (none: nothing yet; its title line kept for the copy, never offered), and the mark the Save sends back. */
  stored: { title: string; lead: Prose; sections: GuideSection[]; credit: Run[]; mark: string };
  /** What each date from the course reads as now (`startHereFacts`), for its chip and the menu: never stored. */
  dates: StartHereFacts;
};

/** The Glossary, in the editor. */
export type GlossaryEditorData = CoursePageFrameData & {
  /** "Fellowship: Lighthouse Studies", over the page, as the member's Glossary draws it. */
  eyebrow: string;
  /** "See it as" a participant, on the saved Glossary. */
  seeItAsHref: string;
  /** The Glossary as stored (none: nothing yet; its title line kept for the copy, never offered), and the mark the Save sends back. */
  stored: { title: string; lead: Prose; columns: [string, string]; terms: GlossaryTerm[]; after: Prose; mark: string };
};
