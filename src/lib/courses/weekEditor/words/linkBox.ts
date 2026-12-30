/**
 * THE WEEK EDITOR'S WORDS FOR A LINK BOX, staff only (admins and the course's
 * lead). What a member reads in a link box is the member page's own ("Paste a
 * link", the line about Google Drive or Docs).
 *
 * Pure: words and nothing else.
 */
/** The switch on a task's link and a link box: whether only a Google Drive or Docs link is taken. */
export const DRIVE_ONLY = "Google Drive or Docs only";

export const LINK_BOX_WORDS = {
  /** The label's name to assistive technology, and what to write when nothing is. */
  labelLabel: "The link box’s label",
  labelPlaceholder: "What to leave a link to",
  /** The line under the label: its name, and what to write when nothing is. */
  hintLabel: "The line under the link box’s label",
  hintPlaceholder: "A line under it, if it needs one",
  minutes: "Minutes",
  min: "min",
  driveOnly: DRIVE_ONLY,
  /** Under the switch while it is off: what the box takes then (`handInLinkProblem`). */
  anyHttps: "Any link that starts https:// is taken.",
} as const;
