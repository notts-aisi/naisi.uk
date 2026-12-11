/**
 * WHEN A VIEW MAY USE WHAT THE PAGE DREW ON THE SERVER.
 *
 * The Review tab's page reads its first view on the server. That copy is the
 * first paint of the first view and nothing else: once the caller has left
 * that view, every view they open, the first one opened again included, is
 * fetched, so it shows what the server holds now. A copy kept past that point
 * is how a screen showed a reviewer list that somebody had since changed.
 */

/** Does `own` draw from the server's copy, now? Only the view first shown, and only until the caller leaves it. */
export const usesServedCopy = (own: string, current: string, left: boolean): boolean => !left && current === own;

/** Has the caller left the first view once `next` is chosen? Once true, it stays true. */
export const leftFirstView = (left: boolean, current: string, next: string): boolean => left || next !== current;
