import { send, type Answer } from "../excused/api";

/**
 * THE PRESSES ABOUT CHANGING GROUP FOR GOOD, from the browser: the person's
 * ask, withdraw and dismiss, and the approve, decline, reply and take of
 * whoever decides it (an admin; on a run an intake names, its lead too)
 * (`POST /api/courses/requests/[requestId]/move/<action>`). Every route
 * decides everything again; the page only says what the route answered.
 * Nothing here logs a body.
 */

export type { Answer };

/** Ask to move to that group for the rest of the programme, with why. */
export function askToChangeGroup(runId: string, toGroupId: string, reason: string): Promise<Answer> {
  return send(`/api/courses/runs/${encodeURIComponent(runId)}/requests/move`, { toGroupId, reason: reason.trim() });
}

const path = (requestId: string, action: string) => `/api/courses/requests/${encodeURIComponent(requestId)}/move/${action}`;

export function withdrawMoveRequest(requestId: string): Promise<Answer> {
  return send(path(requestId, "withdraw"), {});
}

export function dismissMoveRequest(requestId: string): Promise<Answer> {
  return send(path(requestId, "dismiss"), {});
}

/**
 * Whether a refusal is the placing board's size warning asked (a 409 with
 * `warnings`, the group filled since the page was drawn): the page redrawn
 * then says the sentence over the button, so its problem line says nothing.
 */
export function asksTheSize(answer: Answer): boolean {
  return !answer.ok && Array.isArray(answer.body?.warnings);
}

/** Approve, with the week and the count the page showed, and whether it showed the placing board's size warning over the button. */
export function approveMoveRequest(requestId: string, weekNumber: number, emailCount: number, reply: string, sizeShown = false): Promise<Answer> {
  return send(path(requestId, "approve"), { weekNumber, emailCount, ...(reply.trim() ? { reply: reply.trim() } : {}), ...(sizeShown ? { warningsSeen: ["size"] } : {}) });
}

export function declineMoveRequest(requestId: string, reply: string): Promise<Answer> {
  return send(path(requestId, "decline"), { reply: reply.trim() });
}

export function replyToMoveRequest(requestId: string, reply: string): Promise<Answer> {
  return send(path(requestId, "reply"), { reply: reply.trim() });
}

export function takeMoveRequest(requestId: string): Promise<Answer> {
  return send(path(requestId, "take"), {});
}
