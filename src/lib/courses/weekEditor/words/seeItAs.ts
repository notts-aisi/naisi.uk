/**
 * THE WEEK EDITOR'S "SEE IT AS" ON WHAT IS TYPED: its own words. Staff only
 * (admins and the course's lead). The line across the top of the view, the
 * choice of reader and of group and the lines over a week are "See it as"'s
 * own (`src/lib/courses/seeItAs/words.ts`), so the view is marked as every
 * "See it as" page is; "Still missing" and "Go to it" are the panel's
 * (`READY_WORDS`).
 *
 * Pure: words and nothing else.
 */

export const SEE_TYPED_WORDS = {
  /** Back from the view to the editor, with what is typed kept. */
  backToEditing: "Back to editing",
  /** Under "Still missing" in the view, on a week not marked ready: "Week N can’t be marked as ready until these are done." */
  notReadyUntil: (weekNumber: number) => `Week ${weekNumber} can’t be marked as ready until these are done.`,
  /** While the week is being drawn. */
  drawing: "Drawing the week as you typed it…",
  /** The request never came back, and the browser says it is offline. */
  offline: "Couldn’t draw the week: you’re offline. What you typed is still on this page.",
  /** Any other failure on the way, with no sentence of the route's own. */
  failed: "Couldn’t draw the week: something went wrong. What you typed is still on this page. Try again.",
  /** In place of the route's bare refusal of somebody who is no longer an admin or the course's lead. */
  notAllowed: "Only an admin or the course’s lead can see this week as somebody else.",
  /** The view, to assistive technology. */
  viewLabel: (weekNumber: number) => `Week ${weekNumber} as you typed it`,
  /** The one staff line over the week when the chosen group has its own copy of it: the view draws that copy. A group with no name is called what the choice of group calls it. */
  ownCopy: (groupName: string, weekNumber: number) =>
    `${groupName.trim() || "A group with no name"} has its own copy of week ${weekNumber}. Its people see that copy, shown here, not what you’ve typed.`,
} as const;

/** The route's own refusals of a body it cannot read (the Save's sentences say the rest). */
export const SEE_TYPED_REFUSAL = {
  body: "Send the week as JSON: who to see it as, the group or none, its title and its blocks.",
  reader: "Choose who to see it as: a participant, a facilitator, a co-facilitator or a place with no group yet.",
} as const;
