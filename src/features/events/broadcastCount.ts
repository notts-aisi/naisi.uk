/**
 * HOW MANY AN EVENT UPDATE WOULD EMAIL, asked of the route that would send
 * it. `POST /api/events/[id]/broadcast` with `{ preview: true }` derives the
 * audience exactly as the send does (attending rows with an address, less the
 * suppressed ones) and sends nothing, so the number a button shows is the
 * number the press emails. The browser's own tally of who is coming is not
 * that number: it cannot see the suppression list, and it counts rows that
 * have no address.
 *
 * Never throws. A refusal the route words for people (too many attending,
 * answered 400) comes back with its words; anything else is `failed`, and the
 * caller says it could not count and does not offer to send.
 */

export type BroadcastCount =
  | { kind: "count"; people: number }
  | { kind: "refused"; words: string }
  | { kind: "failed" };

/** How long the count may take before the dialog says it could not be had. */
export const COUNT_TIMEOUT_MS = 8000;

/** What the dialog says when the count cannot be had. */
export const COUNT_FAILED_WORDS = "We couldn’t count who this would email, so it can’t be sent just now. Try again in a moment.";

/** A count is a whole number of people, or nothing. */
function countOf(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

export async function askBroadcastCount(
  eventId: string,
  includeWaitlisted: boolean,
  send: typeof fetch = fetch,
  timeoutMs: number = COUNT_TIMEOUT_MS,
): Promise<BroadcastCount> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await send(`/api/events/${encodeURIComponent(eventId)}/broadcast`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ preview: true, includeWaitlisted }),
      signal: controller.signal,
    });
    const body = (await res.json().catch(() => null)) as { ok?: unknown; people?: unknown; error?: unknown } | null;
    if (res.ok && body?.ok === true) {
      const people = countOf(body.people);
      return people === null ? { kind: "failed" } : { kind: "count", people };
    }
    if (res.status === 400 && typeof body?.error === "string" && body.error.trim()) {
      return { kind: "refused", words: body.error.trim() };
    }
    return { kind: "failed" };
  } catch {
    return { kind: "failed" };
  } finally {
    clearTimeout(timer);
  }
}
