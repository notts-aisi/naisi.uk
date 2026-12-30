import type { BlockType } from "../../weekBlocks/model";

/**
 * THE WEEK EDITOR'S WORDS FOR ADDING, MOVING, DUPLICATING AND REMOVING, staff
 * only (admins and the course's lead). Nothing here is read by a member.
 *
 * Pure: words and nothing else, so the page and every test read the same ones.
 */

/**
 * THE ADD MENU, AS IT IS GROUPED: every kind a block can be added as, in the
 * order the menu lists them, in two columns. What the menu offers in a place
 * is worked out from this list, the model's own lists of where each kind may
 * sit, and whether the kind's panel has a form yet (`addOffers` in
 * `moves.ts`): a group with nothing to offer there is not drawn.
 */
export const ADD_GROUPS: readonly { name: string; column: 1 | 2; kinds: readonly BlockType[] }[] = [
  { name: "To read or watch", column: 1, kinds: ["source"] },
  { name: "To think", column: 1, kinds: ["reflection", "chooseOne", "cases"] },
  { name: "To do", column: 1, kinds: ["task", "checklist", "fillIn"] },
  { name: "To hand in", column: 2, kinds: ["writtenAnswer", "linkBox"] },
  { name: "Words", column: 2, kinds: ["text", "table", "outcomes", "contentNote"] },
  { name: "For the session", column: 2, kinds: ["inTheSession"] },
  { name: "Extra", column: 2, kinds: ["goFurther", "handsOn"] },
];

/** Each kind's line under its name in the add menu. */
export const KIND_LINES: Partial<Record<BlockType, string>> = {
  source: "A link to read, watch or listen to",
  reflection: "One or two questions, a sentence each",
  chooseOne: "A list or table to pick one thing from",
  cases: "Case studies, one for each person",
  task: "Something to do, closed by a tick, a link or words",
  checklist: "Steps to tick, with nothing to write",
  fillIn: "A sheet of small labelled boxes",
  writtenAnswer: "A question answered at length and sent",
  linkBox: "A box for one link",
  text: "Paragraphs, lists and links",
  table: "Rows and columns to read",
  outcomes: "What people can do after the week",
  contentNote: "A warning, with places to get help",
  inTheSession: "What will happen, and what to bring",
  goFurther: "Optional pieces, not counted in the time",
  handsOn: "Code to follow, kept exactly",
};

/**
 * The kinds no add line ever offers, each with why. Every kind of block is
 * either in a group of `ADD_GROUPS` or here, once
 * (`tests/week-editor-adding-and-moving.test.mjs`).
 */
export const NOT_IN_THE_ADD_MENU: Partial<Record<BlockType, string>> = {
  part: "a section is added from the rail's foot (Add a section), and the add menu says so in its own line",
  thisWeek: "This week is worked out from the sections, or is the table a week was pasted with: it is never added",
};

/** The most a section or the week's top holds is said once a place is this close to it. */
export const NEAR_LIMIT_WITHIN = 3;

export const MOVE_WORDS = {
  /** The add line's press, to assistive technology. */
  addHere: "Add a block here",
  /** The press at a section's foot, always there. */
  addToSection: (n: number) => `Add to section ${n}`,
  /** The add menu's own line: a section is not added from it. */
  sectionFromRail: "A section is added from the rail.",
  /** The rail's foot. */
  addSection: "Add a section",

  /** The block's menu, to assistive technology. */
  moreForBlock: "More for this block",
  moreForSection: "More for this section",
  moveTo: "Move to",
  section: (n: number) => `Section ${n}`,
  /** Under the sections a block can move to: ids move with the block, so what people did with it moves too. */
  workGoesToo: "Everybody’s work goes too.",
  /** A written answer people have sent can only go to a section that keeps it due as they sent it: the off section's own line, and the note under them. */
  dueOffLine: "Due another way than its sent answers",
  dueOff: "It can only go to a section that keeps it due as its answers were sent.",
  moveUp: "Move up",
  moveDown: "Move down",
  duplicate: "Duplicate",
  /** Why Duplicate is off for a kind a week holds once. */
  heldOnce: "A week holds one of these.",
  remove: "Remove",

  /** A limit that is near, said before it is reached. */
  nearSection: (count: number, max: number) => `${count} of ${max} blocks in this section`,
  nearTop: (count: number, max: number) => `${count} of ${max} sections and blocks at the top of the week`,
  /** At a limit: adding there is off. */
  fullSection: "This section holds as many blocks as it can.",
  fullTop: "The top of the week holds as many sections and blocks as it can.",

  /** Where an answered block was taken out and the week is not saved yet. */
  takenOut: (title: string, answered: string) => `“${title}” comes out when you save. ${answered}; the Save will ask first.`,
  /** How many people did something with it: ticks and answers are counted as each kind counts them. */
  ticked: (n: number) => (n === 1 ? "1 person has ticked it" : `${n} people have ticked it`),
  answered: (n: number) => (n === 1 ? "1 person has answered it" : `${n} people have answered it`),
  /** A task is finished by a press, whatever it asks, and may hold a link or an answer typed before that. */
  startedOrFinished: (n: number) => (n === 1 ? "1 person has started or finished it" : `${n} people have started or finished it`),
  writtenIn: (n: number) => (n === 1 ? "1 answer is written in it" : `${n} answers are written in it`),
  /** Where a section was taken out and the week is not saved yet. */
  sectionTakenOut: (title: string, blocks: number) =>
    blocks === 0 ? `“${title}” comes out when you save.` : `“${title}” and its ${blocks === 1 ? "1 block" : `${blocks} blocks`} come out when you save.`,
  /** After it, when anybody did something with a block in it. */
  sectionAnswered: "Somebody has ticked or answered some of them, so the Save will ask first.",
  /** After either: what Put it back brings back is the week as last saved, never what was typed since. */
  asLastSaved: "What you typed into it since you last saved isn’t kept.",
  /** A section with no title yet, named in the line. */
  untitledSection: "A section with no title",
  putBack: "Put it back as last saved",

  /** Said to a screen reader once a block or a section has moved: where it is now. */
  movedInSection: (step: "up" | "down", index: number, count: number, section: number) => `Moved ${step}: ${index} of ${count} in section ${section}`,
  movedAtTop: (step: "up" | "down", index: number, count: number) => `Moved ${step}: ${index} of ${count} at the top of the week`,
  movedSection: (step: "up" | "down", section: number, sections: number) => `Moved ${step}: now section ${section} of ${sections}`,
  movedTo: (section: number, index: number, count: number) => `Moved to section ${section}: ${index} of ${count}`,
} as const;

