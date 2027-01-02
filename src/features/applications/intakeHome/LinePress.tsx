"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";
import styles from "./LinePress.module.css";

/**
 * ONE PRESS ON A LINE STAFF READ: sends one request to the site's own route
 * the server named (`action`, built from ids, never from anything typed),
 * with the one field an undo carries (`at`, the time of the press it takes
 * back) or an empty JSON body, then draws the page again from the server, so
 * the line says what is true now. Used by an intake's Home (Needs you's
 * "Mark as spoken to" and "Done") and by the card "From facilitators" on a
 * person's panel ("Mark as spoken to", "Undo"). A refusal shows the route's
 * own sentence, or `failed` when it sends none. Disabled until the page is
 * live and while the press is in flight. Nobody is emailed by any route it
 * presses today. With `variant` it is the kit's own button of that variant
 * (`@/components/ui/Button`), as the card's "Mark as spoken to" is; without,
 * a plain button styled by `className`, as Home's presses are.
 */
export default function LinePress({
  label,
  busyLabel,
  failed,
  action,
  method,
  body,
  className,
  variant,
}: {
  label: string;
  busyLabel: string;
  failed: string;
  action: string;
  method: "POST" | "DELETE";
  /** The time of the press an undo takes back; nothing else is ever sent. */
  body?: { at: string };
  className?: string;
  /** The kit's button of this variant, in its own size, in place of a plain one. */
  variant?: "secondary";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function press() {
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch(action, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
        cache: "no-store",
      });
      const answer = (await response.json().catch(() => null)) as { error?: unknown } | null;
      if (!response.ok) {
        setProblem(typeof answer?.error === "string" && answer.error ? answer.error : failed);
        return;
      }
      router.refresh();
    } catch {
      setProblem(failed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className={styles.press}>
      {variant ? (
        <HydratedUiButton type="button" variant={variant} className={className} onClick={() => void press()} disabled={busy} aria-busy={busy || undefined}>
          {busy ? busyLabel : label}
        </HydratedUiButton>
      ) : (
        <HydratedButton type="button" className={className} onClick={() => void press()} disabled={busy} aria-busy={busy || undefined}>
          {busy ? busyLabel : label}
        </HydratedButton>
      )}
      {problem ? (
        <span className={styles.problem} role="alert">
          {problem}
        </span>
      ) : null}
    </span>
  );
}
