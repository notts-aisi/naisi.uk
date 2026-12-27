/**
 * WHO GETS AN EMAIL, IN WORDS: the one place a press that emails says how
 * many people it reaches.
 *
 * A button that emails reads "<what it does> and email N people", or "and
 * email <name>" when it reaches one person the page can name. The line under
 * a form, or the "Emails" fact in a dialog, says the same count. When nobody
 * is emailed the words say so ("Nobody is emailed."), never an empty space,
 * so a quiet line can't be mistaken for one that failed to load.
 *
 * THE COUNT MUST COME FROM THE SERVER THAT WILL SEND. Hand these functions
 * the number the sending route will actually email, taken from that route
 * (its preview, or a count it answered), never a tally of what the browser
 * happens to hold: the browser cannot see who is suppressed or has no
 * address, and a button that says "and email 12 people" when ten are
 * emailed is a promise the press does not keep.
 *
 * Pure and import-free, so a server route wording a preview and a page
 * drawing the button say it alike. A count that is not a whole number of at
 * least nought (a NaN from a sum that went wrong, a negative) is read as
 * nought: the words never claim more people than the caller could count.
 */

/** A count as a whole number of at least nought. */
function whole(count: number): number {
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

/** A name worth printing, or null. */
function named(name: string | null | undefined): string | null {
  const trimmed = typeof name === "string" ? name.trim() : "";
  return trimmed ? trimmed : null;
}

/** "1 person", "3 people". */
export function peopleWords(count: number): string {
  const n = whole(count);
  return n === 1 ? "1 person" : `${n} people`;
}

/**
 * The words a button that emails ends with: "and email 3 people", "and email
 * <name>" (one person, named), "and email 1 person" (one, unnamed), or ""
 * when nobody is emailed. A name is used only when the count is exactly one.
 */
export function emailSuffix(count: number, name?: string | null): string {
  const n = whole(count);
  if (n === 0) return "";
  const one = n === 1 ? named(name) : null;
  return `and email ${one ?? peopleWords(n)}`;
}

/**
 * A button's whole label: "<what it does> and email 3 people", or what it
 * does on its own when nobody is emailed.
 */
export function withEmails(action: string, count: number, name?: string | null): string {
  const suffix = emailSuffix(count, name);
  return suffix ? `${action} ${suffix}` : action;
}

/**
 * The one line under a form: "3 people are emailed.", "<name> is emailed.",
 * "1 person is emailed." or "Nobody is emailed."
 */
export function emailedLine(count: number, name?: string | null): string {
  const n = whole(count);
  if (n === 0) return "Nobody is emailed.";
  if (n === 1) return `${named(name) ?? "1 person"} is emailed.`;
  return `${peopleWords(n)} are emailed.`;
}

/** "A", "A and B", "A, B and C". */
function listWords(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The "Emails" fact a dialog shows beside "Changes" and "Stays": "3 people:
 * <a>, <b> and <c>.", "3 people.", "<name>." or "Nobody is emailed." The
 * names are used only when there is one for every person counted, so the
 * list and the count can never disagree.
 */
export function emailsFact(count: number, names?: readonly (string | null | undefined)[]): string {
  const n = whole(count);
  if (n === 0) return "Nobody is emailed.";
  const given = names ?? [];
  const listed = given.map(named).filter((each): each is string => each !== null);
  const full = given.length === n && listed.length === n;
  if (n === 1) return `${full ? listed[0] : peopleWords(1)}.`;
  return full ? `${peopleWords(n)}: ${listWords(listed)}.` : `${peopleWords(n)}.`;
}
