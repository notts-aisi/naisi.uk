/**
 * THE WORDS OF THE MARKER, as an intake's lead reads them on an
 * application whose decision an admin makes (a reviewer is never shown them). They name the admins to ask and
 * say nothing of why: never a flag, its kind, its words, how many there are,
 * who set one or when.
 *
 * Pure and client safe: the screens draw them from the names a route sent,
 * and the decide routes refuse with them.
 */

/** The pill by the person's name. */
export const TALK_TO_AN_ADMIN_FIRST = "Talk to an admin first";

/** The first sentence, in full-strength weight where it is drawn. */
export const AN_ADMIN_DECIDES = "An admin decides this one.";

/** What the lead, who cannot decide it, may still do. */
export const YOU_CAN_STILL_REVIEW = "You can still read it and add your review.";

/** "Ana", "Ana or Ben", "Ana, Ben or Cal"; with nobody to name, "an admin". */
export function adminsToAsk(admins: readonly string[]): string {
  const names = admins.filter((name) => name.trim() !== "");
  if (names.length === 0) return "an admin";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/** "To talk about it, ask Ana, Ben or Cal." */
export function askAbout(admins: readonly string[]): string {
  return `To talk about it, ask ${adminsToAsk(admins)}.`;
}

/** The line under the pill: what is decided by whom, what the reader may still do, and whom to ask. */
export function adminFirstLine(admins: readonly string[]): string {
  return `${YOU_CAN_STILL_REVIEW} ${askAbout(admins)}`;
}

/** What a press that would decide is refused with, and what the decide panel says in place of its controls. */
export function adminFirstRefusal(admins: readonly string[]): string {
  return `${AN_ADMIN_DECIDES} ${askAbout(admins)}`;
}

/** What a reader is told when the marker's answer could not be had: the screens' usual failure of a read. */
export const MARKER_NOT_LOADED = "That could not be loaded. Try again in a moment.";
