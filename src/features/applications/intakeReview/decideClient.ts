"use client";

import type { OverPlaces } from "@/lib/applications/intakes/decide/model";
import type { PanelView, PreviewView, ReadyView, SentEmailView } from "@/lib/applications/intakes/decide/read";
import type { TestTo } from "@/lib/applications/intakes/testDestination";
import type { SendAllReceipt } from "@/lib/applications/intakes/decide/sendAll";

/**
 * The deciding screens' one door to their routes. A refusal is thrown carrying the server's own sentence, and, when a
 * send would take the places held past the number set, the two numbers it asks about (`overPlaces`); when the press
 * was refused because an admin decides it, the marker it carries (`adminFirst`), so the screen turns to it at once.
 */

export class DecideError extends Error {
  overPlaces: OverPlaces | null;
  adminFirst: { admins: string[] } | null;
  constructor(message: string, overPlaces: OverPlaces | null = null, adminFirst: { admins: string[] } | null = null) {
    super(message);
    this.overPlaces = overPlaces;
    this.adminFirst = adminFirst;
  }
}

/** The marker a refusal carries, as the route answered it (`{ admins: string[] }`), or null. */
export function adminFirstOf(raw: unknown): { admins: string[] } | null {
  if (!raw || typeof raw !== "object") return null;
  const { admins } = raw as Record<string, unknown>;
  return Array.isArray(admins) && admins.every((name) => typeof name === "string") ? { admins: admins as string[] } : null;
}

/** The two numbers of a send's question about the places, as the route answered them, or null. */
function overPlacesOf(raw: unknown): OverPlaces | null {
  if (!raw || typeof raw !== "object") return null;
  const { offers, places, group, groups } = raw as Record<string, unknown>;
  if (!Number.isInteger(offers) || !Number.isInteger(places)) return null;
  // The group a place names, when it would go over too: asked in the same question.
  const inGroup = group && typeof group === "object" ? (group as Record<string, unknown>) : null;
  const named =
    inGroup && Number.isInteger(inGroup.offers) && Number.isInteger(inGroup.places) && typeof inGroup.name === "string"
      ? { offers: inGroup.offers as number, places: inGroup.places as number, name: inGroup.name }
      : null;
  // "Send n now": each group its places would take past its size, each a line of the same question.
  const each = Array.isArray(groups)
    ? groups.flatMap((one) => {
        const g = one && typeof one === "object" ? (one as Record<string, unknown>) : null;
        return g && typeof g.id === "string" && Number.isInteger(g.offers) && Number.isInteger(g.places) && typeof g.name === "string"
          ? [{ id: g.id, offers: g.offers as number, places: g.places as number, name: g.name }]
          : [];
      })
    : [];
  return { offers: offers as number, places: places as number, ...(named ? { group: named } : {}), ...(each.length > 0 ? { groups: each } : {}) };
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
    throw new DecideError(
      typeof payload.error === "string" && payload.error ? payload.error : `That did not work (${res.status}).`,
      overPlacesOf(payload.overPlaces),
      adminFirstOf(payload.marker),
    );
  }
  return payload as T;
}

/** `.../programmes/<intake>/decide`, from any of the intake's other API addresses. */
export const decideApiOf = (api: string) => api.replace(/\/(review|decide)$/, "") + "/decide";

export type DecideBody =
  | { kind: "decide"; outcome: string; message?: string; suggestedIntakeId?: string | null; groupId?: string | null }
  | { kind: "hold"; reason: string; lookAgainOn: string | null }
  | { kind: "clear" }
  | { kind: "met"; notes: string };

export const loadPanel = (api: string, uid: string) => call<{ panel: PanelView }>(`${decideApiOf(api)}/applications/${encodeURIComponent(uid)}`, "GET");
export const saveDecision = (api: string, uid: string, body: DecideBody) =>
  call<{ ok: true }>(`${decideApiOf(api)}/applications/${encodeURIComponent(uid)}`, "PUT", body);
