import type { TimeAnswerView } from "@/lib/courses/timeAnswer/model";

/**
 * "CAN YOU MAKE THIS TIME MOST WEEKS?", ANSWERED, from the browser: the
 * request the card always made (`POST /api/courses/runs/[runId]/time-answer`),
 * moved here word for word from `TimeAnswerCard`. The route decides
 * everything again; the card only says what it answered.
 *
 * The card never calls this itself: it asks `useMemberWrites()`, and only the
 * live provider (`../memberWritesLive.tsx`) hands this on, so the card drawn
 * in "See it as" reaches none of it.
 */

/** The route's answer as the card reads it: whether it went through, the answer as saved, and its line or its refusal. */
export type TimeAnswerPress = { ok: boolean; error?: string; answer?: TimeAnswerView; message?: string };

export async function postTimeAnswer(args: { runId: string; body: Record<string, unknown> }): Promise<TimeAnswerPress> {
  const res = await fetch(`/api/courses/runs/${encodeURIComponent(args.runId)}/time-answer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args.body),
  });
  const reply = (await res.json().catch(() => ({}))) as {
    error?: string;
    answer?: TimeAnswerView;
    message?: string;
  };
  return { ...reply, ok: res.ok };
}
