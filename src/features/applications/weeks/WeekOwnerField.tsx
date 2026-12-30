"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Field } from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import { useHydrated } from "@/hooks/useHydrated";
import type { WeekOwner } from "@/lib/courses/weeksTab/owners";
import { OWNER_HINT, OWNER_LABEL } from "@/lib/courses/weeksTab/words";

/**
 * "Owner": the programme's lead or one of the run's helpers, sent to the
 * week's owner route, which decides who may. On the Weeks tab the page is
 * read again from the server once the route has answered, so what it says is
 * what is stored. A page that holds the week itself (the week editor) passes
 * `onChosen`, and is handed the owner as stored instead (an account, or null
 * for the lead), with nothing read again.
 */
export function WeekOwnerField({
  runId,
  weekId,
  owners,
  value,
  onChosen,
}: {
  runId: string;
  weekId: string;
  owners: readonly WeekOwner[];
  /** The uid the week is shown as owned by. */
  value: string;
  /** Instead of reading the page again: the owner as the route stored it. */
  onChosen?: (ownerUid: string | null) => void;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function choose(uid: string) {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(`/api/courses/runs/${encodeURIComponent(runId)}/weeks/${encodeURIComponent(weekId)}/owner`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerUid: uid || null }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; week?: { ownerUid?: unknown } };
      if (!res.ok) throw new Error(body.error ?? "That didn’t save. Try again.");
      if (onChosen) {
        const stored = body.week?.ownerUid;
        onChosen(typeof stored === "string" ? stored : null);
      } else router.refresh();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "That didn’t save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const id = `week-owner-${weekId}`;
  return (
    <Field id={id} label={OWNER_LABEL} hint={OWNER_HINT} error={problem}>
      <Select
        id={id}
        value={value}
        onChange={(event) => void choose(event.target.value)}
        disabled={!hydrated || busy || owners.length === 0}
      >
        {owners.map((owner) => (
          <option key={owner.uid} value={owner.uid}>
            {owner.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}
