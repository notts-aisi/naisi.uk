"use client";

import type { SetupView } from "@/lib/applications/intakes/review/read";
import type { AllView, DeciderApplicationView, QueueView, ReviewerApplicationView } from "@/lib/applications/intakes/review/project";
import type { ReviewInput } from "@/lib/applications/intakes/review/model";

/** The review screens' one door to their routes. A refusal is thrown carrying the server's own sentence. */

export class ReviewError extends Error {
  /** On a refusal of a let-through that says the questions changed: the screen then offers the second step. */
  noLongerFits = false;
}

async function call<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    /* an empty body, or a proxy's error page */
  }
  if (!res.ok) {
    const failure = new ReviewError(typeof payload.error === "string" && payload.error ? payload.error : `That did not work (${res.status}).`);
    failure.noLongerFits = payload.noLongerFits === true;
    throw failure;
  }
  return payload as T;
}

export const loadQueue = (api: string, search: string) =>
  call<{ view: QueueView }>(`${api}?view=queue${search ? `&q=${encodeURIComponent(search)}` : ""}`, "GET");

export const loadAll = (api: string, query: string) => call<{ view: AllView }>(`${api}?view=all${query}`, "GET");

export const loadOne = (api: string, uid: string) =>
  call<{ application: ReviewerApplicationView | DeciderApplicationView }>(`${api}/applications/${encodeURIComponent(uid)}`, "GET");

export const saveReview = (api: string, uid: string, input: ReviewInput) =>
  call<{ ok: true; submitted: boolean }>(`${api}/applications/${encodeURIComponent(uid)}/mine`, "PUT", input);

export const loadSetup = (api: string) => call<{ setup: SetupView }>(`${api}/setup`, "GET");

export type BatchPreview = { picked: number; leftOut: number; moving: { label: string; count: number }[]; leaving: { reviewerUid: string; batchLabel: string }[] };

export const changeSetup = (api: string, change: Record<string, unknown>) =>
  call<{ ok: true; sentence: string | null; preview: BatchPreview | null }>(`${api}/setup`, "PUT", change);

/** One change at a time, applied by the server to the list it holds now. */
export const changeReviewer = (api: string, change: { add: string } | { remove: string }) =>
  call<{ ok: true }>(`${api}/setup/reviewers`, "PUT", change);

/** Let one application through from "Sent, waiting for a check": an admin's alone, and the server asks again. */
export const letThrough = (api: string, uid: string, anyway = false) =>
  call<{ ok: true }>(`${api}/applications/${encodeURIComponent(uid)}/let-through`, "POST", anyway ? { anyway: true } : undefined);

/**
 * Whether "Talk to an admin first" is shown on one application, asked for its lead or a reviewer: null, or the admins
 * to ask, which only a standing lead is ever answered. A POST, because the server records each showing before it
 * answers.
 */
export const loadAdminFirst = async (api: string, uid: string): Promise<{ admins: string[] } | null> =>
  (await call<{ marker: { admins: string[] } | null }>(`${api}/applications/${encodeURIComponent(uid)}/marker`, "POST")).marker;

/** Where there is an access-requirements answer to open, for an admin: the marker's words by applicant. Says nothing of the content. */
export const loadAccessMarkers = async (api: string): Promise<Record<string, string>> => {
  const found = await call<{ markers: Record<string, { label: string }> }>(`${api}/access-markers`, "GET");
  return Object.fromEntries(Object.entries(found.markers).map(([uid, marker]) => [uid, marker.label]));
};
