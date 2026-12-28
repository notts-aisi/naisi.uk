import type { ExerciseResponseWire } from "@/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route";
import type { SendAnswerAnswer } from "@/app/api/courses/runs/[runId]/written-answers/[answerId]/send/route";
import { ANSWER_NOT_SAVED } from "@/lib/courses/writtenAnswerWords";
import { SEND_FAILED } from "@/lib/courses/weekWork/words";

/**
 * THE WRITTEN ANSWER'S TWO WRITES ON A WEEK PAGE (`WrittenAnswerCard`): its
 * words saved as they are typed (`PUT .../written-answers/[answerId]`) and its
 * Send (`POST .../written-answers/[answerId]/send`). Each rejects with the
 * route's own sentence when the route refused, and the card's own words for a
 * write that did not land otherwise. The card reaches them through the page's
 * writes (`../memberWrites.tsx`), never directly.
 */

/** A refusal with the route's own sentence. */
class AnswerSaveError extends Error {}

type Body = { text: string } | { boxes: Record<string, string> };

export async function putAnswer(args: {
  runId: string;
  answerId: string;
  weekId: string;
  body: Body;
  keepalive: boolean;
}): Promise<ExerciseResponseWire | null> {
  const res = await fetch(
    `/api/courses/runs/${encodeURIComponent(args.runId)}/written-answers/${encodeURIComponent(args.answerId)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weekId: args.weekId, ...args.body }),
      keepalive: args.keepalive,
    },
  );
  const out = (await res.json().catch(() => null)) as { response?: ExerciseResponseWire; error?: string } | null;
  if (!res.ok || !out?.response) throw new AnswerSaveError(out?.error ?? ANSWER_NOT_SAVED);
  return out.response;
}

export async function postSend(args: { runId: string; answerId: string; weekId: string }): Promise<SendAnswerAnswer> {
  const res = await fetch(
    `/api/courses/runs/${encodeURIComponent(args.runId)}/written-answers/${encodeURIComponent(args.answerId)}/send`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ weekId: args.weekId }) },
  );
  const out = (await res.json().catch(() => null)) as (SendAnswerAnswer & { error?: string }) | null;
  if (!res.ok || !out?.ok || !out.written) throw new AnswerSaveError(out?.error ?? SEND_FAILED);
  return out;
}
