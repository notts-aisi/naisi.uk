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

/** What a read of a one-shot list may change on screen. */
export type ReadSinks<T> = {
  setItems: (rows: T[]) => void;
  setError: (error: Error | null) => void;
  setLoading: (loading: boolean) => void;
  setRefreshing: (refreshing: boolean) => void;
};

/**
 * The reads of one one-shot list, with only the newest allowed to change
 * anything: its rows, its error and BOTH of its in-flight flags.
 *
 * Both flags end together because whichever read is newest is the one that
 * answers every question the screen is asking. A refresh that a newer read
 * overtook (the list's key changed while it was in flight) would otherwise
 * leave "Refreshing…" on for good, since the overtaken read may not clear it
 * and the newer one is a mount read that only knew the first-load flag.
 *
 * `cancel()` is an unmount or a key change: it supersedes everything in
 * flight, so nothing that began before it applies. Pure, so the sequences are
 * tested without a browser.
 */
export function createOneShotReads<T>(sinks: ReadSinks<T>) {
  const gate = createLatestGate();
  return {
    /** Begin a read. `refresh` says somebody asked for it (the flag the footer shows). */
    read(load: () => Promise<T[]>, { refresh = false }: { refresh?: boolean } = {}): Promise<void> {
      if (refresh) sinks.setRefreshing(true);
      const isNewest = gate.begin();
      return load()
        .then((rows) => {
          if (!isNewest()) return;
          sinks.setItems(rows);
          sinks.setError(null);
        })
        .catch((e: unknown) => {
          if (isNewest()) sinks.setError(e instanceof Error ? e : new Error(String(e)));
        })
        .finally(() => {
          if (!isNewest()) return;
          sinks.setLoading(false);
          sinks.setRefreshing(false);
        });
    },
    cancel() {
      gate.begin();
    },
  };
}
