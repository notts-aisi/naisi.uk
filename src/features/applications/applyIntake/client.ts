/**
 * The browser's calls for the apply screen: one function for each route under
 * `/api/admissions/forms/<term>/intakes/<intake>/application`. Each answers
 * with what happened as a value and never throws, so the screen can say
 * honestly whether something was saved.
 */

export type Done<T> = { ok: true; body: T } | { ok: false; status: number; error: string; retry: boolean; issues?: Issue[]; questionId?: string };
export type Issue = { setId: string | null; questionId: string | null; message: string };

const OFFLINE = "We could not reach the site. Check your connection.";

export const base = (termId: string, intakeId: string) =>
  `/api/admissions/forms/${encodeURIComponent(termId)}/intakes/${encodeURIComponent(intakeId)}/application`;

async function call<T>(url: string, method: "PUT" | "POST", body: unknown, keepalive = false): Promise<Done<T>> {
  try {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive,
    });
    let parsed: Record<string, unknown> = {};
    try {
      parsed = (await response.json()) as Record<string, unknown>;
    } catch {
      // Not JSON: the fallback sentence stands.
    }
    if (response.ok) return { ok: true, body: parsed as T };
    return {
      ok: false,
      status: response.status,
      error: typeof parsed.error === "string" && parsed.error ? parsed.error : "We could not save that. Try again in a moment.",
      retry: response.status === 429 || response.status >= 500 || parsed.retry === true,
      issues: Array.isArray(parsed.issues) ? (parsed.issues as Issue[]) : undefined,
      questionId: typeof parsed.questionId === "string" ? parsed.questionId : undefined,
    };
  } catch {
    return { ok: false, status: 0, error: OFFLINE, retry: true };
  }
}

export type SaveBody =
  | { kind: "start" }
  | { kind: "answers"; setId: string; answers: Record<string, unknown> }
  | { kind: "week"; days: string[] }
  | ({ kind: "campus" } & CampusSaveBody);

/**
 * What a campus save carries: the main campus, and the weekday and weekend ticks as they stand, or null for a list
 * that still shows its default (the server then leaves it as stored).
 */
export type CampusSaveBody = { campus: string; weekdayCampuses: string[] | null; weekendCampuses: string[] | null };

export const saveRequest = (termId: string, intakeId: string, body: SaveBody, leaving = false) =>
  call<{ created: boolean }>(base(termId, intakeId), "PUT", body, leaving);

export const sendRequest = (termId: string, intakeId: string) =>
  call<{ href: string; sentLabel: string }>(`${base(termId, intakeId)}/send`, "POST", {});

export const rankRequest = (termId: string, intakeId: string, order: string[]) =>
  call<{ order: string[] }>(`${base(termId, intakeId)}/ranking`, "PUT", { order });
