"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import CountedTextarea from "@/components/ui/CountedTextarea";
import Select from "@/components/ui/Select";
import { useHydrated } from "@/hooks/useHydrated";
import { JOINED_WEEK_LIMITS } from "@/lib/courses/joinedWeekWords";
import styles from "./personPage.module.css";

/**
 * "IN THE GROUP SINCE WEEK N", for an admin, under where a person's group is
 * shown on their page under the programme. Any week from 1 to the one the
 * group's clock is in, with a reason, through the one route that sets it
 * (`src/lib/courses/joinedWeek.ts`). Nobody is emailed.
 */

export default function JoinedWeekControl({ weekNumber, reached, action }: { weekNumber: number; reached: number; action: string }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [picked, setPicked] = useState(String(weekNumber));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const weeks = Array.from({ length: Math.max(1, reached) }, (_, i) => i + 1);
  const changing = Number(picked) !== weekNumber;

  const save = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const response = await fetch(action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekNumber: Number(picked), reason }),
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!response.ok) {
        setError(data.error ?? `It answered ${response.status}.`);
        return;
      }
      setDone(data.message ?? null);
      setReason("");
      router.refresh();
    } catch {
      setError("That couldn’t be sent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.stack}>
      <label className={styles.hint} htmlFor="joined-week">
        In the group since week
      </label>
      <Select id="joined-week" value={picked} disabled={!hydrated || busy} onChange={(event) => setPicked(event.target.value)}>
        {weeks.map((week) => (
          <option key={week} value={String(week)}>
            {`Week ${week}`}
          </option>
        ))}
      </Select>
      {changing ? (
        <>
          <label className={styles.hint} htmlFor="joined-week-why">
            Why it is changing
          </label>
          <CountedTextarea
            id="joined-week-why"
            rows={2}
            value={reason}
            max={JOINED_WEEK_LIMITS.reason}
            disabled={!hydrated || busy}
            onChange={(event) => setReason(event.target.value)}
          />
          <button type="button" className={styles.button} disabled={!hydrated || busy || !reason.trim()} onClick={() => void save()}>
            {busy ? "Saving…" : `In the group since week ${picked}`}
          </button>
        </>
      ) : null}
      {error ? (
        <p className={styles.line} role="alert">
          {error}
        </p>
      ) : null}
      {done ? (
        <p className={styles.hint} role="status">
          {done}
        </p>
      ) : null}
    </div>
  );
}
