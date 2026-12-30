/**
 * WHAT THE EDITOR'S LIST OF THINGS INSIDE A BLOCK DOES TO ITS ROWS
 * (`EditorList.tsx`): add one at the end, move one, take one out. Each is a
 * pure function from the rows to the next rows, with where each row came
 * from (`from[i]` is the place the row now at `i` had before, or -1 for a row
 * just added), so the caller can carry anything it keeps beside the rows (the
 * row whose settings are open) and the list keeps each row's own key.
 *
 * Pure: no reads, no clock.
 */

/** Rows after a change, and where each came from (-1 for a new row). */
export type ListChange<T> = { items: T[]; from: number[] };

/** The places 0 to n - 1, each where it was. */
function same(n: number): number[] {
  return Array.from({ length: n }, (_, at) => at);
}

/** The row at `from` moved to `to`, every other row keeping its order; null when either place is not a row, or nothing moves. */
export function moveRow<T>(items: readonly T[], from: number, to: number): ListChange<T> | null {
  const n = items.length;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= n || to >= n || from === to) return null;
  const order = same(n);
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  return { items: order.map((at) => items[at]), from: order };
}

/** The row at `at` taken out; null when there is no row there. */
export function removeRow<T>(items: readonly T[], at: number): ListChange<T> | null {
  if (!Number.isInteger(at) || at < 0 || at >= items.length) return null;
  const order = same(items.length).filter((each) => each !== at);
  return { items: order.map((each) => items[each]), from: order };
}

/** `item` added at the end; null when the list already holds `max`. */
export function addRow<T>(items: readonly T[], item: T, max: number): ListChange<T> | null {
  if (items.length >= max) return null;
  return { items: [...items, item], from: [...same(items.length), -1] };
}

/** Whether a count is near its most (within `within`), so the count is said before it is reached. */
export function nearMost(count: number, max: number, within: number): boolean {
  return count >= max - within;
}

/**
 * Each row's own key after a change: a row that moved keeps its key, a new
 * row gets a fresh one. Keys belong to the list as drawn, never to what is
 * stored: two rows with the same words are still two rows.
 */
export function keysAfter(keys: readonly string[], from: readonly number[], fresh: () => string): string[] {
  return from.map((at) => (at >= 0 && at < keys.length ? keys[at] : fresh()));
}

/** Where a row that was at `at` stands after a change, or null when it was taken out. */
export function placeAfter(from: readonly number[], at: number | null): number | null {
  if (at === null) return null;
  const now = from.indexOf(at);
  return now === -1 ? null : now;
}
