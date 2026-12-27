"use client";

/**
 * ONE REQUEST FOR `GET /api/courses/me` AT A TIME, SHARED.
 *
 * The answer `/learn` and Home draw from is asked by the menu too (its
 * course sections), and on a full load of Home the two ask in the same
 * moment. So a request already on its way is handed to whoever asks next,
 * and only once it is back does the next ask start a new one: on a page the
 * route is asked once, and a later page, or a manual refresh, still asks
 * afresh. Nothing is kept once the request is back, and nothing is kept in
 * the browser.
 *
 * It never throws: a request that failed is an answer that is not `ok`.
 * Nobody calls it off, because somebody else may be waiting on it: a caller
 * that no longer wants the answer drops it.
 */

/** What came back, as each caller reads it. */
export type MyRunsAnswer = { ok: boolean; status: number; body: unknown };

let onItsWay: Promise<MyRunsAnswer> | null = null;

export function askMyRuns(): Promise<MyRunsAnswer> {
  if (onItsWay) return onItsWay;
  const asked: Promise<MyRunsAnswer> = fetch("/api/courses/me", { cache: "no-store" })
    .then(async (res) => ({ ok: res.ok, status: res.status, body: await res.json().catch(() => null) }))
    .catch(() => ({ ok: false, status: 0, body: null }));
  onItsWay = asked;
  void asked.then(() => {
    if (onItsWay === asked) onItsWay = null;
  });
  return asked;
}
