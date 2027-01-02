"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import * as C from "@/lib/courses/facilitating/coFacilitatorWords";
import styles from "./coFacilitatorOffer.module.css";

/**
 * "AN OFFER FOR {COURSE}" on the person's own page of their application to
 * facilitate: the offer's email between the greeting and the buttons, and its
 * two buttons, "Yes, I’ll co-facilitate" and "I’d rather take part as a
 * participant". The answer counts only once pressed here (the person's own
 * route). Once answered, the sentence their answer's email says, drawn by the
 * server from the record; while an answer could only be refused (what they
 * held on the course changed since the offer), the sentence a press would be
 * told, and no buttons.
 *
 * ITS STATE (a press at work, what the press was told) is about ONE offer:
 * the page gives it a `key` from the term and the intake of its address, so
 * another course's page never shows it.
 */

type Props = { termId: string; intakeId: string; offer: C.SentOffer };

type Said = { tone: "ok" | "problem"; text: string };

export default function CoFacilitatorOffer({ termId, intakeId, offer }: Props) {
  const router = useRouter();
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);

  async function answer(which: C.CoFacilitatorAnswer) {
    setBusy(true);
    setSaid(null);
    try {
      const res = await fetch(`/api/admissions/forms/${encodeURIComponent(termId)}/intakes/${encodeURIComponent(intakeId)}/facilitate/answer`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answer: which }),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const text = typeof data.said === "string" ? data.said : typeof data.error === "string" ? data.error : C.COULD_NOT_ANSWER;
      setSaid({ tone: res.ok ? "ok" : "problem", text });
      // Drawn again from the record: the card then says what they chose.
      if (res.ok) router.refresh();
    } catch {
      setSaid({ tone: "problem", text: C.COULD_NOT_ANSWER });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>
        {offer.title}
      </h2>
      {offer.state === "open" ? (
        <>
          <p className={styles.words}>{offer.paragraphs.join(" ")}</p>
          <div className={styles.buttons}>
            <HydratedUiButton type="button" variant="primary" disabled={busy} onClick={() => void answer("yes")}>
              {C.YES_I_WILL}
            </HydratedUiButton>
            <HydratedUiButton type="button" variant="secondary" disabled={busy} onClick={() => void answer("participant")}>
              {C.RATHER_TAKE_PART}
            </HydratedUiButton>
          </div>
        </>
      ) : (
        <p className={styles.words}>{offer.line}</p>
      )}
      {said && !(offer.state === "answered" && said.tone === "ok") ? (
        <p className={said.tone === "ok" ? styles.said : styles.problem} role={said.tone === "ok" ? "status" : "alert"}>
          {said.text}
        </p>
      ) : null}
    </section>
  );
}
