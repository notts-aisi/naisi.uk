"use client";

import type { SendReceipt } from "@/lib/applications/intakes/stageEmail/press";
import type { StageView } from "@/lib/applications/intakes/stageEmail/view";

/** The email-by-stage view's one door to its routes. A refusal is thrown carrying the server's own sentence. */

export class StageEmailError extends Error {}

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
  if (!res.ok) throw new StageEmailError(typeof payload.error === "string" && payload.error ? payload.error : `That did not work (${res.status}).`);
  return payload as T;
}

/** `.../programmes/<intake>/stage-emails`, from any of the intake's other API addresses. */
export const stageApiOf = (api: string) => api.replace(/\/(review|decide|stage-emails)$/, "") + "/stage-emails";

export type StageWordsBody = { group: string; subject: string; body: string };

export const loadStageView = (api: string) => call<StageView>(stageApiOf(api), "GET");
export const testStageEmail = (api: string, words: StageWordsBody & { draftId: string | null }) =>
  call<{ ok: true; recordId: string; sentTo: string }>(`${stageApiOf(api)}/test`, "POST", words);
export const sendStageEmail = (api: string, words: StageWordsBody & { recordId: string; only?: "missed" }) =>
  call<{ ok: true } & SendReceipt>(`${stageApiOf(api)}/send`, "POST", words);
