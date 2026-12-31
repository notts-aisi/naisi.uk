/**
 * THE WORDS OF A COURSE'S OWN PAGES IN THE EDITOR: the Weeks tab's card "The
 * course’s own pages", the Course details page, its Save and its refusals.
 * Staff only (admins and the lead of an intake of the course): what a
 * participant or an applicant reads of these is what staff type.
 *
 * Pure: words and nothing else.
 */

/** The Weeks tab's card, and the crumb in Course details' top bar. */
export const COURSE_OWN_PAGES_WORDS = {
  title: "The course’s own pages",
  /** The card's first line: each is stored on the course, and a certificate copies its line when it is issued. */
  belongToCourse: "These belong to the course, not to one term. A certificate already issued keeps its line.",
  details: "Course details",
  publicPage: "Public page",
  rubric: "Rubric for written answers",
  routes: "Routes and deadlines",
  predictions: "Predictions",
  edit: "Edit",
  /** The way in, told apart from its neighbours. */
  editLabel: (page: string) => `Edit ${page}`,
  /** The public page's row, for the lead, until it is changed here. */
  publicPageByAdmin: "An admin changes this for now.",
  /** Under the rubric, routes and predictions, for the lead, until each has a form here. */
  theseByAdmin: "Only an admin changes these for now.",
} as const;

/** Course details' own page: its fields, its hints, the line under Save, and the Save's refusals. */
export const COURSE_DETAILS_WORDS = {
  pageName: "Course details",
  /**
   * Under Save: the public pages keep their read of a course for at most a minute; an intake's own pitch, a
   * programme's own crest and the public page's own headline are drawn in place of the course's where set.
   */
  saveNote: "Saved changes can take a minute to show on the public pages. A term’s own pitch or crest, and the public page’s own headline, show instead of these where they are set.",
  name: "Name",
  /** Under the name, for an admin: a run and an intake each copy the name when they are made, and a rename changes neither copy. */
  nameHint: "Shown on the course’s public pages. Each term keeps the name it was made with.",
  /** Under the name, for anybody but an admin, in place of the field. */
  nameByAdmin: "Only an admin changes the name.",
  tagline: "Tagline",
  hours: "Hours a week",
  crest: "Crest",
  noCrest: "No crest",
  colour: "Colour",
  noColour: "No colour",
  credit: "The line on certificates",
  creditHint: "Printed on every certificate of this course, after its weeks. Certificates already sent keep the line they were sent with.",
  /** The house's own sentence for a course mid-delete. */
  beingDeleted: "This course is being deleted, so it can’t be changed.",
  noCourse: "There is no course here.",
  body: "Send the course’s details as JSON: all of them, and the mark of the details as you opened them.",
  tooBig: (max: number) => `That’s more than a course’s details can hold: a save can be at most ${max} characters.`,
  noName: "A course needs a name.",
  nameTooLong: (max: number) => `The name can be at most ${max} characters.`,
  taglineTooLong: (max: number) => `The tagline can be at most ${max} characters.`,
  creditTooLong: (max: number) => `The line on certificates can be at most ${max} characters.`,
  hoursNot: (min: number, max: number) => `Hours a week is a whole number from ${min} to ${max}, or empty if it varies.`,
} as const;
