"use client";

/**
 * The browser's half of "Suggested for the committee", the Flags page's
 * second view: the list, read from an admin's route that reads no flag and
 * records no opening, and a press that settles one person's line. A flag
 * itself is set through the flag routes (`./flagCalls.ts`), never here.
 */

/** One person on the list, as the route answers them: words ready to draw, and the ids a press needs. */
export type SuggestedRow = {
  uid: string;
  name: string;
  /** "{course}, {group}". */
  where: string;
  /** "Visiting from {group}" for a session they came to on a one-week visit, else "". */
  visiting: string;
  /** The course record of their latest suggestion: what a Prioritise flag starts about. */
  runId: string;
  /** Who wrote it. */
  by: string;
  /** "{day}, week {n}". */
  when: string;
  /** Its note, "" for none. */
  note: string;
  /** How many other open suggestions there are about them. */
  more: number;
  /** "{n} of {m} sessions" on that course. */
  sessions: string;
};

/** How a line was settled: the Prioritise flag saved, or Not now. */
export type SettleHow = "flag" | "not-now";

const BASE = "/api/admin/committee-suggestions";

async function ask<T>(url: string, init: RequestInit, fallback: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error(fallback);
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? fallback);
  return body;
}

/** Everybody with an open suggestion, the newest first. */
export async function readSuggested(): Promise<SuggestedRow[]> {
  const answer = await ask<{ people?: SuggestedRow[] }>(BASE, { method: "GET", cache: "no-store" }, "Could not read who was suggested for the committee.");
  return Array.isArray(answer.people) ? answer.people : [];
}

/** Settle one person's line: Not now, or after their Prioritise flag is saved. */
export async function settleSuggested(uid: string, how: SettleHow): Promise<void> {
  await ask<{ ok: true }>(
    `${BASE}/${encodeURIComponent(uid)}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ how }) },
    "That didn’t save. Try again.",
  );
}
