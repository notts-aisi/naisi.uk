"use client";

import { DecideError, adminFirstOf, decideApiOf } from "./decideClient";

/**
 * The Offers view's one door to the routes that chase an offer nobody has answered: Remind, Give more time, Withdraw
 * the offer and Remind everyone who hasn't answered. A refusal is thrown carrying the server's own sentence
 * (`DecideError`), as the deciding screens' own door does, and, when a withdrawal was refused because an admin decides
 * it, the marker it carries, so the dialog turns to it at once.
 */

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    /* an empty body, or a proxy's error page */
  }
  if (!res.ok) {
    throw new DecideError(typeof payload.error === "string" && payload.error ? payload.error : `That did not work (${res.status}).`, null, adminFirstOf(payload.marker));
  }
  return payload as T;
}

export type Chased = { ok: true; emailed: boolean; why: string | null };

/** `.../programmes/<intake>/review`, from the intake's deciding routes: where one application's marker is asked. */
export const reviewApiOf = (api: string) => api.replace(/\/(review|decide)$/, "") + "/review";

export const pressRemind = (api: string, uid: string) => post<Chased & { reminders: number }>(`${decideApiOf(api)}/remind`, { uid });
/** Remind one person of their GROUP answer: the same route, told which answer it chases. */
export const pressGroupRemind = (api: string, uid: string) => post<Chased & { reminders: number }>(`${decideApiOf(api)}/remind`, { uid, about: "group" });
/** "Send me a test" in that Remind's dialog: the same reminder to the presser alone; `emailed` says whether it reached them. */
export const pressGroupRemindTest = (api: string, uid: string) =>
  post<Chased & { reminders: number }>(`${decideApiOf(api)}/remind`, { uid, about: "group", test: true });
export const pressMoreTime = (api: string, uid: string, replyBy: string) => post<Chased & { replyBy: string }>(`${decideApiOf(api)}/more-time`, { uid, replyBy });
export const pressWithdraw = (api: string, uid: string, reason: string, message: string) =>
  post<Chased & { placeGivenBack: boolean }>(`${decideApiOf(api)}/withdraw`, { uid, reason, message });
export const pressRemindEveryone = (api: string, hours: number, emails: number) =>
  post<{ ok: true; emailed: number; failed: number; skipped: number }>(`${decideApiOf(api)}/remind-everyone`, { hours, emails });
