/**
 * Lets only the NEWEST of several overlapping reads apply its result.
 *
 * A one-shot list is read on mount and again whenever the admin presses a
 * button that changes it (Approve, Not now, Refresh). Two reads in flight at
 * once come back in whatever order the network chooses, and the older one
 * arriving last would put rows back that the newer read had already dropped:
 * a request somebody just approved standing on the queue again, with a live
 * Approve button.
 *
 * `begin()` starts a read and returns a function that says whether it is still
 * the newest one begun. Pure and framework-free, so it is tested on its own.
 */
export function createLatestGate(): { begin: () => () => boolean } {
  let newest = 0;
  return {
    begin() {
      newest += 1;
      const mine = newest;
      return () => mine === newest;
    },
  };
}