export const loadReady = (api: string) => call<ReadyView>(`${decideApiOf(api)}/ready`, "GET");
/**
 * Which of the caller's own Ready to send and Interviews rows show "Talk to an admin first", and the admins to ask;
 * null when none does. A POST, because the server records the showing before it answers. Asks for no ids: the server
 * works them out.
 */
export const loadReadyAdminFirst = async (api: string) =>
  (await call<{ marker: { uids: string[]; admins: string[] } | null }>(`${decideApiOf(api)}/ready/marker`, "POST")).marker;
export const loadPreview = (api: string, uid: string) => call<PreviewView>(`${decideApiOf(api)}/preview?uid=${encodeURIComponent(uid)}`, "GET");
/** "Read the email": a place's email as that person was sent it, kept when it went or drawn from today's words. */
export const loadSentOffer = (api: string, uid: string) => call<SentEmailView>(`${decideApiOf(api)}/preview?uid=${encodeURIComponent(uid)}&sent=1`, "GET");
/**
 * "Offer and send now": a place decided and sent in one press, naming a group or none (`groupId`);
 * `confirmOverPlaces` after the sender was asked.
 */
export const offerNow = (api: string, uid: string, confirmOverPlaces = false, groupId: string | null = null) =>
  call<Told>(`${decideApiOf(api)}/send`, "POST", {
    uid,
    message: "",
    offerNow: true,
    ...(confirmOverPlaces ? { confirmOverPlaces } : {}),
    ...(groupId ? { groupId } : {}),
  });
/** The day places sent from now ask to be answered by ("2027-01-22"), or null for none: the intake's own setting. */
export const saveReplyBy = (api: string, day: string | null) => call<{ intake: unknown }>(`${decideApiOf(api).replace(/\/decide$/, "")}/intake`, "PUT", { offerReplyBy: day });
export type Told = { ok: true; emailed: boolean; why: string | null; accountStillWaiting?: true };
/** `confirmOverPlaces` is the sender's yes to going past the places: sent only after they were asked. */
export const sendOne = (api: string, uid: string, message = "", confirmOverPlaces = false) =>
  call<Told>(`${decideApiOf(api)}/send`, "POST", confirmOverPlaces ? { uid, message, confirmOverPlaces } : { uid, message });
export const sendAll = (api: string, uids: string[], confirmOverPlaces = false) =>
  call<{ ok: true } & SendAllReceipt>(`${decideApiOf(api)}/send-all`, "POST", confirmOverPlaces ? { uids, confirmOverPlaces } : { uids });
export const resendEmail = (api: string, uid: string) => call<Told>(`${decideApiOf(api)}/resend`, "POST", { uid });
/** "Invite to interview", or a change to one still open: the London day ("2027-02-04") and time ("14:00"), in person with a place or remote with a link, and the decider's line. Sent at once. */
export type InterviewBody = {
  uid: string;
  mode: "in-person" | "remote";
  day: string;
  time: string;
  place: string;
  link: string;
  message: string;
  /** How many sends the panel saw: a press from a screen that is out of date is refused. */
  seen: number;
};
export const inviteToInterview = (api: string, body: InterviewBody) => call<Told>(`${decideApiOf(api)}/interview`, "POST", body);
export const sendTest = (api: string, kind: string, to: TestTo = "me") =>
  call<{ ok: true; sentTo: string }>(`${decideApiOf(api)}/test`, "POST", { kind, to });
export const reverseDecision = (api: string, uid: string, reason: string, message: string) =>
  call<Told & { placeGivenBack: boolean | null; invitation: { state: "withdrawn" | "accepted"; course: string; person: string } | null }>(`${decideApiOf(api)}/reverse`, "POST", { uid, reason, message });
export const runAssessment = (api: string, uid: string, part: "claude" | "pangram") =>
  call<{ assessment: NonNullable<PanelView["assessment"]> }>(`${decideApiOf(api)}/applications/${encodeURIComponent(uid)}/assess`, "POST", { part });
