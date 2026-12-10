"use client";

import type { PanelView, PreviewView, ReadyView } from "@/lib/applications/intakes/decide/read";
import type { TestTo } from "@/lib/applications/intakes/testDestination";
import type { SendAllReceipt } from "@/lib/applications/intakes/decide/sendAll";

/** The deciding screens' one door to their routes. A refusal is thrown carrying the server's own sentence. */

export class DecideError extends Error {}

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
  if (!res.ok) throw new DecideError(typeof payload.error === "string" && payload.error ? payload.error : `That did not work (${res.status}).`);
  return payload as T;
}

/** `.../programmes/<intake>/decide`, from any of the intake's other API addresses. */
export const decideApiOf = (api: string) => api.replace(/\/(review|decide)$/, "") + "/decide";

export type DecideBody =
  | { kind: "decide"; outcome: string; message?: string; bookingLink?: string; suggestedIntakeId?: string | null }
  | { kind: "hold"; reason: string; lookAgainOn: string | null }
  | { kind: "clear" }
  | { kind: "met"; notes: string };

export const loadPanel = (api: string, uid: string) => call<{ panel: PanelView }>(`${decideApiOf(api)}/applications/${encodeURIComponent(uid)}`, "GET");
export const saveDecision = (api: string, uid: string, body: DecideBody) =>
  call<{ ok: true }>(`${decideApiOf(api)}/applications/${encodeURIComponent(uid)}`, "PUT", body);
export const loadReady = (api: string) => call<ReadyView>(`${decideApiOf(api)}/ready`, "GET");
export const loadPreview = (api: string, uid: string) => call<PreviewView>(`${decideApiOf(api)}/preview?uid=${encodeURIComponent(uid)}`, "GET");
export type Told = { ok: true; emailed: boolean; why: string | null; accountStillWaiting?: true };
export const sendOne = (api: string, uid: string, message = "") => call<Told>(`${decideApiOf(api)}/send`, "POST", { uid, message });
export const sendAll = (api: string, uids: string[] | null) => call<{ ok: true } & SendAllReceipt>(`${decideApiOf(api)}/send-all`, "POST", uids === null ? {} : { uids });
export const resendEmail = (api: string, uid: string) => call<Told>(`${decideApiOf(api)}/resend`, "POST", { uid });
export const sendTest = (api: string, kind: string, to: TestTo = "me") =>
  call<{ ok: true; sentTo: string }>(`${decideApiOf(api)}/test`, "POST", { kind, to });
export const reverseDecision = (api: string, uid: string, reason: string, message: string) =>
  call<Told & { placeGivenBack: boolean | null; invitation: { state: "withdrawn" | "accepted"; course: string; person: string } | null }>(`${decideApiOf(api)}/reverse`, "POST", { uid, reason, message });
export const runAssessment = (api: string, uid: string, part: "claude" | "pangram") =>
  call<{ assessment: NonNullable<PanelView["assessment"]> }>(`${decideApiOf(api)}/applications/${encodeURIComponent(uid)}/assess`, "POST", { part });
