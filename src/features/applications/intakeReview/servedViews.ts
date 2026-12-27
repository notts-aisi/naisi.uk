/**
 * WHEN A VIEW MAY USE WHAT THE PAGE DREW ON THE SERVER.
 *
 * The Review page reads, on the server, the view its address names and that
 * view alone, each time it is drawn: on a load, a reload, and every time the
 * address names another view (the row of views, the link at the head of All
 * applications), when the page is drawn again on the server while the screen
 * stays where it is. It hands the screen that copy with the id of the read it
 * came from (`Served`). A copy read for the view now named, and never drawn
 * before, is that view's first paint: it was read for this address a moment
 * ago, so the view is not fetched again.
 *
 * A COPY IS DRAWN ONCE. A copy whose read was drawn before is not a reading
 * of now (the router hands back a page it kept, on Back or Forward): the view
 * is fetched, so it shows what the server holds now. A copy read for another
 * view is never drawn. A copy kept past that point is how a screen once
 * showed a reviewer list that somebody had since changed.
 */

/** A copy the page read on the server: the view it was read for, and an id of that read, never the same twice. */
export type Served = { view: string; id: string };

/** Which read the screen draws from now (`using`), and every read it has drawn from. */
export type ServedState = { using: string | null; drawn: readonly string[] };

/** Before anything is drawn. */
export const NOTHING_DRAWN: ServedState = { using: null, drawn: [] };

/**
 * The state once the address names `view` and the page hands `served` in. Pure, and the same object back when
 * nothing changes, so a screen can ask it on every draw.
 */
export function servedStateFor(state: ServedState, view: string, served: Served | null): ServedState {
  // The read in use, still the one the page hands in for this view: nothing changes.
  if (served && served.view === view && state.using === served.id) return state;
  // A read for this view, never drawn: the view's first paint.
  if (served && served.view === view && !state.drawn.includes(served.id)) return { using: served.id, drawn: [...state.drawn, served.id] };
  // Nothing for this view, a read for another view, or a read drawn before: nothing is drawn from the server.
  return state.using === null ? state : { using: null, drawn: state.drawn };
}

/** Does `own` draw from the server's copy, now? Only the view the address names, from the read in use for it. */
export const usesServedCopy = (own: string, view: string, served: Served | null, state: ServedState): boolean =>
  own === view && served?.view === own && state.using === served.id;
