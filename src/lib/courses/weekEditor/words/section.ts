import type { When } from "../../weekBlocks/model";

/**
 * THE WEEK EDITOR'S WORDS FOR A SECTION'S SETTINGS AND FOR THIS WEEK, staff
 * only (admins and the course's lead). A member reads none of these: what a
 * section's Due changes for them is said by the member page's own words.
 *
 * Pure: words and nothing else.
 */

/** The three Dues, as the choice names them (shorter than the Weeks tab's Change panel's). */
const DUE_CHOICE: Record<When, string> = {
  before: "Before the session",
  dayBefore: "The day before",
  atSession: "At the session",
};

const people = (n: number) => (n === 1 ? "1 person has" : `${n} people have`);

export const SECTION_WORDS = {
  minutes: "Minutes",
  /** Under a section's minutes: nobody types a section's total. */
  addedUp: "Added up from its blocks.",
  due: "Due",
  dueChoice: DUE_CHOICE,
  /** Under a section holding a written answer. */
  answerTakesIt: "Its written answer takes this. Once anybody has sent that answer, this can’t change.",
  /**
   * A Due nobody has chosen: what the page works it out to be now, from the
   * written answer in it or, with none, before the session.
   */
  notChosen: (now: When, followsAnswer: boolean) =>
    followsAnswer ? `Not chosen: it follows its written answer, ${DUE_CHOICE[now].toLowerCase()}.` : `Not chosen: ${DUE_CHOICE[now].toLowerCase()} for now.`,
  /** A Due that can't change: "It can’t change now: 21 people have sent this answer." */
  lockedSent: (sent: number) => `It can’t change now: ${people(sent)} sent this answer.`,
  /** What to write in a section's opening words, when nothing is written. */
  framingPlaceholder: "What this section is for, in a sentence or two",
} as const;

export const THIS_WEEK_WORDS = {
  title: "This week",
  writesItself: "This list writes itself from the sections. You only choose when each section is due.",
  due: "Due",
  /** "1. Read two short pieces": a section's Due, named by its number and title. */
  sectionLabel: (n: number, title: string) => (title.trim() ? `${n}. ${title.trim()}` : `Section ${n}`),
  inAll: "In all",
} as const;
