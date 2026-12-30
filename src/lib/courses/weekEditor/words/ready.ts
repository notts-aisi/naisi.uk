import type { BlockType } from "../../weekBlocks/model";

/**
 * THE WEEK EDITOR'S WORDS FOR READY, THE WEEK'S SETTINGS, ITS MENU, AND THE
 * LINE ON THE TEST COPY OF THE SITE. Staff only (admins and the course's
 * lead): nothing here is read by a member.
 *
 * Three lines here carry decisions that may yet change (when a week opens,
 * why "Mark as ready" is off, and the line on the test copy): each is
 * written once, so a change of mind is a change of one line.
 *
 * Pure: words and nothing else.
 */

/** The kinds of block that take time (`takesTime`), each as the line about its missing minutes names it. */
export type TimedKind = Extract<BlockType, "source" | "reflection" | "chooseOne" | "writtenAnswer" | "cases" | "fillIn" | "checklist" | "task" | "linkBox" | "inTheSession">;

/** "Section N has a reading with no minutes": one phrase a kind, so every line reads as English. */
export const UNTIMED_PHRASES: Record<TimedKind, string> = {
  source: "a reading",
  reflection: "a reflection",
  chooseOne: "the Choose one",
  writtenAnswer: "a written answer",
  cases: "the cases",
  fillIn: "the fill-in boxes",
  checklist: "a checklist",
  task: "a task",
  linkBox: "a link box",
  inTheSession: "the In the session part",
};

export const READY_WORDS = {
  /** The top bar's press that marks the week ready (the Weeks tab keeps its own "Mark ready"). */
  markAsReady: "Mark as ready",
  /** Why "Mark as ready" is off: things the week still lacks, listed in the panel with nothing chosen. */
  missingLine: (count: number) => `${count === 1 ? "1 thing is" : `${count} things are`} missing: press Escape to see what.`,
  /** Why "Mark as ready" is off: the week has nothing in it. */
  addSomething: "Add something to the week first.",
  /** Why "Mark as ready" is off: the week as typed is not the week as stored, and Ready marks the stored one. */
  saveFirst: "Save your changes first.",
  /** A refusal with no sentence of the route's own. */
  notSaved: "That didn’t save. Try again.",
  /** The request never came back. */
  unreachable: "Couldn’t reach the site. Check your connection and try again.",

  /** Before "Not ready" takes Ready back from a week people have work in (counted from the page's counts, never named). */
  notReadyTitle: (weekNumber: number) => `Mark week ${weekNumber} not ready?`,
  notReadyPeople: (count: number, weekNumber: number) =>
    count === 1 ? `Somebody has work in week ${weekNumber}.` : `At least ${count} people have work in week ${weekNumber}.`,
  notReadyShut: "Once it isn’t ready, they can’t open it until it’s marked ready again.",
  notReadyConfirm: "Mark not ready",
  keepReady: "Keep it ready",

  /** The panel at rest: what the week still lacks before it can be marked ready. */
  beforeReady: "Before it can be ready",
  /** The same list on a week already marked ready: nothing is taken back. */
  stillMissing: "Still missing",
  /** "1 thing", "N things". */
  things: (count: number) => (count === 1 ? "1 thing" : `${count} things`),
  /** The press beside each missing thing: choose that block and bring it into view. */
  goToIt: "Go to it",

  /** A section none of whose blocks that take time carries minutes. */
  sectionNoMinutes: (n: number) => `Section ${n} has no minutes`,
  /** A section some of whose blocks carry minutes, and one that takes time does not. */
  sectionBlockNoMinutes: (n: number, kind: TimedKind) => `Section ${n} has ${UNTIMED_PHRASES[kind]} with no minutes`,
  /** A written answer with no question, in a section. */
  sectionNoQuestion: (n: number) => `Section ${n} has no question`,
  /** A written answer with no question, outside any section. */
  noQuestion: "A written answer has no question",

  /** The panel at rest: the week's own settings. */
  weeksSettings: "The week’s settings",
  /** When the week opens. Its line is `OPENS_LINE`, drawn once there is one function for when a week opens. */
  opens: "Opens",
  /** Under the owner, on a week not saved with anything in it yet: the owner's route needs the week's page. */
  ownerOnceSaved: "The owner can be chosen once the week is saved with something in it.",

  /** The week's menu, in the top bar, to assistive technology. */
  menuLabel: (weekNumber: number) => `More for week ${weekNumber}`,
  /** Copies the week, as typed, in the shape the paste reads. */
  copyAsMarkdown: "Copy as Markdown",
  /** After the copy. */
  copied: "Copied.",
  /** When the browser would not copy. */
  notCopied: "This browser wouldn’t copy it. Try again.",
} as const;

/**
 * WHEN A WEEK OPENS, as the panel at rest would say it: one line, for a week
 * marked ready and for one that is not. NOT DRAWN YET: it is drawn only
 * beside the one function that says when a week opens, which this page does
 * not have; today a published week opens to its groups whether or not it is
 * marked ready, so the line would not be true. Kept here so it is one line.
 */
export const OPENS_LINE = {
  ready: "Open to everybody with a place.",
  notReady: "Opens to everybody with a place once it’s marked ready.",
} as const;

/**
 * THE LINE ON THE TEST COPY OF THE SITE, above the week, for the editor's
 * staff: where weeks are finished, and where they are changed once carried
 * to the live site. Never drawn on the live site.
 */
export const TEST_COPY_LINE =
  "This is the test copy of the site. Weeks are finished here and carried to the live site once. After that, change them on the live site, not here.";

/**
 * "SEE IT AS" ON WHAT IS TYPED: NOT BUILT. Its words, kept for the step that
 * builds it; nothing draws them.
 */
export const SEE_TYPED_WORDS = {
  /** Back from the view to the editor, with what is typed kept. */
  backToEditing: "Back to editing",
  /** Under "Still missing" in the view: "Week N can’t be marked as ready until these are done." */
  notReadyUntil: (weekNumber: number) => `Week ${weekNumber} can’t be marked as ready until these are done.`,
} as const;