/**
 * DRAGGING A BLOCK OR A SECTION, in the rail and on the page, and its words to
 * a screen reader. Staff only. `title` is how the page names a block
 * ("Reading: A short piece", or its kind where it has no title yet).
 */
export const DRAG_WORDS = {
  /** A block's handle on the page, to assistive technology. */
  dragBlock: "Drag this block",
  /** A section's handle in the rail. */
  dragSection: (n: number) => `Drag section ${n}`,
  /** Where the block being dragged stood, while it is dragged. */
  wasHere: (title: string) => `${title} was here`,
  /** Read with every handle: the way to drag without a pointer. */
  howTo: "To move it without a mouse, press Space, then the up and down arrows to choose where it lands. Space puts it there; Escape puts it back.",
  pickedUp: (title: string) => `Picked up ${title}.`,
  /** Where it will land, as the arrows choose. */
  inSectionAfter: (title: string, section: number, other: string) => `${title} will land in section ${section}, after ${other}.`,
  inSectionFirst: (title: string, section: number) => `${title} will land at the start of section ${section}.`,
  atTopAfter: (title: string, other: string) => `${title} will land at the top of the week, after ${other}.`,
  atTopFirst: (title: string) => `${title} will land at the start of the week.`,
  becomesSection: (title: string, section: number) => `${title} will become section ${section}.`,
  staysPut: (title: string) => `${title} will stay where it was.`,
  /** Once it is put down. */
  droppedInSection: (title: string, section: number) => `${title} dropped in section ${section}.`,
  droppedAtTop: (title: string) => `${title} dropped at the top of the week.`,
  nowSection: (title: string, section: number) => `${title} is now section ${section}.`,
  putBack: "Put back where it was.",
  /** Another block or section, named after "after". */
  sectionName: (n: number) => `section ${n}`,
} as const;

/**
 * COPYING A BLOCK TO ANOTHER WEEK of the course: a Save of that other week,
 * at once, through its own Save. Staff only.
 */
export const COPY_WORDS = {
  /** The block's menu, and the dialog's title. */
  copyToAnotherWeek: "Copy to another week",
  week: "Week",
  weekOption: (n: number) => `Week ${n}`,
  section: "Section",
  sectionOption: (n: number, title: string) => (title ? `Section ${n}: ${title}` : `Section ${n}`),
  copy: "Copy",
  copying: "Copying…",
  cancel: "Cancel",
  close: "Close",
  /** What the dialog says of where the copy goes. */
  atSectionEnd: "It goes at the end of the section, as a new block nobody has done anything with. The week you’re editing stays as it is.",
  atWeekEnd: "It goes at the end of the week, as a new block nobody has done anything with. The week you’re editing stays as it is.",
  /** That week is open to the people taking part: the copy reaches them as it is saved, and that week's history offers to tell them about its newest save. */
  liveThere: (n: number) => `Week ${n} is live: people see this straight away. You can tell them about it from that week’s history.`,
  /** While the other week is read. */
  reading: (n: number) => `Opening week ${n}…`,
  noOtherWeek: "This course has no other week to copy to.",
  /** A copy that week cannot hold, said before anything is sent. */
  cannotHold: (n: number, why: string) => `Week ${n} can’t hold this here: ${why}.`,
  notInASection: "it can’t sit in a section",
  onlyInASection: "it can only sit in a section, and that week has none",
  sectionFull: "that section holds as many blocks as it can",
  topFull: "the top of the week holds as many sections and blocks as it can",
  heldOnce: "a week holds one of these, and it has one already",
  tooLong: "the week would be too long to store",
  /** That week has no title: its own Save would refuse it, for a reason of that week's, not this block's. */
  noTitle: "that week has no title yet",
  /** The author's own This week table, into a week with sections. */
  thisWeekFromSections: "that week works out its This week from its sections",
  /** That week is not written as blocks. */
  olderWay: "that week is written the older way",
  /** The section chosen went from that week after it was read. */
  sectionGone: "that section isn’t there any more",
  /** A check the week's own reader makes, said in its words. */
  aProblem: (problem: string) => problem.replace(/\.$/, ""),
  /** Once it is saved there. */
  copiedToSection: (n: number, section: number) => `Copied to week ${n}, section ${section}.`,
  copiedToWeek: (n: number) => `Copied to week ${n}.`,
  open: (n: number) => `Open week ${n}`,
  /** When the other week could not be read, or the copy not sent. */
  couldNotOpen: (n: number) => `Couldn’t open week ${n}. Try again.`,
  offline: "Couldn’t copy: you’re offline. Nothing was saved.",
  failed: "Couldn’t copy: something went wrong. Nothing was saved. Try again.",
  /** The answer never came back, and that week could not be read to see whether the copy is there: Copy looks first. */
  notSure: (n: number) => `Couldn’t tell whether it was copied: week ${n} couldn’t be opened. Press Copy to look again before anything is sent.`,
} as const;
