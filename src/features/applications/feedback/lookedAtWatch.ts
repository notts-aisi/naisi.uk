/**
 * WHEN A READER HAS LOOKED AT ONE VIEW OF A COURSE'S FEEDBACK TAB AND LEFT IT,
 * for `LookedAtBeacon`: the look is posted when the reader LEAVES the view,
 * never when it shows, so what the view marks as new stays marked for the
 * whole visit, whichever of its weeks the reader opens (a press of a week
 * changes only `?week=`, and the beacon stays mounted through it).
 *
 * The reader has left the view when, after it was in front of them:
 *
 *  - the beacon is unmounted: a move to another page of the site, or to the
 *    tab's other view;
 *  - the page goes away (`pagehide`: a closed tab, a full page load, a link to
 *    another site);
 *  - the browser tab goes hidden (`visibilitychange`).
 *
 * At most ONE post for each mount, and none for a view that was never in
 * front of its reader: a link preview or a prefetch runs no script, and a tab
 * opened behind another and closed unseen marks nothing. If the post never
 * arrives, what was new is new again next time, which is the right way round
 * to fail.
 *
 * React's development check unmounts a new component and mounts it again at
 * once: that first clean-up waits a turn (`later`), the mount straight after
 * it cancels it, so the check posts nothing. A real unmount is followed by no
 * mount of the same beacon, and its post goes out on that turn.
 *
 * Pure: the page's events, its visibility and the timer are handed in, so a
 * test drives it without a browser.
 */

export type LeaveEvent = "visibilitychange" | "pagehide";

export type LeaveEnv = {
  /** Whether the page is in front of its reader now (`document.visibilityState === "visible"`). */
  visible(): boolean;
  on(event: LeaveEvent, handler: () => void): void;
  off(event: LeaveEvent, handler: () => void): void;
  /** Run `task` on a later turn; the answer is what `cancel` takes. */
  later(task: () => void): unknown;
  cancel(timer: unknown): void;
};

/**
 * One beacon's watch, kept across its mounts. Each mount hands it the post
 * and is handed back its clean-up.
 */
export function lookedAtWatch(env: LeaveEnv): (post: () => void) => () => void {
  let waiting: unknown = null;
  return (post) => {
    if (waiting !== null) {
      // The clean-up just before this mount was React's check, not the reader leaving.
      env.cancel(waiting);
      waiting = null;
    }
    let shown = env.visible();
    let sent = false;
    const leave = () => {
      if (sent || !shown) return;
      sent = true;
      post();
    };
    const onVisibility = () => {
      if (env.visible()) shown = true;
      else leave();
    };
    env.on("visibilitychange", onVisibility);
    env.on("pagehide", leave);
    return () => {
      env.off("visibilitychange", onVisibility);
      env.off("pagehide", leave);
      waiting = env.later(() => {
        waiting = null;
        leave();
      });
    };
  };
}
