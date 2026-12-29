import { SHARED_NOTE_REFUSAL } from "@/lib/courses/sharedNotes/words";

/**
 * A NOTE SHARED WITH A GROUP, added or deleted through the shared notes
 * routes (`/api/courses/groups/[groupId]/shared-notes`), which decide again
 * who may. Each answers null when the route took the press, else the sentence
 * to say: the route's own, or the network's. `GroupSharedNotes` reaches them
 * through the page's writes (`../memberWrites.tsx`), never directly.
 */

const base = (groupId: string) => `/api/courses/groups/${encodeURIComponent(groupId)}/shared-notes`;

/** Null when the route took the press, else the sentence to say: the route's own, or the network's. */
async function refusalOf(response: Response): Promise<string | null> {
  if (response.ok) return null;
  const answer = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof answer?.error === "string" && answer.error ? answer.error : SHARED_NOTE_REFUSAL.network;
}

export async function addSharedNote(args: { groupId: string; body: string; weekNumber: number }): Promise<string | null> {
  try {
    const response = await fetch(base(args.groupId), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: args.body, weekNumber: args.weekNumber }),
    });
    return await refusalOf(response);
  } catch {
    return SHARED_NOTE_REFUSAL.network;
  }
}

export async function deleteSharedNote(args: { groupId: string; noteId: string }): Promise<string | null> {
  try {
    return await refusalOf(await fetch(`${base(args.groupId)}/${encodeURIComponent(args.noteId)}`, { method: "DELETE" }));
  } catch {
    return SHARED_NOTE_REFUSAL.network;
  }
}
