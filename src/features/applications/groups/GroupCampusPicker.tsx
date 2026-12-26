"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { GroupCampusChoice } from "@/features/courses/CampusChoice";
import { useHydrated } from "@/hooks/useHydrated";
import type { GroupCampus } from "@/lib/courses/campus";
import { CAMPUS_SAVING, campusControlLabel } from "@/lib/courses/campusWords";
import styles from "./GroupCampusPicker.module.css";

/**
 * ONE GROUP'S CAMPUS ON THE GROUPS TAB: four cards, two by two (Jubilee,
 * University Park, Sutton Bonington, Online), that save the moment one is
 * chosen, through the programme's campus route (`PUT
 * .../groups/[groupId]/campus`, the programme's lead or an admin; the route
 * asks again). Then the page is read again from the server, so everything
 * that shows the campus shows the new one, and `onSaved` is handed the
 * route's sentence to say. A group with no campus yet has no card ticked.
 *
 * Drawn in the Room panel of a group's page and on Circles. Nobody is
 * emailed, and the line under the cards says so.
 */

export default function GroupCampusPicker({
  roundId,
  programmeId,
  groupId,
  groupName,
  value,
  onSaved,
}: {
  roundId: string;
  programmeId: string;
  groupId: string;
  groupName: string;
  value: GroupCampus | null;
  onSaved?: (message: string) => void;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const id = useId();
  const [shown, setShown] = useState<GroupCampus | null>(value);
  const [synced, setSynced] = useState<GroupCampus | null>(value);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A fresh read from the server wins over what was last chosen here.
  if (value !== synced) {
    setSynced(value);
    setShown(value);
  }

  async function choose(next: GroupCampus) {
    if (next === shown) return;
    const before = shown;
    setShown(next);
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/admissions/forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}/groups/${encodeURIComponent(groupId)}/campus`,
        { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ campus: next }) },
      );
      const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) {
        setShown(before);
        setError(body.error ?? "That didn’t save. Try again.");
        return;
      }
      onSaved?.(body.message ?? "");
      router.refresh();
    } catch {
      setShown(before);
      setError("That didn’t save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.picker}>
      <GroupCampusChoice
        name={`${id}-campus`}
        ariaLabel={campusControlLabel(groupName)}
        value={shown}
        onChange={(next) => void choose(next)}
        disabled={!hydrated || saving}
      />
      {saving && (
        <span className={styles.saving} role="status">
          {CAMPUS_SAVING}
        </span>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
