import type { BlockType } from "../../weekBlocks/model";

/**
 * THE WEEK EDITOR'S OWN WORDS, staff only (admins and the course's lead). Words
 * a participant reads on the page are the member page's own, drawn by its own
 * components; nothing here is read by a member.
 *
 * Pure: words and nothing else, so the page in the browser and every test
 * read the same ones.
 */

/** The kinds of block, by the name the editor gives each. */
export const KIND_NAMES: Record<BlockType, string> = {
  part: "Section",
  text: "Text",
  source: "Reading",
  reflection: "Reflection",
  task: "Task",
  linkBox: "Link box",
  writtenAnswer: "Written answer",
  chooseOne: "Choose one",
  cases: "Cases",
  fillIn: "Fill-in boxes",
  checklist: "Checklist",
  table: "Table",
  outcomes: "Outcomes",
  contentNote: "Content note",
  inTheSession: "In the session",
  goFurther: "Go further",
  handsOn: "Hands-on route",
  thisWeek: "This week",
};

export const EDITOR_WORDS = {
  /** The way back, to the intake's Weeks tab. */
  back: "Weeks",
  /** The one press that makes what is typed live. */
  save: "Save",
  /** "Saved at 10:40am", after a Save in this sitting. */
  savedAt: (time: string) => `Saved at ${time}`,
  /** Something is typed and not saved. */
  notSavedYet: "Not saved yet",
  /** The Save could not reach the site, and the browser says it is offline. */
  offline: "Not saved: you’re offline. What you typed is still on this page. Keep it open and press Save when you’re back.",
  /** Any other failure of the Save on its way. */
  failed: "Not saved: something went wrong. What you typed is still on this page. Press Save to try again.",
  /** After the Save route's own "Not signed in": the way on that keeps what was typed. */
  signedOut: "What you typed is still on this page. Sign in again in another tab, then come back to this one and press Save.",
  /** In place of the Save route's bare refusal of somebody who is no longer an admin or the course's lead. */
  notAllowed: "Not saved: only an admin or the course’s lead can save this week. What you typed is still on this page: copy it before you close.",
  /** The week could not be taken as the page opened, because the site could not be reached: the page tries again. */
  notHolding: "This page doesn’t hold the week yet: it couldn’t reach the site, so somebody else could start editing it. It’s trying again.",
  /** Before the page is left with something not saved. */
  leaveTitle: "Leave without saving?",
  leaveLine: "What you typed since you last saved isn’t kept.",
  keepEditing: "Keep editing",
  leaveWithout: "Leave without saving",
  /** The one question's title: the press it ends in, asked. */
  questionTitle: (takeOut: string) => `${takeOut}?`,

  /** The rail's name, to assistive technology. */
  railLabel: (weekNumber: number) => `What is in week ${weekNumber}`,
  /** The rail's head. */
  weekHead: (weekNumber: number) => `Week ${weekNumber}`,
  thisWeek: "This week",
  writesItself: "Writes itself",
  writesItselfFromSections: "Writes itself from the sections",
  whyThisWeek: "Why this week",
  afterThisWeek: "After this week you can",
  /** "1. Read two short pieces", a section's row in the rail. */
  sectionRow: (n: number, title: string) => `${n}. ${title}`,
  noMinutesYet: "No minutes yet",
  noQuestionYet: "No question yet",
  /** "2 hours 10 min so far": a week whose minutes are not all set yet. */
  soFar: (minutes: string) => `${minutes} so far`,
  /** "Section 2 · 30 min", over a section on the page. */
  sectionEyebrow: (n: number, time: string) => (time ? `Section ${n} · ${time}` : `Section ${n}`),

  /** The panel, at rest. */
  panelLabel: "Settings",
  minutesInAll: "Minutes in all",
  addedUp: "Added up from the sections.",
  chooseAnything: "Choose anything on the page to change its settings here.",

  /** The quiet marker on what the course's public page shows too. */
  alsoOnPublic: "Also on the public page",

  /** Names to assistive technology. */
  weekTitleLabel: "The week’s title",
  sectionTitleLabel: (n: number) => `Section ${n}’s title`,
  framingLabel: (n: number) => `Section ${n}’s opening words`,
  /** A block's frame: "Task: Plan a check". */
  frameLabel: (kind: string, title: string) => (title ? `${kind}: ${title}` : kind),
  /** The press inside a block's frame that chooses it: "Choose Task: Plan a check". */
  chooseLabel: (frameLabel: string) => `Choose ${frameLabel}`,

  /** The Weeks tab's way in. */
  edit: "Edit",
  /** The way in, told apart from its neighbours: "Edit week 3". */
  editWeekLabel: (weekNumber: number) => `Edit week ${weekNumber}`,
} as const;

/**
 * THE PANEL'S LINE FOR A KIND WITH NO FORM OF ITS OWN YET: where it is changed
 * today. The four kinds the Weeks tab's Change panel edits say so; the rest
 * are changed by pasting the week; a section's title is typed on the page.
 */
export const PANEL_LINES = {
  change: "This is changed on the week’s page in Weeks for now, by pasting the week or Change.",
  paste: "This is changed on the week’s page in Weeks for now, by pasting the week.",
  section: "Its title is typed on the page. Everything else about it is changed on the week’s page in Weeks for now, by pasting the week.",
} as const;
