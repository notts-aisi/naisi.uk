import { readsAsAGroup, type SeeAsPage, type SeeAsRole } from "./roles";

/**
 * THE WORDS OF "SEE IT AS". The line across the top ("You're seeing this as
 * a participant. Nothing you type here is saved.") says the same for each of
 * the other readers; the rest are read by staff alone, but "Other weeks".
 * Nothing here promises anything to a member.
 */

/** The control on a member's own page, and the name of the bar. */
export const SEE_IT_AS = "See it as";

/** The way back from the bar to the page as the staff member reads it. */
export const BACK_TO_MY_VIEW = "Back to my view";

/** Who the page is drawn for, as the line across the top names them. */
const AS_WHO: Record<SeeAsRole, string> = {
  participant: "a participant",
  facilitator: "a facilitator",
  "co-facilitator": "a co-facilitator",
  "no-group": "somebody with a place and no group yet",
};

/** "You're seeing this as a participant. Nothing you type here is saved." */
export function seeingAsWords(role: SeeAsRole): string {
  return `You’re seeing this as ${AS_WHO[role]}. Nothing you type here is saved.`;
}

/** The choice of reader, each as the bar lists it. */
export const ROLE_CHOICE_WORDS: Record<SeeAsRole, string> = {
  participant: "A participant",
  facilitator: "A facilitator",
  "co-facilitator": "A co-facilitator",
  "no-group": "A place, no group yet",
};

/** The label over the choice of reader. */
export const SEE_IT_AS_WHO = "See it as";

/** The label over the choice of group. */
export const GROUP_CHOICE = "Group";

/** The ways between the pages, in the bar. */
export const PAGES_NAV = "Pages";

/**
 * A co-facilitator reads a participant's page and a participant's lines
 * about who reads their work; the facilitators' side they will also read is
 * not built yet. Staff only.
 */
export const CO_FACILITATOR_LINE =
  "A co-facilitator takes part as a participant does, so this is a participant’s page. The facilitators’ side they will also read comes later.";

/**
 * On the course home seen as a facilitator: the group's card is drawn with
 * nobody taking part in it, since each of them is a real person; the group's
 * facilitators are named, as everybody in the group reads them. Staff only.
 */
export const FACILITATOR_HOME_LINE = "The names and work of the people taking part aren’t shown when you see the course as a facilitator.";

/**
 * The staff lines under the reader's line, for `role` on `page` of a run
 * with `groupCount` live groups: a co-facilitator's, the facilitator's on the
 * course home, and a course with no groups yet for a reader in a group.
 */
export function seeAsStaffLines(role: SeeAsRole, page: SeeAsPage, groupCount: number): string[] {
  return [
    ...(role === "co-facilitator" ? [CO_FACILITATOR_LINE] : []),
    // The course home draws a facilitator's group with nobody in it.
    ...(role === "facilitator" && page.kind === "home" ? [FACILITATOR_HOME_LINE] : []),
    ...(readsAsAGroup(role) && groupCount === 0 ? [NO_GROUPS_YET_LINE] : []),
  ];
}

/** The course home, among the bar's pages. Staff only. */
export const COURSE_HOME = "Course home";

/** A course with no group yet: no session, and no day for anything to be due. Staff only. */
export const NO_GROUPS_YET_LINE = "This course has no groups yet, so there is no session or due day to show.";

/** A page the reader cannot open today, in place of the page. Staff only. */
export function cannotOpenWords(role: SeeAsRole): string {
  return role === "no-group"
    ? "Somebody with a place and no group yet can’t open this page today."
    : `${AS_WHO[role].charAt(0).toUpperCase()}${AS_WHO[role].slice(1)} can’t open this page today.`;
}

/** A week the course has no page for yet. Staff only. */
export function noWeekWords(weekNumber: number): string {
  return `Week ${weekNumber} has nothing written yet.`;
}

/** A week written before weeks were written in blocks, which "See it as" does not draw. Staff only. */
export function olderWeekWords(weekNumber: number): string {
  return `Week ${weekNumber} is written the older way, which See it as doesn’t draw. Open it from your own view.`;
}

/** Over a week nobody taking part can open yet, drawn anyway so staff can see it. Staff only. */
export const NOT_OPEN_YET_LINE = "Nobody taking part can open this week yet. This is how it will look when they can.";

/**
 * On the member's own week page, for a reader who does not take part in the
 * week: what the page leaves out for them. An admin, or the course's lead,
 * with no place; and a facilitator whose group is not made yet. Staff only.
 */
export const STAFF_NO_PLACE_LINE =
  "You don’t take part in this course, so this page leaves out the boxes, ticks and session that people taking part see.";
export const STAFF_NO_GROUP_LINE =
  "You’ll take part in each week once you have a group. Until then this page leaves out the boxes, ticks and your session.";

/** The card on the right of a week in sections: the week before and the week after, each the reader can open. */
export const OTHER_WEEKS = "Other weeks";

/**
 * Where "Add to calendar" would hand the person their own calendar link:
 * everybody's is their own, and "See it as" makes none. Staff only.
 */
export const SEE_AS_NO_CALENDAR_LINK = "Each person gets their own calendar link here. See it as doesn’t make one.";
