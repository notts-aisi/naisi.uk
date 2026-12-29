import { REFLECTION_NOT_SAVED } from "@/lib/courses/memberPageWords";
import type { PredictionAnswer } from "@/lib/courses/predictions/model";
import type { PredictionsView } from "@/lib/courses/predictions/wire";

/**
 * THE SEALED PREDICTIONS CARD'S WRITES ON A WEEK PAGE (`PredictionsCard`):
 * one answer saved as it is typed (`PUT .../predictions`), and sealing or
 * opening the card (`POST .../predictions`). Each rejects with the route's own
 * sentence when the route refused. The card reaches them through the page's
 * writes (`../memberWrites.tsx`), never directly.
 */

/** A refusal with the route's own sentence. */
class PredictionSaveError extends Error {}

export async function putPredictionAnswer(args: {
  runId: string;
  stage: "start" | "now";
  questionId: string;
  value: PredictionAnswer | null;
  keepalive: boolean;
}): Promise<PredictionAnswer | null> {
  const res = await fetch(`/api/courses/runs/${encodeURIComponent(args.runId)}/predictions`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stage: args.stage, questionId: args.questionId, value: args.value }),
    // One answer is far under a keepalive request's budget, so the last change outlives the page.
    keepalive: args.keepalive,
  });
  const body = (await res.json().catch(() => null)) as { ok?: boolean; value?: PredictionAnswer | null; error?: string } | null;
  if (!res.ok || !body?.ok) throw new PredictionSaveError(body?.error ?? REFLECTION_NOT_SAVED);
  return body.value ?? null;
}

/** Seal the card, or open it: the card as its taker reads it now. */
export async function sealOrOpenCard(args: { runId: string; action: "seal" | "open" }): Promise<PredictionsView> {
  const res = await fetch(`/api/courses/runs/${encodeURIComponent(args.runId)}/predictions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: args.action }),
  });
  const body = (await res.json().catch(() => null)) as { view?: PredictionsView; error?: string } | null;
  if (!res.ok || !body?.view) throw new Error(body?.error ?? "That didn’t go through. Try again.");
  return body.view;
}
