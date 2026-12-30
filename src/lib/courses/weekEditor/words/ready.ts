/**
 * THE WEEK EDITOR'S WORDS FOR READY, THE WEEK'S SETTINGS, ITS MENU, "SEE IT
 * AS" ON WHAT IS TYPED, AND THE LINE ON THE TEST COPY OF THE SITE. Staff only
 * (admins and the course's lead): nothing here is read by a member.
 *
 * Three lines here say what the owner decides (when a week opens, why "Mark
 * as ready" is off, and the line on the test copy): each is written once, so
 * a change of mind is a change of one line.
 *
 * Pure: words and nothing else.
 */

export const READY_WORDS = {
  /** The top bar's press that marks the week ready (the Weeks tab keeps its own "Mark ready"). */
  markAsReady: "Mark as ready",
  /** Why "Mark as ready" is off: something the week still lacks. */
  addWhatIsMissing: "Add what’s missing first: the panel says what.",
  /** Why "Mark as ready" is off: the week as typed is not the week as stored, and Ready marks the stored one. */
  saveFirst: "Save your changes first.",

  /** The panel at rest: what the week still lacks before it can be marked ready. */
  beforeReady: "Before it can be ready",
  /** The same list on a week already marked ready: nothing is taken back. */
  stillMissing: "Still missing",
  /** "2 things", "1 thing". */
  things: (count: number) => (count === 1 ? "1 thing" : `${count} things`),
  /** The press beside each missing thing: choose that block and bring it into view. */
  goToIt: "Go to it",

  /** A section none of whose blocks carries minutes, or with no block that takes time. */
  sectionNoMinutes: (n: number) => `Section ${n} has no minutes`,
  /** A section some of whose blocks carry minutes, and one does not: "Section 3 has a task with no minutes". */
  sectionBlockNoMinutes: (n: number, kind: string) => `Section ${n} has a ${kind.toLowerCase()} with no minutes`,
  /** A written answer with no question, in a section. */
  sectionNoQuestion: (n: number) => `Section ${n} has no question`,
  /** A written answer with no question, outside any section. */
  noQuestion: "A written answer has no question",

  /** The panel at rest: the week's own settings. */
  weeksSettings: "The week’s settings",
  /** When the week opens. Its line is `OPENS_LINE`, drawn once there is one function for when a week opens. */
  opens: "Opens",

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

/** "SEE IT AS" ON WHAT IS TYPED: the words of the editor's own view of the week as a reader would see it. */
export const SEE_TYPED_WORDS = {
  /** Back from the view to the editor, with what is typed kept. */
  backToEditing: "Back to editing",
  /** Under "Still missing" in the view: "Week 4 can’t be marked as ready until these are done." */
  notReadyUntil: (weekNumber: number) => `Week ${weekNumber} can’t be marked as ready until these are done.`,
} as const;
