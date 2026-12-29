import type { PackCaseWire } from "@/app/api/courses/runs/[runId]/packs-and-cases/[blockId]/route";

/**
 * A PERSON'S OWN PACK OR READY MARK, written through the one route that writes
 * their record (`PUT /api/courses/runs/[runId]/packs-and-cases/[blockId]`):
 * the record as stored, or a rejection with the route's own sentence. The
 * week page reaches it through its writes (`../memberWrites.tsx`), never
 * directly.
 */
export async function putPick(args: { runId: string; blockId: string; body: Record<string, unknown> }): Promise<PackCaseWire> {
  const res = await fetch(`/api/courses/runs/${encodeURIComponent(args.runId)}/packs-and-cases/${encodeURIComponent(args.blockId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args.body),
  });
  const answer = (await res.json().catch(() => null)) as { record?: PackCaseWire; error?: string } | null;
  if (!res.ok || !answer?.record) throw new Error(answer?.error ?? "");
  return answer.record;
}
