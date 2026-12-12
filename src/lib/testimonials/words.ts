import type { FieldKey } from "./model";

/**
 * EVERY SENTENCE A PERSON READS ABOUT TESTIMONIALS: the admin tab, what its
 * routes answer with, and the public row. One file, so the words are read in
 * one place. British English, sentence case, plain.
 */

export const TAB_NAME = "Testimonials";

/** The heading the public course page puts over the row. */
export const PUBLIC_HEADING = "From past fellows";
export const PUBLIC_ROW_LABEL = "Testimonials from past fellows. Hover or focus to pause.";
export const PUBLIC_WHO_FALLBACK = "Fellow";
export const OPENS_IN_NEW_TAB = "(opens in a new tab)";
export const LINKEDIN_LINK = "LinkedIn";
export const WEBSITE_LINK = "Personal website";

export const FIELD_LABELS: Record<FieldKey, string> = {
  name: "Name",
  school: "School",
  year: "Year of study",
  courseTerm: "Course and term",
  linkedin: "LinkedIn",
  website: "Personal website",
};

export const SCREEN = {
  eyebrow: (course: string) => `${course} · Testimonials · admins only`,
  title: "Testimonials",
  add: "+ Add a testimonial",
  listNote: "Drag to set the order they drift past in. Only Published ones show on the course page.",
  empty: "No testimonials yet. Add one the person has agreed to.",
  published: "Published",
  hidden: "Hidden",
  moveUp: "Move up",
  moveDown: "Move down",
  dragHandle: "Drag to reorder",
  newTitle: "New testimonial",
  editTitleSuffix: "’s testimonial",
  editTitleAnonymous: "Fellow’s testimonial",
  quoteLabel: "The quote",
  quoteHint: "Their words, as they gave them.",
  termLabel: "Term",
  termHint: "Read under the quote when “Course and term” is switched on and has no words of its own, for example Autumn 2026.",
  showsHeading: "What shows with it",
  showsNote: () =>
    "Each line is only shown if it’s switched on, the course and term included. Switch any off when they ask; with all off it says just “Fellow”.",
  shown: "Shown",
  switchedOff: "Hidden",
  consentOn: "Consent given on",
  consentHow: "How",
  consentHowPlaceholder: "By email, in the end-of-course form, in person",
  history: "History",
  noHistory: "Nothing yet.",
  reasonLabel: "Why is a line being switched off?",
  reasonHint: "This is kept in the history. The value stays stored; only the page stops showing it.",
  delete: "Delete…",
  save: "Save",
  saving: "Saving…",
  saved: "Saved.",
  footnote:
    "Switching a field off asks for a reason. The value stays stored for admins; only the page stops showing it. Delete removes it entirely, for someone who wants it gone.",
  deleteTitle: "Delete this testimonial?",
  deleteBody:
    "This removes the quote, everything stored with it and its history, for good. It can’t be undone. To switch it off instead, set it to Hidden.",
  deleteConfirmLabel: `Type “delete” to confirm`,
  deleteConfirmAction: "Delete for good",
  cancel: "Cancel",
  loading: "Loading testimonials…",
  loadFailed: "The testimonials did not load. Reload the page to try again.",
  saveFailed: "That did not save. Try again.",
  orderFailed: "The new order did not save. It has been put back.",
  anonymous: "Fellow (anonymous)",
  addLimit: (limit: number) => `A course holds at most ${limit} testimonials. Delete one to add another.`,
  reasonNeeded: "A reason is needed before you can save.",
  close: "Close",
  discardTitle: "Discard your changes?",
  discardBody: "What you have typed on this testimonial has not been saved.",
  discardKeep: "Keep editing",
  discardConfirm: "Discard changes",
  moved: (position: number, total: number) => `Moved to position ${position} of ${total}`,
} as const;

/** The history line for a change; the field name is the only thing about a value that is ever kept. */
export const HISTORY = {
  added: "added it",
  published: "published it",
  hidden: "hid it from the course page",
  changedQuote: "changed the quote",
  changedTerm: "changed the term",
  changedConsentDate: "changed the consent date",
  changedConsentHow: "changed how consent was given",
  changedField: (label: string) => `changed ${label}`,
  switchedOff: (label: string) => `switched off ${label}`,
  switchedOn: (label: string) => `switched on ${label}`,
  unknownPerson: "An admin",
} as const;

/** What a route answers with when it refuses. */
export const REFUSALS = {
  notSignedIn: "Not signed in.",
  onlyAdmins: "Only an admin can read or change a course’s testimonials.",
  notConfigured: "Server not configured.",
  noCourse: "There is no course here.",
  courseBeingDeleted: "This course is being deleted, so its testimonials can’t be changed.",
  noTestimonial: "There is no testimonial here.",
  badBody: "That request could not be read.",
  tooMany: (limit: number) => `A course holds at most ${limit} testimonials. Delete one first.`,
  historyFull: "This testimonial’s history is full, so it can’t be changed.",
  quoteRequired: "Write the quote.",
  quoteTooLong: (limit: number) => `The quote is longer than ${limit} characters.`,
  termRequired: "Say which term it was, for example Autumn 2026.",
  termTooLong: (limit: number) => `The term is longer than ${limit} characters.`,
  consentRequired: "Say when and how the person agreed. A testimonial is not saved without it.",
  consentDateInvalid: "The consent date needs to be a real date that has already happened.",
  consentHowRequired: "Say how the person agreed, for example by email.",
  consentHowTooLong: (limit: number) => `How consent was given is longer than ${limit} characters.`,
  fieldTooLong: (label: string, limit: number) => `${label} is longer than ${limit} characters.`,
  linkNotOpenable: (label: string, linkedin = false) =>
    linkedin
      ? `${label} must be a full https:// address on linkedin.com that can be opened.`
      : `${label} must be a full address starting with https:// that can be opened.`,
  reasonRequired: "Switching a line off needs a reason. Say why.",
  reasonTooLong: (limit: number) => `The reason is longer than ${limit} characters.`,
  nothingToChange: "There is nothing to change.",
  orderMismatch: "The list has changed since you opened it. Reload the page and try again.",
  deleteNotConfirmed: "Type “delete” to confirm.",
} as const;
